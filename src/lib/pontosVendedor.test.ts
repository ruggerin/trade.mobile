import type { PontuacaoVendedor, Usuario } from '../types/api';
import { cartaoInicio, ligaVendedorVisivel, linhaVisitaHoje, placar, pontosVendedorVisivel, progressoDesafio, resumoVisitasHoje, textoFechamento, valorDaLinha } from './pontosVendedor';

const base: PontuacaoVendedor = {
  estado: 'LIGADO',
  hoje: '2026-12-08',
  totais: { hoje: 50, semana: 1240, mes: 5470 },
  liga: {
    semana: { posicao: 3, participantes: 9, faltam_para_subir: 141, nome_acima: 'Marcos' },
    mes: { posicao: 1, participantes: 9, faltam_para_subir: null, nome_acima: null },
  },
  desafios: [
    { id: 'd1', titulo: 'Positivar 20 clientes com Café 500 g', tipo: 'POSITIVAR_PRODUTO', produto: 'Café 500 g', meta: 20, feito: 12, concluido: false, pontos: 200, premio: null, inicio: '2026-12-07', fim: '2026-12-13', prazo: 'termina domingo' },
  ],
  regras: [],
  pedidos_hoje: [{ pedido_id: 'p1', loja: 'Comercial Aleixo', hora: '09:12', pontos: 50, aguarda_faturar: true }],
  dica: null,
};

const usuario = (vendedor: 'DESLIGADO' | 'PREVIA' | 'LIGADO', xp = true, ranking = true) =>
  ({ empresa: { controle_xp_habilitado: xp, xp: { visivel_promotor: false, pendente_visivel_promotor: true, ranking_habilitado: ranking, vendedor } } }) as unknown as Usuario;

describe('pontos do vendedor (docs/162)', () => {
  it('só aparece com o controle de XP e o parâmetro ligado (prévia = só o gestor)', () => {
    expect(pontosVendedorVisivel(usuario('LIGADO'))).toBe(true);
    expect(pontosVendedorVisivel(usuario('PREVIA'))).toBe(false);
    expect(pontosVendedorVisivel(usuario('DESLIGADO'))).toBe(false);
    expect(pontosVendedorVisivel(usuario('LIGADO', false))).toBe(false);
    expect(pontosVendedorVisivel(null)).toBe(false);
    expect(ligaVendedorVisivel(usuario('LIGADO', true, false))).toBe(false);
  });

  it('liga do vendedor segue o próprio parâmetro, não a liga do promotor', () => {
    const comLiga = (vendedorRanking: boolean | undefined, promotor: boolean) =>
      ({ empresa: { controle_xp_habilitado: true, xp: { visivel_promotor: false, pendente_visivel_promotor: true, ranking_habilitado: promotor, vendedor: 'LIGADO', vendedor_ranking: vendedorRanking } } }) as unknown as Usuario;
    expect(ligaVendedorVisivel(comLiga(true, false))).toBe(true);
    expect(ligaVendedorVisivel(comLiga(false, true))).toBe(false);
    // API antiga (sem o campo): segue a liga do promotor.
    expect(ligaVendedorVisivel(comLiga(undefined, true))).toBe(true);
  });

  it('texto de fechamento da liga, sem o instante ISO do servidor', () => {
    expect(textoFechamento('semana')).toBe('Fecha segunda, 00h.');
    expect(textoFechamento('mes')).toBe('Fecha no dia 1º, 00h.');
  });

  it('placar por período com a frase da liga', () => {
    expect(placar(base, 'hoje')).toEqual({ total: '50 pts', detalhe: '1 pedido emitido hoje', posicao: '3º de 9' });
    expect(placar(base, 'semana')).toEqual({ total: '1.240 pts', detalhe: 'faltam 141 pts para passar Marcos', posicao: '3º de 9' });
    expect(placar(base, 'mes')).toEqual({ total: '5.470 pts', detalhe: 'você lidera o mês', posicao: '1º de 9' });
    expect(placar({ ...base, liga: null }, 'semana')).toEqual({ total: '1.240 pts', detalhe: null, posicao: null });
  });

  it('cartão do Início igual ao protótipo', () => {
    expect(cartaoInicio(base)).toEqual({ titulo: '1.240 pts na semana · 3º de 9', desafio: 'Desafio: positivar 20 clientes com Café 500 g · 12 de 20' });
    expect(cartaoInicio({ ...base, desafios: [], liga: null })).toEqual({ titulo: '1.240 pts na semana', desafio: null });
  });

  it('progresso do desafio diz se a visita contou e nunca passa da meta', () => {
    const d = base.desafios[0];
    expect(progressoDesafio({ ...d, feito: 13, contou: true })).toEqual({ texto: '13 de 20 · esta visita contou · termina domingo', pct: 65, premio: '+200 pts' });
    expect(progressoDesafio({ ...d, contou: false }).texto).toBe('12 de 20 · esta visita não contou · termina domingo');
    expect(progressoDesafio({ ...d, feito: 25, concluido: true, pontos: 0, premio: 'Vale-jantar' })).toEqual({ texto: '20 de 20 · batido! · termina domingo', pct: 100, premio: 'Vale-jantar' });
  });

  it('valor de cada linha de pontos da visita', () => {
    expect(valorDaLinha({ pontos: 30, situacao: 'ok' })).toEqual({ texto: '+30', ganhou: true });
    expect(valorDaLinha({ pontos: 0, situacao: 'aguarda' })).toEqual({ texto: 'aguarda faturar', ganhou: false });
    expect(valorDaLinha({ pontos: 0, situacao: 'nao_se_aplica' }).texto).toBe('não se aplica');
    expect(valorDaLinha({ pontos: 0, situacao: 'sem_pedido' }).texto).toBe('sem pedido');
    expect(valorDaLinha({ pontos: 0, situacao: 'cortado' }).texto).toBe('teve corte');
  });
});

describe('visitas de hoje (docs/205)', () => {
  const v = (situacao: 'PEDIDO' | 'VISITADA' | 'EM_VISITA' | 'A_VISITAR', hora: string | null, pontos = 0, pedidos = 0) => ({ ponto_venda_id: 'x', loja: 'Loja', situacao, hora, pontos, pedidos });

  it('linha como no protótipo: pedido emitido com os pontos, a visitar sem destaque', () => {
    expect(linhaVisitaHoje(v('PEDIDO', '09:12', 50, 1))).toEqual({ sub: 'pedido emitido · 09:12', valor: '+50 pts', ganhou: true });
    expect(linhaVisitaHoje(v('PEDIDO', '09:12', 1240, 2))).toEqual({ sub: '2 pedidos emitidos · 09:12', valor: '+1.240 pts', ganhou: true });
    expect(linhaVisitaHoje(v('PEDIDO', '09:12', 0, 1))).toEqual({ sub: 'pedido emitido · 09:12', valor: '0 pts', ganhou: false });
    expect(linhaVisitaHoje(v('VISITADA', '10:00'))).toEqual({ sub: 'visitada · 10:00 · sem pedido', valor: '0 pts', ganhou: false });
    expect(linhaVisitaHoje(v('EM_VISITA', '11:30'))).toEqual({ sub: 'em visita desde 11:30', valor: 'em visita', ganhou: false });
    expect(linhaVisitaHoje(v('A_VISITAR', '14:00'))).toEqual({ sub: 'previsto 14:00', valor: 'a visitar', ganhou: false });
    expect(linhaVisitaHoje(v('A_VISITAR', null))).toEqual({ sub: 'na rota de hoje', valor: 'a visitar', ganhou: false });
  });

  it('resumo do bloco conta o que já foi visitado', () => {
    expect(resumoVisitasHoje([v('PEDIDO', '09:12'), v('EM_VISITA', '11:00'), v('A_VISITAR', null)])).toBe('2 de 3 visitados');
    expect(resumoVisitasHoje([v('A_VISITAR', null)])).toBe('0 de 1 visitado');
  });
});
