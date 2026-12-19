import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import type { Chip } from '../../lib/carteiraVendedor';
import { raio } from '../../theme';

// Chip de situação do cliente (docs/138): ícone + nome, nas cores da legenda da carteira.
export function ChipSituacao({ chip, grande }: { chip: Chip; grande?: boolean }) {
  return (
    <View style={[s.chip, { backgroundColor: chip.fundo }, grande && s.grande]} accessibilityLabel={chip.label}>
      <MaterialCommunityIcons name={chip.icone} size={grande ? 14 : 12} color={chip.cor} />
      <Text style={[s.texto, { color: chip.cor }, grande && { fontSize: 12 }]}>{chip.label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', borderRadius: raio.pill, paddingHorizontal: 8, paddingVertical: 3 },
  grande: { paddingHorizontal: 9, paddingVertical: 4 },
  texto: { fontSize: 11, fontWeight: '700' },
});
