import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { seloIa, tituloPorQue, type MinhaAcao } from '../../lib/minhasAcoes';
import { cores, espaco, raio } from '../../theme';

// IA no plano de ação (docs/175, protótipo quadro App): a etapa que veio da sugestão da IA aprovada
// pelo gestor leva o selo e o "Por que". O celular nunca chama a IA.

/** No cartão da lista: selo e o "Por que" curto. */
export function SeloIaCartao({ acao }: { acao: Pick<MinhaAcao, 'ia'> }) {
  const selo = seloIa(acao);
  if (!selo) return null;
  return (
    <View style={s.bloco}>
      <View style={s.selo} accessibilityLabel={selo}>
        <MaterialCommunityIcons name="creation" size={13} color={cores.primariaTexto} />
        <Text style={s.seloTexto}>{selo}</Text>
      </View>
      {!!acao.ia?.porque && (
        <View style={s.porque}>
          <Text style={s.porqueTexto} numberOfLines={3}>
            {acao.ia.porque}
          </Text>
        </View>
      )}
    </View>
  );
}

/** No detalhe: "Por que · sugerido pela IA, aprovado por Carla Mendes em 15/12" e o texto inteiro. */
export function PorQueIa({ acao }: { acao: Pick<MinhaAcao, 'ia'> }) {
  const titulo = tituloPorQue(acao);
  if (!titulo || !acao.ia?.porque) return null;
  return (
    <View style={[s.porque, s.porqueDetalhe]}>
      <View style={s.linhaTitulo}>
        <MaterialCommunityIcons name="creation" size={15} color={cores.primariaTexto} />
        <Text style={s.porqueTitulo}>{titulo}</Text>
      </View>
      <Text style={s.porqueTextoDetalhe}>{acao.ia.porque}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  bloco: { gap: 6 },
  selo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: espaco.sm,
    paddingVertical: 2,
    borderRadius: raio.pill,
    backgroundColor: cores.primariaMedia,
  },
  seloTexto: { fontSize: 11, fontWeight: '700', color: cores.primariaTexto },
  porque: { backgroundColor: cores.primariaClara, borderWidth: 1, borderColor: cores.primariaMedia, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: espaco.sm },
  porqueTexto: { fontSize: 12, lineHeight: 17, color: cores.texto },
  porqueDetalhe: { padding: espaco.md, gap: 4 },
  linhaTitulo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  porqueTitulo: { flex: 1, fontSize: 12, fontWeight: '700', color: cores.primariaTexto },
  porqueTextoDetalhe: { fontSize: 14, lineHeight: 20, color: cores.texto },
});
