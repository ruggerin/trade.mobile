import type { ProdutoCatalogo } from '../../types/api';
import { buscarProdutosVendaCache, produtosVendaAtualizadoEm, salvarProdutosVendaCache } from '../db/produtosVendaCache';
import { redeComPrazo } from '../redeComPrazo';
import { buscarCampanhasVenda } from './campanhasVenda';
import { buscarCondicoesPagamento } from './condicoesPagamento';
import { buscarCampanhasVendaLigadas } from './parametros';
import { apiClient } from './client';

// Busca no catálogo pra escolher o que vincular ao sortimento ("+ adicionar produto loja") —
// ação online, sem cache local (o promotor já precisa de rede pra vincular/cadastrar mesmo).
// Ver docs/14-SORTIMENTO-PONTO-VENDA.md §8/§9.
export interface FiltrosProdutosCatalogo {
  busca?: string;
  departamentoUuid?: string | null;
  secaoUuid?: string | null;
  marcaUuid?: string | null;
  // Busca do pedido de venda (docs/120): traz embalagens e estoque junto.
  paraPedido?: boolean;
}

export interface PaginaProdutosCatalogo {
  produtos: ProdutoCatalogo[];
  paginaAtual: number;
  ultimaPagina: number;
}

// `busca` bate em nome, código de barras ou código externo (docs/27-BUSCA-MULTIPLA-DE-PRODUTOS.md).
// Paginado no servidor — o modal pede a próxima página ao rolar até o fim.
export async function listarProdutosCatalogo(
  filtros: FiltrosProdutosCatalogo = {},
  pagina = 1,
): Promise<PaginaProdutosCatalogo> {
  const { data } = await apiClient.get<{
    produtos: ProdutoCatalogo[];
    meta: { current_page: number; last_page: number };
  }>('/produtos-auditoria', {
    params: {
      ativo: 1,
      busca: filtros.busca || undefined,
      departamento_uuid: filtros.departamentoUuid || undefined,
      secao_uuid: filtros.secaoUuid || undefined,
      marca_uuid: filtros.marcaUuid || undefined,
      para_pedido: filtros.paraPedido ? 1 : undefined,
      page: pagina,
    },
  });
  return { produtos: data.produtos, paginaAtual: data.meta.current_page, ultimaPagina: data.meta.last_page };
}

export interface CriarProdutoProprioPayload {
  descricao: string;
  codigo_barras?: string;
  propriedade: 'PROPRIA' | 'CONCORRENTE';
}

// Self-service (mobile): o promotor cadastra um produto que ainda não existe no catálogo,
// durante a visita ("ou ele mesmo cadastrar") — nasce ativo (modo AUTONOMO) ou pendente/inativo
// até um gestor decidir (modo REQUER_APROVACAO, default). Ver
// docs/14-SORTIMENTO-PONTO-VENDA.md §9.
export async function criarProdutoProprio(payload: CriarProdutoProprioPayload): Promise<ProdutoCatalogo> {
  const { data } = await apiClient.post<{ produto: ProdutoCatalogo }>('/produtos-auditoria/proprio', payload);
  return data.produto;
}

// ——— Catálogo de venda sem internet (docs/120) ———

const POR_PAGINA_VENDA = 1000;
// Recarrega o cache inteiro no máximo a cada 6 h (preço muda pouco no dia; o servidor revalida
// o preço no envio de qualquer jeito).
const VALIDADE_CACHE_VENDA_MS = 6 * 60 * 60 * 1000;

/** Baixa o catálogo inteiro com preço e guarda no aparelho. */
export async function baixarCatalogoVenda(): Promise<number> {
  const produtos: ProdutoCatalogo[] = [];
  let pagina = 1;
  let ultima = 1;
  do {
    const { data } = await apiClient.get<{ produtos: ProdutoCatalogo[]; meta: { last_page: number } }>('/produtos-auditoria', {
      params: { ativo: 1, por_pagina: POR_PAGINA_VENDA, page: pagina, para_pedido: 1 },
    });
    produtos.push(...data.produtos.filter((p) => p.preco_tabela !== null && p.preco_tabela !== undefined));
    ultima = data.meta.last_page;
    pagina++;
  } while (pagina <= ultima);
  await salvarProdutosVendaCache(produtos);
  return produtos.length;
}

/** Na abertura do app (vendedor): baixa de novo se o cache não existe ou ficou velho. Nunca lança. */
export async function atualizarCatalogoVendaSeNecessario(): Promise<void> {
  try {
    const em = await produtosVendaAtualizadoEm();
    if (em && Date.now() - new Date(em).getTime() < VALIDADE_CACHE_VENDA_MS) return;
    await baixarCatalogoVenda();
    // Os planos e cobranças mudam junto com o catálogo; mesma validade.
    await buscarCondicoesPagamento();
    // Campanhas de venda (docs/160): guardadas junto do catálogo para o pedido calcular sem internet.
    if (await buscarCampanhasVendaLigadas()) await buscarCampanhasVenda();
  } catch {
    // Sem rede: fica o que já havia; a busca cai no cache.
  }
}

/**
 * Busca do pedido: rede quando há, catálogo do aparelho quando não há (ou a rede demora). Sem
 * paginação no modo cache — mostra os primeiros 50 que batem.
 */
export type BuscaParaPedido = PaginaProdutosCatalogo & { doCache: boolean; atualizadoEm?: string };

export async function buscarProdutosParaPedido(busca: string, pagina = 1): Promise<BuscaParaPedido> {
  return redeComPrazo<BuscaParaPedido>({
    rede: async () => ({ ...(await listarProdutosCatalogo({ busca, paraPedido: true }, pagina)), doCache: false }),
    // Nunca baixou: null faz valer o erro da rede ("sem conexão") em vez de uma lista vazia.
    lerCache: async () => {
      const atualizadoEm = await produtosVendaAtualizadoEm();
      if (!atualizadoEm) return null;
      return { produtos: await buscarProdutosVendaCache(busca), paginaAtual: 1, ultimaPagina: 1, doCache: true, atualizadoEm };
    },
  });
}
