import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { PedidosNaFila } from '../components/PedidosNaFila';
import { buscarPedidoSemVisitaPermitido } from '../lib/api/parametros';
import { useAuth } from '../lib/auth/AuthContext';
import { listarMeusPedidosVenda, listarTodosMeusPedidosVenda } from '../lib/api/pedidosVenda';
import { dataLocal } from '../lib/acompanhamentos';
import { ROTULO_SITUACAO, situacaoDoPedido } from '../lib/resumoVendedor';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import { formatarMoeda, mensagemErroPedido, seloErp, STATUS_PEDIDO_VENDA } from '../lib/pedidoVenda';
import type { PedidosStackParamList } from '../navigation/PedidosStack';
import type { PedidoVenda, StatusPedidoVenda } from '../types/api';
import { cores, espaco, raio, sombraCard, sombraFlutuante, tipografia } from '../theme';

type Props = NativeStackScreenProps<PedidosStackParamList, 'PedidosLista'>;

type Filtro = 'abertos' | 'concluidos' | 'todos';
const STATUS_POR_FILTRO: Record<Filtro, StatusPedidoVenda[] | undefined> = {
  abertos: ['RASCUNHO', 'PENDENTE_AUTORIZACAO', 'APROVADO'],
  concluidos: ['CONCLUIDO', 'CANCELADO'],
  todos: undefined,
};
const ROTULO_FILTRO: Record<Filtro, string> = { abertos: 'Em aberto', concluidos: 'Encerrados', todos: 'Todos' };

// Aba "Pedidos" — só aparece no "modo Vendedor" (pedidos_venda.criar). Os pedidos do próprio
// vendedor; a fila de autorização fica no admin web. Ver docs/38-PEDIDO-VENDEDOR.md §8.
export function PedidosVendaListScreen({ navigation, route }: Props) {
  const [filtro, setFiltro] = useState<Filtro>('abertos');
  // Vindo da home do vendedor: só os pedidos daquela situação, no mesmo período dos números dela.
  const situacao = route.params?.situacao;
  const desde = route.params?.desde;
  const query = useQuery({
    queryKey: ['pedidos-venda-lista', situacao ? `situacao:${situacao}:${desde}` : filtro],
    queryFn: async () => {
      if (!situacao) return (await listarMeusPedidosVenda({ status: STATUS_POR_FILTRO[filtro] })).pedidos_venda;
      if (situacao === 'FILA') return [];
      const todos = await listarTodosMeusPedidosVenda({ data_inicio: desde ?? dataLocal(new Date()), data_fim: dataLocal(new Date()) });
      return todos.filter((p) => situacaoDoPedido(p) === situacao);
    },
  });
  const pedidos = query.data ?? [];
  // Pedido aprovado/rejeitado no admin aparece ao voltar pra aba (ver lib/useRecarregarAoFocar.ts).
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);
  // PEDIDO_VENDA_SEM_VISITA_PERMITIDO desligado = pedido só nasce pelo "Emitir pedido" da visita.
  const { usuario } = useAuth();
  const semVisitaQuery = useQuery({ queryKey: ['pedido-sem-visita-permitido', usuario?.id], queryFn: () => buscarPedidoSemVisitaPermitido(usuario) });
  const semVisitaPermitido = semVisitaQuery.data ?? false;

  return (
    <View style={styles.container}>
      <View style={styles.filtros}>
        {situacao ? (
          <Pressable
            style={[styles.filtro, styles.filtroAtivo, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}
            onPress={() => navigation.setParams({ situacao: undefined, desde: undefined })}
            accessibilityRole="button"
            accessibilityLabel={`Tirar o filtro ${ROTULO_SITUACAO[situacao]}`}
          >
            <Text style={[styles.filtroTexto, styles.filtroTextoAtivo]}>
              {ROTULO_SITUACAO[situacao]}
              {desde ? ' no mês' : ''}
            </Text>
            <MaterialCommunityIcons name="close" size={14} color={cores.onPrimaria} />
          </Pressable>
        ) : (
          (Object.keys(ROTULO_FILTRO) as Filtro[]).map((f) => (
            <Pressable key={f} style={[styles.filtro, filtro === f && styles.filtroAtivo]} onPress={() => setFiltro(f)}>
              <Text style={[styles.filtroTexto, filtro === f && styles.filtroTextoAtivo]}>{ROTULO_FILTRO[f]}</Text>
            </Pressable>
          ))
        )}
      </View>

      {query.isLoading ? (
        <ActivityIndicator style={{ marginTop: espaco.xl }} size="large" color={cores.primaria} />
      ) : query.isError ? (
        <View style={styles.lista}>
          <PedidosNaFila onAbrirPedido={(id) => navigation.navigate('PedidoVenda', { pedidoId: id })} />
        <View style={styles.centro}>
          <Text style={styles.textoSecundario}>{mensagemErroPedido(query.error, 'Não foi possível carregar os pedidos.')}</Text>
          <Pressable style={styles.botaoRetry} onPress={() => void query.refetch()}>
            <Text style={styles.botaoRetryTexto}>Tentar novamente</Text>
          </Pressable>
        </View>
        </View>
      ) : (
        <FlatList
          data={pedidos}
          keyExtractor={(p) => p.id}
          contentContainerStyle={styles.lista}
          refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}
          ListHeaderComponent={<PedidosNaFila onAbrirPedido={(id) => navigation.navigate('PedidoVenda', { pedidoId: id })} />}
          ListEmptyComponent={
            <View style={styles.centro}>
              <MaterialCommunityIcons name="cart-outline" size={40} color={cores.textoTerciario} />
              <Text style={styles.textoSecundario}>Nenhum pedido aqui ainda.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <PedidoCard pedido={item} onPress={() => navigation.navigate('PedidoVenda', { pedidoId: item.id })} />
          )}
        />
      )}

      {semVisitaPermitido ? (
        <Pressable style={styles.fab} onPress={() => navigation.navigate('PedidoVenda', undefined)}>
          <MaterialCommunityIcons name="plus" size={22} color={cores.onPrimaria} />
          <Text style={styles.fabTexto}>Novo pedido</Text>
        </Pressable>
      ) : (
        semVisitaQuery.isSuccess && (
          <View style={styles.dica}>
            <MaterialCommunityIcons name="information-outline" size={18} color={cores.primaria} />
            <Text style={styles.dicaTexto}>
              Para emitir um pedido, faça check-in na loja e toque em "Emitir pedido" na visita.
            </Text>
          </View>
        )
      )}
    </View>
  );
}

function PedidoCard({ pedido, onPress }: { pedido: PedidoVenda; onPress: () => void }) {
  const status = STATUS_PEDIDO_VENDA[pedido.status];
  const erp = seloErp(pedido.erp);

  return (
    <Pressable style={({ pressed }) => [styles.card, pressed && styles.cardPressionado]} onPress={onPress}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.cardLoja} numberOfLines={1}>
          {pedido.ponto_venda?.fantasia ?? '—'}
        </Text>
        <Text style={styles.textoSecundario}>
          {new Date(pedido.created_at).toLocaleDateString('pt-BR')} · {pedido.total_itens}{' '}
          {pedido.total_itens === 1 ? 'item' : 'itens'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          <View style={[styles.chip, { backgroundColor: status.fundo }]}>
            <Text style={[styles.chipTexto, { color: status.cor }]}>{status.label}</Text>
          </View>
          {erp && (
            <View style={[styles.chip, { backgroundColor: erp.fundo }]}>
              <Text style={[styles.chipTexto, { color: erp.cor }]}>{erp.label}</Text>
            </View>
          )}
        </View>
      </View>
      <Text style={styles.cardTotal}>{formatarMoeda(pedido.total)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: cores.fundo },
  filtros: { flexDirection: 'row', gap: espaco.sm, paddingHorizontal: espaco.lg, paddingTop: espaco.md },
  filtro: {
    borderRadius: raio.pill,
    borderWidth: 1,
    borderColor: cores.borda,
    paddingHorizontal: espaco.md,
    paddingVertical: 6,
    backgroundColor: cores.fundoCard,
  },
  filtroAtivo: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  filtroTexto: { ...tipografia.legenda, color: cores.textoSecundario },
  filtroTextoAtivo: { color: cores.onPrimaria },
  lista: { padding: espaco.lg, gap: espaco.md, paddingBottom: 96 },
  centro: { alignItems: 'center', justifyContent: 'center', padding: espaco.xl, gap: espaco.md },
  textoSecundario: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'left' },
  botaoRetry: { backgroundColor: cores.primaria, borderRadius: raio.sm, paddingHorizontal: espaco.lg, paddingVertical: 10 },
  botaoRetryTexto: { color: cores.onPrimaria, fontWeight: '600' },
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
  cardLoja: { ...tipografia.destaque, color: cores.texto },
  cardTotal: { ...tipografia.subtitulo, color: cores.texto },
  chip: { alignSelf: 'flex-start', borderRadius: raio.pill, paddingHorizontal: 8, paddingVertical: 2, marginTop: 4 },
  chipTexto: { ...tipografia.legenda },
  fab: {
    position: 'absolute',
    right: espaco.lg,
    bottom: espaco.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.xs,
    backgroundColor: cores.primaria,
    borderRadius: raio.pill,
    paddingHorizontal: espaco.lg,
    paddingVertical: espaco.md,
    ...sombraFlutuante,
  },
  fabTexto: { ...tipografia.botao, color: cores.onPrimaria },
  dica: {
    position: 'absolute',
    left: espaco.lg,
    right: espaco.lg,
    bottom: espaco.lg,
    flexDirection: 'row',
    gap: espaco.sm,
    alignItems: 'center',
    backgroundColor: cores.primariaClara,
    borderRadius: raio.md,
    padding: espaco.md,
  },
  dicaTexto: { ...tipografia.corpoSecundario, color: cores.primariaEscura, flex: 1 },
});
