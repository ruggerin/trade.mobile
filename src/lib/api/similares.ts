import type { ProdutoCatalogo } from '../../types/api';
import { apiClient } from './client';

// Produtos similares (docs/193 §4): GET /produtos/{produto}/similares. Só com internet: a regra
// (mesma seção, marca ou faixa de preço, estoque e tabela do cliente) roda no servidor.

export type MotivoSimilar = 'MESMA_MARCA' | 'FAIXA_PRECO';

export interface Similar {
  produto: ProdutoCatalogo;
  motivo: MotivoSimilar;
  // Preço na tabela do cliente (região e coluna do plano), em unidade.
  preco_tabela: number;
  estoque: number;
}

export interface RespostaSimilares {
  produto: { id: string; descricao: string };
  similares: Similar[];
}

export interface ContextoSimilares {
  pontoVendaId: string;
  planoId?: string | null;
  filialId?: string | null;
}

export async function buscarSimilares(produtoId: string, ctx: ContextoSimilares): Promise<RespostaSimilares> {
  const { data } = await apiClient.get<RespostaSimilares>(`/produtos/${produtoId}/similares`, {
    params: {
      ponto_venda: ctx.pontoVendaId,
      ...(ctx.planoId ? { plano_pagamento: ctx.planoId } : {}),
      ...(ctx.filialId ? { filial: ctx.filialId } : {}),
    },
    timeout: 15_000,
  });
  return data;
}

export const MOTIVO_SIMILAR: Record<MotivoSimilar, string> = {
  MESMA_MARCA: 'Mesma marca',
  FAIXA_PRECO: 'Preço parecido',
};
