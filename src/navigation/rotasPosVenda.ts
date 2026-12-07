import type { MudancaPedido } from '../lib/api/posVendaPedido';
import type { PedidoVendaParams } from '../screens/PedidoVendaScreen';
import type { PedidoVenda } from '../types/api';

// Telas de depois do envio do app do vendedor (docs/137): registradas no PedidosStack (lista de
// pedidos) e no VendasStack (Início e ficha do cliente), com os mesmos nomes. Outras frentes navegam
// por estes nomes: AcompanhamentoPedido, Orcamento, DuplicarPedido e OQueMudou.
export type RotasPosVendaParamList = {
  AcompanhamentoPedido: { pedidoId: string };
  Orcamento: { pedidoId: string };
  DuplicarPedido: { pedidoId: string };
  OQueMudou: {
    origem: 'duplicar' | 'orcamento';
    pedido: PedidoVenda;
    mudancas: MudancaPedido[];
    anterior: { titulo: string; cliente: string; total: number | null; itens: number; criadoEm: string };
  };
};

/** O que as telas de depois do envio usam para navegar: as próprias rotas e o pedido (rascunho). */
export type NavegacaoPosVenda = RotasPosVendaParamList & { PedidoVenda: PedidoVendaParams | undefined };
