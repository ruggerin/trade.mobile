import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useLayoutEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buscarCortesEquipe, DIAS_CORTES, type OcorrenciaCorte } from '../../lib/api/equipeVendas';
import { filtrarCortes, haQuanto, textoDoCorte, type FiltroCortes } from '../../lib/modoSupervisor';
import { useEstaOnline } from '../../lib/network';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { NavegacaoSupervisor } from '../../navigation/rotasSupervisor';
import { cores, espaco, raio, tipografia } from '../../theme';
import { AvisoSemInternet, Chips, EstadoVazio, TopoSupervisor } from './comum';
import { textoDaFalha } from '../../lib/api/rotaAusente';

// Cortes e bloqueios da equipe (docs/149, protótipo V2 "CortesEquipe"): pedidos parados em bloqueio
// no ERP (posição B, com a crítica mais recente como motivo) e itens cortados no faturamento, como o
// ERP manda (docs/141). Sem o acompanhamento ligado no extrator, só os bloqueios aparecem.
export function CortesEquipeScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<NavegacaoSupervisor>>();
  const route = useRoute<RouteProp<NavegacaoSupervisor, 'CortesEquipe'>>();
  const insets = useSafeAreaInsets();
  const online = useEstaOnline();
  const [filtro, setFiltro] = useState<FiltroCortes>(route.params?.filtro ?? 'todos');
  const [dias, setDias] = useState<number>(DIAS_CORTES[0]);
  const query = useQuery({ queryKey: ['equipe-vendas', 'cortes', dias], queryFn: () => buscarCortesEquipe(dias), retry: false });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);

  useLayoutEffect(() => navigation.setOptions({ headerShown: false }), [navigation]);

  const itens = query.data?.itens ?? [];
  const lista = filtrarCortes(itens, filtro);
  const conta = (f: FiltroCortes) => filtrarCortes(itens, f).length;

  return (
    <View style={s.tela}>
      <TopoSupervisor titulo="Cortes e bloqueios" sub={`Equipe · últimos ${dias} dias`} onVoltar={() => navigation.goBack()}>
        <Chips
          rotulo="Tipo"
          opcoes={[
            { id: 'todos' as FiltroCortes, nome: `Todos (${conta('todos')})` },
            { id: 'BLOQUEADO' as FiltroCortes, nome: `Bloqueados (${conta('BLOQUEADO')})` },
            { id: 'CORTE' as FiltroCortes, nome: `Com corte (${conta('CORTE')})` },
          ]}
          valor={filtro}
          onEscolher={setFiltro}
        />
        <Chips rotulo="Período" opcoes={DIAS_CORTES.map((d) => ({ id: d as number, nome: `${d} dias` }))} valor={dias} onEscolher={setDias} />
      </TopoSupervisor>
      <ScrollView contentContainerStyle={[s.corpo, { paddingBottom: insets.bottom + espaco.xl }]} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {!online && <AvisoSemInternet texto="Sem internet: a lista é a da última busca deste período." />}
        {query.isError && !query.data && <Text style={s.vazio}>{textoDaFalha(query.error, 'Não foi possível buscar os cortes. Puxe para baixo para tentar de novo.')}</Text>}
        {query.isLoading && <Text style={s.vazio}>Carregando…</Text>}

        {query.data && (
          <View style={s.totais}>
            <View style={{ flex: 1 }}>
              <Text style={s.miniRotulo}>Perdido em cortes</Text>
              <Text style={[s.total, { color: cores.acentoTexto }]}>{formatarMoeda(query.data.perdido_em_cortes)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.miniRotulo}>Parado em bloqueio</Text>
              <Text style={[s.total, { color: cores.erro }]}>{formatarMoeda(query.data.parado_em_bloqueio)}</Text>
            </View>
          </View>
        )}

        {query.data && lista.length === 0 && (
          <EstadoVazio icone="check-circle-outline" titulo="Nada por aqui" texto={`Nenhum pedido da equipe ${filtro === 'BLOQUEADO' ? 'bloqueado' : filtro === 'CORTE' ? 'com corte' : 'bloqueado ou com corte'} nos últimos ${dias} dias.`} />
        )}

        {lista.map((o) => (
          <CartaoCorte key={`${o.tipo}-${o.pedido_id}`} o={o} onVer={() => navigation.navigate('AcompanhamentoPedido', { pedidoId: o.pedido_id })} />
        ))}
      </ScrollView>
    </View>
  );
}

function CartaoCorte({ o, onVer }: { o: OcorrenciaCorte; onVer: () => void }) {
  const bloqueado = o.tipo === 'BLOQUEADO';
  const numero = o.numero_pedido_erp ?? o.numero;
  return (
    <View style={s.cartao}>
      <View style={s.linhaEntre}>
        <View style={[s.selo, { backgroundColor: bloqueado ? cores.erroFundo : cores.acentoMedio }]}>
          <Text style={[s.seloTexto, { color: bloqueado ? cores.erro : cores.acentoTexto }]}>{bloqueado ? 'Bloqueado no ERP' : 'Corte no faturamento'}</Text>
        </View>
        <Text style={s.quando}>
          {o.vendedor.nome ?? 'Vendedor'} · {haQuanto(o.quando)}
        </Text>
      </View>
      <View style={s.linhaEntre}>
        <Text style={s.cliente} numberOfLines={2}>
          {o.cliente.fantasia ?? 'Cliente'}
          {numero ? ` · ${numero}` : ''}
        </Text>
        <Text style={[s.valor, { color: bloqueado ? cores.texto : cores.acentoTexto }]}>{bloqueado ? formatarMoeda(o.valor) : `−${formatarMoeda(o.valor)}`}</Text>
      </View>
      {bloqueado ? <Text style={s.texto}>{o.texto}</Text> : o.cortes.map((c, i) => <Text key={i} style={s.texto}>{textoDoCorte(c)}</Text>)}
      <Pressable onPress={onVer} style={({ pressed }) => [s.botao, pressed && { opacity: 0.8 }]} accessibilityRole="button">
        <Text style={s.botaoTexto}>Ver pedido</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { padding: espaco.lg, gap: espaco.md },
  totais: { flexDirection: 'row', gap: espaco.md, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.lg },
  miniRotulo: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  total: { fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.lg, gap: espaco.sm },
  linhaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: espaco.sm },
  selo: { paddingHorizontal: espaco.sm, paddingVertical: 3, borderRadius: raio.pill },
  seloTexto: { fontSize: 11.5, fontWeight: '700' },
  quando: { fontSize: 12, color: cores.textoSecundario, flexShrink: 1, textAlign: 'right' },
  cliente: { ...tipografia.destaque, fontSize: 15, color: cores.texto, flex: 1 },
  valor: { ...tipografia.destaque, fontSize: 15, fontVariant: ['tabular-nums'] },
  texto: { fontSize: 13, color: cores.texto },
  botao: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: espaco.lg, borderRadius: raio.md, borderWidth: 1, borderColor: cores.bordaForte, alignItems: 'center', justifyContent: 'center', marginTop: espaco.xs },
  botaoTexto: { fontSize: 13.5, fontWeight: '700', color: cores.texto },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.lg },
});
