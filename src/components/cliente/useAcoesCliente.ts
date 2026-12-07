import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { buscarPedidoPorFoto, buscarPedidoSemVisitaPermitido } from '../../lib/api/parametros';
import type { UltimaCompra } from '../../lib/api/pedidosVenda';
import { useAuth } from '../../lib/auth/AuthContext';
import { destinoIniciarPedido, rotaExiste, ROTA_SUGESTAO_PEDIDO } from '../../lib/navegacaoVendedor';
import { podeTirarPedido } from '../../lib/pedidoVenda';
import type { VendasStackParamList } from '../../navigation/VendasStack';
import type { OrdemServico, PontoVenda } from '../../types/api';

// Ações do cliente que a folha rápida da carteira e o rodapé da ficha compartilham (docs/138):
// "Iniciar pedido" (abre a visita sozinho se a empresa exige), "Pedido por foto" (só com
// PEDIDO_VENDA_POR_FOTO), "Registrar não venda", "Abrir ficha" e "Ver sugestão de pedido".
// Os parâmetros vêm do cache sem internet, como no resto do app.
export function useAcoesCliente(cliente: PontoVenda | null, ordemServico?: OrdemServico | null) {
  const navigation = useNavigation<NavigationProp<VendasStackParamList>>();
  const { usuario } = useAuth();
  const semVisitaQuery = useQuery({ queryKey: ['pedido-sem-visita-permitido', usuario?.id], queryFn: () => buscarPedidoSemVisitaPermitido(usuario) });
  const porFotoQuery = useQuery({ queryKey: ['pedido-venda-por-foto'], queryFn: buscarPedidoPorFoto });
  const podeSemVisita = semVisitaQuery.data ?? false;
  const destino = destinoIniciarPedido(semVisitaQuery.data);
  const emitePedido = podeTirarPedido(usuario);

  function iniciarPedido(extra?: { abrirPorFoto?: boolean; repetirItens?: UltimaCompra['itens'] }) {
    if (!cliente) return;
    if (destino === 'PedidoVenda') {
      navigation.navigate('PedidoVenda', { pontoVenda: { id: cliente.id, fantasia: cliente.fantasia }, ...extra });
    } else {
      navigation.navigate('PontoVendaCheckin', { pontoVenda: cliente, ordemServico: ordemServico ?? undefined });
    }
  }

  const sugestaoDisponivel = rotaExiste(navigation as never, ROTA_SUGESTAO_PEDIDO);

  return {
    podeSemVisita,
    // Texto de apoio do botão quando ele vai abrir a visita.
    dicaIniciar: emitePedido && destino === 'PontoVendaCheckin' && semVisitaQuery.isSuccess ? 'Sua empresa pede a visita para emitir o pedido: o check-in abre primeiro.' : null,
    emitePedido,
    iniciarPedido: () => iniciarPedido(),
    incluirNoPedido: (itens: UltimaCompra['itens']) => iniciarPedido({ repetirItens: itens }),
    pedidoPorFoto: emitePedido && (porFotoQuery.data ?? false) ? () => iniciarPedido({ abrirPorFoto: true }) : null,
    registrarNaoVenda: () => cliente && navigation.navigate('NaoVenda', { cliente: { id: cliente.id, fantasia: cliente.fantasia } }),
    abrirFicha: () => cliente && navigation.navigate('Cliente', { cliente, ordemServico: ordemServico ?? undefined }),
    abrirVisita: () => cliente && navigation.navigate('PontoVendaCheckin', { pontoVenda: cliente, ordemServico: ordemServico ?? undefined }),
    // Tela de outra frente (Sugestão, protótipo #434): só aparece quando a rota está registrada.
    verSugestao: sugestaoDisponivel && cliente ? () => (navigation.navigate as (rota: string, params: object) => void)(ROTA_SUGESTAO_PEDIDO, { pontoVendaUuid: cliente.id }) : null,
  };
}
