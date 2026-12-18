import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { fonteDoPeso } from '../theme/fonte';
import { BotaoNotificacoes } from '../components/BotaoNotificacoes';
import { BotaoVoltarInicio } from '../components/BotaoVoltarInicio';
import { useAuth } from '../lib/auth/AuthContext';
import { modoVendas } from '../lib/pedidoVenda';
import { AlertasPedidoScreen, type AlertasPedidoParams } from '../screens/AlertasPedidoScreen';
import { PedidoVendaScreen, type PedidoVendaParams } from '../screens/PedidoVendaScreen';
import { SugestaoPedidoScreen, type SugestaoPedidoParams } from '../screens/sugestaoPedido/SugestaoPedidoScreen';
import { PedidosVendaListScreen } from '../screens/PedidosVendaListScreen';
import type { SituacaoPedido } from '../lib/resumoVendedor';
import type { AbaPedidos } from '../lib/esteiraPedido';
import { AcompanhamentoPedidoScreen } from '../screens/posVenda/AcompanhamentoPedidoScreen';
import { DuplicarPedidoScreen } from '../screens/posVenda/DuplicarPedidoScreen';
import { OQueMudouScreen } from '../screens/posVenda/OQueMudouScreen';
import { OrcamentoScreen } from '../screens/posVenda/OrcamentoScreen';
import { PedidosVendedorScreen } from '../screens/posVenda/PedidosVendedorScreen';
import type { RotasPosVendaParamList } from './rotasPosVenda';

// Aba "Pedidos" do "modo Vendedor" — só montada em MainTabs quando o perfil tem
// pedidos_venda.criar. Ver docs/38-PEDIDO-VENDEDOR.md §4/§8.
export type PedidosStackParamList = RotasPosVendaParamList & {
  // Da home do vendedor: só uma situação, desde o início do mês (lib/resumoVendedor). `aba`: lista do
  // modo vendas (docs/137).
  PedidosLista: { situacao?: SituacaoPedido; desde?: string; aba?: AbaPedidos } | undefined;
  // Mesma tela registrada em PontosVendaStack/AgendaStack (pedido a partir da visita).
  PedidoVenda: PedidoVendaParams | undefined;
  // Modo vendas (docs/139, docs/140): o rascunho aberto daqui também tem a Sugestão e o painel de
  // alertas, como no VendasStack.
  SugestaoPedido: SugestaoPedidoParams;
  AlertasPedido: AlertasPedidoParams;
};

const Stack = createNativeStackNavigator<PedidosStackParamList>();

export function PedidosStack() {
  // Modo vendas: sem barra de abas, a lista volta para a home do vendedor.
  const vendas = modoVendas(useAuth().usuario);
  return (
    <Stack.Navigator screenOptions={{ headerTitleStyle: fonteDoPeso('700') }}>
      {/* Modo vendas (docs/137): lista por abas, com topo próprio. Promotor segue com a de antes. */}
      {vendas ? (
        <Stack.Screen name="PedidosLista" component={PedidosVendedorScreen} options={{ headerShown: false }} />
      ) : (
        <Stack.Screen
          name="PedidosLista"
          component={PedidosVendaListScreen}
          options={{ title: 'Meus pedidos', headerRight: () => <BotaoNotificacoes />, headerLeft: vendas ? () => <BotaoVoltarInicio /> : undefined }}
        />
      )}
      <Stack.Screen name="PedidoVenda" component={PedidoVendaScreen} options={{ title: 'Pedido' }} />
      <Stack.Screen name="AcompanhamentoPedido" component={AcompanhamentoPedidoScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Orcamento" component={OrcamentoScreen} options={{ headerShown: false }} />
      <Stack.Screen name="DuplicarPedido" component={DuplicarPedidoScreen} options={{ headerShown: false }} />
      <Stack.Screen name="OQueMudou" component={OQueMudouScreen} options={{ headerShown: false }} />
      {vendas && <Stack.Screen name="SugestaoPedido" component={SugestaoPedidoScreen} options={{ title: 'Sugestão de pedido' }} />}
      {vendas && <Stack.Screen name="AlertasPedido" component={AlertasPedidoScreen} options={{ headerShown: false }} />}
    </Stack.Navigator>
  );
}
