import type { PedidoVenda, StatusPedidoVenda } from '../../types/api';
import { apiClient } from './client';
import type { PedidoVendaDetailResponse, PedidosVendaListResponse } from './pedidosVenda';

// Depois do envio (docs/136, docs/137): duplicar pedido, transformar orçamento em pedido e a lista por
// abas do app do vendedor. Tudo online: o duplicar recalcula preço e regra pela tabela de hoje no
// servidor, que é quem conhece o cliente destino.

export type TipoMudanca =
  | 'removido_fora_catalogo'
  | 'removido_sem_preco'
  | 'removido_bloqueado'
  | 'preco_subiu'
  | 'preco_caiu'
  | 'quantidade_ajustada_multiplo'
  | 'embalagem_removida'
  | 'sem_estoque'
  | 'pede_autorizacao';

export interface MudancaPedido {
  produto: { id: string; descricao: string } | null;
  tipo: TipoMudanca | string;
  de: number | string | null;
  para: number | string | null;
  mensagem: string;
}

export interface RespostaComMudancas extends PedidoVendaDetailResponse {
  mudancas: MudancaPedido[];
}

export async function duplicarPedidoVenda(
  uuid: string,
  corpo: { ponto_venda_uuid?: string; visita_uuid?: string; uuid_aparelho: string },
): Promise<RespostaComMudancas> {
  const { data } = await apiClient.post<RespostaComMudancas>(`/pedidos-venda/${uuid}/duplicar`, corpo, { timeout: 20_000 });
  return { ...data, mudancas: data.mudancas ?? [] };
}

export async function transformarEmPedido(uuid: string, corpo: { visita_uuid?: string } = {}): Promise<RespostaComMudancas> {
  const { data } = await apiClient.post<RespostaComMudancas>(`/pedidos-venda/${uuid}/transformar-em-pedido`, corpo, { timeout: 20_000 });
  return { ...data, mudancas: data.mudancas ?? [] };
}

/** Filtros por aba da lista do vendedor; o resto da separação (entregue, faturado) é no app. */
export async function listarPedidosDoVendedor(filtros: {
  orcamento?: 0 | 1;
  status?: StatusPedidoVenda[];
  per_page?: number;
}): Promise<{ pedidos: PedidoVenda[]; orcamentoHabilitado: boolean }> {
  const { data } = await apiClient.get<PedidosVendaListResponse & { orcamento?: { habilitado: boolean } }>('/pedidos-venda', {
    params: { per_page: 100, ...filtros },
  });
  return { pedidos: data.pedidos_venda, orcamentoHabilitado: data.orcamento?.habilitado ?? false };
}
