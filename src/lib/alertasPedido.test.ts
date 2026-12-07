import {
  alertasDaConferencia,
  alertasDoServidor,
  contarAlertas,
  resumoContagem,
  rodapeDosAlertas,
  tituloContagem,
  type RespostaAlertas,
} from './alertasPedido';
import { conferirPedido, type ContextoConferencia, type LinhaParaConferir } from './conferenciaPedido';
import type { RegrasComerciais } from '../types/api';

// docs/140 — o painel "Antes de enviar" junta a conferência do servidor (GET /alertas) e a do
// aparelho (conferenciaPedido) no mesmo formato, sem regra nova.

const linhas = [
  { produtoId: 'farinha', descricao: 'Farinha 1 kg', piso: 7, preco: 7.45 },
  { produtoId: 'oleo', descricao: 'Óleo 900 ml', piso: 7.6, preco: 7.45 },
];

const regras: RegrasComerciais = {
  cliente_bloqueado: 'AVISA',
  limite_credito: 'AVISA',
  valor_minimo: 'AVISA',
  estoque: 'IMPEDE',
  multiplo: 'DESLIGADO',
  exige_plano: false,
  mostrar_estoque: true,
};

function linha(extra: Partial<LinhaParaConferir>): LinhaParaConferir {
  return { produtoId: 'x', descricao: 'X', unidades: 1, preco: 10, piso: 9, fator: 1, multiplo: null, aceitaFracao: null, estoque: null, estoqueEm: null, bloqueado: false, ...extra };
}

const ctx = (extra: Partial<ContextoConferencia> = {}): ContextoConferencia => ({
  regras,
  total: 2136.9,
  valorMinimo: 2500,
  minimoDe: '35 dias',
  creditoDisponivel: 1000,
  usaCredito: true,
  clienteBloqueado: true,
  motivoBloqueio: 'limite de crédito',
  filialNome: 'Filial Manaus',
  filialVendeSemEstoque: false,
  faltaPlano: false,
  tipoVenda: null,
  agora: new Date('2026-12-07T10:00:00Z'),
  ...extra,
});

describe('alertas do aparelho (conferenciaPedido)', () => {
  const pontos = conferirPedido(
    [
      linha({ produtoId: 'farinha', descricao: 'Farinha 1 kg', unidades: 10, estoque: 0, estoqueEm: '2026-12-07T09:00:00Z', preco: 7.45, piso: 7 }),
      linha({ produtoId: 'oleo', descricao: 'Óleo 900 ml', preco: 7.45, piso: 7.6 }),
    ],
    ctx(),
  );
  const alertas = alertasDaConferencia(pontos, linhas);

  it('impede, atenção e autorização nos grupos certos, com o impede primeiro', () => {
    expect(contarAlertas(alertas)).toEqual({ impede: 1, atencao: 3, autorizacao: 1, total: 5 });
    expect(alertas[0].grupo).toBe('impede');
    expect(alertas.map((a) => a.grupo)).toEqual(['impede', 'autorizacao', 'atencao', 'atencao', 'atencao']);
  });

  it('sem estoque em IMPEDE: rótulo "Sem estoque", "Remover" e "Ir ao item"', () => {
    const a = alertas[0];
    expect(a.rotulo).toBe('Sem estoque');
    expect(a.rapida).toEqual({ tipo: 'remover', produtoId: 'farinha', descricao: 'Farinha 1 kg' });
    expect(a.rotuloRapida).toBe('Remover');
    expect(a.destino).toEqual({ produtoId: 'farinha' });
    expect(a.rotuloIr).toBe('Ir ao item');
  });

  it('preço abaixo do mínimo vai para autorização com "Usar R$ X" no piso', () => {
    const a = alertas.find((x) => x.grupo === 'autorizacao')!;
    expect(a.rotulo).toBe('Preço abaixo do mínimo');
    expect(a.rapida).toEqual({ tipo: 'usarPreco', produtoId: 'oleo', descricao: 'Óleo 900 ml', preco: 7.6 });
    expect(a.rotuloRapida).toMatch(/^Usar R\$\s?7,60$/);
  });

  it('crédito leva a "Trocar condição", mínimo a "Adicionar produtos", bloqueio a "Ver cabeçalho"', () => {
    const porRotulo = new Map(alertas.map((a) => [a.rotulo, a]));
    expect(porRotulo.get('Crédito')?.rotuloIr).toBe('Trocar condição');
    expect(porRotulo.get('Abaixo do mínimo')?.rotuloIr).toBe('Adicionar produtos');
    expect(porRotulo.get('Abaixo do mínimo')?.destino).toBe('produtos');
    expect(porRotulo.get('Cliente bloqueado')?.rotuloIr).toBe('Ver cabeçalho');
  });

  it('tipo de venda com autorização entra no grupo de autorização', () => {
    const a = alertasDaConferencia(conferirPedido([], ctx({ clienteBloqueado: false, total: 0, tipoVenda: { descricao: 'Bonificação', exige_autorizacao: true } })), []);
    expect(a.map((x) => [x.grupo, x.rotulo])).toEqual([['autorizacao', 'Tipo de venda']]);
  });
});

describe('alertas do servidor (GET /pedidos-venda/{uuid}/alertas)', () => {
  const resposta: RespostaAlertas = {
    alertas: [
      { tipo: 'orcamento', gravidade: 'avisa', item: null, mensagem: 'Isto é um orçamento: não vai ao ERP até virar pedido.' },
      { tipo: 'preco_abaixo_minimo', gravidade: 'pede_autorizacao', item: { id: 'i2', produto_id: 'oleo', descricao: 'Óleo 900 ml' }, mensagem: '"Óleo 900 ml" abaixo do preço mínimo (R$ 7,60).' },
      { tipo: 'estoque', gravidade: 'bloqueia', item: { id: 'i1', produto_id: 'farinha', descricao: 'Farinha 1 kg' }, mensagem: '"Farinha 1 kg": pedido de 10, disponível 0.' },
      { tipo: 'cobranca_inativa', gravidade: 'bloqueia', item: null, mensagem: 'A cobrança não está mais ativa.' },
    ],
    pode_enviar: false,
    requer_autorizacao: true,
  };
  const alertas = alertasDoServidor(resposta, linhas);

  it('gravidade vira grupo pela mesma função do aparelho', () => {
    expect(alertas.map((a) => a.grupo)).toEqual(['impede', 'impede', 'autorizacao', 'atencao']);
    expect(alertas[0]).toMatchObject({ rotulo: 'Estoque', rotuloRapida: 'Remover', destino: { produtoId: 'farinha' } });
    expect(alertas[1]).toMatchObject({ rotulo: 'Cobrança', destino: 'cabecalho', rotuloIr: 'Trocar condição', rapida: null });
    expect(alertas[2].rapida).toMatchObject({ tipo: 'usarPreco', preco: 7.6 });
    expect(alertas[3]).toMatchObject({ rotulo: 'Orçamento', destino: null, rotuloIr: null });
  });

  it('item que não está mais na tela não oferece ação rápida', () => {
    const [a] = alertasDoServidor({ ...resposta, alertas: [resposta.alertas[2]] }, []);
    expect(a.rapida).toBeNull();
    expect(a.destino).toBeNull();
  });

  it('tipo desconhecido não quebra', () => {
    const [a] = alertasDoServidor({ alertas: [{ tipo: 'novo', gravidade: 'avisa', item: null, mensagem: 'Algo novo.' }], pode_enviar: true, requer_autorizacao: false }, []);
    expect(a).toMatchObject({ grupo: 'atencao', rotulo: 'Ponto do pedido' });
  });
});

describe('contagem e rodapé', () => {
  it('textos da contagem', () => {
    const c = { impede: 1, atencao: 3, autorizacao: 1, total: 5 };
    expect(tituloContagem(c)).toBe('5 pontos para ver antes de enviar');
    expect(tituloContagem({ ...c, total: 1 })).toBe('1 ponto para ver antes de enviar');
    expect(resumoContagem(c)).toBe('1 impede o envio · 3 de atenção · 1 vai para autorização');
  });

  it('o rodapé muda sozinho: bloqueio → corrigir; autorização → pedir; só atenção → enviar assim mesmo', () => {
    expect(rodapeDosAlertas({ impede: 1, atencao: 3, autorizacao: 1, total: 5 })).toMatchObject({ modo: 'corrigir', botao: null });
    expect(rodapeDosAlertas({ impede: 0, atencao: 3, autorizacao: 1, total: 4 })).toMatchObject({ modo: 'autorizacao', botao: 'Pedir autorização' });
    expect(rodapeDosAlertas({ impede: 0, atencao: 3, autorizacao: 0, total: 3 })).toMatchObject({ modo: 'enviar', botao: 'Enviar assim mesmo' });
    expect(rodapeDosAlertas({ impede: 0, atencao: 0, autorizacao: 0, total: 0 })).toMatchObject({ modo: 'livre', botao: 'Enviar pedido' });
  });
});
