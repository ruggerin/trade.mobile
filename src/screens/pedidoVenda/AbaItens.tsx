import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { PontoConferencia } from '../../lib/conferenciaPedido';
import { formatarMoeda, numeroDigitado, paraCampo } from '../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import { unidadesDaLinha, type LinhaItem } from './linhas';
import { NIVEL } from './ui';

// O que já está no pedido (docs/121). Tocar abre o detalhe para ajustar quantidade, embalagem e preço.
export function AbaItens({
  linhas,
  avisos,
  editavel,
  ultimaCompra,
  onAbrir,
  onIrProdutos,
  onRepetir,
}: {
  linhas: LinhaItem[];
  avisos: Map<string, PontoConferencia[]>;
  editavel: boolean;
  ultimaCompra: { quando: string; itens: number; fora: number } | null;
  onAbrir: (produtoId: string) => void;
  onIrProdutos: () => void;
  onRepetir: () => void;
}) {
  if (linhas.length === 0) {
    return (
      <View style={s.vazio}>
        <MaterialCommunityIcons name="cart-outline" size={40} color={cores.textoTerciario} />
        <Text style={s.vazioTitulo}>Nenhum item ainda</Text>
        <Text style={s.vazioTexto}>Escolha na tabela de produtos ou repita a última compra do cliente.</Text>
        {editavel && (
          <View style={{ alignSelf: 'stretch', gap: espaco.sm, marginTop: espaco.md }}>
            <Pressable style={s.botao} onPress={onIrProdutos} accessibilityRole="button">
              <Text style={s.botaoTexto}>Escolher produtos</Text>
            </Pressable>
            {ultimaCompra && ultimaCompra.itens > 0 && (
              <Pressable style={[s.botao, s.botaoSuave]} onPress={onRepetir} accessibilityRole="button">
                <MaterialCommunityIcons name="repeat" size={18} color={cores.primaria} />
                <Text style={[s.botaoTexto, { color: cores.primaria }]}>
                  Repetir a compra de {ultimaCompra.quando} ({ultimaCompra.itens} {ultimaCompra.itens === 1 ? 'item' : 'itens'})
                </Text>
              </Pressable>
            )}
            {ultimaCompra && ultimaCompra.fora > 0 && (
              <Text style={[s.vazioTexto, { fontSize: 12 }]}>{ultimaCompra.fora} da última compra estão fora de venda e ficam de fora.</Text>
            )}
          </View>
        )}
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: espaco.lg, gap: espaco.md }}>
      <View style={s.lista}>
        {linhas.map((l, i) => {
          const emb = l.embalagens.find((e) => e.codigo_barras === l.embalagem);
          const un = unidadesDaLinha(l);
          const preco = numeroDigitado(l.preco);
          const digitado = Math.abs(preco - l.precoTabela) > 0.000001;
          const lista = avisos.get(l.produtoId) ?? [];
          return (
            <Pressable
              key={l.produtoId}
              style={({ pressed }) => [s.linha, i > 0 && s.divisor, pressed && { backgroundColor: cores.fundo }]}
              onPress={() => onAbrir(l.produtoId)}
              accessibilityRole="button"
              accessibilityLabel={`${l.descricao}, ${l.quantidade} ${emb?.unidade ?? ''}, ${formatarMoeda(un * preco)}`}
            >
              <View style={s.qtd}>
                <Text style={s.qtdNumero}>{l.quantidade}</Text>
                <Text style={s.qtdEmb}>{emb?.unidade ?? (l.fator > 1 ? `×${paraCampo(l.fator)}` : 'UN')}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text style={s.nome} numberOfLines={2}>
                  {l.descricao}
                </Text>
                <Text style={s.detalhe}>
                  {l.fator > 1 ? `${paraCampo(un)} un × ` : ''}
                  {formatarMoeda(preco)}
                  {digitado ? ' · preço digitado' : ''}
                </Text>
                {lista.map((a, j) => (
                  <View key={j} style={s.aviso}>
                    <MaterialCommunityIcons name={NIVEL[a.nivel].icone} size={14} color={NIVEL[a.nivel].cor} />
                    <Text style={[s.avisoTexto, { color: NIVEL[a.nivel].cor }]}>{a.texto}</Text>
                  </View>
                ))}
              </View>
              <Text style={s.subtotal}>{formatarMoeda(un * preco)}</Text>
            </Pressable>
          );
        })}
      </View>
      {editavel && (
        <Pressable style={s.adicionar} onPress={onIrProdutos} accessibilityRole="button">
          <MaterialCommunityIcons name="plus" size={20} color={cores.primaria} />
          <Text style={[s.botaoTexto, { color: cores.primaria }]}>Adicionar produto</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  lista: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, overflow: 'hidden' },
  linha: { flexDirection: 'row', gap: espaco.md, padding: espaco.md, alignItems: 'flex-start' },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  qtd: { width: 52, paddingVertical: 6, borderRadius: raio.md, backgroundColor: cores.primariaClara, alignItems: 'center' },
  qtdNumero: { ...tipografia.subtitulo, color: cores.primaria, fontVariant: ['tabular-nums'] },
  qtdEmb: { fontSize: 10, fontWeight: '700', color: cores.primaria, letterSpacing: 0.3 },
  nome: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  detalhe: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  aviso: { flexDirection: 'row', gap: 5, alignItems: 'flex-start' },
  avisoTexto: { ...tipografia.corpoSecundario, fontSize: 12, fontWeight: '600', flex: 1 },
  subtotal: { ...tipografia.destaque, color: cores.texto, fontVariant: ['tabular-nums'] },
  adicionar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, height: 48, borderRadius: raio.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: cores.primariaBorda },
  vazio: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: espaco.xl, gap: espaco.sm },
  vazioTitulo: { ...tipografia.subtitulo, color: cores.texto },
  vazioTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
  botao: { flexDirection: 'row', gap: espaco.sm, alignItems: 'center', justifyContent: 'center', height: 48, borderRadius: raio.md, backgroundColor: cores.primaria, paddingHorizontal: espaco.lg },
  botaoSuave: { backgroundColor: cores.primariaClara },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
});
