import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { dataLocal } from '../lib/acompanhamentos';
import { listarMinhasNaoVendas } from '../lib/api/naoVendas';
import { listarOrdensServicoAgenda } from '../lib/api/ordensServico';
import { listarMeusPedidosVenda } from '../lib/api/pedidosVenda';
import { listarPontosVenda } from '../lib/api/pontosVenda';
import { montarCarteira, SITUACAO_CLIENTE, type ItemCarteira } from '../lib/carteira';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import { usePedidosNaFila } from '../components/PedidosNaFila';
import type { VendasStackParamList } from '../navigation/VendasStack';
import { cores, espaco, raio, sombraCard, tipografia } from '../theme';
import { useAuth } from '../lib/auth/AuthContext';

type Props = NativeStackScreenProps<VendasStackParamList, 'Carteira'>;
type Aba = 'rota' | 'todos';

// Tela inicial do modo vendas (docs/120): os clientes da rota de hoje e o resto da carteira, com o
// que já aconteceu hoje em cada um. A carteira vem do cache offline; pedidos, não vendas e rota
// precisam de rede — sem ela, a lista aparece sem a situação do dia.
export function CarteiraScreen({ navigation }: Props) {
  const hoje = useMemo(() => dataLocal(new Date()), []);
  const { usuario } = useAuth();
  const [aba, setAba] = useState<Aba>('rota');
  const [busca, setBusca] = useState('');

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
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(
    clientesQuery.refetch,
    rotaQuery.refetch,
    pedidosQuery.refetch,
    naoVendasQuery.refetch,
  );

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

  const termo = busca.trim().toLowerCase();
  const lista = (aba === 'rota' ? carteira.rota : [...carteira.rota, ...carteira.outros]).filter(
    (i) =>
      !termo ||
      i.cliente.fantasia.toLowerCase().includes(termo) ||
      i.cliente.razao_social.toLowerCase().includes(termo) ||
      (i.cliente.codigo_externo?.toLowerCase().includes(termo) ?? false) ||
      (i.cliente.cnpj?.includes(termo) ?? false),
  );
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

  return (
    <View style={styles.container}>
      <View style={styles.resumo}>
        <Resumo valor={carteira.resumo.naRota} rotulo="na rota" />
        <Resumo valor={carteira.resumo.positivados} rotulo="vendidos" cor={cores.sucessoTexto} />
        <Resumo valor={carteira.resumo.naoVendas} rotulo="não vendeu" cor={cores.erroTexto} />
      </View>

      <View style={styles.abas}>
        {(
          [
            ['rota', `Rota de hoje (${carteira.rota.length})`],
            ['todos', `Todos (${carteira.rota.length + carteira.outros.length})`],
          ] as const
        ).map(([a, rotulo]) => (
          <Pressable key={a} style={[styles.aba, aba === a && styles.abaAtiva]} onPress={() => setAba(a)}>
            <Text style={[styles.abaTexto, aba === a && styles.abaTextoAtiva]}>{rotulo}</Text>
          </Pressable>
        ))}
      </View>

      <TextInput
        style={styles.busca}
        value={busca}
        onChangeText={setBusca}
        placeholder="Buscar por nome, código ou CNPJ"
        placeholderTextColor={cores.textoTerciario}
        autoCorrect={false}
      />

      {semSituacaoDoDia && (
        <Text style={styles.aviso}>Sem conexão: a situação de hoje de cada cliente aparece quando a rede voltar.</Text>
      )}

      <FlatList
        data={lista}
        keyExtractor={(i) => i.cliente.id}
        contentContainerStyle={styles.lista}
        refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}
        ListEmptyComponent={
          <View style={styles.centro}>
            <MaterialCommunityIcons name="account-group-outline" size={40} color={cores.textoTerciario} />
            <Text style={styles.textoSecundario}>
              {termo ? 'Nenhum cliente encontrado.' : aba === 'rota' ? 'Nenhum cliente na rota de hoje.' : 'Nenhum cliente na sua carteira.'}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <ClienteCard
            item={item}
            onPress={() => navigation.navigate('Cliente', { cliente: item.cliente, ordemServico: item.ordemServico ?? undefined })}
          />
        )}
      />
    </View>
  );
}

function Resumo({ valor, rotulo, cor = cores.texto }: { valor: number; rotulo: string; cor?: string }) {
  return (
    <View style={styles.resumoItem}>
      <Text style={[styles.resumoValor, { color: cor }]}>{valor}</Text>
      <Text style={styles.resumoRotulo}>{rotulo}</Text>
    </View>
  );
}

function ClienteCard({ item, onPress }: { item: ItemCarteira; onPress: () => void }) {
  const situacao = SITUACAO_CLIENTE[item.situacao];
  const { cliente } = item;
  return (
    <Pressable style={({ pressed }) => [styles.card, pressed && styles.cardPressionado]} onPress={onPress}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.cardNome} numberOfLines={1}>
          {cliente.fantasia}
        </Text>
        <Text style={styles.textoSecundario} numberOfLines={1}>
          {[cliente.codigo_externo && `Cód. ${cliente.codigo_externo}`, cliente.bairro, cliente.cidade].filter(Boolean).join(' · ')}
        </Text>
        <View style={[styles.chip, { backgroundColor: situacao.fundo }]}>
          <Text style={[styles.chipTexto, { color: situacao.cor }]}>{situacao.label}</Text>
        </View>
      </View>
      {item.horario && <Text style={styles.horario}>{item.horario}</Text>}
      <MaterialCommunityIcons name="chevron-right" size={22} color={cores.textoTerciario} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: cores.fundo },
  resumo: {
    flexDirection: 'row',
    marginHorizontal: espaco.lg,
    marginTop: espaco.md,
    backgroundColor: cores.fundoCard,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.borda,
    paddingVertical: espaco.md,
  },
  resumoItem: { flex: 1, alignItems: 'center' },
  resumoValor: { ...tipografia.titulo },
  resumoRotulo: { ...tipografia.legenda, color: cores.textoSecundario },
  abas: { flexDirection: 'row', gap: espaco.sm, paddingHorizontal: espaco.lg, paddingTop: espaco.md },
  aba: {
    borderRadius: raio.pill,
    borderWidth: 1,
    borderColor: cores.borda,
    paddingHorizontal: espaco.md,
    paddingVertical: 6,
    backgroundColor: cores.fundoCard,
  },
  abaAtiva: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  abaTexto: { ...tipografia.legenda, color: cores.textoSecundario },
  abaTextoAtiva: { color: cores.onPrimaria },
  busca: {
    marginHorizontal: espaco.lg,
    marginTop: espaco.md,
    backgroundColor: cores.fundoCard,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
    paddingHorizontal: espaco.md,
    paddingVertical: 10,
    color: cores.texto,
  },
  aviso: { ...tipografia.legenda, color: cores.acentoTexto, marginHorizontal: espaco.lg, marginTop: espaco.sm },
  lista: { padding: espaco.lg, gap: espaco.md, paddingBottom: 96 },
  centro: { alignItems: 'center', justifyContent: 'center', padding: espaco.xl, gap: espaco.md },
  textoSecundario: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  botao: { backgroundColor: cores.primaria, borderRadius: raio.sm, paddingHorizontal: espaco.lg, paddingVertical: 10 },
  botaoTexto: { color: cores.onPrimaria, fontWeight: '600' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    backgroundColor: cores.fundoCard,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.borda,
    padding: espaco.md,
    ...sombraCard,
  },
  cardPressionado: { backgroundColor: cores.divisor },
  cardNome: { ...tipografia.destaque, color: cores.texto },
  horario: { ...tipografia.rotulo, color: cores.textoSecundario },
  chip: { alignSelf: 'flex-start', borderRadius: raio.pill, paddingHorizontal: 8, paddingVertical: 2, marginTop: 4 },
  chipTexto: { ...tipografia.legenda },
});
