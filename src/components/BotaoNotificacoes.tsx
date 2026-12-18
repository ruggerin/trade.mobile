import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './base/Texto';
import { useSino } from '../lib/useComunicados';
import { cores, neutro } from '../theme';

// Sino de notificações — estilo Instagram/Facebook, no cabeçalho de cada uma das 5 abas em vez
// de virar uma 6ª aba (docs/29-NOTIFICACOES-MOBILE.md §2/§3). Sempre navega pra dentro da aba
// Histórico (onde mora a tela de Notificações e o VisitaDetalhe que ela abre) — o `navigate`
// aninhado troca de aba sozinho quando necessário, sem precisar de getParent().
// Comentários + avisos de pedido (docs/54) e, com COMUNICADOS ligado, os comunicados não lidos: aí o
// toque abre a caixa de comunicados, que tem o atalho para os avisos (docs/159, lib/useComunicados.ts).
export function BotaoNotificacoes() {
  const { total, abrir } = useSino();

  return (
    <Pressable
      onPress={abrir}
      accessibilityRole="button"
      accessibilityLabel={total ? `Notificações: ${total} novas` : 'Notificações'}
      hitSlop={10}
      style={styles.botao}
    >
      <MaterialCommunityIcons name="bell-outline" size={22} color={cores.texto} />
      {total > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeTexto}>{total > 99 ? '99+' : total}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  botao: {
    marginRight: 12,
    padding: 4,
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -4,
    backgroundColor: cores.erro,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: neutro[0],
  },
  badgeTexto: {
    color: cores.branco,
    fontSize: 9,
    fontWeight: '700',
  },
});
