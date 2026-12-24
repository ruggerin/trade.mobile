import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { Text } from './base/Texto';
import { VERSAO_APP } from '../lib/versao';
import { situacaoDaVersao, useVersaoMinima } from '../lib/versaoMinima';
import { amber, espaco, primaria } from '../theme';

/**
 * Aviso de versão abaixo da mínima SEM internet (docs/201): o app só conhece a última mínima guardada
 * no aparelho, então avisa e segue funcionando — nunca trava offline. Com internet, quem decide é o
 * servidor (tela "Atualize o Horus").
 */
export function FaixaVersaoMinima() {
  const estado = useVersaoMinima();
  if (situacaoDaVersao(VERSAO_APP, estado) !== 'AVISO_OFFLINE') return null;

  return (
    <View style={styles.faixa} accessibilityRole="alert">
      <MaterialCommunityIcons name="cellphone-arrow-down" size={18} color={primaria[950]} />
      <Text style={styles.texto}>
        Esta versão do Horus ({VERSAO_APP}) precisa ser atualizada para a {estado.minima}. Quando tiver internet, o app
        atualiza. O que você registrar agora fica guardado.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  faixa: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    paddingHorizontal: espaco.lg,
    paddingVertical: espaco.sm,
    backgroundColor: amber[100],
    borderBottomColor: amber[300],
    borderBottomWidth: 1,
  },
  texto: { flex: 1, color: primaria[950], fontSize: 13, fontWeight: '600' },
});
