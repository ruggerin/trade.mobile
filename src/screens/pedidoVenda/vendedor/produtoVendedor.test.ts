import type { ProdutoCatalogo } from '../../../types/api';
import { novaLinha, type LinhaItem } from '../linhas';
import {
  embalagemCurta,
  embalagemDoCard,
  embalagemPorExtenso,
  faixaEstoque,
  filtrarProdutos,
  fotoDoProduto,
  resumoDeValores,
  subtotalDaLinha,
  textoEstoque,
} from './produtoVendedor';

const condicoes = { regiaoId: null, coluna: null, filialId: null, regras: undefined };

function produto(extra: Partial<ProdutoCatalogo> & { imagem_url?: string | null } = {}): ProdutoCatalogo {
  return {
    id: 'p1',
    descricao: 'Arroz 5 kg',
    codigo_barras: '789',
    codigo_externo: '20114',
    propriedade: null,
    ativo: true,
    status_aprovacao: null,
    preco_tabela: 24.9,
    embalagens: [
      { codigo_barras: '789', descricao: null, unidade: 'UN', fator: 1, padrao: false },
      { codigo_barras: '1789', descricao: null, unidade: 'FD', fator: 6, padrao: true },
    ],
    ...extra,
  } as ProdutoCatalogo;
}

describe('aba Produtos do vendedor (docs/140)', () => {
  it('embalagem por extenso: a descrição do ERP, senão unidade com fator', () => {
    expect(embalagemPorExtenso({ descricao: 'Fardo com 6 pacotes de 5 kg', unidade: 'FD', fator: 6 })).toBe('Fardo com 6 pacotes de 5 kg');
    expect(embalagemPorExtenso({ descricao: null, unidade: 'cx', fator: 12 })).toBe('CX com 12 unidades');
    expect(embalagemPorExtenso({ descricao: null, unidade: 'UN', fator: 1 })).toBe('Unidade');
    expect(embalagemPorExtenso(null)).toBe('Unidade');
    expect(embalagemCurta({ unidade: 'FD', fator: 6 })).toBe('FD 6');
  });

  it('embalagem do card: a da linha, a escolhida antes de incluir, ou a padrão', () => {
    const p = produto();
    expect(embalagemDoCard(p, undefined, undefined)?.codigo_barras).toBe('1789');
    expect(embalagemDoCard(p, undefined, '789')?.codigo_barras).toBe('789');
    const l = { ...novaLinha(p, condicoes)!, embalagem: '789' } as LinhaItem;
    expect(embalagemDoCard(p, l, '1789')?.codigo_barras).toBe('789');
  });

  it('estoque: sem dado não tem legenda; ok, baixo (< 30 un) e sem', () => {
    expect(faixaEstoque(null)).toBeNull();
    expect(faixaEstoque(undefined)).toBeNull();
    expect(faixaEstoque(0)).toBe('sem');
    expect(faixaEstoque(29)).toBe('baixo');
    expect(faixaEstoque(30)).toBe('ok');
    expect(textoEstoque(48, 6)).toBe('48 un (8 emb.)');
    expect(textoEstoque(8, 1)).toBe('Baixo · 8 un');
    expect(textoEstoque(-2, 6)).toBe('Sem estoque');
  });

  it('foto do cadastro ou null', () => {
    expect(fotoDoProduto(produto({ imagem_url: 'https://x/a.jpg' }))).toBe('https://x/a.jpg');
    expect(fotoDoProduto(produto({ imagem_url: '' }))).toBeNull();
    expect(fotoDoProduto(produto())).toBeNull();
  });

  it('filtros Mix do cliente e Com estoque', () => {
    const a = produto({ id: 'a' });
    const b = produto({ id: 'b' });
    const estoque = new Map([['a', 0], ['b', 5]]);
    expect(filtrarProdutos([a, b], 'todos', new Set(), () => null)).toHaveLength(2);
    expect(filtrarProdutos([a, b], 'mix', new Set(['a']), () => null).map((p) => p.id)).toEqual(['a']);
    expect(filtrarProdutos([a, b], 'estoque', new Set(), (p) => estoque.get(p.id) ?? null).map((p) => p.id)).toEqual(['b']);
  });

  it('subtotal e resumo de tabela × desconto', () => {
    const l = { ...novaLinha(produto(), condicoes)!, quantidade: '2', preco: '24,00' } as LinhaItem;
    // 2 fardos × 6 un × R$ 24,00
    expect(subtotalDaLinha(l)).toBe(288);
    expect(resumoDeValores([l])).toEqual({ tabela: 298.8, total: 288, desconto: 10.8, descontoPct: 3.61 });
    expect(resumoDeValores([{ ...l, quantidade: '0' }])).toEqual({ tabela: 0, total: 0, desconto: 0, descontoPct: 0 });
  });
});
