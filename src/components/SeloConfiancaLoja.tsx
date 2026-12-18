import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { textoConfianca } from '../lib/correcaoLocalizacao';
import { cores, espaco, raio, tipografia } from '../theme';

// Selo da localização da loja (docs/185): verde quando a coordenada de hoje foi conferida (corrigida
// no app, pelo admin ou num check-in dentro do raio), âmbar quando ainda é a que veio do ERP.
// `capturadaNoCheckin` (CAPTURAR) e `raioSemLimite`: o check-in não confirma, o texto não promete.
export function SeloConfiancaLoja({
  confirmadaEm,
  origem,
  capturadaNoCheckin,
  raioSemLimite,
}: {
  confirmadaEm: string | null | undefined;
  origem: string | null | undefined;
  capturadaNoCheckin?: boolean;
  raioSemLimite?: boolean;
}) {
  const { confirmada, titulo, texto } = textoConfianca(confirmadaEm, origem, { capturadaNoCheckin, raioSemLimite });
  return (
    <View style={[s.selo, confirmada ? s.seloOk : s.seloAviso]} accessibilityLabel={titulo}>
      <MaterialCommunityIcons
        name={confirmada ? 'map-marker-check-outline' : 'map-marker-question-outline'}
        size={18}
        color={confirmada ? cores.sucesso : cores.acentoEscuro}
      />
      <View style={s.textos}>
        <Text style={[s.titulo, { color: confirmada ? cores.sucessoTexto : cores.acentoTexto }]}>{titulo}</Text>
        <Text style={s.texto}>{texto}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  selo: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm, borderWidth: 1, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: espaco.sm },
  seloOk: { backgroundColor: cores.sucessoFundo, borderColor: cores.sucesso },
  seloAviso: { backgroundColor: cores.acentoClaro, borderColor: cores.acentoBorda },
  textos: { flex: 1, gap: 2 },
  titulo: { ...tipografia.corpoSecundario, fontWeight: '700' },
  texto: { ...tipografia.legenda, color: cores.textoSecundario },
});
