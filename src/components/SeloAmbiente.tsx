import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './base/Texto';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { textoSeloAmbiente, useAmbienteApi } from '../lib/ambiente';
import { cores } from '../theme/cores';

/**
 * Selo de ambiente (chamado #42): fora de produção, faixa âmbar no topo de todas as telas, login
 * inclusive, ocupando a área da barra de status. As telas abaixo recebem o recuo do topo zerado,
 * então não sobra espaço dobrado. Em produção não aparece e nenhuma tela muda.
 *
 * A árvore é sempre a mesma (só a faixa entra e sai), para o navegador não remontar quando o
 * ambiente chega da API.
 */
export function ComSeloAmbiente({ children }: { children: ReactNode }) {
  const texto = textoSeloAmbiente(useAmbienteApi());
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.raiz}>
      {texto ? (
        <View style={[styles.faixa, { paddingTop: insets.top + 2 }]} accessibilityRole="header">
          <Text style={styles.texto}>{texto}</Text>
        </View>
      ) : null}
      <SafeAreaInsetsContext.Provider value={texto ? { ...insets, top: 0 } : insets}>
        <View style={styles.raiz}>{children}</View>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1 },
  faixa: { backgroundColor: cores.acento, paddingBottom: 4, alignItems: 'center' },
  texto: { color: cores.onAcento, fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
});
