// Rotas do app do vendedor combinadas entre as frentes do protótipo #434 (docs/138 §3). Telas de
// outra frente podem ainda não estar registradas neste navegador: quem chama confere antes e cai
// numa alternativa que já existe.
export const ROTA_SUGESTAO_PEDIDO = 'SugestaoPedido'; // params { pontoVendaUuid }
export const ROTA_ACOMPANHAMENTO_PEDIDO = 'AcompanhamentoPedido'; // params { pedidoUuid }
export const ROTA_PEDIDO_MUDOU = 'PedidoMudou'; // params { pedidoUuid, mudancas }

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
