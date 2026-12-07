import { embalagemInicial } from '../../../lib/condicoesVenda';
import { numeroDigitado } from '../../../lib/pedidoVenda';
import type { EmbalagemProduto, ProdutoCatalogo } from '../../../types/api';
import { unidadesDaLinha, type LinhaItem } from '../linhas';

// Regras de exibição da aba Produtos e do Fechar do vendedor (docs/140). Nada aqui decide venda:
// preço, estoque e bloqueio vêm do catálogo (lib/condicoesVenda) e o servidor confere no envio.

/** O catálogo manda a foto do cadastro (ProdutoAuditoriaResource.imagem_url). */
export type ProdutoComFoto = ProdutoCatalogo & { imagem_url?: string | null };

export const fotoDoProduto = (p: ProdutoCatalogo): string | null => (p as ProdutoComFoto).imagem_url || null;

const numero = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/** "Caixa com 12 unidades" — a descrição da embalagem quando o ERP manda, senão unidade + fator. */
export function embalagemPorExtenso(e: Pick<EmbalagemProduto, 'descricao' | 'unidade' | 'fator'> | null | undefined): string {
  if (!e) return 'Unidade';
  if (e.descricao?.trim()) return e.descricao.trim();
  const un = (e.unidade ?? 'UN').toUpperCase();
  if (!(e.fator > 1)) return un === 'UN' ? 'Unidade' : un;
  return `${un} com ${numero(e.fator)} unidades`;
}

/** "CX 12" — o rótulo curto do botão de trocar embalagem. */
export function embalagemCurta(e: Pick<EmbalagemProduto, 'unidade' | 'fator'> | null | undefined): string {
  if (!e) return 'UN';
  return `${e.unidade ?? 'UN'}${e.fator > 1 ? ` ${numero(e.fator)}` : ''}`;
}

/** A embalagem que a linha usa, ou a que o vendedor escolheu antes de incluir, ou a padrão. */
export function embalagemDoCard(p: ProdutoCatalogo, linha: LinhaItem | undefined, escolhida: string | undefined): EmbalagemProduto | null {
  const lista = linha?.embalagens.length ? linha.embalagens : (p.embalagens ?? []);
  const codigo = linha ? linha.embalagem : escolhida;
  return lista.find((e) => e.codigo_barras === codigo) ?? embalagemInicial(lista);
}

export type FaixaEstoque = 'ok' | 'baixo' | 'sem';

// "Baixo" abaixo de 30 unidades: o mesmo corte que a lista de produtos do pedido já usava (docs/121).
export const ESTOQUE_BAIXO_UNIDADES = 30;

/** Faixa do estoque em unidades; null quando não há dado (sem legenda, nunca um número inventado). */
export function faixaEstoque(estoque: number | null | undefined): FaixaEstoque | null {
  if (estoque === null || estoque === undefined) return null;
  if (estoque <= 0) return 'sem';
  return estoque < ESTOQUE_BAIXO_UNIDADES ? 'baixo' : 'ok';
}

/** "312 un" / "Baixo · 8 un" / "Sem estoque"; com embalagem, conta também em embalagens inteiras. */
export function textoEstoque(estoque: number, fator: number): string {
  const faixa = faixaEstoque(estoque);
  if (faixa === 'sem') return 'Sem estoque';
  const emb = fator > 1 ? ` (${numero(Math.floor(estoque / fator))} emb.)` : '';
  return `${faixa === 'baixo' ? 'Baixo · ' : ''}${numero(estoque)} un${emb}`;
}

export type FiltroProdutos = 'todos' | 'mix' | 'estoque';

export function filtrarProdutos(
  produtos: ProdutoCatalogo[],
  filtro: FiltroProdutos,
  mix: Set<string>,
  estoqueDe: (p: ProdutoCatalogo) => number | null,
): ProdutoCatalogo[] {
  if (filtro === 'mix') return produtos.filter((p) => mix.has(p.id));
  if (filtro === 'estoque') return produtos.filter((p) => (estoqueDe(p) ?? 0) > 0);
  return produtos;
}

/** Subtotal da linha no que foi digitado (unidades × preço por unidade). */
export function subtotalDaLinha(l: LinhaItem): number {
  const q = unidadesDaLinha(l);
  const p = numeroDigitado(l.preco);
  return q > 0 && p > 0 ? Math.round(q * p * 100) / 100 : 0;
}

/** Valor de tabela × total digitado: o desconto do pedido para o resumo do Fechar. */
export function resumoDeValores(linhas: LinhaItem[]): { tabela: number; total: number; desconto: number; descontoPct: number } {
  let tabela = 0;
  let total = 0;
  for (const l of linhas) {
    const q = unidadesDaLinha(l);
    const p = numeroDigitado(l.preco);
    if (!(q > 0) || !(p > 0)) continue;
    tabela += q * l.precoTabela;
    total += q * p;
  }
  tabela = Math.round(tabela * 100) / 100;
  total = Math.round(total * 100) / 100;
  const desconto = Math.round((tabela - total) * 100) / 100;
  return { tabela, total, desconto, descontoPct: tabela > 0 ? Math.round((desconto / tabela) * 10000) / 100 : 0 };
}
