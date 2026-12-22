import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import type { ErroDaAba } from '../../lib/api/fichaCliente';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { embalagensSeparadas, LEGENDA_MIX, type EmbalagemDoMix, type LinhaMixVisita, type Separacao } from '../../lib/sinergiaVisita';
import { cores, espaco, raio, tipografia } from '../../theme';
import { COR_SITUACAO } from './coresSinergia';

/**
 * Aba Mix da visita do vendedor (VISITA_VENDEDOR_MIX, docs/187; protótipo V1, tela Visita): o mix da
 * loja numa lista só, com a legenda, e o "+ FD 6" que separa uma embalagem para o pedido da visita.
 * Tudo do aparelho: mix guardado da última consulta, embalagem do catálogo baixado e a separação no
 * SQLite. Com o pedido da visita já emitido o "+" some (abre-se o pedido para mudar).
 */
export function AbaMixVisita({
  linhas,
  embalagens,
  separacao,
  noPedido,
  podeSeparar,
  carregando,
  erro,
  semSortimento,
  onMais,
  onRemover,
  onTentar,
}: {
  linhas: LinhaMixVisita[];
  embalagens: ReadonlyMap<string, EmbalagemDoMix>;
  separacao: Separacao;
  noPedido: ReadonlySet<string>;
  podeSeparar: boolean;
  carregando: boolean;
  erro: ErroDaAba;
  semSortimento: boolean;
  /** "+ FD 6": separa uma embalagem. */
  onMais: (l: LinhaMixVisita, emb: EmbalagemDoMix) => void;
  /** "No pedido" tocado de novo: tira o item da separação. */
  onRemover: (produtoId: string) => void;
  onTentar: () => void;
}) {
  if (carregando && linhas.length === 0) return <ActivityIndicator color={cores.primaria} style={{ marginTop: espaco.xl }} />;
  if (linhas.length === 0) {
    const texto = semSortimento
      ? 'Este cliente ainda não tem sortimento definido. O mix aparece quando a empresa cadastrar o sortimento da loja.'
      : erro === 'rede'
        ? 'Sem conexão e sem o mix guardado no celular: ele aparece quando a rede voltar.'
        : erro
          ? 'Não foi possível carregar o mix. Tente de novo.'
          : 'Nenhum item do mix para mostrar.';
    return (
      <View style={s.vazio}>
        <MaterialCommunityIcons name="view-grid-outline" size={36} color={cores.textoTerciario} />
        <Text style={s.vazioTexto}>{texto}</Text>
        {!!erro && !semSortimento && (
          <Pressable style={s.tentar} onPress={onTentar} accessibilityRole="button">
            <Text style={s.tentarTexto}>Tentar de novo</Text>
          </Pressable>
        )}
      </View>
    );
  }

  const presentes = LEGENDA_MIX.filter((l) => linhas.some((x) => x.situacao === l.situacao));
  const separados = Object.keys(separacao).length;

  return (
    <ScrollView contentContainerStyle={s.lista} testID="aba-mix-visita">
      <View style={s.topo}>
        <Text style={s.titulo}>{`${linhas.length} ${linhas.length === 1 ? 'item para olhar' : 'itens para olhar'} neste cliente`}</Text>
        <Text style={s.sub}>
          {podeSeparar
            ? separados
              ? `${separados} ${separados === 1 ? 'separado' : 'separados'} para o pedido da visita`
              : 'Toque no "+" para separar a embalagem no pedido da visita; tocar de novo remove'
            : 'O pedido desta visita já foi emitido. Para mudar, abra o pedido.'}
        </Text>
        <View style={s.legenda} accessibilityLabel="Legenda do mix">
          {presentes.map((l) => (
            <View key={l.situacao} style={s.legendaItem}>
              <View style={[s.bolinha, { backgroundColor: COR_SITUACAO[l.situacao].texto }]} />
              <Text style={s.legendaTexto}>{l.nome}</Text>
            </View>
          ))}
        </View>
      </View>

      {linhas.map((l) => {
        const emb = embalagens.get(l.produtoId) ?? { rotulo: 'UN', fator: 1, codigo_barras: null, preco: l.precoTabela };
        const sep = separacao[l.produtoId];
        const jaNoPedido = noPedido.has(l.produtoId);
        const cor = COR_SITUACAO[l.situacao];
        const preco = emb.preco != null ? ` · ${formatarMoeda(emb.preco)}` : '';
        return (
          <View key={l.produtoId} style={[s.item, !!sep && s.itemSeparado]} testID={`mix-visita-${l.produtoId}`}>
            <View style={[s.faixa, { backgroundColor: cor.texto }]} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.nome} numberOfLines={2}>{l.descricao}</Text>
              <Text style={[s.motivo, { color: l.situacao === 'COMPRA_SEMPRE' ? cores.textoSecundario : cor.texto }]}>{l.motivo}</Text>
              <Text style={s.embalagem}>{`${emb.rotulo}${preco}`}</Text>
              {!!sep && (
                <View style={s.separadoLinha}>
                  <Text style={s.separadoTexto}>{`${embalagensSeparadas(sep)} × ${sep.embalagem} no pedido da visita`}</Text>
                </View>
              )}
            </View>
            {jaNoPedido && !sep ? (
              <View style={s.noPedido}>
                <Text style={s.noPedidoTexto}>No pedido</Text>
              </View>
            ) : podeSeparar ? (
              // Alterna como no protótipo V1: "+ FD 6" separa, "No pedido" tocado de novo remove.
              <Pressable
                style={({ pressed }) => [sep ? s.maisContorno : s.mais, pressed && { opacity: 0.85 }]}
                onPress={() => (sep ? onRemover(l.produtoId) : onMais(l, emb))}
                accessibilityRole="button"
                accessibilityState={{ selected: !!sep }}
                accessibilityLabel={sep ? `Remover do pedido: ${l.descricao}` : `Adicionar ao pedido: ${emb.rotulo} de ${l.descricao}`}
              >
                <Text style={sep ? s.maisContornoTexto : s.maisTexto}>{sep ? 'No pedido' : `+ ${emb.rotulo}`}</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      <Text style={s.rodape}>O preço é o de tabela, só de referência: o pedido aplica o plano e a região do cliente.</Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  lista: { padding: espaco.lg, gap: espaco.sm, paddingBottom: espaco.xxl },
  topo: { gap: 4, marginBottom: espaco.xs },
  titulo: { ...tipografia.destaque, color: cores.texto },
  sub: { fontSize: 13, color: cores.textoSecundario },
  legenda: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.md, marginTop: espaco.xs },
  legendaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bolinha: { width: 8, height: 8, borderRadius: 4 },
  legendaTexto: { fontSize: 12, color: cores.textoSecundario },
  item: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingVertical: espaco.md, paddingRight: espaco.md, overflow: 'hidden' },
  itemSeparado: { backgroundColor: cores.primariaClara, borderColor: cores.primariaBorda },
  faixa: { width: 4, alignSelf: 'stretch', borderTopRightRadius: 2, borderBottomRightRadius: 2 },
  nome: { fontSize: 14, fontWeight: '700', color: cores.texto },
  motivo: { fontSize: 12, fontWeight: '600' },
  embalagem: { fontSize: 12, color: cores.textoSecundario },
  separadoLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, marginTop: 2 },
  separadoTexto: { fontSize: 12, fontWeight: '700', color: cores.primariaEscura },
  mais: { minWidth: 76, height: 38, paddingHorizontal: espaco.md, borderRadius: raio.sm, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center' },
  maisTexto: { fontSize: 13, fontWeight: '700', color: cores.onPrimaria },
  maisContorno: { minWidth: 76, height: 38, paddingHorizontal: espaco.md, borderRadius: raio.sm, borderWidth: 1, borderColor: cores.primaria, backgroundColor: cores.fundoCard, alignItems: 'center', justifyContent: 'center' },
  maisContornoTexto: { fontSize: 13, fontWeight: '700', color: cores.primaria },
  noPedido: { paddingHorizontal: espaco.md, height: 32, borderRadius: raio.pill, backgroundColor: cores.sucessoFundo, alignItems: 'center', justifyContent: 'center' },
  noPedidoTexto: { fontSize: 12, fontWeight: '700', color: cores.sucessoTexto },
  rodape: { fontSize: 12, color: cores.textoTerciario, textAlign: 'center', marginTop: espaco.sm },
  vazio: { alignItems: 'center', gap: espaco.md, padding: espaco.xl },
  vazioTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
  tentar: { paddingHorizontal: espaco.lg, paddingVertical: 10, borderRadius: raio.sm, backgroundColor: cores.primariaClara },
  tentarTexto: { fontWeight: '700', color: cores.primaria },
});
