import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { fonteDoPeso } from '../theme/fonte';
import { HistoricoScreen } from '../screens/HistoricoScreen';
import { ComunicadoDetalheScreen, type ComunicadoDetalheParams } from '../screens/comunicados/ComunicadoDetalheScreen';
import { ComunicadosScreen } from '../screens/comunicados/ComunicadosScreen';
import { NotificacoesScreen } from '../screens/NotificacoesScreen';
import { PedidoDetalheScreen, type PedidoDetalheParams } from '../screens/PedidoDetalheScreen';
import { VisitaDetalheScreen, type VisitaDetalheParams } from '../screens/VisitaDetalheScreen';

export type HistoricoStackParamList = {
  HistoricoLista: undefined;
  // `visita` vem preenchido quando se navega a partir da própria lista do Histórico (evita um
  // round-trip, ela já tem o objeto inteiro); ausente quando se chega de uma notificação, que só
  // tem o id — a tela busca sozinha. `abrirRegistroId` (só da notificação) abre a conversa certa
  // assim que a visita carrega. Ver docs/29-NOTIFICACOES-MOBILE.md §4. Mesma tela também
  // registrada em PontosVendaStack/AgendaStack — ver comentário lá sobre o porquê.
  VisitaDetalhe: VisitaDetalheParams;
  // Detalhe do pedido do ERP (docs/54) — aberto pelo cartão da loja ou pelo sino.
  PedidoDetalhe: PedidoDetalheParams;
  Notificacoes: undefined;
  // Comunicados do gestor (docs/159): caixa e detalhe. Aqui pelo mesmo motivo das Notificações: a aba
  // existe nos dois modos (no de vendas sem barra), então o sino e o toque no push abrem por ela.
  Comunicados: undefined;
  ComunicadoDetalhe: ComunicadoDetalheParams;
};

const Stack = createNativeStackNavigator<HistoricoStackParamList>();

export function HistoricoStack() {
  return (
    <Stack.Navigator screenOptions={{ headerTitleStyle: fonteDoPeso('700') }}>
      {/* Header nativo escondido: mesmo padrão de AgendaStack/PontosVendaStack — a própria tela
          já tem cabeçalho (título + busca + sino), ver HistoricoScreen.tsx. */}
      <Stack.Screen name="HistoricoLista" component={HistoricoScreen} options={{ headerShown: false }} />
      <Stack.Screen name="VisitaDetalhe" component={VisitaDetalheScreen} options={{ title: 'Detalhe da visita' }} />
      <Stack.Screen name="PedidoDetalhe" component={PedidoDetalheScreen} options={{ title: 'Pedido' }} />
      <Stack.Screen name="Notificacoes" component={NotificacoesScreen} options={{ title: 'Notificações' }} />
      <Stack.Screen name="Comunicados" component={ComunicadosScreen} options={{ title: 'Comunicados' }} />
      <Stack.Screen name="ComunicadoDetalhe" component={ComunicadoDetalheScreen} options={{ title: 'Comunicado' }} />
    </Stack.Navigator>
  );
}
