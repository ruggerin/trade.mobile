import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BotaoLerCodigo } from '../components/BotaoLerCodigo';
import { LeitorCodigoBarras, type RetornoLeitura } from '../components/LeitorCodigoBarras';
import { buscarCondicoesPagamento } from '../lib/api/condicoesPagamento';
import { lerCodigoNoCatalogo } from '../lib/api/leituraCodigoBarras';
import { buscarConfigFechamentoPedido } from '../lib/api/parametros';
import { cameraNativaDisponivel } from '../lib/camera';
import { mensagemDaLeitura, termoDeBusca } from '../lib/leitorCodigoBarras';
import { buscarProdutosParaPedido } from '../lib/api/produtosAuditoria';
import { produtoNaFilial, resolverPreco } from '../lib/condicoesVenda';
import { formatarMoeda, haQuantoTempo, mensagemErroPedido, paraCampo } from '../lib/pedidoVenda';
import { useDebounce } from '../lib/useDebounce';
import { cores, espaco, raio, tipografia } from '../theme';
import type { ProdutoCatalogo } from '../types/api';

// Consulta de produtos do vendedor (docs/120): preço de tabela (coluna 1, tabela geral), embalagens,
// múltiplo e estoque — sem precisar abrir um pedido. O preço do cliente (região e plano) aparece
// dentro do pedido. Sem internet, usa o catálogo salvo no aparelho. Com PEDIDO_VENDA_LEITOR_CAMERA
// (docs/170), "Ler código de barras" busca pelo código lido e abre o produto.
export function ProdutosConsultaScreen() {
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);
  const termo = useDebounce(busca, 300);
  const condicoesQuery = useQuery({ queryKey: ['condicoes-pagamento'], queryFn: buscarCondicoesPagamento, retry: false });
  const regras = condicoesQuery.data?.regras;
  const filiais = condicoesQuery.data?.filiais ?? [];
  const mostrarEstoque = !regras || regras.mostrar_estoque;
  const fechamentoQuery = useQuery({ queryKey: ['pedido-venda-fechamento'], queryFn: buscarConfigFechamentoPedido });
  const leitorLigado = !!fechamentoQuery.data?.leitorCamera && cameraNativaDisponivel();
  const [leitorAberto, setLeitorAberto] = useState(false);

  async function lerCodigo(codigo: string): Promise<RetornoLeitura> {
    const r = await lerCodigoNoCatalogo(codigo);
    if (r.tipo !== 'achou') return { ok: false, ...mensagemDaLeitura(r) };
    setBusca(termoDeBusca(r.codigo));
    setAberto(r.produto.id);
    setLeitorAberto(false);
    return { ok: true, titulo: r.produto.descricao };
  }

  const query = useInfiniteQuery({
    queryKey: ['produtos-catalogo', 'consulta', termo],
    queryFn: ({ pageParam }) => buscarProdutosParaPedido(termo, pageParam),
    initialPageParam: 1,
    getNextPageParam: (u) => (u.paginaAtual < u.ultimaPagina ? u.paginaAtual + 1 : undefined),
  });
  const produtos = useMemo(() => (query.data?.pages ?? []).flatMap((p) => p.produtos), [query.data]);
  const doCache = query.data?.pages[0]?.doCache ?? false;
  const atualizadoEm = query.data?.pages[0]?.atualizadoEm;

  return (
    <View style={s.tela}>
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
            accessibilityLabel="Buscar produto"
          />
          {!!busca && (
            <Pressable onPress={() => setBusca('')} hitSlop={10} accessibilityLabel="Limpar a busca">
              <MaterialCommunityIcons name="close-circle" size={18} color={cores.textoTerciario} />
            </Pressable>
          )}
        </View>
        {leitorLigado && <BotaoLerCodigo onPress={() => setLeitorAberto(true)} />}
        <Text style={s.legenda}>
          {doCache ? `Catálogo do aparelho${atualizadoEm ? `, de ${haQuantoTempo(atualizadoEm)}` : ''}. ` : ''}Preço de tabela; o do cliente aparece no pedido.
        </Text>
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
          onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={
            <View style={s.vazio}>
              <Text style={s.vazioTitulo}>{query.isError ? 'Não deu para buscar' : 'Nada encontrado'}</Text>
              <Text style={s.vazioTexto}>{query.isError ? mensagemErroPedido(query.error, 'Confira a internet e tente de novo.') : 'Tente outra palavra ou o código do produto.'}</Text>
            </View>
          }
          ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator style={{ margin: espaco.lg }} color={cores.primaria} /> : null}
          renderItem={({ item }) => (
            <Produto
              produto={item}
              aberto={aberto === item.id}
              onAlternar={() => setAberto(aberto === item.id ? null : item.id)}
              mostrarEstoque={mostrarEstoque}
              filiais={filiais.length > 1 ? filiais : []}
            />
          )}
        />
      )}

      {leitorLigado && (
        <LeitorCodigoBarras
          visivel={leitorAberto}
          permiteContinuo={false}
          ajuda="Aponte para o código de barras do produto ou da caixa."
          onLido={lerCodigo}
          onFechar={() => setLeitorAberto(false)}
        />
      )}
    </View>
  );
}

function Produto({
  produto: p,
  aberto,
  onAlternar,
  mostrarEstoque,
  filiais,
}: {
  produto: ProdutoCatalogo;
  aberto: boolean;
  onAlternar: () => void;
  mostrarEstoque: boolean;
  filiais: { id: string; nome: string }[];
}) {
  const preco = resolverPreco(p, null, 1);
  const geral = produtoNaFilial(p, null);
  const codigo = [p.codigo_externo ?? p.codigo_barras, p.marca?.descricao].filter(Boolean).join(' · ');

  return (
    <Pressable style={({ pressed }) => [s.linha, pressed && { backgroundColor: cores.fundo }]} onPress={onAlternar} accessibilityRole="button" accessibilityState={{ expanded: aberto }}>
      <View style={s.linhaTopo}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={s.nome} numberOfLines={aberto ? undefined : 2}>
            {p.descricao}
          </Text>
          {!!codigo && <Text style={s.sub}>{codigo}</Text>}
          {mostrarEstoque && geral.estoque !== null && (
            <Text style={[s.sub, geral.estoque <= 0 && { color: cores.erroTexto }]}>{geral.estoque <= 0 ? 'Sem estoque' : `${paraCampo(geral.estoque)} un em estoque`}</Text>
          )}
        </View>
        <Text style={s.preco}>{preco.precoTabela !== null ? formatarMoeda(preco.precoTabela) : '—'}</Text>
      </View>
      {aberto && (
        <View style={s.detalhe}>
          {(p.embalagens ?? []).map((e) => (
            <Linha
              key={e.codigo_barras}
              rotulo={`${e.unidade ?? 'UN'}${e.fator > 1 ? ` ${paraCampo(e.fator)}` : ''}${e.padrao ? ' · padrão' : ''}`}
              valor={preco.precoTabela !== null ? `${formatarMoeda(preco.precoTabela * e.fator)} · EAN ${e.codigo_barras}` : `EAN ${e.codigo_barras}`}
            />
          ))}
          {preco.descontoMaximoPct !== null && <Linha rotulo="Desconto máximo" valor={`${paraCampo(preco.descontoMaximoPct)}%`} />}
          <Linha rotulo="Múltiplo de venda" valor={geral.multiplo && geral.multiplo > 1 ? `${paraCampo(geral.multiplo)} un` : 'Livre'} />
          {mostrarEstoque &&
            filiais.map((f) => {
              const naFilial = produtoNaFilial(p, f.id);
              return (
                <Linha
                  key={f.id}
                  rotulo={f.nome}
                  valor={naFilial.bloqueado ? 'Venda bloqueada' : naFilial.estoque === null ? '—' : `${paraCampo(Math.max(0, naFilial.estoque))} un`}
                  cor={naFilial.bloqueado || (naFilial.estoque ?? 1) <= 0 ? cores.erroTexto : undefined}
                />
              );
            })}
        </View>
      )}
    </Pressable>
  );
}

function Linha({ rotulo, valor, cor }: { rotulo: string; valor: string; cor?: string }) {
  return (
    <View style={s.detalheLinha}>
      <Text style={s.detalheRotulo}>{rotulo}</Text>
      <Text style={[s.detalheValor, cor ? { color: cor } : null]}>{valor}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { padding: espaco.lg, paddingBottom: espaco.sm, gap: espaco.sm },
  busca: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: espaco.md, height: 46 },
  buscaInput: { ...tipografia.corpo, flex: 1, color: cores.texto, paddingVertical: 0 },
  legenda: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  separador: { height: 1, backgroundColor: cores.divisor },
  linha: { backgroundColor: cores.fundoCard, paddingHorizontal: espaco.lg, paddingVertical: espaco.md, gap: espaco.sm },
  linhaTopo: { flexDirection: 'row', gap: espaco.md, alignItems: 'flex-start' },
  nome: { ...tipografia.destaque, fontSize: 14.5, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  preco: { ...tipografia.destaque, color: cores.texto, fontVariant: ['tabular-nums'] },
  detalhe: { gap: 6, paddingTop: espaco.sm, borderTopWidth: 1, borderTopColor: cores.divisor },
  detalheLinha: { flexDirection: 'row', justifyContent: 'space-between', gap: espaco.lg },
  detalheRotulo: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  detalheValor: { ...tipografia.corpoSecundario, color: cores.texto, fontWeight: '700', textAlign: 'right', flexShrink: 1, fontVariant: ['tabular-nums'] },
  vazio: { alignItems: 'center', padding: espaco.xl, gap: espaco.xs },
  vazioTitulo: { ...tipografia.destaque, color: cores.texto },
  vazioTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
});
