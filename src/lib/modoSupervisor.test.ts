import type { LinhaRanking, RankingEquipe } from './api/equipeVendas';
import {
  diasUteisEntre,
  filtrarCortes,
  haQuanto,
  iniciais,
  linhasDaEquipe,
  modoSupervisor,
  motivoDaRecusa,
  podeAprovarPedido,
  regraDoPeriodo,
  textoDoCorte,
  ultimoPedido,
} from './modoSupervisor';
import type { Usuario } from '../types/api';

function usuario(permissoes: string[], extra: Partial<Usuario> = {}, empresa: Record<string, unknown> = {}): Usuario {
  return {
    id: 'u', nome: 'Rogério', email: null, user_type: 'PROMOTOR', ativo: true, avatar_url: null, foto_url: null,
    empresa: { pedidos_venda_habilitado: true, trade_habilitado: false, ...empresa } as never,
    perfil: { id: 'p', nome: 'Supervisor', permissoes },
    ...extra,
  };
}

describe('quem entra no modo supervisor (decisão 4)', () => {
  it('perfil com pedidos_venda.aprovar numa empresa só de vendas', () => {
    expect(modoSupervisor(usuario(['pedidos_venda.aprovar']))).toBe(true);
    expect(modoSupervisor(usuario(['pedidos_venda.criar']))).toBe(false);
  });

  it('sem o módulo, nada', () => {
    expect(podeAprovarPedido(usuario(['pedidos_venda.aprovar'], {}, { pedidos_venda_habilitado: false }))).toBe(false);
  });

  it('empresa com trade: só com "Usar o app como vendedor" (o modo promotor não muda)', () => {
    expect(modoSupervisor(usuario(['pedidos_venda.aprovar'], {}, { trade_habilitado: true }))).toBe(false);
    expect(modoSupervisor(usuario(['pedidos_venda.aprovar', 'pedidos_venda.modo_vendedor'], {}, { trade_habilitado: true }))).toBe(true);
  });

  it('ADMIN aprova sempre (como no servidor)', () => {
    expect(podeAprovarPedido(usuario([], { user_type: 'ADMIN', perfil: null }))).toBe(true);
    expect(modoSupervisor(null)).toBe(false);
  });
});

describe('meta do período pelos dias úteis', () => {
  it('conta dias úteis sem fim de semana e feriado', () => {
    // Dezembro/2026: 22 dias úteis (começa numa terça; 25/12 é feriado).
    expect(diasUteisEntre('2026-12-01', '2026-12-31')).toBe(22);
    expect(diasUteisEntre('2026-12-07', '2026-12-13')).toBe(5);
    expect(diasUteisEntre('2026-12-21', '2026-12-27')).toBe(4);
  });

  it('feriados da API entram na meta do dia e da semana (docs/177 §B)', () => {
    const feriados = [{ data: '2026-12-08', nome: 'Conceição' }, { data: '2026-12-25', nome: 'Natal' }];
    expect(diasUteisEntre('2026-12-07', '2026-12-13', feriados)).toBe(4);
    expect(regraDoPeriodo({ periodo: 'hoje', mes: '2026-12', inicio: '2026-12-08', hoje: '2026-12-08', feriados }).fracaoDaMeta).toBeNull();
    expect(regraDoPeriodo({ periodo: 'hoje', mes: '2026-12', inicio: '2026-12-09', hoje: '2026-12-09', feriados }).fracaoDaMeta).toBeCloseTo(1 / 21);
  });

  it('mês: meta inteira e esperado = ritmo do mês', () => {
    const r = regraDoPeriodo({ periodo: 'mes', mes: '2026-12', inicio: '2026-12-01', hoje: '2026-12-07' });
    expect(r.fracaoDaMeta).toBe(1);
    // 01 a 07/12: 5 dias úteis de 22.
    expect(r.esperado).toBe(Math.round((5 / 22) * 100));
    expect(r.texto).toBe('esperado até hoje: 23%');
  });

  it('hoje: um dia útil do mês, meta do dia', () => {
    const r = regraDoPeriodo({ periodo: 'hoje', mes: '2026-12', inicio: '2026-12-07', hoje: '2026-12-07' });
    expect(r.fracaoDaMeta).toBeCloseTo(1 / 22);
    expect(r.texto).toBe('meta do dia');
    expect(regraDoPeriodo({ periodo: 'hoje', mes: '2026-12', inicio: '2026-12-25', hoje: '2026-12-25' }).fracaoDaMeta).toBeNull();
  });

  it('semana: dias úteis de segunda a domingo, cortada no mês; esperado pelos que passaram', () => {
    const quarta = regraDoPeriodo({ periodo: 'semana', mes: '2026-12', inicio: '2026-12-07', hoje: '2026-12-09' });
    expect(quarta.fracaoDaMeta).toBeCloseTo(5 / 22);
    expect(quarta.esperado).toBe(60);
    // Semana de 30/11: o servidor manda a partir do dia 1; 01–04/12 = 4 dias úteis.
    const comeco = regraDoPeriodo({ periodo: 'semana', mes: '2026-12', inicio: '2026-12-01', hoje: '2026-12-02' });
    expect(comeco.fracaoDaMeta).toBeCloseTo(4 / 22);
    expect(comeco.esperado).toBe(50);
    // Última semana: 28 a 31/12 (corta no fim do mês).
    expect(regraDoPeriodo({ periodo: 'semana', mes: '2026-12', inicio: '2026-12-28', hoje: '2026-12-28' }).fracaoDaMeta).toBeCloseTo(4 / 22);
  });
});

function linha(nome: string, vendido: number, meta: number | null, extra: Partial<LinhaRanking> = {}): LinhaRanking {
  return { vendedor: { id: nome, nome, tipo: 'USUARIO' }, vendido, pedidos: 1, meta_mes: meta, positivados: 1, carteira: 4, ultimo_pedido_em: null, cortes_bloqueios: 0, ...extra };
}

describe('ranking da equipe', () => {
  const base: RankingEquipe = { periodo: 'mes', mes: '2026-12', inicio: '2026-12-01', fim: '2026-12-31', hoje: '2026-12-07', meta_mes: null, vendido: 0, vendedores: [] };

  it('ordena por % da meta; sem meta vai para o fim; marca quem está abaixo do esperado', () => {
    const r = { ...base, vendedores: [linha('Carlos', 3000, 10000), linha('Juliana', 5000, 10000), linha('Sem Meta', 9000, null), linha('Paulo', 1000, 10000)] };
    const regra = regraDoPeriodo(r);
    const l = linhasDaEquipe(r, regra);
    expect(l.map((x) => x.vendedor.nome)).toEqual(['Juliana', 'Carlos', 'Paulo', 'Sem Meta']);
    expect(l.map((x) => x.posicao)).toEqual([1, 2, 3, 4]);
    expect(l[0].pct).toBe(50);
    expect(l[0].atrasado).toBe(false);
    expect(l[2].atrasado).toBe(true); // 10% < 23%
    expect(l[3].pct).toBeNull();
    expect(l[3].atrasado).toBe(false);
    expect(l[0].positivacaoPct).toBe(25);
  });

  it('no dia, a meta é a parte do dia útil', () => {
    const r = { ...base, periodo: 'hoje' as const, inicio: '2026-12-07', vendedores: [linha('Ana', 500, 22000)] };
    const l = linhasDaEquipe(r, regraDoPeriodo(r));
    expect(l[0].metaPeriodo).toBe(1000);
    expect(l[0].pct).toBe(50);
  });
});

describe('textos', () => {
  it('iniciais', () => {
    expect(iniciais('Juliana Prado')).toBe('JP');
    expect(iniciais('bianca')).toBe('B');
    expect(iniciais(null)).toBe('?');
  });

  it('corte por item, com o que saiu e o motivo do ERP', () => {
    expect(textoDoCorte({ produto: 'Óleo 900 ml', quantidade_pedida: 60, quantidade_atendida: 24, quantidade_cortada: 36, motivo: 'Falta no Winthor' })).toBe(
      'Óleo 900 ml: pediu 60, saíram 24 (Falta no Winthor)',
    );
    expect(textoDoCorte({ produto: 'Café', quantidade_pedida: 10, quantidade_atendida: 0, quantidade_cortada: 10, motivo: null })).toBe('Café: pediu 10, cortado inteiro');
  });

  it('filtro de cortes', () => {
    const itens = [{ tipo: 'BLOQUEADO' }, { tipo: 'CORTE' }, { tipo: 'CORTE' }] as never[];
    expect(filtrarCortes(itens, 'todos')).toHaveLength(3);
    expect(filtrarCortes(itens, 'CORTE')).toHaveLength(2);
    expect(filtrarCortes(itens, 'BLOQUEADO')).toHaveLength(1);
  });

  it('há quanto tempo e último pedido', () => {
    const agora = new Date(2026, 11, 7, 15, 0);
    expect(haQuanto(new Date(2026, 11, 7, 14, 48).toISOString(), agora)).toBe('há 12 min');
    expect(haQuanto(new Date(2026, 11, 7, 12, 0).toISOString(), agora)).toBe('há 3 h');
    expect(haQuanto(new Date(2026, 11, 6, 18, 0).toISOString(), agora)).toBe('ontem');
    expect(haQuanto(new Date(2026, 11, 2, 9, 0).toISOString(), agora)).toBe('02/12');
    expect(ultimoPedido(null, agora)).toBe('sem pedido');
    expect(ultimoPedido(new Date(2026, 11, 6, 9, 0).toISOString(), agora)).toBe('ontem');
  });
});

describe('motivo da recusa (obrigatório)', () => {
  it('precisa escolher; "Outro" precisa escrever', () => {
    expect(motivoDaRecusa(null, 'qualquer')).toBeNull();
    expect(motivoDaRecusa('Outro', '   ')).toBeNull();
    expect(motivoDaRecusa('Outro', 'Sem verba da indústria')).toBe('Sem verba da indústria');
    expect(motivoDaRecusa('Cliente com atraso', '')).toBe('Cliente com atraso');
    expect(motivoDaRecusa('Preço abaixo da política', 'faz a 28,90')).toBe('Preço abaixo da política: faz a 28,90');
  });
});
