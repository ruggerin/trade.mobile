import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useState } from 'react';
import { Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buscarPedidoVenda, enviarPedidoVenda } from '../lib/api/pedidosVenda';
import { buscarAlertasPedido } from '../lib/api/pedidoVendedor';
import { alertasDoServidor } from '../lib/alertasPedido';
import { ehOrcamento } from '../lib/orcamentoPedido';
import { mensagemErroPedido, numeroDigitado } from '../lib/pedidoVenda';
import { useEspacoInferior } from '../lib/useEspacoInferior';
import { linhasDoPedido } from './pedidoVenda/linhas';
import { PainelAlertas } from './pedidoVenda/vendedor/PainelAlertas';

// Rota "AlertasPedido" (docs/140): o painel "Antes de enviar" de um pedido já salvo, aberto de fora
// da digitação (lista de pedidos, orçamento, acompanhamento). Fonte: GET /pedidos-venda/{uuid}/alertas.
// Corrigir abre o pedido; enviar daqui só quando o servidor deixa (permissoes.enviar).

export type AlertasPedidoParams = { pedidoId: string };
type Props = NativeStackScreenProps<{ AlertasPedido: AlertasPedidoParams; PedidoVenda: { pedidoId: string } | undefined }, 'AlertasPedido'>;

export function AlertasPedidoScreen({ route, navigation }: Props) {
  const { pedidoId } = route.params;
  const insets = useSafeAreaInsets();
  const espacoInferior = useEspacoInferior();
  const queryClient = useQueryClient();
  const [enviando, setEnviando] = useState(false);
  // docs/192 §4: justificativa para quem autoriza (só aparece com item que vai para autorização).
  const [justificativa, setJustificativa] = useState('');
  const pedidoQuery = useQuery({ queryKey: ['pedidos-venda', pedidoId], queryFn: () => buscarPedidoVenda(pedidoId), retry: false });
  const alertasQuery = useQuery({ queryKey: ['pedido-venda-alertas', pedidoId, 'rota'], queryFn: () => buscarAlertasPedido(pedidoId), retry: false });

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const pedido = pedidoQuery.data?.pedido_venda ?? null;
  const linhas = pedido ? linhasDoPedido(pedido).map((l) => ({ produtoId: l.produtoId, descricao: l.descricao, piso: l.piso, preco: numeroDigitado(l.preco) })) : [];
  const alertas = alertasQuery.data ? alertasDoServidor(alertasQuery.data, linhas) : [];
  const podeEnviar = !!pedidoQuery.data?.permissoes.enviar && !!alertasQuery.data?.pode_enviar;
  const abrirPedido = () => navigation.navigate('PedidoVenda', { pedidoId });

  async function enviar() {
    setEnviando(true);
    try {
      const data = await enviarPedidoVenda(pedidoId, justificativa);
      queryClient.setQueryData(['pedidos-venda', pedidoId], data);
      void queryClient.invalidateQueries({ queryKey: ['pedidos-venda-lista'] });
      Alert.alert(
        data.pedido_venda.status === 'PENDENTE_AUTORIZACAO' ? 'Pedido enviado para autorização' : 'Pedido enviado',
        data.pedido_venda.status === 'PENDENTE_AUTORIZACAO' ? 'O gestor aprova antes de seguir para o ERP.' : 'O pedido seguiu.',
      );
      navigation.goBack();
    } catch (err) {
      Alert.alert('Não foi possível enviar', mensagemErroPedido(err, 'Tente de novo ou abra o pedido para corrigir.'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <PainelAlertas
      cliente={pedido?.ponto_venda?.fantasia ?? 'Pedido'}
      total={pedido?.total ?? 0}
      itens={pedido?.itens?.length ?? 0}
      alertas={alertas}
      origem="servidor"
      resolvidos={[]}
      topo={insets.top}
      base={espacoInferior}
      enviando={enviando}
      justificativa={justificativa}
      onJustificativa={podeEnviar ? setJustificativa : undefined}
      carregando={pedidoQuery.isLoading || alertasQuery.isLoading}
      semConexao={pedidoQuery.isError || alertasQuery.isError}
      onVoltar={() => navigation.goBack()}
      onIr={abrirPedido}
      onRapida={null}
      onCorrigir={abrirPedido}
      onTentar={() => {
        void pedidoQuery.refetch();
        void alertasQuery.refetch();
      }}
      onConfirmar={podeEnviar ? () => void enviar() : null}
      rotuloSemEnvio={pedido && ehOrcamento(pedido) ? 'Isto é um orçamento: transforme em pedido para enviar.' : 'Abra o pedido para corrigir ou enviar.'}
    />
  );
}
