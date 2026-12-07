import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type NavigationProp, useNavigation } from '@react-navigation/native';
import { Pressable } from 'react-native';
import { useAuth } from '../lib/auth/AuthContext';
import { modoSupervisor } from '../lib/modoSupervisor';
import type { MainTabsParamList } from '../navigation/MainTabs';
import { cores } from '../theme';

// Modo vendas (docs/120): sem barra de abas, Pedidos, Perfil e Pontos voltam para a home do
// vendedor por este botão no cabeçalho (o "voltar" do Android também cai na home).
export function BotaoVoltarInicio() {
  const navigation = useNavigation<NavigationProp<MainTabsParamList>>();
  const { usuario } = useAuth();
  return (
    <Pressable
      onPress={() => navigation.navigate('Carteira', { screen: modoSupervisor(usuario) ? 'InicioSupervisor' : 'Inicio' })}
      hitSlop={10}
      style={{ paddingRight: 16, paddingVertical: 4 }}
      accessibilityRole="button"
      accessibilityLabel="Voltar para o início"
    >
      <MaterialCommunityIcons name="arrow-left" size={24} color={cores.texto} />
    </Pressable>
  );
}
