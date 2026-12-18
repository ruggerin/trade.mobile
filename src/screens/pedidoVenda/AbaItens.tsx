import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import type { PontoConferencia } from '../../lib/conferenciaPedido';
import { formatarMoeda, numeroDigitado, paraCampo } from '../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import { unidadesDaLinha, type LinhaItem } from './linhas';
import { Aviso, NIVEL } from './ui';
import type { BrindeDaCampanha } from '../../lib/campanhasVenda';
import { numeroCampanha } from '../../lib/campanhasVenda';

// O que já está no pedido (docs/121). Tocar abre o detalhe para ajustar quantidade, embalagem e preço.
// Com o pedido por foto ligado (docs/134), o vazio oferece "Pedido por foto" e os itens que vieram da
// leitura levam o ícone da câmera.
// Com a sugestão de pedido (docs/139, só no modo vendedor), o vazio vira os três caminhos do
// protótipo aprovado (#434): "Sugestão de pedido" (principal), "Pedido por foto" (se ligado) e
// "Escolher produtos". O "Repetir a compra de …" mora na aba "Repetir última compra" da sugestão.
export function AbaItens({
  linhas,
  avisos,
  editavel,
  ultimaCompra,
  onAbrir,
  onIrProdutos,
  onRepetir,
  onPedidoPorFoto,
  daFoto,
  avisoFoto,
  onSugestao,
  avisoSugestao,
  brindes = [],
  precoAplicado,
}: {
  linhas: LinhaItem[];
  avisos: Map<string, PontoConferencia[]>;
  editavel: boolean;
  ultimaCompra: { quando: string; itens: number; fora: number } | null;
  onAbrir: (produtoId: string) => void;
  onIrProdutos: () => void;
  onRepetir: () => void;
  // null = sem o pedido por foto (parâmetro desligado ou sem permissão de criar pedido).
  onPedidoPorFoto?: (() => void) | null;
  daFoto?: Set<string>;
  avisoFoto?: string | null;
  // null = sem a sugestão (parâmetro desligado, fora do modo vendedor): o vazio fica como antes.
  onSugestao?: (() => void) | null;
  avisoSugestao?: string | null;
  // Campanhas de venda (docs/160): brindes que entram como bonificação e o preço com a campanha.
  brindes?: BrindeDaCampanha[];
  precoAplicado?: (produtoId: string) => number | null;
}) {
  if (linhas.length === 0 && editavel && onSugestao) {
    return (
      <ScrollView contentContainerStyle={{ padding: espaco.lg, gap: espaco.md }}>
        <View style={{ gap: 2, marginBottom: espaco.xs }}>
          <Text style={s.vazioTitulo}>Nenhum item ainda</Text>
          <Text style={[s.vazioTexto, { textAlign: 'left' }]}>Escolha como montar o pedido.</Text>
        </View>
        <Pressable
          style={[s.caminho, s.caminhoPrincipal]}
          onPress={onSugestao}
          accessibilityRole="button"
          accessibilityLabel="Sugestão de pedido. Itens pelo giro, frequência e mix do cliente."
        >
          <View style={[s.caminhoIcone, { backgroundColor: cores.ticketChip }]}>
            <MaterialCommunityIcons name="creation" size={26} color={cores.onPrimaria} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={[s.caminhoTitulo, { color: cores.onPrimaria }]}>Sugestão de pedido</Text>
            <Text style={[s.caminhoSub, { color: cores.primariaMedia }]}>Itens pelo giro, frequência e mix do cliente. Também repete a última compra.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={cores.onPrimaria} />
        </Pressable>
        {onPedidoPorFoto && (
          <Pressable style={s.caminho} onPress={onPedidoPorFoto} accessibilityRole="button" accessibilityLabel="Pedido por foto. Fotografe a lista ou o talão.">
            <View style={s.caminhoIcone}>
              <MaterialCommunityIcons name="camera-outline" size={26} color={cores.primaria} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={s.caminhoTitulo}>Pedido por foto</Text>
              <Text style={s.caminhoSub}>Fotografe a lista ou o talão. A leitura monta os itens para você conferir.</Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={22} color={cores.textoTerciario} />
          </Pressable>
        )}
        <Pressable style={s.caminho} onPress={onIrProdutos} accessibilityRole="button" accessibilityLabel="Escolher produtos. Busque por nome, código ou leia o código de barras.">
          <View style={s.caminhoIcone}>
            <MaterialCommunityIcons name="magnify" size={26} color={cores.primaria} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={s.caminhoTitulo}>Escolher produtos</Text>
            <Text style={s.caminhoSub}>Busque por nome, código ou leia o código de barras.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={cores.textoTerciario} />
        </Pressable>
      </ScrollView>
    );
  }

  if (linhas.length === 0) {
    return (
      <View style={s.vazio}>
        <MaterialCommunityIcons name="cart-outline" size={40} color={cores.textoTerciario} />
        <Text style={s.vazioTitulo}>Nenhum item ainda</Text>
        <Text style={s.vazioTexto}>
          {onPedidoPorFoto ? 'Escolha como montar o pedido.' : 'Escolha na tabela de produtos ou repita a última compra do cliente.'}
        </Text>
        {editavel && (
          <View style={{ alignSelf: 'stretch', gap: espaco.sm, marginTop: espaco.md }}>
            {onPedidoPorFoto && (
              <Pressable style={s.cartaoFoto} onPress={onPedidoPorFoto} accessibilityRole="button" accessibilityLabel="Pedido por foto. Fotografe a lista ou o talão.">
                <View style={s.cartaoFotoIcone}>
                  <MaterialCommunityIcons name="camera-outline" size={24} color={cores.onPrimaria} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={s.cartaoFotoTitulo}>Pedido por foto</Text>
                  <Text style={s.cartaoFotoSub}>Fotografe a lista ou o talão. A leitura monta os itens para você conferir.</Text>
                </View>
                <MaterialCommunityIcons name="chevron-right" size={22} color={cores.primaria} />
              </Pressable>
            )}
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
      {!!avisoFoto && (
        <Aviso nivel="ok" icone="camera-outline">
          {avisoFoto}
        </Aviso>
      )}
      {!!avisoSugestao && (
        <Aviso nivel="ok" icone="creation">
          {avisoSugestao}
        </Aviso>
      )}
      <View style={s.lista}>
        {linhas.map((l, i) => {
          const emb = l.embalagens.find((e) => e.codigo_barras === l.embalagem);
          const un = unidadesDaLinha(l);
          const informado = numeroDigitado(l.preco);
          const preco = precoAplicado?.(l.produtoId) ?? informado;
          const daCampanha = preco < informado - 1e-9;
          const digitado = !daCampanha && Math.abs(preco - l.precoTabela) > 0.000001;
          const lista = avisos.get(l.produtoId) ?? [];
          return (
            <Pressable
              key={l.produtoId}
              style={({ pressed }) => [s.linha, i > 0 && s.divisor, pressed && { backgroundColor: cores.fundo }]}
              onPress={() => onAbrir(l.produtoId)}
              accessibilityRole="button"
              accessibilityLabel={`${l.descricao}${daFoto?.has(l.produtoId) ? ' (veio da foto)' : ''}, ${l.quantidade} ${emb?.unidade ?? ''}, ${formatarMoeda(un * preco)}`}
            >
              <View style={s.qtd}>
                <Text style={s.qtdNumero}>{l.quantidade}</Text>
                <Text style={s.qtdEmb}>{emb?.unidade ?? (l.fator > 1 ? `×${paraCampo(l.fator)}` : 'UN')}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <View style={s.nomeLinha}>
                  {daFoto?.has(l.produtoId) && (
                    <MaterialCommunityIcons name="camera-outline" size={15} color={cores.primaria} accessibilityLabel="Veio da foto" accessible style={{ marginTop: 1 }} />
                  )}
                  <Text style={[s.nome, { flex: 1 }]} numberOfLines={2}>
                    {l.descricao}
                  </Text>
                </View>
                <Text style={s.detalhe}>
                  {l.fator > 1 ? `${paraCampo(un)} un × ` : ''}
                  {formatarMoeda(preco)}
                  {digitado ? ' · preço digitado' : ''}
                  {daCampanha ? ' · preço da campanha' : ''}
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
      {brindes.length > 0 && (
        <View style={s.lista} accessibilityLabel="Brindes da campanha">
          {brindes.map((b, i) => (
            <View key={`${b.campanhaId}:${b.produtoId}`} style={[s.linha, i > 0 && s.divisor]}>
              <View style={[s.qtd, { backgroundColor: cores.sucessoFundo }]}>
                <Text style={[s.qtdNumero, { color: cores.sucessoTexto }]}>{numeroCampanha(b.quantidade)}</Text>
                <Text style={[s.qtdEmb, { color: cores.sucessoTexto }]}>UN</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text style={s.nome} numberOfLines={2}>
                  {b.descricao}
                </Text>
                <Text style={s.detalhe}>Brinde, como bonificação. Motivo: {b.motivo}</Text>
              </View>
              <Text style={[s.subtotal, { color: cores.sucessoTexto }]}>R$ 0,00</Text>
            </View>
          ))}
        </View>
      )}
      {editavel && (
        <Pressable style={s.adicionar} onPress={onIrProdutos} accessibilityRole="button">
          <MaterialCommunityIcons name="plus" size={20} color={cores.primaria} />
          <Text style={[s.botaoTexto, { color: cores.primaria }]}>Adicionar produto</Text>
        </Pressable>
      )}
      {editavel && onPedidoPorFoto && (
        <Pressable style={s.adicionar} onPress={onPedidoPorFoto} accessibilityRole="button">
          <MaterialCommunityIcons name="camera-outline" size={20} color={cores.primaria} />
          <Text style={[s.botaoTexto, { color: cores.primaria }]}>Pedido por foto</Text>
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
  nomeLinha: { flexDirection: 'row', gap: 5, alignItems: 'flex-start' },
  cartaoFoto: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, borderRadius: raio.lg, borderWidth: 2, borderColor: cores.primaria, backgroundColor: cores.primariaClara },
  cartaoFotoIcone: { width: 44, height: 44, borderRadius: raio.md, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center' },
  cartaoFotoTitulo: { ...tipografia.destaque, color: cores.primariaEscura },
  cartaoFotoSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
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
  caminho: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.lg, borderRadius: raio.lg, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda },
  caminhoPrincipal: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  caminhoIcone: { width: 48, height: 48, borderRadius: raio.md, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  caminhoTitulo: { ...tipografia.destaque, fontSize: 16, color: cores.texto },
  caminhoSub: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
});
