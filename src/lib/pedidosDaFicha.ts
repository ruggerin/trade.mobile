import { ehErroDeRede } from './db/database';

// Texto da aba Pedidos da ficha do cliente quando a lista do filtro fica vazia (docs/206). Cada
// filtro só olha a lista que mostra: "Emitidos no app" não depende de /pontos-venda/{uuid}/pedidos.
// Sem acesso (403, ex.: "Você não atende este ponto de venda") não é erro passageiro: não pede para
// puxar e tentar de novo.

export type FiltroPedidosFicha = 'todos' | 'app' | 'erp';

/** O que a lista teve: nada, rede, sem acesso (403) ou outro erro do servidor. */
export type FalhaListaPedidos = 'rede' | 'sem_acesso' | 'servidor' | null;

export function falhaDaLista(q: { isError: boolean; error: unknown }): FalhaListaPedidos {
  if (!q.isError) return null;
  if (ehErroDeRede(q.error)) return 'rede';
  const status = (q.error as { response?: { status?: number } } | null)?.response?.status;
  return status === 403 ? 'sem_acesso' : 'servidor';
}

export function textoPedidosVazio(filtro: FiltroPedidosFicha, app: FalhaListaPedidos, erp: FalhaListaPedidos): string {
  const doFiltro = filtro === 'app' ? [app] : filtro === 'erp' ? [erp] : [app, erp];
  if (doFiltro.includes('rede')) return 'Sem conexão para buscar os pedidos.';
  if (doFiltro.includes('servidor')) return 'Não deu para buscar os pedidos agora. Puxe para baixo para tentar de novo.';
  if (filtro !== 'erp' && app === 'sem_acesso') return 'Você não tem acesso aos pedidos deste cliente.';
  if (filtro !== 'app' && erp === 'sem_acesso') return 'Você não tem acesso aos pedidos faturados deste cliente.';
  return 'Nenhum pedido ainda.';
}
