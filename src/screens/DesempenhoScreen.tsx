import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { SeloSituacao } from '../components/BarraMeta';
import { dataLocal } from '../lib/acompanhamentos';
import { buscarMinhasMetas } from '../lib/api/metas';
import { listarMinhasNaoVendas } from '../lib/api/naoVendas';
import { listarTodosMeusPedidosVenda } from '../lib/api/pedidosVenda';
import { listarPontosVenda } from '../lib/api/pontosVenda';
import { useAuth } from '../lib/auth/AuthContext';
import { diasUteis, indicadorGeral, periodoDe, situacaoMeta } from '../lib/metas';
import { formatarMoeda } from '../lib/pedidoVenda';
import { pedidoEnviado, resumoDoPeriodo } from '../lib/resumoVendedor';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import type { VendasStackParamList } from '../navigation/VendasStack';
import { cores, espaco, raio, tipografia } from '../theme';

type Props = NativeStackScreenProps<VendasStackParamList, 'Desempenho'>;

// Desempenho do próprio vendedor no mês (docs/120): positivação da carteira, venda, não vendas
// por motivo e quem da carteira ainda não comprou — a mesma regra do relatório do admin.
export function DesempenhoScreen({ navigation }: Props) {
  const { usuario } = useAuth();
  const hoje = dataLocal(new Date());
  const inicioMes = `${hoje.slice(0, 8)}01`;
  const clientesQuery = useQuery({ queryKey: ['pontos-venda', 'carteira'], queryFn: () => listarPontosVenda() });
  const pedidosQuery = useQuery({
    queryKey: ['pedidos-venda-mes-todos', inicioMes],
    queryFn: () => listarTodosMeusPedidosVenda({ data_inicio: inicioMes, data_fim: hoje }),
  });
  const naoVendasQuery = useQuery({ queryKey: ['nao-vendas', inicioMes, hoje], queryFn: () => listarMinhasNaoVendas({ de: inicioMes, ate: hoje }, usuario?.id) });
  const periodo = periodoDe(new Date());
  const metasQuery = useQuery({ queryKey: ['metas', periodo], queryFn: () => buscarMinhasMetas(periodo), retry: false });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(clientesQuery.refetch, pedidosQuery.refetch, naoVendasQuery.refetch, metasQuery.refetch);
  const metas = metasQuery.data?.metas ?? [];
  const metaValor = indicadorGeral(metas, 'valor') ?? metas[0]?.indicadores[0] ?? null;

  const clientes = clientesQuery.data?.pontos_venda ?? [];
  const pedidos = pedidosQuery.data ?? [];
  const naoVendas = naoVendasQuery.data ?? [];
  const resumo = resumoDoPeriodo(pedidos, new Set(clientes.map((c) => c.id)));
  const pct = resumo.carteira ? Math.round((resumo.positivados / resumo.carteira) * 100) : 0;

  const motivos = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of naoVendas) m.set(n.motivo?.descricao ?? 'Sem motivo', (m.get(n.motivo?.descricao ?? 'Sem motivo') ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [naoVendas]);
  const semCompra = useMemo(() => {
    const comPedido = new Set(pedidos.filter(pedidoEnviado).map((p) => p.ponto_venda?.id));
    return clientes.filter((c) => !comPedido.has(c.id)).sort((a, b) => a.fantasia.localeCompare(b.fantasia));
  }, [clientes, pedidos]);

  if (clientesQuery.isLoading || pedidosQuery.isLoading) {
    return <ActivityIndicator style={{ marginTop: espaco.xl }} color={cores.primaria} />;
  }

  return (
    <ScrollView style={s.tela} contentContainerStyle={{ padding: espaco.lg, gap: espaco.xl }} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
      {metaValor && (
        <Pressable style={({ pressed }) => [s.metas, pressed && { backgroundColor: cores.fundo }]} onPress={() => navigation.navigate('Metas')} accessibilityRole="button">
          <View style={s.metasIcone}>
            <MaterialCommunityIcons name="bullseye-arrow" size={22} color={cores.primaria} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.linhaTexto}>Metas do mês</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: espaco.sm }}>
              <Text style={s.sub}>{Math.round(metaValor.percentual ?? 0)}% da meta{metaValor.indicador === 'valor' ? ' de valor' : ''}</Text>
              <SeloSituacao situacao={situacaoMeta(metaValor, diasUteis(periodo, new Date(), metasQuery.data?.feriados))} />
            </View>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={cores.textoTerciario} />
        </Pressable>
      )}

      <View style={s.cartao}>
        <Text style={s.rotulo}>Positivação no mês</Text>
        <Text style={s.grande}>
          {resumo.positivados} de {resumo.carteira} <Text style={s.pct}>({pct}%)</Text>
        </Text>
        <View style={s.trilho}>
          <View style={[s.barra, { width: `${pct}%` }]} />
        </View>
        <View style={s.tres}>
          <Numero rotulo="Vendido" valor={formatarMoeda(resumo.vendido)} />
          <Numero rotulo="Pedidos" valor={String(resumo.pedidos)} />
          <Numero rotulo="Não vendas" valor={String(naoVendas.length)} />
        </View>
      </View>

      <View style={{ gap: espaco.sm }}>
        <Text style={s.titulo}>Por que não vendeu</Text>
        <View style={s.lista}>
          {motivos.length === 0 ? (
            <Text style={s.vazio}>Nenhuma não venda registrada no mês.</Text>
          ) : (
            motivos.map(([motivo, q], i) => (
              <View key={motivo} style={[s.linha, i > 0 && s.divisor]}>
                <Text style={s.linhaTexto}>{motivo}</Text>
                <View style={s.motivoTrilho}>
                  <View style={[s.motivoBarra, { width: `${(q / motivos[0][1]) * 100}%` }]} />
                </View>
                <Text style={s.q}>{q}</Text>
              </View>
            ))
          )}
        </View>
      </View>

      <View style={{ gap: espaco.sm }}>
        <Text style={s.titulo}>Ainda não compraram no mês ({semCompra.length})</Text>
        <View style={s.lista}>
          {semCompra.length === 0 ? (
            <Text style={s.vazio}>Toda a carteira já comprou este mês.</Text>
          ) : (
            semCompra.map((c, i) => (
              <Pressable
                key={c.id}
                style={({ pressed }) => [s.linha, i > 0 && s.divisor, pressed && { backgroundColor: cores.fundo }]}
                onPress={() => navigation.navigate('Cliente', { cliente: c })}
                accessibilityRole="button"
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.linhaTexto} numberOfLines={1}>
                    {c.fantasia}
                  </Text>
                  {!!c.bairro && <Text style={s.sub}>{c.bairro}</Text>}
                </View>
              </Pressable>
            ))
          )}
        </View>
      </View>
    </ScrollView>
  );
}

function Numero({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={s.numero} numberOfLines={1} adjustsFontSizeToFit>
        {valor}
      </Text>
      <Text style={s.sub}>{rotulo}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  metas: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.md },
  metasIcone: { width: 40, height: 40, borderRadius: raio.md, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  cartao: { backgroundColor: cores.ticket, borderRadius: raio.xl, padding: espaco.lg, gap: espaco.sm },
  rotulo: { ...tipografia.rotulo, fontSize: 11, color: cores.ticketTextoSecundario },
  grande: { fontSize: 28, fontWeight: '800', color: cores.ticketTexto, fontVariant: ['tabular-nums'] },
  pct: { fontSize: 18, fontWeight: '700', color: cores.ticketTextoSecundario },
  trilho: { height: 8, borderRadius: 4, backgroundColor: cores.ticketMetaTrilho, overflow: 'hidden' },
  barra: { height: 8, backgroundColor: cores.ticketMeta },
  tres: { flexDirection: 'row', gap: espaco.md, marginTop: espaco.sm },
  numero: { fontSize: 17, fontWeight: '800', color: cores.ticketTexto, fontVariant: ['tabular-nums'] },
  titulo: { ...tipografia.subtitulo, color: cores.texto },
  lista: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, overflow: 'hidden' },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.md },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  linhaTexto: { ...tipografia.destaque, fontSize: 14, color: cores.texto, flexShrink: 1 },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  motivoTrilho: { flex: 1, height: 6, borderRadius: 3, backgroundColor: cores.divisor, overflow: 'hidden' },
  motivoBarra: { height: 6, backgroundColor: cores.acento },
  q: { fontSize: 14, fontWeight: '800', color: cores.texto, minWidth: 24, textAlign: 'right', fontVariant: ['tabular-nums'] },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.lg },
});
