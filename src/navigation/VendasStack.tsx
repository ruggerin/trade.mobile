import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { BotaoNotificacoes } from '../components/BotaoNotificacoes';
import { CarteiraScreen } from '../screens/CarteiraScreen';
import { ClienteScreen, type ClienteParams } from '../screens/ClienteScreen';
import { NaoVendaScreen, type NaoVendaParams } from '../screens/NaoVendaScreen';
import { PedidoDetalheScreen } from '../screens/PedidoDetalheScreen';
import { PedidoVendaScreen } from '../screens/PedidoVendaScreen';
import { PontoVendaCheckinScreen } from '../screens/PontoVendaCheckinScreen';
import { PontuacaoVisitaScreen } from '../screens/PontuacaoVisitaScreen';
import { ReagendarCompromissoScreen } from '../screens/ReagendarCompromissoScreen';
import { VisitaAndamentoScreen } from '../screens/VisitaAndamentoScreen';
import { VisitaDetalheScreen } from '../screens/VisitaDetalheScreen';
import type { PontosVendaStackParamList } from './PontosVendaStack';

// Modo vendas (docs/120): carteira de clientes no lugar de Agenda e Lojas. Check-in, visita e
// pedido são as mesmas telas do app de trade — por isso as mesmas rotas do PontosVendaStack.
export type VendasStackParamList = Omit<PontosVendaStackParamList, 'PontosVendaLista'> & {
  Carteira: undefined;
  Cliente: ClienteParams;
  NaoVenda: NaoVendaParams;
};

const Stack = createNativeStackNavigator<VendasStackParamList>();

export function VendasStack() {
  return (
    <Stack.Navigator screenOptions={{ headerTitleStyle: { fontWeight: '700' } }}>
      <Stack.Screen
        name="Carteira"
        component={CarteiraScreen}
        options={{ title: 'Carteira', headerRight: () => <BotaoNotificacoes /> }}
      />
      <Stack.Screen name="Cliente" component={ClienteScreen} options={{ title: 'Cliente' }} />
      <Stack.Screen name="NaoVenda" component={NaoVendaScreen} options={{ title: 'Não vendeu' }} />
      <Stack.Screen name="PedidoVenda" component={PedidoVendaScreen} options={{ title: 'Pedido' }} />
      <Stack.Screen name="PontoVendaCheckin" component={PontoVendaCheckinScreen} options={{ title: 'Check-in' }} />
      <Stack.Screen name="ReagendarCompromisso" component={ReagendarCompromissoScreen} options={{ title: 'Reagendar' }} />
      <Stack.Screen name="VisitaAndamento" component={VisitaAndamentoScreen} options={{ headerShown: false }} />
      <Stack.Screen name="VisitaDetalhe" component={VisitaDetalheScreen} options={{ title: 'Detalhe da visita' }} />
      <Stack.Screen name="PedidoDetalhe" component={PedidoDetalheScreen} options={{ title: 'Pedido' }} />
      <Stack.Screen name="PontuacaoVisita" component={PontuacaoVisitaScreen} options={{ title: 'Pontuação da visita' }} />
    </Stack.Navigator>
  );
}
