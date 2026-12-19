import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { cores, espaco, raio, tipografia } from '../../theme';

// 'trade': ocorrências do trade na loja, só no modo vendedor com PEDIDO_VENDA_ALERTAS_TRADE (docs/161).
export type AbaPedido = 'cabecalho' | 'trade' | 'produtos' | 'itens' | 'fechar';

export const ROTULO_ABA: Record<AbaPedido, string> = { cabecalho: 'Cabeçalho', trade: 'Trade', produtos: 'Produtos', itens: 'Itens', fechar: 'Fechar' };

// As quatro etapas da digitação (docs/121). "Itens" mostra quantos há e fica âmbar se algum tem aviso.
export function AbasPedido({
  abas,
  atual,
  itens,
  itensComAviso,
  trade = 0,
  onTrocar,
}: {
  abas: AbaPedido[];
  atual: AbaPedido;
  itens: number;
  itensComAviso: number;
  /** Rupturas fora do pedido (aba Trade). */
  trade?: number;
  onTrocar: (aba: AbaPedido) => void;
}) {
  return (
    <View style={s.barra} accessibilityRole="tablist">
      {abas.map((aba) => {
        const marcada = aba === atual;
        return (
          <Pressable key={aba} style={s.aba} onPress={() => onTrocar(aba)} accessibilityRole="tab" accessibilityState={{ selected: marcada }}>
            <View style={s.rotulo}>
              <Text style={[s.texto, marcada && s.textoMarcado]}>{ROTULO_ABA[aba]}</Text>
              {aba === 'trade' && trade > 0 && (
                <View style={[s.contagem, s.contagemTrade]}>
                  <Text style={[s.contagemTexto, { color: cores.erroTexto }]}>{trade}</Text>
                </View>
              )}
              {aba === 'itens' && itens > 0 && (
                <View style={[s.contagem, itensComAviso > 0 && s.contagemAviso]}>
                  <Text style={[s.contagemTexto, itensComAviso > 0 && { color: cores.acentoTexto }]}>{itens}</Text>
                </View>
              )}
            </View>
            <View style={[s.sublinhado, marcada && s.sublinhadoMarcado]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  barra: { flexDirection: 'row', backgroundColor: cores.fundoCard, borderBottomWidth: 1, borderBottomColor: cores.borda },
  aba: { flex: 1, alignItems: 'center', paddingTop: espaco.md, gap: espaco.sm },
  rotulo: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 22 },
  texto: { ...tipografia.legenda, fontSize: 14, color: cores.textoSecundario },
  textoMarcado: { color: cores.primaria, fontWeight: '800' },
  contagem: { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: raio.pill, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  contagemAviso: { backgroundColor: cores.acentoMedio },
  contagemTrade: { backgroundColor: cores.erroMedio },
  contagemTexto: { fontSize: 11, fontWeight: '800', color: cores.primaria, fontVariant: ['tabular-nums'] },
  sublinhado: { height: 3, alignSelf: 'stretch', marginHorizontal: espaco.lg, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  sublinhadoMarcado: { backgroundColor: cores.primaria },
});
