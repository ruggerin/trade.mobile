import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { SUGESTOES_CLIENTE } from '../../lib/assistente';
import { cores, espaco, raio, tipografia } from '../../theme';

// Aba "Assistente" da ficha do cliente (docs/171, protótipo "FichaCliente"): o assistente já sabe de
// qual cliente se fala. Tocar abre a conversa deste cliente; a sugestão já sai perguntada.
export function AbaAssistente({ fantasia, onPerguntar }: { fantasia: string; onPerguntar: (pergunta?: string) => void }) {
  return (
    <View style={s.caixa}>
      <View style={s.cabeca}>
        <MaterialCommunityIcons name="robot-outline" size={22} color={cores.primaria} />
        <Text style={s.titulo} numberOfLines={1}>
          Sobre: {fantasia}
        </Text>
      </View>
      <Pressable style={({ pressed }) => [s.campo, pressed && s.pressionado]} onPress={() => onPerguntar()} accessibilityRole="button" accessibilityLabel="Perguntar sobre este cliente">
        <Text style={s.campoTexto}>Pergunte sobre este cliente…</Text>
        <MaterialCommunityIcons name="send" size={18} color={cores.primaria} />
      </Pressable>
      <Text style={s.rotulo}>Sugestões para este cliente</Text>
      {SUGESTOES_CLIENTE.map((sug) => (
        <Pressable key={sug} style={({ pressed }) => [s.sugestao, pressed && s.pressionado]} onPress={() => onPerguntar(sug)} accessibilityRole="button">
          <Text style={s.sugestaoTexto}>{sug}</Text>
          <MaterialCommunityIcons name="arrow-top-right" size={16} color={cores.primariaEscura} />
        </Pressable>
      ))}
      <Text style={s.nota}>
        Nesta aba o assistente usa só os dados deste cliente: compras, mix, títulos, pedidos, campanhas e o trade da loja. Para perguntar sobre a carteira toda, use o cartão do
        Início. Ele não envia pedido nem muda nada no sistema.
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  caixa: { gap: espaco.sm },
  cabeca: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  titulo: { ...tipografia.destaque, color: cores.texto, flex: 1 },
  campo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: espaco.md, backgroundColor: cores.fundoCard },
  campoTexto: { ...tipografia.corpo, color: cores.textoTerciario },
  rotulo: { ...tipografia.rotulo, color: cores.textoSecundario, marginTop: espaco.sm },
  sugestao: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.primariaBorda, borderRadius: raio.md, padding: espaco.md },
  sugestaoTexto: { ...tipografia.corpo, color: cores.primariaTexto, flex: 1 },
  nota: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  pressionado: { opacity: 0.85 },
});
