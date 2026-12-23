import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/base/Texto';
import { buscarProdutosParaPedido } from '../../lib/api/produtosAuditoria';
import { comEmbalagemBipada, embalagemInicial } from '../../lib/condicoesVenda';
import { formatarMoeda, haQuantoTempo, mensagemErroPedido, paraCampo } from '../../lib/pedidoVenda';
import { useDebounce } from '../../lib/useDebounce';
import { cores, espaco, raio, tipografia } from '../../theme';
import type { ProdutoCatalogo } from '../../types/api';
import { dadosDoCatalogo, type CondicoesDoItem, type LinhaItem } from './linhas';
import { Miniatura } from './ui';

type Filtro = 'todos' | 'ultima' | 'estoque';

const numero = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const rotuloEmbalagem = (un: string | null | undefined, fator: number) => `${un ?? 'UN'}${fator > 1 ? ` ${numero(fator)}` : ''}`;

// Tabela de produtos do pedido (docs/121): busca por nome, código ou código de barras (da unidade ou
// da caixa); "+" inclui na embalagem padrão — ou na bipada; tocar na linha abre o detalhe do item.
export function AbaProdutos({
  condicoes,
  linhas,
  exigeCodigoErp,
  mostrarEstoque,
  ultimaCompra,
  onAdicionar,
  onSomar,
  onAbrir,
  onRepetir,
  onCatalogoDoAparelho,
}: {
  condicoes: CondicoesDoItem;
  linhas: LinhaItem[];
  exigeCodigoErp: boolean;
  mostrarEstoque: boolean;
  // Produto → quantidade da última compra do cliente.
  ultimaCompra: Map<string, number>;
  onAdicionar: (produto: ProdutoCatalogo) => void;
  onSomar: (produtoId: string, sinal: 1 | -1) => void;
  onAbrir: (produto: ProdutoCatalogo) => void;
  onRepetir: (() => void) | null;
  onCatalogoDoAparelho: (atualizadoEm: string | null) => void;
}) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const termo = useDebounce(busca, 300);
  const query = useInfiniteQuery({
    queryKey: ['produtos-catalogo', 'pedido-venda', termo],
    queryFn: async ({ pageParam }) => {
      const r = await buscarProdutosParaPedido(termo, pageParam);
      onCatalogoDoAparelho(r.doCache ? (r.atualizadoEm ?? null) : null);
      return r;
    },
    initialPageParam: 1,
    getNextPageParam: (ultima) => (ultima.paginaAtual < ultima.ultimaPagina ? ultima.paginaAtual + 1 : undefined),
  });
  const doCache = query.data?.pages[0]?.doCache ?? false;
  const atualizadoEm = query.data?.pages[0]?.atualizadoEm;

  const produtos = useMemo(() => {
    const todos = (query.data?.pages ?? []).flatMap((p) => p.produtos);
    if (filtro === 'ultima') return todos.filter((p) => ultimaCompra.has(p.id));
    if (filtro === 'estoque') return todos.filter((p) => (dadosDoCatalogo(p, condicoes).naFilial.estoque ?? 0) > 0);
    return todos;
  }, [query.data, filtro, ultimaCompra, condicoes]);

  const filtros: [Filtro, string][] = [
    ['todos', 'Todos'],
    ...(ultimaCompra.size ? ([['ultima', 'Da última compra']] as [Filtro, string][]) : []),
    ...(mostrarEstoque ? ([['estoque', 'Com estoque']] as [Filtro, string][]) : []),
  ];
  const porId = new Map(linhas.map((l) => [l.produtoId, l]));

  return (
    <View style={{ flex: 1 }}>
      <View style={s.topo}>
        <View style={s.busca}>
          <MaterialCommunityIcons name="magnify" size={20} color={cores.textoSecundario} />
          <TextInput
            style={s.buscaInput}
            value={busca}
            onChangeText={setBusca}
            placeholder="Nome, código ou código de barras"
            placeholderTextColor={cores.textoTerciario}
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Buscar produto"
          />
          {!!busca && (
            <Pressable onPress={() => setBusca('')} hitSlop={10} accessibilityLabel="Limpar a busca">
              <MaterialCommunityIcons name="close-circle" size={18} color={cores.textoTerciario} />
            </Pressable>
          )}
        </View>
        {filtros.length > 1 && (
          <View style={s.filtros}>
            {filtros.map(([id, rotulo]) => (
              <Pressable
                key={id}
                style={[s.filtro, filtro === id && s.filtroMarcado]}
                onPress={() => setFiltro(id)}
                accessibilityRole="button"
                accessibilityState={{ selected: filtro === id }}
              >
                <Text style={[s.filtroTexto, filtro === id && s.filtroTextoMarcado]}>{rotulo}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {doCache && (
          <Text style={s.cache}>
            Sem internet: catálogo do aparelho{atualizadoEm ? `, de ${haQuantoTempo(atualizadoEm)}` : ''}. O preço é conferido de novo no envio.
          </Text>
        )}
      </View>

      {query.isLoading ? (
        <ActivityIndicator style={{ marginTop: espaco.xl }} color={cores.primaria} />
      ) : (
        <FlatList
          data={produtos}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: espaco.xl }}
          ItemSeparatorComponent={() => <View style={s.separador} />}
          onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && filtro === 'todos' && void query.fetchNextPage()}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={
            onRepetir && filtro === 'ultima' ? (
              <Pressable style={s.repetir} onPress={onRepetir} accessibilityRole="button">
                <MaterialCommunityIcons name="repeat" size={20} color={cores.primaria} />
                <View style={{ flex: 1 }}>
                  <Text style={s.repetirTitulo}>Repetir a última compra</Text>
                  <Text style={s.repetirSub}>Inclui os {ultimaCompra.size} itens no preço de hoje</Text>
                </View>
              </Pressable>
            ) : null
          }
          ListEmptyComponent={
            <View style={s.vazio}>
              <Text style={s.vazioTitulo}>{query.isError ? 'Não deu para buscar' : 'Nada encontrado'}</Text>
              <Text style={s.vazioTexto}>
                {query.isError ? mensagemErroPedido(query.error, 'Confira a internet e tente de novo.') : 'Tente outra palavra ou o código do produto.'}
              </Text>
            </View>
          }
          ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator style={{ margin: espaco.lg }} color={cores.primaria} /> : null}
          renderItem={({ item: p }) => (
            <LinhaProduto
              produto={comEmbalagemBipada(p, termo)}
              linha={porId.get(p.id)}
              condicoes={condicoes}
              exigeCodigoErp={exigeCodigoErp}
              mostrarEstoque={mostrarEstoque}
              ultima={ultimaCompra.get(p.id)}
              onAdicionar={onAdicionar}
              onSomar={onSomar}
              onAbrir={onAbrir}
            />
          )}
        />
      )}
    </View>
  );
}

function LinhaProduto({
  produto: p,
  linha,
  condicoes,
  exigeCodigoErp,
  mostrarEstoque,
  ultima,
  onAdicionar,
  onSomar,
  onAbrir,
}: {
  produto: ProdutoCatalogo;
  linha: LinhaItem | undefined;
  condicoes: CondicoesDoItem;
  exigeCodigoErp: boolean;
  mostrarEstoque: boolean;
  ultima: number | undefined;
  onAdicionar: (produto: ProdutoCatalogo) => void;
  onSomar: (produtoId: string, sinal: 1 | -1) => void;
  onAbrir: (produto: ProdutoCatalogo) => void;
}) {
  const { preco, naFilial } = dadosDoCatalogo(p, condicoes);
  const emb = embalagemInicial(p.embalagens);
  const fator = emb && emb.fator > 0 ? emb.fator : 1;
  const semPreco = preco.precoTabela === null;
  const semCodigo = exigeCodigoErp && !p.codigo_externo;
  const travado = naFilial.bloqueado || semPreco || semCodigo;
  const estoque = naFilial.estoque;
  const linhaEmb = linha ? linha.embalagens.find((e) => e.codigo_barras === linha.embalagem) : null;

  return (
    <View style={[s.linha, linha && s.linhaNoPedido]}>
      <Pressable style={s.toque} onPress={() => !travado && onAbrir(p)} disabled={travado} accessibilityRole="button" accessibilityLabel={`Abrir ${p.descricao}`}>
        <Miniatura descricao={p.descricao} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={[s.nome, travado && { color: cores.textoTerciario }]} numberOfLines={2}>
            {p.descricao}
          </Text>
          <Text style={s.codigo} numberOfLines={1}>
            {[p.codigo_externo ?? p.codigo_barras, p.marca?.descricao, naFilial.multiplo && naFilial.multiplo > 1 ? `múltiplo ${numero(naFilial.multiplo)}` : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <View style={s.status}>
            {naFilial.bloqueado ? (
              <Ponto cor={cores.erro} texto="Bloqueado nesta filial" />
            ) : mostrarEstoque && estoque !== null ? (
              <Ponto cor={estoque <= 0 ? cores.erro : estoque < 30 ? cores.acento : cores.sucesso} texto={estoque <= 0 ? 'Sem estoque' : `${numero(estoque)} un`} />
            ) : null}
            {ultima !== undefined && <Text style={s.codigo}>Última compra: {numero(ultima)} un</Text>}
            {p.novo === true && (
              <View style={s.seloNovo} accessibilityLabel="Produto novo">
                <Text style={s.seloNovoTexto}>NOVO</Text>
              </View>
            )}
          </View>
        </View>
      </Pressable>
      <View style={s.direita}>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[s.preco, travado && { color: cores.textoTerciario }]}>{semPreco ? '—' : formatarMoeda(preco.precoTabela)}</Text>
          {!semPreco && fator > 1 && (
            <Text style={s.precoEmb}>
              {rotuloEmbalagem(emb?.unidade, fator)} {formatarMoeda(preco.precoTabela! * fator)}
            </Text>
          )}
        </View>
        {travado ? (
          <View style={s.travado}>
            <Text style={s.travadoTexto}>{naFilial.bloqueado ? 'Bloqueado' : semPreco ? 'Sem preço' : 'Sem código ERP'}</Text>
          </View>
        ) : linha ? (
          <View style={s.contador}>
            <Pressable style={s.contadorBotao} onPress={() => onSomar(p.id, -1)} hitSlop={6} accessibilityLabel={`Diminuir ${p.descricao}`}>
              <MaterialCommunityIcons name="minus" size={18} color={cores.onPrimaria} />
            </Pressable>
            <Text style={s.contadorTexto}>
              {linha.quantidade} {linhaEmb?.unidade ?? (linha.fator > 1 ? `×${paraCampo(linha.fator)}` : 'UN')}
            </Text>
            <Pressable style={s.contadorBotao} onPress={() => onSomar(p.id, 1)} hitSlop={6} accessibilityLabel={`Somar ${p.descricao}`}>
              <MaterialCommunityIcons name="plus" size={18} color={cores.onPrimaria} />
            </Pressable>
          </View>
        ) : (
          <Pressable style={s.incluir} onPress={() => onAdicionar(p)} accessibilityRole="button" accessibilityLabel={`Incluir ${p.descricao}`}>
            <MaterialCommunityIcons name="plus" size={16} color={cores.primaria} />
            <Text style={s.incluirTexto}>{rotuloEmbalagem(emb?.unidade, fator)}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function Ponto({ cor, texto }: { cor: string; texto: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: cor }} />
      <Text style={s.codigo}>{texto}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  topo: { paddingHorizontal: espaco.lg, paddingTop: espaco.md, paddingBottom: espaco.sm, gap: espaco.sm, backgroundColor: cores.fundo },
  busca: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: espaco.md, height: 46 },
  buscaInput: { ...tipografia.corpo, flex: 1, color: cores.texto, paddingVertical: 0 },
  filtros: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  filtro: { paddingHorizontal: espaco.md, height: 32, justifyContent: 'center', borderRadius: raio.pill, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard },
  filtroMarcado: { backgroundColor: cores.texto, borderColor: cores.texto },
  filtroTexto: { ...tipografia.legenda, fontSize: 13, color: cores.textoSecundario },
  filtroTextoMarcado: { color: cores.branco },
  cache: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.acentoTexto },
  separador: { height: 1, backgroundColor: cores.divisor },
  linha: { flexDirection: 'row', gap: espaco.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.md, backgroundColor: cores.fundoCard },
  linhaNoPedido: { backgroundColor: cores.primariaClara },
  toque: { flex: 1, flexDirection: 'row', gap: espaco.md, minWidth: 0 },
  nome: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  codigo: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  status: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: espaco.md, rowGap: 2, marginTop: 2 },
  direita: { alignItems: 'flex-end', justifyContent: 'space-between', gap: espaco.sm },
  preco: { ...tipografia.destaque, color: cores.texto, fontVariant: ['tabular-nums'] },
  precoEmb: { ...tipografia.corpoSecundario, fontSize: 11, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  incluir: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 36, paddingHorizontal: espaco.md, borderRadius: raio.pill, borderWidth: 1.5, borderColor: cores.primaria },
  incluirTexto: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
  contador: { flexDirection: 'row', alignItems: 'center', height: 36, borderRadius: raio.pill, backgroundColor: cores.primaria },
  contadorBotao: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  contadorTexto: { ...tipografia.legenda, fontSize: 13, color: cores.onPrimaria, minWidth: 40, textAlign: 'center', fontVariant: ['tabular-nums'] },
  travado: { height: 32, paddingHorizontal: espaco.md, justifyContent: 'center', borderRadius: raio.pill, backgroundColor: cores.erroFundo },
  travadoTexto: { ...tipografia.legenda, color: cores.erroTexto },
  seloNovo: { paddingHorizontal: 6, height: 18, justifyContent: 'center', borderRadius: raio.sm, backgroundColor: cores.sucessoFundo },
  seloNovoTexto: { ...tipografia.legenda, fontSize: 10, color: cores.sucessoTexto },
  repetir: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, margin: espaco.lg, marginTop: espaco.xs, padding: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara },
  repetirTitulo: { ...tipografia.destaque, color: cores.primaria },
  repetirSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.primaria },
  vazio: { alignItems: 'center', padding: espaco.xl, gap: espaco.xs },
  vazioTitulo: { ...tipografia.destaque, color: cores.texto },
  vazioTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
});
