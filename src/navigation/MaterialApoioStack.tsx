import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { fonteDoPeso } from '../theme/fonte';
import { BotaoNotificacoes } from '../components/BotaoNotificacoes';
import { MaterialApoioDetalheScreen } from '../screens/materialApoio/MaterialApoioDetalheScreen';
import { MaterialApoioListaScreen } from '../screens/materialApoio/MaterialApoioListaScreen';

// Material de apoio (tarefa #604). As duas telas moram nesta pilha (aba "Material", com o
// planograma desligado) e também na pilha dos Planogramas (os dois ligados: linha no topo da lista).
export type MaterialApoioRotas = {
  MaterialApoioLista: undefined;
  MaterialApoioDetalhe: { materialId: string };
};

export type MaterialApoioStackParamList = MaterialApoioRotas;

const Stack = createNativeStackNavigator<MaterialApoioStackParamList>();

export function MaterialApoioStack() {
  return (
    <Stack.Navigator screenOptions={{ headerTitleStyle: fonteDoPeso('700') }}>
      <Stack.Screen
        name="MaterialApoioLista"
        component={MaterialApoioListaScreen}
        options={{ title: 'Material de apoio', headerRight: () => <BotaoNotificacoes /> }}
      />
      <Stack.Screen name="MaterialApoioDetalhe" component={MaterialApoioDetalheScreen} options={{ title: 'Material de apoio' }} />
    </Stack.Navigator>
  );
}
