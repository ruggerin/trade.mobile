import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { resumoOportunidades, type Oportunidade } from '../../lib/sinergiaVisita';
import { cores, espaco, raio, tipografia } from '../../theme';
import { SELO_OPORTUNIDADE } from './coresSinergia';

/**
 * "Oportunidades desta visita" (VISITA_VENDEDOR_OPORTUNIDADES, docs/187): no protótipo V1 era a
 * "Sugestão da IA"; aqui é montado por regras, com o que o aparelho já tem. Cada linha tem a ação
 * direta. O link do assistente só aparece com o assistente de IA ligado e só abre a conversa: a IA
 * nunca é chamada sozinha. Fica no cabeçalho fixo da visita: começa fechado, com o resumo, e abre
 * com um toque (a lista rola dentro, para não esconder as abas).
 */
export function CartaoOportunidades({
  oportunidades,
  onAcao,
  onAssistente,
  aberto,
  onAlternar,
}: {
  oportunidades: Oportunidade[];
  onAcao: (o: Oportunidade) => void;
  onAssistente: (() => void) | null;
  aberto: boolean;
  onAlternar: () => void;
}) {
  if (oportunidades.length === 0 && !onAssistente) return null;
  return (
    <View style={s.cartao} testID="cartao-oportunidades" accessibilityLabel="Oportunidades desta visita">
      <Pressable style={s.topo} onPress={onAlternar} accessibilityRole="button" accessibilityState={{ expanded: aberto }} testID="oportunidades-alternar">
        <MaterialCommunityIcons name="lightbulb-on-outline" size={20} color={cores.primariaEscura} />
        <View style={{ flex: 1 }}>
          <Text style={s.titulo}>Oportunidades desta visita</Text>
          <Text style={s.sub}>{oportunidades.length ? resumoOportunidades(oportunidades) : 'Nada novo nesta loja pelas regras da empresa.'}</Text>
        </View>
        <Text style={s.alternar}>{aberto ? 'Ocultar' : 'Ver'}</Text>
        <MaterialCommunityIcons name={aberto ? 'chevron-up' : 'chevron-down'} size={20} color={cores.primaria} />
      </Pressable>
      {aberto && (
        <ScrollView style={s.rolagem} nestedScrollEnabled>
          {oportunidades.map((o) => {
            const selo = SELO_OPORTUNIDADE[o.tipo];
            return (
              <View key={o.id} style={s.linha} testID={`oportunidade-${o.id}`}>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={[s.selo, { backgroundColor: selo.fundo }]}>
                    <Text style={[s.seloTexto, { color: selo.texto }]}>{selo.nome}</Text>
                  </View>
                  <Text style={s.linhaTitulo} numberOfLines={2}>{o.titulo}</Text>
                  <Text style={s.linhaDetalhe}>{o.detalhe}</Text>
                </View>
                {o.feita ? (
                  <View style={s.feita}>
                    <Text style={s.feitaTexto}>{o.rotulo}</Text>
                  </View>
                ) : (
                  <Pressable style={({ pressed }) => [s.botao, pressed && { opacity: 0.85 }]} onPress={() => onAcao(o)} accessibilityRole="button" accessibilityLabel={`${o.rotulo}: ${o.titulo}`}>
                    <Text style={s.botaoTexto}>{o.rotulo}</Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </ScrollView>
      )}
      {aberto && !!onAssistente && (
        <Pressable style={({ pressed }) => [s.assistente, pressed && { opacity: 0.85 }]} onPress={onAssistente} accessibilityRole="button" testID="oportunidades-assistente">
          <MaterialCommunityIcons name="robot-outline" size={18} color={cores.primaria} />
          <Text style={s.assistenteTexto}>Perguntar ao assistente sobre esta loja</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.primariaMedia, borderRadius: raio.lg, overflow: 'hidden' },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, paddingHorizontal: 14, paddingTop: espaco.md, paddingBottom: espaco.sm },
  titulo: { ...tipografia.destaque, color: cores.texto },
  sub: { fontSize: 13, color: cores.textoSecundario },
  alternar: { fontSize: 13, fontWeight: '700', color: cores.primaria },
  rolagem: { maxHeight: 300 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: 14, paddingVertical: espaco.md, borderTopWidth: 1, borderTopColor: cores.borda },
  selo: { alignSelf: 'flex-start', paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  seloTexto: { fontSize: 11, fontWeight: '700' },
  linhaTitulo: { fontSize: 14, fontWeight: '700', color: cores.texto },
  linhaDetalhe: { fontSize: 12, color: cores.textoSecundario },
  botao: { paddingHorizontal: espaco.md, height: 36, borderRadius: raio.sm, borderWidth: 1, borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center', maxWidth: 140 },
  botaoTexto: { fontSize: 13, fontWeight: '700', color: cores.primariaEscura, textAlign: 'center' },
  feita: { paddingHorizontal: espaco.md, height: 30, borderRadius: raio.pill, backgroundColor: cores.sucessoFundo, alignItems: 'center', justifyContent: 'center' },
  feitaTexto: { fontSize: 12, fontWeight: '700', color: cores.sucessoTexto },
  assistente: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, paddingVertical: espaco.md, borderTopWidth: 1, borderTopColor: cores.borda },
  assistenteTexto: { fontSize: 14, fontWeight: '700', color: cores.primaria },
});
