import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useLayoutEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Trilho } from '../../components/BarraMeta';
import { buscarRankingEquipe, type PeriodoEquipe } from '../../lib/api/equipeVendas';
import { iniciais, linhasDaEquipe, regraDoPeriodo, ROTULO_PERIODO, ultimoPedido, type LinhaEquipe } from '../../lib/modoSupervisor';
import { useEstaOnline } from '../../lib/network';
import { valorCurto } from '../../lib/painelVendedor';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { NavegacaoSupervisor } from '../../navigation/rotasSupervisor';
import { cores, espaco, raio, tipografia } from '../../theme';
import { AvisoSemInternet, Chips, EstadoVazio, TopoSupervisor } from './comum';
import { textoDaFalha } from '../../lib/api/rotaAusente';

const PERIODOS: { id: PeriodoEquipe; nome: string }[] = (['hoje', 'semana', 'mes'] as const).map((id) => ({ id, nome: ROTULO_PERIODO[id] }));

// Equipe (docs/149, protótipo V2 "Equipe"): ranking por % da meta no período, com o "esperado até
// hoje" (a régua do ritmo das metas). A meta é a mensal do ERP/admin; hoje e semana usam a parte dela
// pelos dias úteis (lib/modoSupervisor.ts regraDoPeriodo).
export function EquipeScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<NavegacaoSupervisor>>();
  const insets = useSafeAreaInsets();
  const online = useEstaOnline();
  const [periodo, setPeriodo] = useState<PeriodoEquipe>('mes');
  const query = useQuery({ queryKey: ['equipe-vendas', 'ranking', periodo], queryFn: () => buscarRankingEquipe(periodo), retry: false });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);

  useLayoutEffect(() => navigation.setOptions({ headerShown: false }), [navigation]);

  const dados = query.data;
  const regra = dados ? regraDoPeriodo(dados) : null;
  const linhas = dados && regra ? linhasDaEquipe(dados, regra) : [];
  const n = dados?.vendedores.length ?? 0;

  return (
    <View style={s.tela}>
      <TopoSupervisor titulo="Equipe" sub={dados ? `${n} ${n === 1 ? 'vendedor' : 'vendedores'}` : null} onVoltar={() => navigation.goBack()}>
        <Chips rotulo="Período" opcoes={PERIODOS} valor={periodo} onEscolher={setPeriodo} />
      </TopoSupervisor>
      <ScrollView contentContainerStyle={[s.corpo, { paddingBottom: insets.bottom + espaco.xl }]} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {!online && <AvisoSemInternet texto="Sem internet: o ranking é o da última busca deste período." />}
        {query.isError && !dados && <Text style={s.vazio}>{textoDaFalha(query.error, 'Não foi possível buscar o ranking. Puxe para baixo para tentar de novo.')}</Text>}
        {query.isLoading && <Text style={s.vazio}>Carregando…</Text>}
        {dados && n === 0 && (
          <EstadoVazio icone="account-group-outline" titulo="Nenhum vendedor na sua equipe" texto="Quando houver vendedores com pedido ou meta no período, eles aparecem aqui, do maior para o menor % da meta." />
        )}

        {dados && regra && n > 0 && (
          <>
            <View style={s.linhaEntre}>
              <Text style={s.rotulo}>Ordenado por % da meta</Text>
              <Text style={s.esperado}>{regra.texto}</Text>
            </View>
            <View style={s.lista}>
              {linhas.map((v, i) => (
                <LinhaVendedor key={v.vendedor.id ?? `l${i}`} v={v} primeira={i === 0} esperado={regra.fracaoDaMeta !== null && periodo !== 'hoje' ? regra.esperado : null} onCortes={() => navigation.navigate('CortesEquipe')} />
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function LinhaVendedor({ v, primeira, esperado, onCortes }: { v: LinhaEquipe; primeira: boolean; esperado: number | null; onCortes: () => void }) {
  const corPct = v.atrasado ? cores.acentoEscuro : cores.primariaEscura;
  return (
    <View style={[s.linha, !primeira && s.divisor]}>
      <View style={s.topoLinha}>
        <View style={s.avatar}>
          <Text style={s.avatarTexto}>{iniciais(v.vendedor.nome)}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.nome} numberOfLines={1}>
            {v.posicao}º · {v.vendedor.nome ?? 'Vendedor'}
          </Text>
          <Text style={s.sub} numberOfLines={1}>
            {valorCurto(v.vendido)}
            {v.metaPeriodo !== null ? ` de ${valorCurto(v.metaPeriodo)}` : ' · sem meta'}
          </Text>
        </View>
        <Text style={[s.pct, { color: v.pct === null ? cores.textoSecundario : corPct }]}>{v.pct === null ? '—' : `${v.pct}%`}</Text>
      </View>
      {v.pct !== null && (
        <Trilho pct={Math.min(100, v.pct)} ritmo={esperado} cor={v.atrasado ? cores.acento : cores.primaria} fundo={cores.primariaMedia} corRitmo={cores.ticket} altura={8} />
      )}
      <Text style={s.info}>
        {v.vendedor.tipo === 'VENDEDOR_ERP'
          ? 'Vendedor do ERP sem usuário no Horus'
          : `${v.pedidos} ${v.pedidos === 1 ? 'pedido' : 'pedidos'} · positivação ${v.positivacaoPct === null ? '—' : `${v.positivacaoPct}%`} · último ${ultimoPedido(v.ultimo_pedido_em)}`}
      </Text>
      {v.cortes_bloqueios > 0 && (
        <Pressable onPress={onCortes} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${v.cortes_bloqueios} com corte ou bloqueio. Abrir cortes da equipe`}>
          <Text style={s.alerta}>
            {v.cortes_bloqueios} com corte ou bloqueio nos últimos 7 dias ›
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { padding: espaco.lg, gap: espaco.md },
  linhaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: espaco.sm, paddingHorizontal: 2 },
  rotulo: { ...tipografia.rotulo, color: cores.textoSecundario },
  esperado: { fontSize: 12.5, fontWeight: '700', color: cores.ticket },
  lista: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, overflow: 'hidden' },
  linha: { paddingHorizontal: espaco.lg, paddingVertical: espaco.md, gap: espaco.sm },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  topoLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  avatarTexto: { fontSize: 13, fontWeight: '800', color: cores.primariaTexto },
  nome: { ...tipografia.destaque, fontSize: 14.5, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, fontSize: 12.5, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  pct: { fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
  info: { fontSize: 12, color: cores.textoSecundario },
  alerta: { fontSize: 12.5, fontWeight: '700', color: cores.erro },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.lg },
});
