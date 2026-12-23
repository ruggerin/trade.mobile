import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { dataLocal } from '../../lib/acompanhamentos';
import { buscarCurvaAbc, type AgrupamentoCurva, type ClasseAbc, type FiltroPeriodo, type FonteCurvaAbc } from '../../lib/api/relatoriosVendedor';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { AGRUPAMENTOS_CURVA, FAIXA_CLASSE, linhasDaClasse, NOME_CLASSE, PERIODOS_CURVA, textoPct, textoQuantidade } from '../../lib/relatoriosVendedor';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { VendasStackParamList } from '../../navigation/VendasStack';
import { cores, espaco, raio } from '../../theme';
import { Cartao, EstadoConsulta, estilosRelatorio as e, SeletorPeriodo } from './ui';

type Props = NativeStackScreenProps<VendasStackParamList, 'RelatorioCurvaAbc'>;
type Filtro = 'todos' | ClasseAbc;

/** Produtos na tela antes do "Ver todos". */
const PRIMEIROS = 30;

const COR_CLASSE: Record<ClasseAbc, { cor: string; fundo: string }> = {
  A: { cor: cores.primariaEscura, fundo: cores.primariaClara },
  B: { cor: cores.acentoTexto, fundo: cores.acentoClaro },
  C: { cor: cores.textoSecundario, fundo: cores.divisor },
};

// Venda por produto: curva ABC do vendedor (docs/194 §2). A conta é da API: classe A até 80% do
// valor, B os 15% seguintes, C os 5% finais. Quando o ERP manda o faturado do RCA dele, vale o
// faturado; o vendedor pode trocar para os pedidos enviados pelo app. A mesma curva pode ser vista
// por produto, marca ou seção (docs/197 §1): mesma fonte e mesmo período, a API só muda o agrupamento.
export function CurvaAbcScreen(_props: Props) {
  const hoje = dataLocal(new Date());
  const [filtro, setFiltro] = useState<FiltroPeriodo>({ periodo: 'mes' });
  const [fonte, setFonte] = useState<FonteCurvaAbc | null>(null);
  const [classe, setClasse] = useState<Filtro>('todos');
  const [todos, setTodos] = useState(false);
  const [agrupamento, setAgrupamento] = useState<AgrupamentoCurva>('produto');
  const query = useQuery({
    queryKey: ['relatorios-vendedor', 'curva-abc', filtro, fonte, hoje, agrupamento],
    queryFn: () => (agrupamento === 'produto' ? buscarCurvaAbc(filtro, fonte, hoje) : buscarCurvaAbc(filtro, fonte, hoje, agrupamento)),
    retry: false,
  });
  const ag = AGRUPAMENTOS_CURVA.find((a) => a.id === (query.data?.agrupamento ?? agrupamento)) ?? AGRUPAMENTOS_CURVA[0];
  const porProduto = ag.id === 'produto';
  const trocarAgrupamento = (a: AgrupamentoCurva) => {
    setAgrupamento(a);
    setClasse('todos');
    setTodos(false);
  };
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);
  const d = query.data;
  const daClasse = d ? d.produtos.filter((p) => classe === 'todos' || p.classe === classe) : [];
  const lista = todos ? daClasse : daClasse.slice(0, PRIMEIROS);

  return (
    <View style={e.tela}>
      <SeletorPeriodo opcoes={PERIODOS_CURVA} filtro={filtro} onMudar={setFiltro} />
      <ScrollView contentContainerStyle={e.corpo} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {!d ? (
          <EstadoConsulta carregando={query.isLoading} erro={query.error} onTentar={() => void query.refetch()} />
        ) : (
          <>
            {d.fontes.faturado && (
              <View style={s.fontes} accessibilityRole="radiogroup" accessibilityLabel="De onde vêm os números">
                <BotaoFonte ativo={d.fonte === 'faturado'} texto="Faturado" onPress={() => setFonte('faturado')} />
                <BotaoFonte ativo={d.fonte === 'pedidos'} texto="Pedidos enviados" onPress={() => setFonte('pedidos')} />
              </View>
            )}

            <View style={s.fontes} accessibilityRole="radiogroup" accessibilityLabel="Ver a curva por">
              {AGRUPAMENTOS_CURVA.map((a) => (
                <BotaoFonte key={a.id} ativo={agrupamento === a.id} texto={a.nome} onPress={() => trocarAgrupamento(a.id)} />
              ))}
            </View>

            <Cartao rotulo="Venda por produto">
              <Text style={e.rotulo}>{d.periodo.rotulo}</Text>
              <Text style={s.grande}>{formatarMoeda(d.total.valor)}</Text>
              <Text style={e.sub}>
                {!porProduto && d.total.linhas !== undefined ? `${d.total.linhas} ${d.total.linhas === 1 ? ag.um : ag.varios} · ` : ''}
                {d.total.produtos} {d.total.produtos === 1 ? 'produto' : 'produtos'} · {d.total.clientes} {d.total.clientes === 1 ? 'cliente' : 'clientes'}
              </Text>
              <Text style={e.sub}>
                {d.fonte === 'faturado' ? 'Pelo faturado do ERP, na data do faturamento, sem devoluções.' : 'Pelos pedidos que você enviou pelo app, na data do envio.'}
              </Text>
            </Cartao>

            <View style={s.classes}>
              {(['A', 'B', 'C'] as const).map((c) => (
                <Pressable
                  key={c}
                  style={[s.classe, { backgroundColor: COR_CLASSE[c].fundo, borderColor: classe === c ? COR_CLASSE[c].cor : COR_CLASSE[c].fundo }]}
                  onPress={() => setClasse(classe === c ? 'todos' : c)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: classe === c }}
                  accessibilityLabel={`${NOME_CLASSE[c]}: ${linhasDaClasse(d.classes[c])} ${ag.varios}, ${textoPct(d.classes[c].pct)} da venda. ${classe === c ? 'Mostrar todos' : 'Filtrar'}`}
                >
                  <Text style={[s.classeNome, { color: COR_CLASSE[c].cor }]}>{NOME_CLASSE[c]}</Text>
                  <Text style={s.classeNumero}>{linhasDaClasse(d.classes[c])}</Text>
                  {!porProduto && <Text style={e.sub}>{linhasDaClasse(d.classes[c]) === 1 ? ag.um : ag.varios}</Text>}
                  <Text style={e.sub}>{textoPct(d.classes[c].pct)} da venda</Text>
                  <Text style={[e.sub, { fontSize: 11 }]}>{FAIXA_CLASSE[c]}</Text>
                </Pressable>
              ))}
            </View>

            <View style={{ gap: espaco.sm }}>
              <Text style={e.titulo}>{classe === 'todos' ? ag.titulo : `${NOME_CLASSE[classe]} (${daClasse.length})`}</Text>
              <View style={e.lista}>
                {lista.length === 0 ? (
                  <Text style={e.vazio}>{d.total.produtos === 0 ? 'Nenhuma venda neste período.' : ag.vazio}</Text>
                ) : (
                  lista.map((p, i) => (
                    <View key={`${p.id ?? p.codigo}-${i}`} style={[e.linha, i > 0 && e.divisor, { alignItems: 'flex-start' }]}>
                      <View style={[s.selo, { backgroundColor: COR_CLASSE[p.classe].fundo }]}>
                        <Text style={[s.seloTexto, { color: COR_CLASSE[p.classe].cor }]}>{p.classe}</Text>
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={e.linhaTexto} numberOfLines={2}>
                          {p.descricao}
                        </Text>
                        <Text style={e.sub}>
                          {porProduto
                            ? `${p.codigo ? `Cód. ${p.codigo} · ` : ''}${textoQuantidade(p.quantidade)} un. · `
                            : `${p.produtos ?? 0} ${p.produtos === 1 ? 'produto' : 'produtos'} · `}
                          {p.clientes} {p.clientes === 1 ? 'cliente' : 'clientes'}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 2, flexShrink: 0 }}>
                        <Text style={e.valor}>{formatarMoeda(p.valor)}</Text>
                        <Text style={e.sub}>{textoPct(p.pct)}</Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
              {!todos && daClasse.length > PRIMEIROS && (
                <Pressable style={s.verTodos} onPress={() => setTodos(true)} accessibilityRole="button">
                  <Text style={s.verTodosTexto}>Ver todos ({daClasse.length})</Text>
                </Pressable>
              )}
              {d.produtos_total > d.produtos.length && (
                <Text style={e.sub}>
                  Mostrando {d.produtos.length} de {d.produtos_total} {ag.varios}.
                </Text>
              )}
              {!porProduto && <Text style={e.sub}>{`Produto sem ${ag.um} no cadastro entra em "Sem ${ag.um}".`}</Text>}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function BotaoFonte({ ativo, texto, onPress }: { ativo: boolean; texto: string; onPress: () => void }) {
  return (
    <Pressable style={[s.fonte, ativo && s.fonteAtiva]} onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: ativo }}>
      <Text style={[s.fonteTexto, ativo && s.fonteTextoAtiva]}>{texto}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  grande: { fontSize: 28, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  fontes: { flexDirection: 'row', gap: espaco.sm },
  fonte: { flex: 1, minHeight: 44, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard, alignItems: 'center', justifyContent: 'center' },
  fonteAtiva: { backgroundColor: cores.primariaClara, borderColor: cores.primaria },
  fonteTexto: { fontSize: 14, fontWeight: '600', color: cores.textoSecundario },
  fonteTextoAtiva: { color: cores.primariaEscura, fontWeight: '700' },
  classes: { flexDirection: 'row', gap: espaco.sm },
  classe: { flex: 1, borderRadius: raio.lg, borderWidth: 2, padding: espaco.md, gap: 2 },
  classeNome: { fontSize: 12, fontWeight: '800' },
  classeNumero: { fontSize: 22, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  selo: { width: 28, height: 28, borderRadius: raio.sm, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  seloTexto: { fontSize: 13, fontWeight: '800' },
  verTodos: { minHeight: 44, borderRadius: raio.md, borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard, alignItems: 'center', justifyContent: 'center' },
  verTodosTexto: { fontSize: 14, fontWeight: '700', color: cores.primaria },
});
