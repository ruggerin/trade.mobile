import type { PlanoPagamento } from '../types/api';
import { pisoDoPreco, planosDisponiveis, produtoNaFilial, resolverPreco } from './condicoesVenda';
import { dataDigitadaParaIso, isoParaDataDigitada, mascararData } from './pedidoVenda';

// Preço por região e produto por filial (docs/120 §4.6/§4.7): mesma regra do servidor.
describe('preço e filial (docs/120)', () => {
  const colunas = (...v: (number | null)[]) => [...v, ...Array(7 - v.length).fill(null)];
  const produto = {
    preco_tabela: 12,
    desconto_maximo_pct: 10,
    precos: [
      { regiao_id: null, colunas: colunas(10, null, null, null, 11), desconto_maximo_pct: 5, preco_minimo: null },
      { regiao_id: 'capital', colunas: colunas(9), desconto_maximo_pct: null, preco_minimo: 8.5 },
    ],
  };

  it('região do cliente, senão a geral, senão o preço do produto', () => {
    expect(resolverPreco(produto, 'capital', 5)).toEqual({ precoTabela: 9, descontoMaximoPct: null, precoMinimo: 8.5, origem: 'REGIAO' });
    expect(resolverPreco(produto, 'interior', 5).precoTabela).toBe(11);
    // Coluna vazia cai na 1.
    expect(resolverPreco(produto, null, 3).precoTabela).toBe(10);
    expect(resolverPreco({ preco_tabela: 12, desconto_maximo_pct: 10 }, 'capital', 5)).toEqual({ precoTabela: 12, descontoMaximoPct: 10, precoMinimo: null, origem: 'PRODUTO' });
  });

  it('piso é o maior entre o mínimo do ERP e o desconto máximo', () => {
    expect(pisoDoPreco({ precoTabela: 10, descontoMaximoPct: 10, precoMinimo: 9.5, origem: 'GERAL' })).toBe(9.5);
    expect(pisoDoPreco({ precoTabela: 10, descontoMaximoPct: 2, precoMinimo: 9.5, origem: 'GERAL' })).toBeCloseTo(9.8);
  });

  it('linha da filial do pedido, senão a sem filial; múltiplo cai no do produto', () => {
    const p = {
      multiplo_venda: 6,
      aceita_fracao: false,
      estoque_disponivel: 340,
      por_filial: [
        { filial_id: null, estoque_disponivel: 340, estoque_atualizado_em: null, multiplo_venda: null, aceita_fracao: null, venda_bloqueada: false },
        { filial_id: 'f6', estoque_disponivel: 12, estoque_atualizado_em: '2026-11-26T10:00:00Z', multiplo_venda: 12, aceita_fracao: null, venda_bloqueada: true },
      ],
    };
    expect(produtoNaFilial(p, 'f6')).toEqual({ estoque: 12, estoqueEm: '2026-11-26T10:00:00Z', multiplo: 12, aceitaFracao: false, bloqueado: true });
    expect(produtoNaFilial(p, 'f1')).toMatchObject({ estoque: 340, multiplo: 6, bloqueado: false });
  });

  it('planos do cliente e da filial', () => {
    const plano = (id: string, filiais: string[] = []): PlanoPagamento => ({ id, codigo_externo: id, descricao: id, valor_minimo: null, prazo_medio_dias: null, filiais });
    const planos = [plano('avista'), plano('30', ['f1']), plano('45', ['f6'])];
    expect(planosDisponiveis(planos, 'f1', []).map((p) => p.id)).toEqual(['avista', '30']);
    expect(planosDisponiveis(planos, 'f1', ['45', 'avista']).map((p) => p.id)).toEqual(['avista']);
    expect(planosDisponiveis(planos, null, undefined)).toHaveLength(3);
  });
});

describe('previsão de entrega (docs/121)', () => {
  const hoje = new Date(2026, 10, 26);

  it('dd/mm/aaaa vira ISO; data inválida ou passada não vale', () => {
    expect(dataDigitadaParaIso('28/11/2026', hoje)).toBe('2026-11-28');
    expect(dataDigitadaParaIso('26/11/2026', hoje)).toBe('2026-11-26');
    expect(dataDigitadaParaIso('25/11/2026', hoje)).toBeNull();
    expect(dataDigitadaParaIso('31/02/2027', hoje)).toBeNull();
    expect(dataDigitadaParaIso('2811', hoje)).toBeNull();
    expect(isoParaDataDigitada('2026-11-28')).toBe('28/11/2026');
    expect(mascararData('28112026')).toBe('28/11/2026');
    expect(mascararData('281')).toBe('28/1');
  });
});
