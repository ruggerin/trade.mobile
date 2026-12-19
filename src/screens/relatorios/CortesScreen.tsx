import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { dataLocal } from '../../lib/acompanhamentos';
import { buscarCortes, type FiltroPeriodo } from '../../lib/api/relatoriosVendedor';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { diaMes, PERIODOS_DO_MES } from '../../lib/relatoriosVendedor';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { VendasStackParamList } from '../../navigation/VendasStack';
import { cores, espaco } from '../../theme';
import { Cartao, EstadoConsulta, estilosRelatorio as e, SeletorPeriodo } from './ui';

type Props = NativeStackScreenProps<VendasStackParamList, 'RelatorioCortes'>;

// Cortes e faltas (docs/148 §6): o que o ERP tirou dos pedidos do período (docs/141), em valor, por
// motivo e por pedido. Cada pedido abre o acompanhamento, com a aba "Faltas e cortes".
export function CortesScreen({ navigation }: Props) {
  const hoje = dataLocal(new Date());
  const [filtro, setFiltro] = useState<FiltroPeriodo>({ periodo: 'mes' });
  const query = useQuery({ queryKey: ['relatorios-vendedor', 'cortes', filtro, hoje], queryFn: () => buscarCortes(filtro, hoje), retry: false });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);
  const d = query.data;
  const maiorMotivo = Math.max(1, ...(d?.motivos ?? []).map((m) => m.valor));

  return (
    <View style={e.tela}>
      <SeletorPeriodo opcoes={PERIODOS_DO_MES} filtro={filtro} onMudar={setFiltro} />
      <ScrollView contentContainerStyle={e.corpo} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {!d ? (
          <EstadoConsulta carregando={query.isLoading} erro={query.error} onTentar={() => void query.refetch()} />
        ) : !d.disponivel ? (
          <Text style={e.vazio}>O ERP da sua empresa ainda não informa cortes e faltas dos pedidos.</Text>
        ) : (
          <>
            <Cartao rotulo="Valor cortado">
              <Text style={e.rotulo}>{d.periodo.rotulo}</Text>
              <Text style={[s.grande, d.total.valor_cortado > 0 && { color: cores.erroTexto }]}>{formatarMoeda(d.total.valor_cortado)}</Text>
              <Text style={e.sub}>
                ficaram fora de {d.total.pedidos} {d.total.pedidos === 1 ? 'pedido' : 'pedidos'} ({d.total.itens} {d.total.itens === 1 ? 'item' : 'itens'})
              </Text>
            </Cartao>

            <View style={{ gap: espaco.sm }}>
              <Text style={e.titulo}>Por motivo</Text>
              <View style={e.lista}>
                {d.motivos.length === 0 ? (
                  <Text style={e.vazio}>Nenhum corte neste período.</Text>
                ) : (
                  d.motivos.map((m, i) => (
                    <View key={m.motivo} style={[e.linha, i > 0 && e.divisor, { flexDirection: 'column', alignItems: 'stretch', gap: 6 }]}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: espaco.sm }}>
                        <Text style={[e.linhaTexto, { flex: 1 }]}>{m.motivo}</Text>
                        <Text style={e.valor}>{formatarMoeda(m.valor)}</Text>
                      </View>
                      <View style={s.trilho}>
                        <View style={[s.barra, { width: `${(m.valor / maiorMotivo) * 100}%` }]} />
                      </View>
                      <Text style={e.sub}>{m.itens} {m.itens === 1 ? 'item' : 'itens'}</Text>
                    </View>
                  ))
                )}
              </View>
            </View>

            {d.pedidos.length > 0 && (
              <View style={{ gap: espaco.sm }}>
                <Text style={e.titulo}>Pedidos com corte</Text>
                <View style={e.lista}>
                  {d.pedidos.map((p, i) => (
                    <Pressable
                      key={p.id}
                      onPress={() => navigation.navigate('AcompanhamentoPedido', { pedidoId: p.id })}
                      style={({ pressed }) => [e.linha, i > 0 && e.divisor, pressed && { backgroundColor: cores.fundo }]}
                      accessibilityRole="button"
                      accessibilityLabel={`${p.cliente}, pedido ${p.numero ?? ''} de ${diaMes(p.data)}, ${formatarMoeda(p.valor_cortado)} cortados. Abrir acompanhamento`}
                    >
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={e.linhaTexto} numberOfLines={1}>
                          {p.cliente}
                        </Text>
                        <Text style={e.sub}>
                          {p.numero ? `Pedido ${p.numero} · ` : ''}
                          {diaMes(p.data)} · {p.itens_cortados} {p.itens_cortados === 1 ? 'item' : 'itens'}
                        </Text>
                      </View>
                      <Text style={[e.valor, { color: cores.erroTexto }]}>{formatarMoeda(p.valor_cortado)}</Text>
                      <MaterialCommunityIcons name="chevron-right" size={20} color={cores.textoTerciario} />
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  grande: { fontSize: 28, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  trilho: { height: 6, borderRadius: 3, backgroundColor: cores.divisor, overflow: 'hidden' },
  barra: { height: 6, backgroundColor: cores.erro },
});
