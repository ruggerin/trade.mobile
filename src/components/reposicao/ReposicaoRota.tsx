import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { textoEncaixe, textoPrazo, textoRota, type ReposicaoNaTela } from '../../lib/reposicao';
import { amber, cores, espaco, raio, sombraCard, tipografia, vermelho } from '../../theme';

// Reposição na rota do promotor (docs/173 §2, protótipo tela 9): o bloco âmbar dentro do card da loja
// e, no topo, o card das que não estão na rota de hoje (visita extra ou atrasada, que não some).

/** Bloco dentro do card da loja: "Repor o que chegou" + a linha do pedido. Atrasada fica vermelha. */
export function BlocoReposicaoRota({ reposicao }: { reposicao: ReposicaoNaTela }) {
  const { titulo, texto } = textoRota(reposicao);
  const atrasada = reposicao.atrasada;
  return (
    <View style={[s.bloco, atrasada && s.blocoAtrasado]}>
      <MaterialCommunityIcons name={atrasada ? 'clock-alert-outline' : 'package-variant-closed'} size={18} color={atrasada ? cores.erro : amber[700]} />
      <View style={s.blocoTexto}>
        <Text style={[s.blocoTitulo, atrasada && { color: cores.erro }]}>{titulo}</Text>
        <Text style={s.blocoLinha}>{texto}</Text>
      </View>
    </View>
  );
}

/** Card no topo da rota para a visita extra de reposição ou a atrasada de loja fora da rota de hoje. */
export function CartaoDestaqueReposicao({ reposicao: r, onAbrir }: { reposicao: ReposicaoNaTela; onAbrir: () => void }) {
  const extra = r.modo === 'VISITA_EXTRA' && !r.atrasada;
  const { texto } = textoRota(r);
  const encaixe = textoEncaixe(r);
  return (
    <View style={[s.cartao, r.atrasada ? s.cartaoAtrasado : s.cartaoExtra]}>
      <View style={s.cartaoTopo}>
        <Text style={s.cartaoLoja} numberOfLines={1}>
          {r.ponto_venda ?? 'Loja'}
        </Text>
        <Text style={[s.chip, r.atrasada ? s.chipAtrasado : s.chipExtra]}>{r.atrasada ? 'Reposição atrasada' : 'Visita extra · reposição'}</Text>
      </View>
      <Text style={s.blocoLinha}>{r.atrasada ? `${texto} · ninguém repôs ainda` : `${texto} · ${textoPrazo(r)}`}</Text>
      <Pressable style={s.botao} onPress={onAbrir} accessibilityRole="button">
        <Text style={s.botaoTexto}>{extra ? 'Iniciar visita extra' : 'Ir para a loja'}</Text>
      </Pressable>
      {/* Sugestão de encaixe na rota de hoje (docs/189 §4): só sugestão, o promotor decide. */}
      {!!encaixe && <Text style={s.blocoLinha}>{encaixe}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  bloco: {
    flexDirection: 'row',
    gap: espaco.sm,
    alignItems: 'flex-start',
    backgroundColor: cores.acentoClaro,
    borderWidth: 1,
    borderColor: cores.acentoBorda,
    borderRadius: raio.sm + 2,
    padding: espaco.sm,
    marginTop: espaco.sm,
  },
  blocoAtrasado: { backgroundColor: cores.erroFundo, borderColor: cores.erroBorda },
  blocoTexto: { flex: 1, gap: 2 },
  blocoTitulo: { ...tipografia.destaque, fontSize: 13, color: cores.acentoTexto },
  blocoLinha: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  cartao: {
    backgroundColor: cores.fundoCard,
    borderRadius: raio.lg,
    borderWidth: 1,
    padding: espaco.md,
    gap: espaco.sm,
    marginHorizontal: espaco.lg,
    marginBottom: espaco.md,
    ...sombraCard,
  },
  cartaoExtra: { borderColor: cores.acentoBorda },
  cartaoAtrasado: { borderColor: cores.erro, borderWidth: 2 },
  cartaoTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  cartaoLoja: { ...tipografia.destaque, color: cores.texto, flex: 1 },
  chip: { ...tipografia.legenda, fontSize: 11, paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill, overflow: 'hidden' },
  chipExtra: { backgroundColor: amber[100], color: amber[800] },
  chipAtrasado: { backgroundColor: vermelho[50], color: vermelho[700] },
  botao: { minHeight: 44, borderRadius: raio.md, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center' },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
});
