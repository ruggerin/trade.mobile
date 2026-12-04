import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { BotaoNotificacoes } from '../components/BotaoNotificacoes';
import { BotaoVoltarInicio } from '../components/BotaoVoltarInicio';
import { useAuth } from '../lib/auth/AuthContext';
import { modoVendas } from '../lib/pedidoVenda';
import { PedidoVendaScreen, type PedidoVendaParams } from '../screens/PedidoVendaScreen';
import { PedidosVendaListScreen } from '../screens/PedidosVendaListScreen';
import type { SituacaoPedido } from '../lib/resumoVendedor';

// Aba "Pedidos" do "modo Vendedor" — só montada em MainTabs quando o perfil tem
// pedidos_venda.criar. Ver docs/38-PEDIDO-VENDEDOR.md §4/§8.
export type PedidosStackParamList = {
  // Da home do vendedor: só uma situação, desde o início do mês (lib/resumoVendedor).
  PedidosLista: { situacao?: SituacaoPedido; desde?: string } | undefined;
  // Mesma tela registrada em PontosVendaStack/AgendaStack (pedido a partir da visita).
  PedidoVenda: PedidoVendaParams | undefined;
};

const Stack = createNativeStackNavigator<PedidosStackParamList>();

export function PedidosStack() {
  // Modo vendas: sem barra de abas, a lista volta para a home do vendedor.
  const vendas = modoVendas(useAuth().usuario);
  return (
    <Stack.Navigator screenOptions={{ headerTitleStyle: { fontWeight: '700' } }}>
      <Stack.Screen
        name="PedidosLista"
        component={PedidosVendaListScreen}
        options={{ title: 'Meus pedidos', headerRight: () => <BotaoNotificacoes />, headerLeft: vendas ? () => <BotaoVoltarInicio /> : undefined }}
      />
      <Stack.Screen name="PedidoVenda" component={PedidoVendaScreen} options={{ title: 'Pedido' }} />
    </Stack.Navigator>
  );
}
