import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cores, espaco, raio, tipografia } from '../../theme';

export interface OpcaoCondicao {
  id: string;
  rotulo: string;
  sub?: string | null;
  // Ex.: cobrança que não aceita o plano escolhido — aparece, mas não dá para marcar.
  desabilitada?: boolean;
}

// Folha de baixo para trocar filial, tipo de venda, plano ou cobrança (docs/121).
export function EscolhaCondicao({
  visivel,
  titulo,
  ajuda,
  opcoes,
  marcada,
  onEscolher,
  onFechar,
}: {
  visivel: boolean;
  titulo: string;
  ajuda: string;
  opcoes: OpcaoCondicao[];
  marcada: string | null;
  onEscolher: (id: string) => void;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visivel} transparent animationType="slide" onRequestClose={onFechar} statusBarTranslucent>
      <Pressable style={s.fundo} onPress={onFechar} accessibilityLabel="Fechar" />
      <View style={[s.folha, { paddingBottom: insets.bottom + espaco.lg }]} accessibilityViewIsModal>
        <View style={s.alca} />
        <Text style={s.titulo}>{titulo}</Text>
        <Text style={s.ajuda}>{ajuda}</Text>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: espaco.sm }}>
          {opcoes.map((o) => {
            const sim = o.id === marcada;
            return (
              <Pressable
                key={o.id}
                style={({ pressed }) => [s.opcao, sim && s.opcaoMarcada, o.desabilitada && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}
                onPress={() => onEscolher(o.id)}
                disabled={o.desabilitada}
                accessibilityRole="radio"
                accessibilityState={{ checked: sim, disabled: o.desabilitada }}
              >
                <View style={[s.radio, sim && s.radioMarcado]}>{sim && <View style={s.radioPonto} />}</View>
                <View style={{ flex: 1 }}>
                  <Text style={s.rotulo}>{o.rotulo}</Text>
                  {!!o.sub && <Text style={s.sub}>{o.sub}</Text>}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: 'rgba(17,24,39,0.45)' },
  folha: { backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, paddingHorizontal: espaco.lg, paddingTop: espaco.sm, gap: espaco.sm },
  alca: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: cores.bordaForte, marginBottom: espaco.sm },
  titulo: { ...tipografia.titulo, color: cores.texto },
  ajuda: { ...tipografia.corpoSecundario, color: cores.textoSecundario, marginBottom: espaco.sm },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda },
  opcaoMarcada: { borderColor: cores.primaria, backgroundColor: cores.primariaClara },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: cores.bordaForte, alignItems: 'center', justifyContent: 'center' },
  radioMarcado: { borderColor: cores.primaria },
  radioPonto: { width: 10, height: 10, borderRadius: 5, backgroundColor: cores.primaria },
  rotulo: { ...tipografia.destaque, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, color: cores.textoSecundario, marginTop: 2 },
});
