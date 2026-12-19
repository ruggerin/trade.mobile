import { useQueryClient } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConteudoComunicado } from '../../components/comunicados/ConteudoComunicado';
import { useAuth } from '../../lib/auth/AuthContext';
import type { Comunicado } from '../../lib/comunicados';
import { agirNoComunicado } from '../../lib/useComunicados';
import { cores, espaco, raio, tipografia } from '../../theme';

// Comunicado que exige confirmação (docs/159, protótipo V3 "ComunicadoImportante"): aparece ao abrir
// o app, ANTES do Início, até a pessoa marcar "Li e entendi" e confirmar. Um de cada vez ("1 de 2").
// Sem internet a confirmação fica na fila do aparelho e vai quando o sinal voltar; o app não prende
// a pessoa esperando o servidor.
export function ComunicadoImportanteScreen({ comunicados, onConcluir }: { comunicados: Comunicado[]; onConcluir: () => void }) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { usuario } = useAuth();
  const [indice, setIndice] = useState(0);
  const [confirmados, setConfirmados] = useState<Record<string, string>>({});
  const rolagem = useRef<ScrollView>(null);
  const atual = comunicados[indice];
  const confirmadoEm = atual ? confirmados[atual.id] : undefined;
  const ultimo = indice >= comunicados.length - 1;

  useEffect(() => {
    rolagem.current?.scrollTo({ y: 0, animated: false });
  }, [indice]);

  if (!atual) return null;

  function confirmar() {
    if (!usuario) return;
    const em = new Date().toISOString();
    setConfirmados((c) => ({ ...c, [atual.id]: em }));
    void agirNoComunicado(queryClient, usuario.id, atual.id, 'CONFIRMAR');
  }

  return (
    <View style={[s.tela, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      <View style={s.topo}>
        <Text style={s.marca} accessibilityRole="header">
          {atual.prioridade === 'IMPORTANTE' ? 'Comunicado importante' : 'Confirme a leitura'} · {indice + 1} de {comunicados.length}
        </Text>
      </View>
      <ScrollView ref={rolagem} contentContainerStyle={[s.corpo, { paddingBottom: insets.bottom + espaco.xl }]}>
        <ConteudoComunicado key={atual.id} comunicado={confirmadoEm ? { ...atual, lido_em: atual.lido_em ?? confirmadoEm, confirmado_em: confirmadoEm, pendente: false } : atual} onConfirmar={confirmar} />
        <Text style={s.nota}>Este comunicado aparece ao abrir o app, antes do Início, até você confirmar.</Text>
        {confirmadoEm && (
          <Pressable
            style={({ pressed }) => [s.botao, pressed && { backgroundColor: cores.primariaEscura }]}
            onPress={() => (ultimo ? onConcluir() : setIndice((i) => i + 1))}
            accessibilityRole="button"
          >
            <Text style={s.botaoTexto}>{ultimo ? 'Ir para o Início' : 'Próximo comunicado'}</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { paddingHorizontal: espaco.lg, paddingVertical: espaco.md, borderBottomWidth: 1, borderBottomColor: cores.divisor, backgroundColor: cores.fundoCard },
  marca: { ...tipografia.rotulo, color: cores.erroTexto },
  corpo: { padding: espaco.lg, gap: espaco.lg },
  nota: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  botao: { height: 50, borderRadius: raio.md, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center' },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
});
