import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { dataLocal } from '../../lib/acompanhamentos';
import { listarPontosVenda } from '../../lib/api/pontosVenda';
import { buscarVendaPorPeriodo, type FiltroPeriodo, type VendaPorPeriodo } from '../../lib/api/relatoriosVendedor';
import { valorCurto } from '../../lib/painelVendedor';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { alturasDasBarras, PERIODOS, textoVariacao, tomVariacao } from '../../lib/relatoriosVendedor';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { VendasStackParamList } from '../../navigation/VendasStack';
import { cores, espaco, raio, tipografia } from '../../theme';
import { Cartao, EstadoConsulta, estilosRelatorio as e, SeletorPeriodo } from './ui';

type Props = NativeStackScreenProps<VendasStackParamList, 'RelatorioVendas'>;

const ALTURA = 140;
const CLIENTES_INICIAIS = 5;
const TITULO_GRAFICO: Record<VendaPorPeriodo['periodo']['agrupamento'], string> = { hora: 'Por hora', dia: 'Por dia', semana: 'Por semana', mes: 'Por mês' };

// Venda por período (docs/148 §4, protótipo V2 "RelatorioVendas"): total × o mesmo pedaço do
// período anterior, gráfico atual × anterior feito só com Views (sem biblioteca de gráfico) e a
// venda por cliente. Tudo calculado em GET /relatorios/vendedor/vendas.
export function VendaPeriodoScreen({ navigation }: Props) {
  const hoje = dataLocal(new Date());
  const [filtro, setFiltro] = useState<FiltroPeriodo>({ periodo: 'mes' });
  const [todos, setTodos] = useState(false);
  const query = useQuery({
    queryKey: ['relatorios-vendedor', 'vendas', filtro, hoje],
    queryFn: () => buscarVendaPorPeriodo(filtro, hoje),
    retry: false,
  });
  // Para abrir a ficha: a carteira já está no aparelho (a mesma consulta do Início).
  const carteiraQuery = useQuery({ queryKey: ['pontos-venda', 'carteira'], queryFn: () => listarPontosVenda() });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);
  const d = query.data;

  return (
    <View style={e.tela}>
      <SeletorPeriodo opcoes={PERIODOS} filtro={filtro} onMudar={(f) => { setFiltro(f); setTodos(false); }} />
      <ScrollView contentContainerStyle={e.corpo} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {!d ? (
          <EstadoConsulta carregando={query.isLoading} erro={query.error} onTentar={() => void query.refetch()} />
        ) : (
          <>
            <Total d={d} />
            <Grafico d={d} />
            <Cartao rotulo="Venda por cliente">
              <View style={s.linhaEntre}>
                <Text style={e.titulo}>Por cliente</Text>
                {d.clientes.length > CLIENTES_INICIAIS && (
                  <Pressable onPress={() => setTodos(!todos)} accessibilityRole="button" hitSlop={8} style={{ paddingVertical: 6 }}>
                    <Text style={s.link}>{todos ? 'Ver só os maiores' : `Ver todos (${d.clientes.length})`}</Text>
                  </Pressable>
                )}
              </View>
              {d.clientes.length === 0 ? (
                <Text style={e.sub}>Nenhum pedido enviado neste período.</Text>
              ) : (
                (todos ? d.clientes : d.clientes.slice(0, CLIENTES_INICIAIS)).map((c, i) => {
                  const loja = carteiraQuery.data?.pontos_venda.find((p) => p.id === c.id);
                  const sub = `${c.pedidos} ${c.pedidos === 1 ? 'pedido' : 'pedidos'}${c.participacao_pct !== null ? ` · ${Math.round(c.participacao_pct)}% do período` : ''}`;
                  return (
                    <Pressable
                      key={c.id}
                      disabled={!loja}
                      onPress={() => loja && navigation.navigate('Cliente', { cliente: loja })}
                      style={({ pressed }) => [s.cliente, i > 0 && e.divisor, pressed && { backgroundColor: cores.fundo }]}
                      accessibilityRole={loja ? 'button' : undefined}
                      accessibilityLabel={`${c.fantasia}, ${sub}, ${formatarMoeda(c.valor)}${loja ? '. Abrir cliente' : ''}`}
                    >
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={e.linhaTexto} numberOfLines={1}>
                          {c.fantasia}
                        </Text>
                        <Text style={e.sub}>{sub}</Text>
                      </View>
                      <Text style={e.valor}>{formatarMoeda(c.valor)}</Text>
                    </Pressable>
                  );
                })
              )}
            </Cartao>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Total({ d }: { d: VendaPorPeriodo }) {
  const variacao = textoVariacao(d.variacao_pct);
  const tom = tomVariacao(d.variacao_pct);
  const selo = {
    fundo: tom === 'alta' ? cores.sucessoFundo : tom === 'queda' ? cores.erroFundo : cores.primariaClara,
    cor: tom === 'alta' ? cores.sucessoTexto : tom === 'queda' ? cores.erroTexto : cores.primariaEscura,
  };
  return (
    <Cartao rotulo="Total do período">
      <Text style={e.rotulo}>{d.periodo.rotulo}</Text>
      <View style={s.linhaBase}>
        <Text style={s.total}>{formatarMoeda(d.total.valor)}</Text>
        <Text style={[s.selo, { backgroundColor: selo.fundo, color: selo.cor }]}>{variacao ?? 'sem base para comparar'}</Text>
      </View>
      <Text style={e.sub}>
        {d.anterior.rotulo}: {formatarMoeda(d.anterior.valor)}
      </Text>
      <View style={s.tres}>
        <Mini rotulo="Pedidos" valor={String(d.total.pedidos)} />
        <Mini rotulo="Clientes" valor={String(d.total.clientes)} />
        <Mini rotulo="Ticket médio" valor={d.total.ticket_medio !== null ? formatarMoeda(d.total.ticket_medio) : '—'} />
      </View>
    </Cartao>
  );
}

function Mini({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={s.mini}>
      <Text style={e.sub}>{rotulo}</Text>
      <Text style={s.miniValor} numberOfLines={1} adjustsFontSizeToFit>
        {valor}
      </Text>
    </View>
  );
}

function Grafico({ d }: { d: VendaPorPeriodo }) {
  const alturas = alturasDasBarras(d.serie, ALTURA);
  const titulo = TITULO_GRAFICO[d.periodo.agrupamento];
  const descricao = `${titulo}: ${d.serie.map((x) => `${x.rotulo} ${valorCurto(x.valor)}${x.valor_anterior !== null ? `, anterior ${valorCurto(x.valor_anterior)}` : ''}`).join('; ')}`;
  return (
    <Cartao rotulo="Venda no período">
      <View style={s.linhaEntre}>
        <Text style={e.titulo}>{titulo}</Text>
        <View style={s.legenda}>
          <View style={[s.quadrado, { backgroundColor: cores.primaria }]} />
          <Text style={e.sub}>atual</Text>
          <View style={[s.quadrado, { backgroundColor: cores.primariaBorda, marginLeft: espaco.sm }]} />
          <Text style={e.sub}>anterior</Text>
        </View>
      </View>
      <View style={s.grafico} accessible accessibilityRole="image" accessibilityLabel={descricao}>
        {d.serie.map((x, i) => (
          <View key={`${x.rotulo}-${i}`} style={s.coluna}>
            <View style={[s.barra, { height: alturas[i].anterior, backgroundColor: cores.primariaBorda }]} />
            <View style={[s.barra, { height: alturas[i].atual, backgroundColor: cores.primaria }]} />
          </View>
        ))}
      </View>
      <View style={s.eixo}>
        {d.serie.map((x, i) => (
          <Text key={`${x.rotulo}-${i}`} style={s.eixoTexto} numberOfLines={1} adjustsFontSizeToFit>
            {x.rotulo}
          </Text>
        ))}
      </View>
    </Cartao>
  );
}

const s = StyleSheet.create({
  linhaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: espaco.sm },
  linhaBase: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: espaco.sm },
  total: { fontSize: 28, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  selo: { fontSize: 12, fontWeight: '700', paddingHorizontal: espaco.sm, paddingVertical: 3, borderRadius: raio.pill, overflow: 'hidden' },
  tres: { flexDirection: 'row', gap: espaco.sm, marginTop: espaco.xs },
  mini: { flex: 1, backgroundColor: cores.fundo, borderRadius: raio.sm, paddingVertical: espaco.sm, paddingHorizontal: espaco.md },
  miniValor: { fontSize: 16, fontWeight: '700', color: cores.texto, fontVariant: ['tabular-nums'] },
  legenda: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  quadrado: { width: 10, height: 10, borderRadius: 2 },
  grafico: { height: ALTURA + 6, flexDirection: 'row', alignItems: 'flex-end', gap: espaco.sm, borderBottomWidth: 1, borderBottomColor: cores.borda, paddingHorizontal: 2 },
  coluna: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 3 },
  barra: { width: '40%', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  eixo: { flexDirection: 'row', gap: espaco.sm, paddingHorizontal: 2 },
  eixoTexto: { flex: 1, textAlign: 'center', ...tipografia.legenda, fontSize: 11, color: cores.textoSecundario },
  link: { fontSize: 13, fontWeight: '600', color: cores.primaria },
  cliente: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingVertical: espaco.sm, minHeight: 48 },
});
