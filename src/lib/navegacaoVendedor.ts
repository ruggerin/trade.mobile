import type { UltimaCompra } from './api/pedidosVenda';

// Rotas do app do vendedor combinadas entre as frentes do protótipo #434 (docs/138 §3). A Sugestão
// de pedido só fica registrada no VendasStack e no PedidosStack do modo vendas: quem chama confere
// antes. Acompanhamento, Orçamento, Duplicar e "O que mudou" estão em navigation/rotasPosVenda.ts.
export const ROTA_SUGESTAO_PEDIDO = 'SugestaoPedido'; // params { pontoVendaUuid, pedidoUuid?, fantasia? }

interface NavegadorComEstado {
  getState: () => { routeNames?: readonly string[] } | undefined;
}

export function rotaExiste(navigation: NavegadorComEstado, nome: string): boolean {
  return navigation.getState()?.routeNames?.includes(nome) ?? false;
}

export type DestinoIniciarPedido = 'PedidoVenda' | 'PontoVendaCheckin';

// "Iniciar pedido" (decisão 2 do protótipo): onde a empresa (ou o perfil) exige visita para emitir
// pedido — PEDIDO_VENDA_SEM_VISITA_PERMITIDO desligado e sem pedidos_venda.sem_visita — abre a
// visita (check-in); o "Emitir pedido" segue dentro dela, como sempre. Sem a resposta do parâmetro
// ainda, vale o mais seguro: a visita.
export function destinoIniciarPedido(podeSemVisita: boolean | undefined): DestinoIniciarPedido {
  return podeSemVisita ? 'PedidoVenda' : 'PontoVendaCheckin';
}

// Itens com que o pedido novo nasce ("Repetir este pedido" da ficha e o rascunho do assistente de IA,
// docs/171). Onde a empresa exige a visita, eles atravessam o check-in e a visita nos parâmetros da
// rota e entram no pedido que o vendedor abre dentro da visita; sem isso o pedido abria vazio.
export interface PedidoInicialRota {
  repetirItens: UltimaCompra['itens'];
  doAssistente?: boolean;
}

/** Só leva adiante o que tem item: lista vazia é o mesmo que nada. */
export function pedidoInicialDe(extra?: Partial<PedidoInicialRota> | null): PedidoInicialRota | undefined {
  if (!extra?.repetirItens?.length) return undefined;
  return { repetirItens: extra.repetirItens, ...(extra.doAssistente ? { doAssistente: true } : {}) };
}

/**
 * Parâmetros do pedido aberto dentro da visita. Pedido da visita já começado (rascunho ou enviado)
 * abre ele mesmo, e os itens trazidos não entram: só o pedido novo nasce com eles.
 */
export function paramsPedidoDaVisita(args: {
  pedidoUuid: string | null;
  estado: string;
  pontoVenda: { id: string; fantasia: string };
  visitaServidorId: string | null;
  visitaLocalId: string;
  abrirAba?: 'trade' | null;
  pedidoInicial?: PedidoInicialRota | null;
  // "Montar pedido sugerido" do resumo da visita (docs/198 §1): o pedido abre já na Sugestão de pedido.
  abrirSugestao?: boolean;
}) {
  const existente = !!args.pedidoUuid && (args.estado === 'RASCUNHO' || args.estado === 'ENVIADO');
  const inicial = !existente && args.estado === 'NENHUM' ? pedidoInicialDe(args.pedidoInicial) : undefined;
  return {
    ...(existente ? { pedidoId: args.pedidoUuid as string } : {}),
    pontoVenda: args.pontoVenda,
    visitaServidorId: args.visitaServidorId,
    visitaLocalId: args.visitaLocalId,
    ...(args.abrirAba ? { abrirAba: args.abrirAba } : {}),
    ...(args.abrirSugestao ? { abrirSugestao: true } : {}),
    ...(inicial ?? {}),
  };
}

/** Linha do cartão do pedido na visita: os itens trazidos entram no pedido novo. null = nada a dizer. */
export function avisoPedidoInicial(pedidoInicial: PedidoInicialRota | null | undefined, estado: string): string | null {
  const inicial = pedidoInicialDe(pedidoInicial);
  if (!inicial || estado !== 'NENHUM') return null;
  const n = inicial.repetirItens.length;
  if (n === 1) return `O item ${inicial.doAssistente ? 'sugerido pelo assistente' : 'do último pedido'} entra no pedido.`;
  return `Os ${n} itens ${inicial.doAssistente ? 'sugeridos pelo assistente' : 'do último pedido'} entram no pedido.`;
}
