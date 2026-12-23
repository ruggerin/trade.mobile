import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../components/base/Texto';
import { BotaoNotificacoes } from '../components/BotaoNotificacoes';
import { ChipSituacao } from '../components/cliente/ChipSituacao';
import { FolhaCliente } from '../components/cliente/FolhaCliente';
import { usePedidosNaFila } from '../components/PedidosNaFila';
import { dataLocal } from '../lib/acompanhamentos';
import { buscarCarteiraDiasSemCompra } from '../lib/api/fichaCliente';
import { listarMinhasNaoVendas } from '../lib/api/naoVendas';
import { listarOrdensServicoAgenda } from '../lib/api/ordensServico';
import { listarMeusPedidosVenda } from '../lib/api/pedidosVenda';
import { listarPontosVenda } from '../lib/api/pontosVenda';
import { useAuth } from '../lib/auth/AuthContext';
import { montarCarteira, type ItemCarteira } from '../lib/carteira';
import {
  buscaCliente,
  chipsDoCliente,
  DIAS_SEM_COMPRA_PADRAO,
  filtrosDaCarteira,
  legendaDaCarteira,
  ORDEM_CARTEIRA_PADRAO,
  ordenarCarteira,
  passaNoFiltro,
  proximaOrdem,
  resumoComercial,
  rotuloOrdem,
  textoUltimaCompra,
  type FiltroCarteira,
  type OrdemCarteira,
} from '../lib/carteiraVendedor';
import { lerOrdemCarteira, salvarOrdemCarteira } from '../lib/ordemCarteiraSalva';
import { formatarMoeda } from '../lib/pedidoVenda';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import type { VendasStackParamList } from '../navigation/VendasStack';
import { cores, espaco, raio, tipografia } from '../theme';

type Props = NativeStackScreenProps<VendasStackParamList, 'Carteira'>;

// Carteira do vendedor (docs/120; carteira rica do docs/138, #435). Só existe no modo vendas
// (VendasStack). Busca, chips de filtro com contagem e legenda; cada cliente com os chips de
// situação, o crédito disponível e há quanto tempo comprou. "Visitar hoje" é um filtro (substitui
// as abas "Rota de hoje / Todos"). A ordem troca no botão (prioridade, nome, última compra, valor
// vencido; docs/193) e fica guardada no aparelho; a de sempre é rota de hoje, depois por nome. Tocar abre a
// folha rápida. A carteira vem do cache offline; rota, pedidos e não vendas do dia precisam de rede
// (sem ela, a lista aparece sem a situação do dia, com aviso).
export function CarteiraScreen({ navigation }: Props) {
  const hoje = useMemo(() => dataLocal(new Date()), []);
  const { usuario } = useAuth();
  const [filtro, setFiltro] = useState<FiltroCarteira>('todos');
  const [busca, setBusca] = useState('');
  const [legenda, setLegenda] = useState(false);
  const [escolhido, setEscolhido] = useState<ItemCarteira | null>(null);
  const [ordem, setOrdem] = useState<OrdemCarteira>(ORDEM_CARTEIRA_PADRAO);

  useEffect(() => {
    let vivo = true;
    void lerOrdemCarteira().then((salva) => vivo && setOrdem(salva));
    return () => {
      vivo = false;
    };
  }, []);

  const trocarOrdem = () => {
    const nova = proximaOrdem(ordem);
    setOrdem(nova);
    void salvarOrdemCarteira(nova);
  };

  useLayoutEffect(() => {
    navigation.setOptions({
      title: 'Carteira',
      headerRight: () => (
        <View style={styles.topoDireita}>
          <Pressable
            style={({ pressed }) => [styles.botaoLegenda, pressed && { opacity: 0.8 }]}
            onPress={() => setLegenda((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel="Legenda das situações"
            hitSlop={6}
          >
            <MaterialCommunityIcons name="information-outline" size={16} color={cores.primaria} />
            <Text style={styles.botaoLegendaTexto}>Legenda</Text>
          </Pressable>
          <BotaoNotificacoes />
        </View>
      ),
    });
  }, [navigation]);

  const diasQuery = useQuery({ queryKey: ['carteira-dias-sem-compra'], queryFn: buscarCarteiraDiasSemCompra });
  const limiteDias = diasQuery.data ?? DIAS_SEM_COMPRA_PADRAO;
  const clientesQuery = useQuery({ queryKey: ['pontos-venda', 'carteira'], queryFn: () => listarPontosVenda() });
  const rotaQuery = useQuery({
    queryKey: ['ordens-servico-agenda', { prazoDe: hoje, prazoAte: hoje }],
    queryFn: () => listarOrdensServicoAgenda({ prazoDe: hoje, prazoAte: hoje }),
  });
  const pedidosQuery = useQuery({
    queryKey: ['pedidos-venda-hoje', hoje],
    queryFn: () => listarMeusPedidosVenda({ data_inicio: hoje, data_fim: hoje, per_page: 500 }),
  });
  const naoVendasQuery = useQuery({
    queryKey: ['nao-vendas', hoje],
    queryFn: () => listarMinhasNaoVendas({ de: hoje, ate: hoje }, usuario?.id),
  });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(clientesQuery.refetch, rotaQuery.refetch, pedidosQuery.refetch, naoVendasQuery.refetch);

  const { pedidos: pedidosNaFila } = usePedidosNaFila();
  const naFila = useMemo(() => new Set(pedidosNaFila.map((p) => p.pontoVenda.id)), [pedidosNaFila]);
  const carteira = useMemo(
    () =>
      montarCarteira({
        clientes: clientesQuery.data?.pontos_venda ?? [],
        ordensHoje: rotaQuery.data ?? [],
        pedidosHoje: pedidosQuery.data?.pedidos_venda ?? [],
        naoVendasHoje: naoVendasQuery.data ?? [],
        naFila,
      }),
    [clientesQuery.data, rotaQuery.data, pedidosQuery.data, naoVendasQuery.data, naFila],
  );

  const todos = useMemo(() => [...carteira.rota, ...carteira.outros], [carteira]);
  const encontrados = useMemo(() => todos.filter((i) => buscaCliente(i.cliente, busca)), [todos, busca]);
  const lista = ordenarCarteira(
    encontrados.filter((i) => passaNoFiltro(i, filtro, hoje, limiteDias)),
    ordem,
    hoje,
    limiteDias,
  );
  const filtros = filtrosDaCarteira(limiteDias).map(([id, nome]) => ({ id, nome, qtd: encontrados.filter((i) => passaNoFiltro(i, id, hoje, limiteDias)).length }));
  const semSituacaoDoDia = rotaQuery.isError || pedidosQuery.isError || naoVendasQuery.isError;

  if (clientesQuery.isLoading) {
    return <ActivityIndicator style={{ marginTop: espaco.xl }} size="large" color={cores.primaria} />;
  }

  if (clientesQuery.isError) {
    return (
      <View style={styles.centro}>
        <Text style={styles.textoSecundario}>Não foi possível carregar a carteira.</Text>
        <Pressable style={styles.botao} onPress={() => void clientesQuery.refetch()}>
          <Text style={styles.botaoTexto}>Tentar novamente</Text>
        </Pressable>
      </View>
    );
  }

  const resumoDoDia = [
    `${lista.length} de ${todos.length} clientes`,
    carteira.resumo.positivados ? `${carteira.resumo.positivados} ${carteira.resumo.positivados === 1 ? 'vendido' : 'vendidos'} hoje` : null,
    carteira.resumo.naoVendas ? `${carteira.resumo.naoVendas} não ${carteira.resumo.naoVendas === 1 ? 'vendeu' : 'venderam'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={styles.container}>
      <View style={styles.buscaCaixa}>
        <MaterialCommunityIcons name="magnify" size={20} color={cores.textoSecundario} />
        <TextInput
          style={styles.busca}
          value={busca}
          onChangeText={setBusca}
          placeholder="Buscar por nome, código, CNPJ ou bairro"
          placeholderTextColor={cores.textoTerciario}
          autoCorrect={false}
          accessibilityLabel="Buscar cliente"
        />
      </View>

      <View style={styles.filtrosFaixa}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtros} accessibilityRole="tablist">
          {filtros.map((f) => {
            const ativo = filtro === f.id;
            return (
              <Pressable
                key={f.id}
                style={[styles.filtro, ativo && styles.filtroAtivo]}
                onPress={() => setFiltro(f.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: ativo }}
              >
                <Text style={[styles.filtroTexto, ativo && styles.filtroTextoAtivo]}>{`${f.nome} · ${f.qtd}`}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {legenda && (
        <View style={styles.legenda} accessibilityLabel="Legenda das situações">
          {legendaDaCarteira(limiteDias).map((l) => (
            <View key={l.chip.chave} style={styles.legendaLinha}>
              <View style={{ width: 150 }}>
                <ChipSituacao chip={l.chip} />
              </View>
              <Text style={styles.legendaTexto}>{l.texto}</Text>
            </View>
          ))}
        </View>
      )}

      {semSituacaoDoDia && <Text style={styles.aviso}>Sem conexão: a rota e a situação de hoje de cada cliente aparecem quando a rede voltar.</Text>}
      <View style={styles.resumoLinha}>
        <Text style={[styles.resumo, { flex: 1 }]}>{resumoDoDia}</Text>
        <Pressable
          style={({ pressed }) => [styles.botaoOrdem, pressed && { opacity: 0.8 }]}
          onPress={trocarOrdem}
          accessibilityRole="button"
          accessibilityLabel={`Ordem: ${rotuloOrdem(ordem)}. Toque para trocar.`}
          hitSlop={6}
        >
          <MaterialCommunityIcons name="sort" size={16} color={cores.primaria} />
          <Text style={styles.botaoOrdemTexto} numberOfLines={1}>
            {rotuloOrdem(ordem)}
          </Text>
        </Pressable>
      </View>

      <FlatList
        data={lista}
        keyExtractor={(i) => i.cliente.id}
        contentContainerStyle={styles.lista}
        refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}
        ListEmptyComponent={
          <View style={styles.centro}>
            <MaterialCommunityIcons name="account-group-outline" size={40} color={cores.textoTerciario} />
            <Text style={styles.textoSecundario}>
              {busca.trim() ? 'Nenhum cliente encontrado.' : filtro === 'hoje' ? 'Nenhum cliente na rota de hoje.' : filtro === 'todos' ? 'Nenhum cliente na sua carteira.' : 'Nenhum cliente nesta situação.'}
            </Text>
          </View>
        }
        renderItem={({ item }) => <ClienteCard item={item} hoje={hoje} limiteDias={limiteDias} onPress={() => setEscolhido(item)} />}
      />

      <FolhaCliente item={escolhido} hoje={hoje} limiteDias={limiteDias} onFechar={() => setEscolhido(null)} />
    </View>
  );
}

export function ClienteCard({ item, hoje, limiteDias, onPress }: { item: ItemCarteira; hoje: string; limiteDias: number; onPress: () => void }) {
  const { cliente } = item;
  const r = resumoComercial(item, hoje, limiteDias);
  const chips = chipsDoCliente(item, hoje, limiteDias);
  return (
    <Pressable style={({ pressed }) => [styles.card, pressed && styles.cardPressionado]} onPress={onPress} accessibilityRole="button" accessibilityHint="Abre as ações do cliente">
      <View style={styles.cardTopo}>
        <Text style={styles.cardNome} numberOfLines={1}>
          {cliente.fantasia}
        </Text>
        {!!cliente.codigo_externo && <Text style={styles.codigo}>Cód. {cliente.codigo_externo}</Text>}
        {item.horario && <Text style={styles.horario}>{item.horario}</Text>}
      </View>
      {chips.length > 0 && (
        <View style={styles.chips}>
          {chips.map((c) => (
            <ChipSituacao key={c.chave} chip={c} />
          ))}
        </View>
      )}
      <View style={styles.cardRodape}>
        <Text style={[styles.cardInfo, { flex: 1 }]}>
          Crédito disp.{' '}
          <Text style={[styles.cardInfoValor, r.creditoEstourado && { color: cores.erroTexto }]}>{r.creditoDisponivel !== null ? formatarMoeda(r.creditoDisponivel) : '—'}</Text>
        </Text>
        {r.tituloVencido && r.valorVencido !== null && (
          <Text style={styles.cardInfo}>
            Vencido <Text style={[styles.cardInfoValor, { color: cores.erroTexto }]}>{formatarMoeda(r.valorVencido)}</Text>
          </Text>
        )}
        <Text style={styles.cardInfo}>
          {r.diasSemCompra === 0 ? (
            <Text style={styles.cardInfoValor}>Comprou hoje</Text>
          ) : (
            <>
              Comprou <Text style={[styles.cardInfoValor, r.semCompra && { color: cores.acentoTexto }]}>{textoUltimaCompra(r.diasSemCompra)}</Text>
            </>
          )}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: cores.fundo },
  topoDireita: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  botaoLegenda: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 32, paddingHorizontal: 10, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara },
  botaoLegendaTexto: { fontSize: 13, fontWeight: '600', color: cores.primaria },
  buscaCaixa: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    marginHorizontal: espaco.lg,
    marginTop: espaco.md,
    height: 44,
    paddingHorizontal: espaco.md,
    backgroundColor: cores.fundoCard,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
  },
  busca: { flex: 1, color: cores.texto, fontSize: 14, paddingVertical: 0 },
  filtrosFaixa: { marginTop: espaco.md, backgroundColor: cores.fundoCard, borderTopWidth: 1, borderBottomWidth: 1, borderColor: cores.borda },
  filtros: { gap: espaco.sm, paddingHorizontal: espaco.lg, paddingVertical: 10 },
  filtro: { height: 36, justifyContent: 'center', paddingHorizontal: espaco.md, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard },
  filtroAtivo: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  filtroTexto: { fontSize: 13, fontWeight: '600', color: cores.texto },
  filtroTextoAtivo: { color: cores.onPrimaria },
  legenda: { marginHorizontal: espaco.lg, marginTop: 10, padding: espaco.md, gap: 7, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md },
  legendaLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  legendaTexto: { flex: 1, fontSize: 12, lineHeight: 16, color: cores.textoSecundario },
  aviso: { ...tipografia.legenda, color: cores.acentoTexto, marginHorizontal: espaco.lg, marginTop: espaco.sm },
  resumoLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, paddingRight: espaco.lg, paddingTop: 10 },
  resumo: { fontSize: 12, color: cores.textoSecundario, paddingHorizontal: espaco.lg },
  botaoOrdem: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '58%', height: 32, paddingHorizontal: 10, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara },
  botaoOrdemTexto: { fontSize: 12, fontWeight: '600', color: cores.primaria, flexShrink: 1 },
  lista: { padding: espaco.lg, paddingTop: espaco.sm, gap: espaco.sm, paddingBottom: 96 },
  centro: { alignItems: 'center', justifyContent: 'center', padding: espaco.xl, gap: espaco.md },
  textoSecundario: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
  botao: { backgroundColor: cores.primaria, borderRadius: raio.sm, paddingHorizontal: espaco.lg, paddingVertical: 10 },
  botaoTexto: { color: cores.onPrimaria, fontWeight: '600' },
  card: { backgroundColor: cores.fundoCard, borderRadius: raio.md + 2, borderWidth: 1, borderColor: cores.borda, paddingHorizontal: espaco.md, paddingVertical: 10, gap: 6 },
  cardPressionado: { backgroundColor: cores.divisor },
  cardTopo: { flexDirection: 'row', alignItems: 'baseline', gap: espaco.sm },
  cardNome: { ...tipografia.destaque, color: cores.texto, flex: 1 },
  codigo: { fontSize: 12, color: cores.textoSecundario },
  horario: { ...tipografia.rotulo, color: cores.textoSecundario },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cardRodape: { flexDirection: 'row', gap: espaco.md },
  cardInfo: { fontSize: 12, color: cores.textoSecundario },
  cardInfoValor: { fontWeight: '700', color: cores.texto, fontVariant: ['tabular-nums'] },
});
