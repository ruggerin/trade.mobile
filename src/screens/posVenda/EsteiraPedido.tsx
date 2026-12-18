import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { COR_DO_TOM, type Esteira } from '../../lib/esteiraPedido';
import { cores, espaco, raio, tipografia } from '../../theme';
import { dataHora } from './ui';

// A esteira do acompanhamento (docs/137 §5): bolinhas ligadas por trilho e a faixa da situação atual.
// `corte`: o resumo do que o ERP cortou (docs/152), com toque que abre a aba Faltas e cortes.
export function EsteiraPedido({ esteira, corte }: { esteira: Esteira; corte?: { texto: string; onAbrir: () => void } | null }) {
  const tom = COR_DO_TOM[esteira.tom];
  const resumo = esteira.etapas.map((e) => `${e.nome}: ${e.estado === 'feita' ? 'feito' : e.estado === 'futura' ? 'ainda não' : e.estado === 'problema' ? 'com problema' : 'agora'}`).join(', ');
  return (
    <View style={s.caixa}>
      <View style={s.linha} accessibilityLabel={`Situação do pedido. ${resumo}`} accessible>
        {esteira.etapas.map((e, i) => {
          const feita = e.estado === 'feita';
          const problema = e.estado === 'problema';
          const atual = e.estado === 'atual';
          const corAtual = problema ? cores.erro : cores.acentoEscuro;
          return (
            <View key={e.nome} style={s.etapa}>
              <View style={s.trilhoLinha}>
                <View style={[s.trilho, { backgroundColor: i === 0 ? 'transparent' : feita || atual || problema ? cores.primaria : cores.borda }]} />
                <View
                  style={[
                    s.bola,
                    feita && { backgroundColor: cores.primaria, borderColor: cores.primaria },
                    (atual || problema) && { borderColor: corAtual },
                  ]}
                >
                  {feita ? (
                    <MaterialCommunityIcons name="check" size={14} color={cores.onPrimaria} />
                  ) : problema ? (
                    <Text style={[s.marca, { color: corAtual }]}>!</Text>
                  ) : atual ? (
                    <View style={[s.ponto, { backgroundColor: corAtual }]} />
                  ) : null}
                </View>
                <View style={[s.trilho, { backgroundColor: i === esteira.etapas.length - 1 ? 'transparent' : feita ? cores.primaria : cores.borda }]} />
              </View>
              <Text
                style={[s.nome, (atual || problema) && { color: problema ? cores.erroTexto : cores.texto, fontWeight: '800' }, feita && { color: cores.texto }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {e.nome}
              </Text>
            </View>
          );
        })}
      </View>
      <View style={[s.faixa, { backgroundColor: tom.fundo }]}>
        <Text style={[s.faixaTitulo, { color: tom.cor }]}>
          {esteira.titulo}
          {esteira.quando ? <Text style={s.faixaQuando}> · {dataHora(esteira.quando)}</Text> : null}
        </Text>
        <Text style={[s.faixaTexto, { color: tom.cor }]}>{esteira.texto}</Text>
      </View>
      {!!corte && (
        <Pressable
          style={({ pressed }) => [s.corte, pressed && { opacity: 0.8 }]}
          onPress={corte.onAbrir}
          accessibilityRole="button"
          accessibilityLabel={`${corte.texto}. Ver faltas e cortes`}
        >
          <MaterialCommunityIcons name="package-variant-remove" size={16} color={cores.acentoTexto} />
          <Text style={s.corteTexto}>{corte.texto}</Text>
          <Text style={s.corteVer}>Ver faltas</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  corte: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, backgroundColor: cores.acentoMedio, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: espaco.sm },
  corteTexto: { ...tipografia.corpoSecundario, fontSize: 13, color: cores.acentoTexto, fontWeight: '700', flex: 1 },
  corteVer: { fontSize: 12, color: cores.acentoTexto, fontWeight: '800', textDecorationLine: 'underline' },
  caixa: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, padding: espaco.md, gap: espaco.md },
  linha: { flexDirection: 'row' },
  etapa: { flex: 1, alignItems: 'center', gap: 6 },
  trilhoLinha: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  trilho: { flex: 1, height: 3 },
  bola: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard, alignItems: 'center', justifyContent: 'center' },
  ponto: { width: 8, height: 8, borderRadius: 4 },
  marca: { fontSize: 13, fontWeight: '900' },
  nome: { fontSize: 10.5, color: cores.textoSecundario, textAlign: 'center' },
  faixa: { borderRadius: raio.md, padding: espaco.md, gap: 2 },
  faixaTitulo: { ...tipografia.destaque, fontSize: 14 },
  faixaQuando: { fontWeight: '400', fontSize: 13 },
  faixaTexto: { ...tipografia.corpoSecundario },
});
