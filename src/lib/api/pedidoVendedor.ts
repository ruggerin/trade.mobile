import type { RespostaAlertas } from '../alertasPedido';
import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';

// Chamadas das telas do vendedor no pedido (docs/140): mix do cliente, histórico de compra de um
// produto e os alertas do pedido salvo.

export interface MixCliente {
  dias: number;
  produtos: { produto_id: string; ultima_data: string; ultima_quantidade: number; compras: number }[];
}

/** Produtos que o cliente comprou na janela PEDIDO_VENDA_MIX_DIAS. Guarda a última resposta (docs/122). */
export async function buscarMixCliente(pontoVendaUuid: string): Promise<MixCliente> {
  return consultaComCache(`compras-produtos:${pontoVendaUuid}`, async () => (await apiClient.get<MixCliente>(`/pontos-venda/${pontoVendaUuid}/compras-produtos`)).data);
}

export interface CompraDoProduto {
  data: string;
  origem: 'ERP' | 'HORUS';
  numero_pedido: string | null;
  // Em unidade.
  quantidade: number;
  // Por unidade; null quando o ERP não mandou o preço.
  preco_unitario: number | null;
}

export interface HistoricoCompraProduto {
  produto: { id: string; descricao: string };
  compras: CompraDoProduto[];
}

/** Últimas compras do produto por este cliente. Sem internet, a última resposta guardada. */
export async function buscarHistoricoCompraProduto(pontoVendaUuid: string, produtoUuid: string): Promise<HistoricoCompraProduto> {
  return consultaComCache(
    `compras-produto:${pontoVendaUuid}:${produtoUuid}`,
    async () => (await apiClient.get<HistoricoCompraProduto>(`/pontos-venda/${pontoVendaUuid}/produtos/${produtoUuid}/compras`)).data,
  );
}

/** Conferência do servidor do pedido salvo (docs/136 §2.4). Sem cache: só vale com internet. */
export async function buscarAlertasPedido(pedidoUuid: string): Promise<RespostaAlertas> {
  const { data } = await apiClient.get<RespostaAlertas>(`/pedidos-venda/${pedidoUuid}/alertas`);
  return data;
}
