import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';

// Pedido de aumento de limite de crédito (docs/150). O histórico vem com a última resposta guardada
// no aparelho (docs/122 §2.3); pedir precisa de internet (o financeiro decide no admin).

export type StatusPedidoLimite = 'PENDENTE' | 'APROVADO' | 'RECUSADO';

export interface PedidoLimiteCredito {
  id: string;
  status: StatusPedidoLimite;
  status_rotulo: string;
  limite_atual: number | null;
  credito_disponivel: number | null;
  vencido: number | null;
  limite_solicitado: number;
  justificativa: string;
  limite_aprovado: number | null;
  /** Observação de quem aprovou, ou o motivo da recusa. */
  observacao_decisao: string | null;
  solicitado_por?: { id: string; nome: string } | null;
  decidido_por?: { id: string; nome: string } | null;
  decidido_em: string | null;
  created_at: string | null;
}

export interface PedidosLimiteCliente {
  /** Parâmetro PEDIDO_VENDA_AUMENTO_LIMITE ligado na empresa. */
  habilitado: boolean;
  /** Ligado e o usuário emite pedido de venda. */
  pode_pedir: boolean;
  pedidos: PedidoLimiteCredito[];
}

export async function buscarPedidosLimite(pontoVendaUuid: string): Promise<PedidosLimiteCliente> {
  return consultaComCache(`pedidos-limite:${pontoVendaUuid}`, async () =>
    (await apiClient.get<PedidosLimiteCliente>(`/pontos-venda/${pontoVendaUuid}/pedidos-limite-credito`)).data,
  );
}

export async function pedirAumentoLimite(pontoVendaUuid: string, dados: { limite_solicitado: number; justificativa: string }): Promise<PedidoLimiteCredito> {
  const { data } = await apiClient.post<{ pedido_limite_credito: PedidoLimiteCredito }>(`/pontos-venda/${pontoVendaUuid}/pedidos-limite-credito`, dados);
  return data.pedido_limite_credito;
}
