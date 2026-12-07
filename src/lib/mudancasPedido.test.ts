// docs/137 §4 — "O que mudou" agrupa as mudanças do duplicar/transformar (docs/136 §1.3).
import type { MudancaPedido } from './api/posVendaPedido';
import { motivoDaSaida, resumirMudancas, variacao } from './mudancasPedido';

const m = (tipo: string, id: string, de: number | null = null, para: number | null = null): MudancaPedido => ({
  produto: { id, descricao: `Produto ${id}` },
  tipo,
  de,
  para,
  mensagem: `mensagem ${tipo}`,
});

describe('resumirMudancas', () => {
  it('separa saídas, subidas, quedas e ajustes e conta os itens sem mudança uma vez por produto', () => {
    const r = resumirMudancas(
      [
        m('removido_bloqueado', 'a', 2),
        m('removido_sem_preco', 'b', 1),
        m('preco_subiu', 'c', 146.9, 149.4),
        m('preco_caiu', 'd', 86.5, 79.9),
        m('quantidade_ajustada_multiplo', 'c', 5, 6),
        m('sem_estoque', 'e', 4, 1),
      ],
      6,
    );
    expect(r.sairam.map((x) => x.produto?.id)).toEqual(['a', 'b']);
    expect(r.subiu).toHaveLength(1);
    expect(r.caiu).toHaveLength(1);
    expect(r.ajustes.map((x) => x.tipo)).toEqual(['quantidade_ajustada_multiplo', 'sem_estoque']);
    // c, d e e mudaram: 6 − 3.
    expect(r.semMudanca).toBe(3);
  });

  it('nada mudou', () => {
    expect(resumirMudancas([], 4)).toEqual({ sairam: [], subiu: [], caiu: [], ajustes: [], semMudanca: 4 });
  });

  it('motivo da saída e variação em pt-BR', () => {
    expect(motivoDaSaida(m('removido_fora_catalogo', 'x'))).toBe('Saiu do catálogo de venda');
    expect(motivoDaSaida(m('removido_outro', 'x'))).toBe('mensagem removido_outro');
    expect(variacao(146.9, 149.4)).toBe('+1,7%');
    expect(variacao(86.5, 79.9)).toBe('−7,6%');
    expect(variacao(0, 10)).toBe('');
  });
});
