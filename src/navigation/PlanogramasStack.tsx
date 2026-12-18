import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { fonteDoPeso } from '../theme/fonte';
import { BotaoNotificacoes } from '../components/BotaoNotificacoes';
import { MaterialApoioDetalheScreen } from '../screens/materialApoio/MaterialApoioDetalheScreen';
import { MaterialApoioListaScreen } from '../screens/materialApoio/MaterialApoioListaScreen';
import { PlanogramaDetalheScreen } from '../screens/PlanogramaDetalheScreen';
import { PlanogramasListScreen } from '../screens/PlanogramasListScreen';
import type { MaterialApoioRotas } from './MaterialApoioStack';

// Aba solta, fora do fluxo de visita — o promotor consulta como material de apoio a qualquer
// momento, mesmo fora da loja. Ver docs/22-PLANOGRAMA.md.
export type PlanogramasStackParamList = {
  PlanogramasLista: undefined;
  PlanogramaDetalhe: { planogramaId: string };
  // Material de apoio com o planograma ligado (tarefa #604): linha no topo da lista leva para cá.
} & MaterialApoioRotas;

const Stack = createNativeStackNavigator<PlanogramasStackParamList>();

export function PlanogramasStack() {
  return (
    <Stack.Navigator screenOptions={{ headerTitleStyle: fonteDoPeso('700') }}>
      <Stack.Screen
        name="PlanogramasLista"
        component={PlanogramasListScreen}
        options={{ title: 'Planogramas', headerRight: () => <BotaoNotificacoes /> }}
      />
      <Stack.Screen name="PlanogramaDetalhe" component={PlanogramaDetalheScreen} options={{ title: 'Planograma' }} />
      <Stack.Screen name="MaterialApoioLista" component={MaterialApoioListaScreen} options={{ title: 'Material de apoio' }} />
      <Stack.Screen name="MaterialApoioDetalhe" component={MaterialApoioDetalheScreen} options={{ title: 'Material de apoio' }} />
    </Stack.Navigator>
  );
}
