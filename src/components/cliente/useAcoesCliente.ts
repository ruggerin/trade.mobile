import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { buscarPedidoPorFoto, buscarPedidoSemVisitaPermitido } from '../../lib/api/parametros';
import type { UltimaCompra } from '../../lib/api/pedidosVenda';
import { buscarSugestaoPedidoLigada } from '../../lib/api/sugestaoPedido';
import { useAuth } from '../../lib/auth/AuthContext';
import { destinoIniciarPedido, pedidoInicialDe, rotaExiste, ROTA_SUGESTAO_PEDIDO } from '../../lib/navegacaoVendedor';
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

  function iniciarPedido(extra?: { abrirPorFoto?: boolean; repetirItens?: UltimaCompra['itens']; soOrcamento?: boolean; doAssistente?: boolean }) {
    if (!cliente) return;
    if (destino === 'PedidoVenda') {
      navigation.navigate('PedidoVenda', { pontoVenda: { id: cliente.id, fantasia: cliente.fantasia }, ...extra });
    } else {
      // Visita obrigatória: os itens (repetir pedido, rascunho do assistente) seguem pelo check-in até
      // o pedido aberto dentro da visita (docs/171 §5). Foto e orçamento continuam como antes.
      const pedidoInicial = pedidoInicialDe(extra);
      navigation.navigate('PontoVendaCheckin', { pontoVenda: cliente, ordemServico: ordemServico ?? undefined, ...(pedidoInicial ? { pedidoInicial } : {}) });
    }
  }

  // Sugestão de pedido (docs/139): só com PEDIDO_VENDA_SUGESTAO ligado (a mesma consulta do pedido) e
  // a rota registrada. Ela devolve os itens ao pedido em edição, então abre por cima de um pedido
  // novo do cliente; onde a empresa exige visita, abre a visita, como o "Iniciar pedido".
  const sugestaoQuery = useQuery({ queryKey: ['pedido-venda-sugestao'], queryFn: buscarSugestaoPedidoLigada, enabled: emitePedido });
  const sugestaoDisponivel = emitePedido && (sugestaoQuery.data ?? false) && rotaExiste(navigation as never, ROTA_SUGESTAO_PEDIDO);

  function verSugestao() {
    if (!cliente) return;
    if (destino !== 'PedidoVenda') return iniciarPedido();
    navigation.navigate('PedidoVenda', { pontoVenda: { id: cliente.id, fantasia: cliente.fantasia } });
    navigation.navigate('SugestaoPedido', { pontoVendaUuid: cliente.id, fantasia: cliente.fantasia });
  }

  const porFoto = emitePedido && (porFotoQuery.data ?? false);
  const pedeVisita = emitePedido && destino === 'PontoVendaCheckin' && semVisitaQuery.isSuccess;
  // Com a visita obrigatória, o "Pedido por foto" também abre o check-in e a câmera não vem junto
  // (os parâmetros não atravessam a visita): o texto diz onde a foto fica, em vez de prometer.
  const dicaPorFoto = porFoto && pedeVisita ? 'Depois do check-in, toque em "Emitir pedido" e escolha "Pedido por foto".' : null;

  return {
    podeSemVisita,
    // Texto do botão que leva itens ("Emitir pedido com N itens" do assistente) quando abre a visita.
    dicaIncluir: pedeVisita ? 'Sua empresa pede a visita para emitir o pedido: o check-in abre primeiro e os itens seguem para o pedido da visita.' : null,
    // Texto de apoio do botão quando ele vai abrir a visita.
    dicaIniciar: pedeVisita ? `Sua empresa pede a visita para emitir o pedido: o check-in abre primeiro.${dicaPorFoto ? ` ${dicaPorFoto}` : ''}` : null,
    dicaPorFoto,
    emitePedido,
    iniciarPedido: () => iniciarPedido(),
    // Cliente novo aguardando aprovação (docs/147): o pedido abre só com "Salvar como orçamento".
    iniciarOrcamento: () => iniciarPedido({ soOrcamento: true }),
    incluirNoPedido: (itens: UltimaCompra['itens']) => iniciarPedido({ repetirItens: itens }),
    // Rascunho do assistente de IA (docs/171): o pedido novo nasce com os itens e o aviso de que vieram dele.
    incluirDoAssistente: (itens: UltimaCompra['itens']) => iniciarPedido({ repetirItens: itens, doAssistente: true }),
    pedidoPorFoto: porFoto ? () => iniciarPedido({ abrirPorFoto: true }) : null,
    registrarNaoVenda: () => cliente && navigation.navigate('NaoVenda', { cliente: { id: cliente.id, fantasia: cliente.fantasia } }),
    abrirFicha: () => cliente && navigation.navigate('Cliente', { cliente, ordemServico: ordemServico ?? undefined }),
    abrirVisita: () => cliente && navigation.navigate('PontoVendaCheckin', { pontoVenda: cliente, ordemServico: ordemServico ?? undefined }),
    verSugestao: sugestaoDisponivel && cliente ? verSugestao : null,
  };
}
