import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text } from 'react-native';
import { cores, espaco, raio, tipografia } from '../theme';

/** "Ler código de barras" (docs/170): abre o leitor pela câmera. Só aparece com o parâmetro e o módulo nativo. */
export function BotaoLerCodigo({ onPress }: { onPress: () => void }) {
  return (
    <Pressable style={s.botao} onPress={onPress} accessibilityRole="button" accessibilityLabel="Ler código de barras pela câmera">
      <MaterialCommunityIcons name="barcode-scan" size={20} color={cores.primaria} />
      <Text style={s.texto}>Ler código de barras</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  botao: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espaco.sm,
    height: 44,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.primariaBorda,
    backgroundColor: cores.primariaClara,
  },
  texto: { ...tipografia.legenda, fontSize: 14, color: cores.primaria },
});
