import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useInfiniteQuery } from '@tanstack/react-query';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buscarProdutosParaPedido } from '../../../lib/api/produtosAuditoria';
import { comEmbalagemBipada } from '../../../lib/condicoesVenda';
import type { PontoConferencia } from '../../../lib/conferenciaPedido';
import { formatarMoeda, haQuantoTempo, mensagemErroPedido, numeroDigitado } from '../../../lib/pedidoVenda';
import { useDebounce } from '../../../lib/useDebounce';
import { cores, espaco, raio, tipografia } from '../../../theme';
import type { EmbalagemProduto, ProdutoCatalogo } from '../../../types/api';
import { EscolhaCondicao } from '../EscolhaCondicao';
import { dadosDoCatalogo, type CondicoesDoItem, type LinhaItem } from '../linhas';
import {
  embalagemCurta,
  embalagemDoCard,
  embalagemPorExtenso,
  faixaEstoque,
  filtrarProdutos,
  fotoDoProduto,
  subtotalDaLinha,
  textoEstoque,
  type FaixaEstoque,
  type FiltroProdutos,
} from './produtoVendedor';
import type { InfoCampanhaCard, SituacaoDaLinha } from '../../../lib/pedidoCampanhaFlex';
import type { ContextoSimilares } from '../../../lib/api/similares';
import { podeVerSimilar } from '../similares';
import { FolhaSimilares } from './FolhaSimilares';

// Aba Produtos do pedido no modo vendedor (docs/140, #439; protótipo "11 · Produtos no pedido"):
// cards com foto, código, EAN, embalagem por extenso, preço da embalagem e da unidade, selo do mix
// do cliente, legenda de estoque, trocar embalagem e − quantidade +. Menu ⋮ com detalhes, histórico
// de compra e Remover. O modo promotor segue com a AbaProdutos de antes.

export interface AcoesProdutosVendedor {
  onIncluir: (produto: ProdutoCatalogo, embalagem: EmbalagemProduto | null) => void;
  onSomar: (produtoId: string, sinal: 1 | -1) => void;
  onTrocarEmbalagem: (produtoId: string, embalagem: EmbalagemProduto) => void;
  onAbrir: (produto: ProdutoCatalogo) => void;
  onHistorico: (produto: ProdutoCatalogo) => void;
  onRemover: (produtoId: string) => void;
}

export const ESTOQUE_VISUAL: Record<FaixaEstoque, { icone: keyof typeof MaterialCommunityIcons.glyphMap; cor: string; fundo: string; legenda: string }> = {
  ok: { icone: 'circle', cor: cores.sucesso, fundo: cores.sucessoFundo, legenda: 'Estoque ok' },
  baixo: { icone: 'circle-half-full', cor: cores.acentoTexto, fundo: cores.acentoClaro, legenda: 'Estoque baixo' },
  sem: { icone: 'circle-outline', cor: cores.erroTexto, fundo: cores.erroFundo, legenda: 'Sem estoque' },
};

export function AbaProdutosVendedor(
  props: AcoesProdutosVendedor & {
    condicoes: CondicoesDoItem;
    linhas: LinhaItem[];
    exigeCodigoErp: boolean;
    mostrarEstoque: boolean;
    // Produtos que o cliente compra (GET /compras-produtos; sem ele, os da última compra).
    mix: Set<string>;
    avisos: Map<string, PontoConferencia[]>;
    onRepetir: (() => void) | null;
    quantosRepetir: number;
    onPedidoPorFoto: (() => void) | null;
    // Sugestão de pedido (docs/139): só com PEDIDO_VENDA_SUGESTAO ligado e a rota registrada.
    onSugestao?: (() => void) | null;
    onCatalogoDoAparelho: (atualizadoEm: string | null) => void;
    // Campanhas de venda (docs/160): selo, faixas e brinde no card; null = parâmetro desligado.
    campanhas?: {
      infoCard: (produtoId: string, fator: number, unidade: string) => InfoCampanhaCard | null;
      porProduto: Map<string, SituacaoDaLinha> | null;
    } | null;
    // Produtos em ruptura na loja (aba Trade, docs/161): só um ícone vermelho na foto.
    rupturas?: ReadonlySet<string>;
    // "Ver similar" no produto sem estoque (docs/193 §4); null = PEDIDO_VENDA_SIMILARES desligado.
    // `onTrocar`: o produto que está no pedido vira o similar com a mesma quantidade; fora do pedido,
    // o similar entra como item novo.
    similares?: { contexto: ContextoSimilares; onTrocar: (produtoIdAntigo: string, similar: ProdutoCatalogo) => void } | null;
  },
) {
  const { condicoes, linhas, exigeCodigoErp, mostrarEstoque, mix, avisos, onRepetir, quantosRepetir, onPedidoPorFoto, onSugestao, onCatalogoDoAparelho, campanhas } = props;
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroProdutos>('todos');
  const [menu, setMenu] = useState<ProdutoCatalogo | null>(null);
  const [similarDe, setSimilarDe] = useState<ProdutoCatalogo | null>(null);
  const [trocando, setTrocando] = useState<{ produto: ProdutoCatalogo; embalagens: EmbalagemProduto[]; marcada: string | null } | null>(null);
  // Embalagem escolhida antes de incluir o produto (depois de incluir, vale a da linha).
  const [escolhidas, setEscolhidas] = useState<Record<string, string>>({});
  const termo = useDebounce(busca, 300);

  // Os cards são memorizados: as ações passam por uma ref para nunca usar um estado velho da tela.
  const acoes = useRef<AcoesProdutosVendedor>(props);
  acoes.current = props;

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

  const produtos = useMemo(
    () =>
      filtrarProdutos(
        (query.data?.pages ?? []).flatMap((p) => p.produtos).map((p) => comEmbalagemBipada(p, termo)),
        filtro,
        mix,
        (p) => dadosDoCatalogo(p, condicoes).naFilial.estoque,
      ),
    [query.data, filtro, mix, condicoes, termo],
  );
  const porId = useMemo(() => new Map(linhas.map((l) => [l.produtoId, l])), [linhas]);

  const filtros: [FiltroProdutos, string][] = [
    ['todos', 'Todos'],
    ...(mix.size ? ([['mix', 'Mix do cliente']] as [FiltroProdutos, string][]) : []),
    ...(mostrarEstoque ? ([['estoque', 'Com estoque']] as [FiltroProdutos, string][]) : []),
  ];

  const abrirMenu = useCallback((p: ProdutoCatalogo) => setMenu(p), []);
  const verSimilar = useCallback((p: ProdutoCatalogo) => setSimilarDe(p), []);
  const similaresLigado = !!props.similares;
  const temNovo = produtos.some((p) => p.novo === true);
  const trocarEmbalagem = useCallback((p: ProdutoCatalogo, embalagens: EmbalagemProduto[], marcada: string | null) => setTrocando({ produto: p, embalagens, marcada }), []);
  const incluir = useCallback(
    (p: ProdutoCatalogo, e: EmbalagemProduto | null) => acoes.current.onIncluir(p, e),
    [],
  );
  const somar = useCallback((id: string, sinal: 1 | -1) => acoes.current.onSomar(id, sinal), []);
  const abrir = useCallback((p: ProdutoCatalogo) => acoes.current.onAbrir(p), []);

  const linhaDoMenu = menu ? porId.get(menu.id) : undefined;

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
        {!!onSugestao && (
          <Pressable style={s.atalho} onPress={onSugestao} accessibilityRole="button">
            <MaterialCommunityIcons name="creation" size={18} color={cores.primaria} />
            <Text style={s.atalhoTexto}>Ver sugestão de pedido</Text>
          </Pressable>
        )}
        {onPedidoPorFoto && (
          <Pressable style={s.atalho} onPress={onPedidoPorFoto} accessibilityRole="button">
            <MaterialCommunityIcons name="camera-outline" size={18} color={cores.primaria} />
            <Text style={s.atalhoTexto}>Pedido por foto</Text>
          </Pressable>
        )}
        {filtros.length > 1 && (
          <View style={s.filtros} accessibilityRole="radiogroup" accessibilityLabel="Filtrar produtos">
            {filtros.map(([id, rotulo]) => (
              <Pressable
                key={id}
                style={[s.filtro, filtro === id && s.filtroMarcado]}
                onPress={() => setFiltro(id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: filtro === id }}
              >
                {id === 'mix' && <MaterialCommunityIcons name="repeat" size={14} color={filtro === id ? cores.onPrimaria : cores.textoSecundario} />}
                <Text style={[s.filtroTexto, filtro === id && s.filtroTextoMarcado]}>{rotulo}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {(mostrarEstoque || mix.size > 0 || !!campanhas || temNovo) && (
          <View style={s.legenda} accessibilityLabel="Legenda">
            {!!campanhas && (
              <>
                <View style={s.legendaItem}>
                  <MaterialCommunityIcons name="triangle" size={10} color={cores.primaria} />
                  <Text style={s.legendaTexto}>Desconto por quantidade</Text>
                </View>
                <View style={s.legendaItem}>
                  <MaterialCommunityIcons name="gift-outline" size={12} color={cores.sucesso} />
                  <Text style={s.legendaTexto}>Brinde</Text>
                </View>
              </>
            )}
            {mostrarEstoque &&
              (['ok', 'baixo', 'sem'] as FaixaEstoque[]).map((f) => (
                <View key={f} style={s.legendaItem}>
                  <MaterialCommunityIcons name={ESTOQUE_VISUAL[f].icone} size={12} color={ESTOQUE_VISUAL[f].cor} />
                  <Text style={s.legendaTexto}>{ESTOQUE_VISUAL[f].legenda}</Text>
                </View>
              ))}
            {mix.size > 0 && (
              <View style={s.legendaItem}>
                <MaterialCommunityIcons name="repeat" size={12} color={cores.primaria} />
                <Text style={s.legendaTexto}>Mix do cliente</Text>
              </View>
            )}
            {temNovo && (
              <View style={s.legendaItem}>
                <MaterialCommunityIcons name="star-four-points-outline" size={12} color={cores.sucessoTexto} />
                <Text style={s.legendaTexto}>Produto novo</Text>
              </View>
            )}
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
          contentContainerStyle={{ padding: espaco.lg, paddingTop: espaco.sm, gap: espaco.md }}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews
          onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={
            onRepetir && filtro === 'mix' ? (
              <Pressable style={s.repetir} onPress={onRepetir} accessibilityRole="button">
                <MaterialCommunityIcons name="repeat" size={20} color={cores.primaria} />
                <View style={{ flex: 1 }}>
                  <Text style={s.repetirTitulo}>Repetir a última compra</Text>
                  <Text style={s.repetirSub}>Inclui os {quantosRepetir} itens no preço de hoje</Text>
                </View>
              </Pressable>
            ) : null
          }
          ListEmptyComponent={
            <View style={s.vazio}>
              <Text style={s.vazioTitulo}>{query.isError ? 'Sem conexão com o catálogo' : 'Nada encontrado'}</Text>
              <Text style={s.vazioTexto}>
                {query.isError
                  ? mensagemErroPedido(query.error, 'Confira a internet e tente de novo. O catálogo fica no aparelho depois da primeira busca com internet.')
                  : filtro === 'mix'
                    ? 'Nenhum produto do mix do cliente nesta busca.'
                    : 'Tente outra palavra ou o código do produto.'}
              </Text>
            </View>
          }
          ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator style={{ margin: espaco.lg }} color={cores.primaria} /> : null}
          renderItem={({ item: p }) => (
            <CardProduto
              produto={p}
              linha={porId.get(p.id)}
              escolhida={escolhidas[p.id]}
              condicoes={condicoes}
              exigeCodigoErp={exigeCodigoErp}
              mostrarEstoque={mostrarEstoque}
              doMix={mix.has(p.id)}
              emRuptura={!!props.rupturas?.has(p.id)}
              aviso={(avisos.get(p.id) ?? []).find((a) => a.nivel !== 'info')?.texto ?? null}
              campanha={campanhas ? campanhaDoCard(p, porId.get(p.id), escolhidas[p.id], campanhas) : null}
              onIncluir={incluir}
              onSomar={somar}
              onAbrir={abrir}
              onMenu={abrirMenu}
              onTrocarEmbalagem={trocarEmbalagem}
              onSimilar={similaresLigado ? verSimilar : null}
            />
          )}
        />
      )}

      <MenuProduto
        produto={menu}
        noPedido={!!linhaDoMenu}
        onSimilar={
          similaresLigado && menu && podeVerSimilar({ ligado: true, mostrarEstoque, estoque: dadosDoCatalogo(menu, condicoes).naFilial.estoque })
            ? () => {
                const p = menu;
                setMenu(null);
                setSimilarDe(p);
              }
            : null
        }
        onFechar={() => setMenu(null)}
        onDetalhes={() => {
          const p = menu!;
          setMenu(null);
          acoes.current.onAbrir(p);
        }}
        onHistorico={() => {
          const p = menu!;
          setMenu(null);
          acoes.current.onHistorico(p);
        }}
        onRemover={() => {
          const p = menu!;
          setMenu(null);
          acoes.current.onRemover(p.id);
        }}
      />

      <FolhaSimilares
        produto={similarDe}
        contexto={props.similares?.contexto ?? null}
        rotuloAcao={similarDe && porId.has(similarDe.id) ? 'Trocar' : 'Incluir'}
        ajuda={
          similarDe && porId.has(similarDe.id)
            ? 'Trocar mantém a quantidade do item. Mesma seção, da mesma marca ou com preço parecido, com estoque e no preço da tabela deste cliente.'
            : undefined
        }
        onEscolher={(x) => {
          const de = similarDe!;
          setSimilarDe(null);
          props.similares?.onTrocar(de.id, x.produto);
        }}
        onFechar={() => setSimilarDe(null)}
      />

      {trocando && (
        <EscolhaCondicao
          visivel
          titulo="Trocar embalagem"
          ajuda={`${trocando.produto.descricao}. A quantidade acompanha em unidades.`}
          opcoes={trocando.embalagens.map((e) => ({ id: e.codigo_barras, rotulo: embalagemPorExtenso(e), sub: `EAN ${e.codigo_barras}` }))}
          marcada={trocando.marcada}
          onEscolher={(codigo) => {
            const e = trocando.embalagens.find((x) => x.codigo_barras === codigo);
            const id = trocando.produto.id;
            setTrocando(null);
            if (!e) return;
            if (porId.has(id)) acoes.current.onTrocarEmbalagem(id, e);
            else setEscolhidas((atual) => ({ ...atual, [id]: codigo }));
          }}
          onFechar={() => setTrocando(null)}
        />
      )}
    </View>
  );
}

/** Foto do cadastro com cache do próprio Image; sem foto ou sem internet, o ícone de pacote. */
export function FotoProduto({ uri, descricao, tamanho = 64 }: { uri: string | null; descricao: string; tamanho?: number }) {
  const [falhou, setFalhou] = useState(false);
  const estilo = { width: tamanho, height: tamanho, borderRadius: raio.md };
  if (!uri || falhou) {
    return (
      <View style={[s.foto, estilo]} accessibilityRole="image" accessibilityLabel={`Sem foto de ${descricao}`}>
        <MaterialCommunityIcons name="package-variant-closed" size={tamanho * 0.45} color={cores.textoTerciario} />
      </View>
    );
  }
  return <Image source={{ uri, cache: 'force-cache' }} style={[s.foto, estilo]} resizeMode="contain" onError={() => setFalhou(true)} accessibilityLabel={`Foto de ${descricao}`} />;
}

/** Campanha do card na embalagem que ele mostra (a da linha ou a escolhida). */
function campanhaDoCard(
  p: ProdutoCatalogo,
  linha: LinhaItem | undefined,
  escolhida: string | undefined,
  campanhas: NonNullable<Parameters<typeof AbaProdutosVendedor>[0]['campanhas']>,
): { info: InfoCampanhaCard; precoAplicado: number | null } | null {
  const emb = embalagemDoCard(p, linha, escolhida);
  const fator = linha ? linha.fator : emb && emb.fator > 0 ? emb.fator : 1;
  const unidade = fator > 1 ? (emb?.unidade ?? 'emb.').toLowerCase() : 'un.';
  const info = campanhas.infoCard(p.id, fator, unidade);
  if (!info) return null;
  return { info, precoAplicado: linha ? (campanhas.porProduto?.get(p.id)?.precoAplicado ?? null) : null };
}

interface PropsCard {
  produto: ProdutoCatalogo;
  linha: LinhaItem | undefined;
  escolhida: string | undefined;
  condicoes: CondicoesDoItem;
  exigeCodigoErp: boolean;
  mostrarEstoque: boolean;
  doMix: boolean;
  emRuptura?: boolean;
  aviso: string | null;
  campanha?: { info: InfoCampanhaCard; precoAplicado: number | null } | null;
  onIncluir: (p: ProdutoCatalogo, e: EmbalagemProduto | null) => void;
  onSomar: (id: string, sinal: 1 | -1) => void;
  onAbrir: (p: ProdutoCatalogo) => void;
  onMenu: (p: ProdutoCatalogo) => void;
  onTrocarEmbalagem: (p: ProdutoCatalogo, embalagens: EmbalagemProduto[], marcada: string | null) => void;
  // "Ver similar" (docs/193 §4); null/ausente = desligado.
  onSimilar?: ((p: ProdutoCatalogo) => void) | null;
}

export const CardProduto = memo(function CardProduto({
  produto: p,
  linha,
  escolhida,
  condicoes,
  exigeCodigoErp,
  mostrarEstoque,
  doMix,
  emRuptura = false,
  aviso,
  campanha,
  onIncluir,
  onSomar,
  onAbrir,
  onMenu,
  onTrocarEmbalagem,
  onSimilar,
}: PropsCard) {
  const { preco, naFilial } = dadosDoCatalogo(p, condicoes);
  const emb = embalagemDoCard(p, linha, escolhida);
  const embalagens = linha?.embalagens.length ? linha.embalagens : (p.embalagens ?? []);
  const fator = linha ? linha.fator : emb && emb.fator > 0 ? emb.fator : 1;
  const semPreco = preco.precoTabela === null;
  const semCodigo = exigeCodigoErp && !p.codigo_externo;
  const travado = naFilial.bloqueado || semPreco || semCodigo;
  const unitario = linha ? (campanha?.precoAplicado ?? numeroDigitado(linha.preco)) : (preco.precoTabela ?? 0);
  const info = campanha?.info ?? null;
  const faixa = mostrarEstoque ? faixaEstoque(naFilial.estoque) : null;
  const ean = emb?.codigo_barras ?? p.codigo_barras;
  const verSimilar = !!onSimilar && podeVerSimilar({ ligado: true, mostrarEstoque, estoque: naFilial.estoque });

  return (
    <View style={[s.card, linha && s.cardNoPedido]}>
      <View style={s.cardTopo}>
        <Pressable style={s.cardToque} onPress={() => !travado && onAbrir(p)} disabled={travado} accessibilityRole="button" accessibilityLabel={`Detalhes de ${p.descricao}`}>
          <View>
            <FotoProduto uri={fotoDoProduto(p)} descricao={p.descricao} />
            {emRuptura && (
              <View style={s.ruptura} accessibilityLabel="Em ruptura na loja">
                <MaterialCommunityIcons name="alert-circle" size={18} color={cores.erro} />
              </View>
            )}
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={[s.nome, travado && { color: cores.textoTerciario }]} numberOfLines={2}>
              {p.descricao}
            </Text>
            <Text style={s.codigo} numberOfLines={1}>
              {[p.codigo_externo ? `Cód. ${p.codigo_externo}` : null, ean ? `EAN ${ean}` : null].filter(Boolean).join(' · ') || 'Sem código'}
            </Text>
            <Text style={s.embalagem} numberOfLines={1}>
              {embalagemPorExtenso(emb)}
            </Text>
          </View>
        </Pressable>
        <Pressable style={s.mais} onPress={() => onMenu(p)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Mais opções de ${p.descricao}`}>
          <MaterialCommunityIcons name="dots-vertical" size={22} color={cores.textoSecundario} />
        </Pressable>
      </View>

      <View style={s.cardMeio}>
        {naFilial.bloqueado ? (
          <Selo icone="cancel" cor={cores.erroTexto} fundo={cores.erroFundo} texto="Bloqueado nesta filial" />
        ) : faixa && naFilial.estoque !== null ? (
          <Selo icone={ESTOQUE_VISUAL[faixa].icone} cor={ESTOQUE_VISUAL[faixa].cor} fundo={ESTOQUE_VISUAL[faixa].fundo} texto={textoEstoque(naFilial.estoque, fator)} />
        ) : null}
        {doMix && <Selo icone="repeat" cor={cores.primaria} fundo={cores.primariaClara} texto="Mix" />}
        {p.novo === true && <Selo icone="star-four-points-outline" cor={cores.sucessoTexto} fundo={cores.sucessoFundo} texto="NOVO" />}
        {info?.selos.map((x) =>
          x.tipo === 'PROGRESSIVO' ? (
            <Selo key={x.tipo} icone="triangle" cor={cores.primaria} fundo={cores.primariaClara} texto={x.texto} />
          ) : (
            <Selo key={x.tipo} icone="gift-outline" cor={cores.sucesso} fundo={cores.sucessoFundo} texto={x.texto} />
          ),
        )}
        <View style={{ flex: 1 }} />
        {!semPreco && (
          <View style={{ alignItems: 'flex-end' }}>
            {info?.precoDe !== null && info?.precoDe !== undefined && info.precoDe > unitario + 1e-9 && (
              <Text style={s.precoDe}>{formatarMoeda(info.precoDe * fator)}</Text>
            )}
            <Text style={s.preco}>{formatarMoeda(unitario * fator)}</Text>
            {fator > 1 && <Text style={s.precoUn}>{formatarMoeda(unitario)} a unidade</Text>}
          </View>
        )}
      </View>

      <View style={s.cardBase}>
        {travado ? (
          <View style={s.travado}>
            <Text style={s.travadoTexto}>{naFilial.bloqueado ? 'Bloqueado' : semPreco ? 'Sem preço' : 'Sem código do ERP'}</Text>
          </View>
        ) : (
          <>
            <Pressable
              style={[s.emb, embalagens.length < 2 && { opacity: 0.6 }]}
              onPress={() => onTrocarEmbalagem(p, embalagens, emb?.codigo_barras ?? null)}
              disabled={embalagens.length < 2}
              accessibilityRole="button"
              accessibilityLabel={embalagens.length < 2 ? `Embalagem ${embalagemCurta(emb)}` : `Trocar embalagem, agora ${embalagemCurta(emb)}`}
            >
              <Text style={s.embTexto}>{embalagemCurta(emb)}</Text>
              {embalagens.length > 1 && <MaterialCommunityIcons name="chevron-down" size={16} color={cores.texto} />}
            </Pressable>
            <View style={[s.qtd, linha && s.qtdNoPedido]}>
              <Pressable
                style={s.qtdBotao}
                onPress={() => linha && onSomar(p.id, -1)}
                disabled={!linha}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={`Diminuir ${p.descricao}`}
              >
                <MaterialCommunityIcons name="minus" size={18} color={linha ? cores.primaria : cores.textoTerciario} />
              </Pressable>
              <Text style={s.qtdTexto} accessibilityLabel={`Quantidade: ${linha ? linha.quantidade : 0}, ${embalagemPorExtenso(emb)}, de ${p.descricao}`}>
                {linha ? linha.quantidade : '0'}
              </Text>
              <Pressable
                style={s.qtdBotao}
                onPress={() => (linha ? onSomar(p.id, 1) : onIncluir(p, emb))}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={linha ? `Aumentar ${p.descricao}` : `Incluir ${p.descricao}`}
              >
                <MaterialCommunityIcons name="plus" size={18} color={cores.primaria} />
              </Pressable>
            </View>
            <Text style={[s.subtotal, !linha && s.subtotalFora]} numberOfLines={1}>
              {linha ? formatarMoeda(subtotalDaLinha(linha)) : 'Fora do pedido'}
            </Text>
          </>
        )}
      </View>

      {verSimilar && (
        <Pressable style={s.similar} onPress={() => onSimilar!(p)} accessibilityRole="button" accessibilityLabel={`Ver similar de ${p.descricao}`}>
          <MaterialCommunityIcons name="swap-horizontal" size={18} color={cores.primaria} />
          <Text style={s.similarTexto}>{linha ? 'Sem estoque: trocar por similar' : 'Sem estoque: ver similar'}</Text>
        </Pressable>
      )}

      {info?.faixas && (
        <View style={s.faixas} accessibilityRole="list" accessibilityLabel="Faixas de desconto por quantidade">
          {info.faixas.map((f) => (
            <View key={f.rotulo} style={[s.faixa, f.atual && s.faixaAtual]} accessibilityRole="text" accessibilityState={{ selected: f.atual }}>
              <Text style={[s.faixaQtd, f.atual && { color: cores.onPrimaria }]} numberOfLines={1}>
                {f.rotulo}
              </Text>
              <Text style={[s.faixaDesc, f.atual && { color: cores.primariaMedia }]}>{f.desconto}</Text>
            </View>
          ))}
        </View>
      )}
      {info?.dica && <Text style={s.dicaCampanha}>{info.dica}</Text>}
      {info?.brinde && (
        <View style={s.brinde}>
          <MaterialCommunityIcons name="gift-outline" size={16} color={cores.sucesso} />
          <Text style={s.brindeTexto}>
            <Text style={{ fontWeight: '700' }}>Brinde entrou no pedido: </Text>
            {info.brinde}
          </Text>
        </View>
      )}
      {info?.rodape && <Text style={s.rodapeCampanha}>{info.rodape}</Text>}

      {linha && aviso && (
        <View style={s.aviso}>
          <MaterialCommunityIcons name="alert-outline" size={14} color={cores.acentoTexto} />
          <Text style={s.avisoTexto}>{aviso} Vai aparecer nos alertas ao enviar.</Text>
        </View>
      )}
    </View>
  );
});

function Selo({ icone, cor, fundo, texto }: { icone: keyof typeof MaterialCommunityIcons.glyphMap; cor: string; fundo: string; texto: string }) {
  return (
    <View style={[s.selo, { backgroundColor: fundo }]}>
      <MaterialCommunityIcons name={icone} size={11} color={cor} />
      <Text style={[s.seloTexto, { color: cor }]} numberOfLines={1}>
        {texto}
      </Text>
    </View>
  );
}

function MenuProduto({
  produto,
  noPedido,
  onFechar,
  onDetalhes,
  onHistorico,
  onRemover,
  onSimilar,
}: {
  produto: ProdutoCatalogo | null;
  noPedido: boolean;
  onSimilar: (() => void) | null;
  onFechar: () => void;
  onDetalhes: () => void;
  onHistorico: () => void;
  onRemover: () => void;
}) {
  const insets = useSafeAreaInsets();
  const itens: { rotulo: string; icone: keyof typeof MaterialCommunityIcons.glyphMap; onPress: () => void; perigo?: boolean }[] = [
    { rotulo: 'Detalhes do produto', icone: 'information-outline', onPress: onDetalhes },
    { rotulo: 'Histórico de compra do cliente', icone: 'history', onPress: onHistorico },
    ...(onSimilar ? [{ rotulo: noPedido ? 'Trocar por similar' : 'Ver similar', icone: 'swap-horizontal' as const, onPress: onSimilar }] : []),
    ...(noPedido ? [{ rotulo: 'Remover', icone: 'delete-outline' as const, onPress: onRemover, perigo: true }] : []),
  ];
  return (
    <Modal visible={!!produto} transparent animationType="fade" onRequestClose={onFechar} statusBarTranslucent>
      <Pressable style={s.fundo} onPress={onFechar} accessibilityLabel="Fechar o menu" />
      <View style={[s.folha, { paddingBottom: insets.bottom + espaco.lg }]} accessibilityViewIsModal>
        <View style={s.alca} />
        <Text style={s.folhaTitulo} numberOfLines={2}>
          {produto?.descricao}
        </Text>
        {itens.map((i) => (
          <Pressable key={i.rotulo} style={({ pressed }) => [s.menuItem, pressed && { backgroundColor: cores.fundo }]} onPress={i.onPress} accessibilityRole="menuitem">
            <MaterialCommunityIcons name={i.icone} size={20} color={i.perigo ? cores.erroTexto : cores.texto} />
            <Text style={[s.menuTexto, i.perigo && { color: cores.erroTexto }]}>{i.rotulo}</Text>
          </Pressable>
        ))}
      </View>
    </Modal>
  );
}


const s = StyleSheet.create({
  topo: { paddingHorizontal: espaco.lg, paddingTop: espaco.md, paddingBottom: espaco.sm, gap: espaco.sm, backgroundColor: cores.fundo },
  busca: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: espaco.md, height: 46 },
  buscaInput: { ...tipografia.corpo, flex: 1, color: cores.texto, paddingVertical: 0 },
  atalho: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, height: 40, borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara },
  atalhoTexto: { ...tipografia.legenda, fontSize: 14, color: cores.primaria },
  filtros: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  filtro: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: espaco.md, height: 32, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard },
  filtroMarcado: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  filtroTexto: { ...tipografia.legenda, fontSize: 13, color: cores.textoSecundario },
  filtroTextoMarcado: { color: cores.onPrimaria },
  legenda: { flexDirection: 'row', flexWrap: 'wrap', columnGap: espaco.md, rowGap: 2 },
  legendaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendaTexto: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  cache: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.acentoTexto },
  card: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, padding: espaco.md, gap: espaco.sm },
  cardNoPedido: { borderColor: cores.primariaBorda },
  cardTopo: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  cardToque: { flex: 1, flexDirection: 'row', gap: espaco.md, minWidth: 0 },
  ruptura: { position: 'absolute', top: -6, right: -6, backgroundColor: cores.fundoCard, borderRadius: raio.pill },
  foto: { backgroundColor: cores.fundo, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: cores.divisor },
  nome: { ...tipografia.destaque, fontSize: 15, color: cores.texto },
  codigo: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  embalagem: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.texto },
  mais: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  cardMeio: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs, flexWrap: 'wrap' },
  selo: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: espaco.sm, height: 22, borderRadius: raio.pill },
  seloTexto: { ...tipografia.legenda, fontSize: 11 },
  preco: { ...tipografia.destaque, fontSize: 16, color: cores.texto, fontVariant: ['tabular-nums'] },
  precoUn: { ...tipografia.corpoSecundario, fontSize: 11, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  cardBase: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  emb: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 36, paddingHorizontal: espaco.sm, borderRadius: raio.md, borderWidth: 1, borderColor: cores.bordaForte },
  embTexto: { ...tipografia.legenda, fontSize: 13, color: cores.texto },
  qtd: { flexDirection: 'row', alignItems: 'center', height: 36, borderRadius: raio.md, borderWidth: 1.5, borderColor: cores.bordaForte },
  qtdNoPedido: { borderColor: cores.primaria },
  qtdBotao: { width: 36, height: 34, alignItems: 'center', justifyContent: 'center' },
  qtdTexto: { ...tipografia.destaque, minWidth: 36, textAlign: 'center', color: cores.texto, fontVariant: ['tabular-nums'] },
  subtotal: { ...tipografia.destaque, flex: 1, textAlign: 'right', color: cores.texto, fontVariant: ['tabular-nums'] },
  subtotalFora: { ...tipografia.corpoSecundario, color: cores.textoSecundario, fontWeight: '400' },
  travado: { height: 32, paddingHorizontal: espaco.md, justifyContent: 'center', borderRadius: raio.pill, backgroundColor: cores.erroFundo },
  travadoTexto: { ...tipografia.legenda, color: cores.erroTexto },
  aviso: { flexDirection: 'row', gap: espaco.xs, alignItems: 'flex-start', padding: espaco.sm, borderRadius: raio.md, backgroundColor: cores.acentoClaro },
  precoDe: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, textDecorationLine: 'line-through', fontVariant: ['tabular-nums'] },
  faixas: { flexDirection: 'row', gap: espaco.xs },
  faixa: { flex: 1, paddingVertical: espaco.xs, paddingHorizontal: espaco.xs, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard, alignItems: 'center' },
  faixaAtual: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  faixaQtd: { ...tipografia.legenda, fontSize: 12, color: cores.texto },
  faixaDesc: { ...tipografia.corpoSecundario, fontSize: 11, color: cores.textoSecundario },
  dicaCampanha: { ...tipografia.legenda, fontSize: 13, color: cores.primariaEscura },
  brinde: { flexDirection: 'row', gap: espaco.xs, alignItems: 'flex-start', padding: espaco.sm, borderRadius: raio.md, backgroundColor: cores.sucessoFundo },
  brindeTexto: { ...tipografia.corpoSecundario, fontSize: 12, flex: 1, color: cores.sucessoTexto },
  rodapeCampanha: { ...tipografia.corpoSecundario, fontSize: 11, color: cores.textoSecundario },
  avisoTexto: { ...tipografia.corpoSecundario, fontSize: 12, flex: 1, color: cores.acentoTexto },
  repetir: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara },
  repetirTitulo: { ...tipografia.destaque, color: cores.primaria },
  repetirSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.primaria },
  vazio: { alignItems: 'center', padding: espaco.xl, gap: espaco.xs },
  vazioTitulo: { ...tipografia.destaque, color: cores.texto },
  vazioTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
  fundo: { flex: 1, backgroundColor: cores.sobreFoto },
  folha: { backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, paddingHorizontal: espaco.lg, paddingTop: espaco.sm, gap: espaco.xs },
  alca: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: cores.bordaForte, marginBottom: espaco.sm },
  folhaTitulo: { ...tipografia.subtitulo, color: cores.texto, marginBottom: espaco.sm },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, height: 52, paddingHorizontal: espaco.sm, borderRadius: raio.md },
  menuTexto: { ...tipografia.corpo, color: cores.texto, fontWeight: '600' },
  similar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.xs, height: 40, borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara },
  similarTexto: { ...tipografia.legenda, fontSize: 14, color: cores.primaria },
});
