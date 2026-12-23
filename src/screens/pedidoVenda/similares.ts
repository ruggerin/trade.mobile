import type { UltimaCompra } from '../../lib/api/pedidosVenda';
import type { Similar } from '../../lib/api/similares';
import type { AcompanhamentoErpPedido, ProdutoCatalogo } from '../../types/api';
import { paraCampo } from '../../lib/pedidoVenda';
import { juntarLinhas, novaLinha, unidadesDaLinha, type CondicoesDoItem, type LinhaItem } from './linhas';

// Troca por similar (docs/193 §4). Regras de tela, sem rede: quem decide o que é similar é o servidor.

/** "Ver similar" aparece no produto sem estoque, com o parâmetro ligado e o estoque visível ao vendedor. */
export function podeVerSimilar(args: { ligado: boolean; mostrarEstoque: boolean; estoque: number | null | undefined }): boolean {
  return args.ligado && args.mostrarEstoque && args.estoque !== null && args.estoque !== undefined && args.estoque <= 0;
}

/**
 * Troca a linha do produto sem estoque pelo similar, mantendo a quantidade em unidades (na embalagem
 * do similar em que ela fecha; senão em unidade). Produto que não estava no pedido: o similar entra
 * como um item novo. Similar que já estava no pedido soma as unidades. null = o similar não pode
 * entrar (sem preço ou bloqueado na filial deste pedido).
 */
export function trocarPorSimilar(linhas: LinhaItem[], produtoIdAntigo: string, similar: ProdutoCatalogo, c: CondicoesDoItem): LinhaItem[] | null {
  const nova = novaLinha(similar, c);
  if (!nova) return null;
  const k = linhas.findIndex((l) => l.produtoId === produtoIdAntigo);
  if (k < 0) return juntarLinhas(linhas, [nova]);

  const unidades = unidadesDaLinha(linhas[k]);
  const trocada: LinhaItem = { ...nova, ...emEmbalagemInteira(Number.isFinite(unidades) ? unidades : 0, nova) };
  const resto = linhas.filter((_, i) => i !== k);
  const jaTinha = resto.some((l) => l.produtoId === trocada.produtoId);
  if (jaTinha) return juntarLinhas(resto, [trocada]);
  return [...linhas.slice(0, k), trocada, ...linhas.slice(k + 1)];
}

/**
 * As unidades na embalagem do similar em que fecham em número inteiro: a padrão primeiro, depois as
 * maiores. Não fecha em nenhuma: em unidade (fator 1), com a embalagem de unidade se houver.
 */
function emEmbalagemInteira(unidades: number, l: LinhaItem): Pick<LinhaItem, 'embalagem' | 'fator' | 'quantidade'> {
  const opcoes = [
    { embalagem: l.embalagem, fator: l.fator > 0 ? l.fator : 1 },
    ...[...l.embalagens].sort((a, b) => b.fator - a.fator).map((e) => ({ embalagem: e.codigo_barras as string | null, fator: e.fator > 0 ? e.fator : 1 })),
  ];
  for (const o of opcoes) {
    const q = unidades / o.fator;
    if (Math.abs(q - Math.round(q)) < 1e-6) return { embalagem: o.embalagem, fator: o.fator, quantidade: paraCampo(Math.round(q)) };
  }
  const unidade = l.embalagens.find((e) => e.fator === 1);
  return { embalagem: unidade?.codigo_barras ?? null, fator: 1, quantidade: paraCampo(Math.round(unidades * 1000) / 1000) };
}

export interface ItemCortado {
  // Id da linha do acompanhamento (chave da escolha).
  id: string;
  produtoId: string;
  descricao: string;
  // Unidades que ficaram fora (o que o similar vai cobrir).
  quantidade: number;
}

/** Itens do acompanhamento que ficaram fora (no todo ou em parte) e têm produto no catálogo. */
export function itensCortados(acomp: AcompanhamentoErpPedido | null | undefined): ItemCortado[] {
  if (!acomp) return [];
  const itens: ItemCortado[] = [];
  for (const i of acomp.itens) {
    if (i.situacao !== 'CORTADO' && i.situacao !== 'CORTE_PARCIAL') continue;
    if (!i.produto_id) continue;
    const fora = i.quantidade_cortada ?? Math.max(0, i.quantidade_pedida - (i.quantidade_atendida ?? 0));
    if (!(fora > 0)) continue;
    itens.push({ id: i.id, produtoId: i.produto_id, descricao: i.descricao ?? 'Produto', quantidade: fora });
  }
  return itens;
}

/**
 * Itens do pedido novo: cada item cortado com similar escolhido vira o similar na mesma quantidade
 * (unidades). Sem escolha, fica de fora. Dois cortes trocados pelo mesmo similar somam.
 */
export function pedidoComSimilares(cortados: ItemCortado[], escolhas: Record<string, Similar | undefined>): UltimaCompra['itens'] {
  const porProduto = new Map<string, UltimaCompra['itens'][number]>();
  for (const c of cortados) {
    const s = escolhas[c.id];
    if (!s) continue;
    const atual = porProduto.get(s.produto.id);
    if (atual) {
      atual.quantidade = Math.round((atual.quantidade + c.quantidade) * 1000) / 1000;
      continue;
    }
    porProduto.set(s.produto.id, {
      produto: {
        id: s.produto.id,
        descricao: s.produto.descricao,
        codigo_barras: s.produto.codigo_barras,
        codigo_externo: s.produto.codigo_externo ?? null,
        preco_tabela: s.preco_tabela,
        desconto_maximo_pct: s.produto.desconto_maximo_pct ?? null,
      },
      quantidade: c.quantidade,
    });
  }
  return [...porProduto.values()];
}
