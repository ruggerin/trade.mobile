import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { dataLocal } from '../../lib/acompanhamentos';
import { buscarCurvaAbc, type ClasseAbc, type FiltroPeriodo, type FonteCurvaAbc } from '../../lib/api/relatoriosVendedor';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { FAIXA_CLASSE, NOME_CLASSE, PERIODOS_CURVA, textoPct, textoQuantidade } from '../../lib/relatoriosVendedor';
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
// faturado; o vendedor pode trocar para os pedidos enviados pelo app.
export function CurvaAbcScreen(_props: Props) {
  const hoje = dataLocal(new Date());
  const [filtro, setFiltro] = useState<FiltroPeriodo>({ periodo: 'mes' });
  const [fonte, setFonte] = useState<FonteCurvaAbc | null>(null);
  const [classe, setClasse] = useState<Filtro>('todos');
  const [todos, setTodos] = useState(false);
  const query = useQuery({ queryKey: ['relatorios-vendedor', 'curva-abc', filtro, fonte, hoje], queryFn: () => buscarCurvaAbc(filtro, fonte, hoje), retry: false });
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

            <Cartao rotulo="Venda por produto">
              <Text style={e.rotulo}>{d.periodo.rotulo}</Text>
              <Text style={s.grande}>{formatarMoeda(d.total.valor)}</Text>
              <Text style={e.sub}>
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
                  accessibilityLabel={`${NOME_CLASSE[c]}: ${d.classes[c].produtos} produtos, ${textoPct(d.classes[c].pct)} da venda. ${classe === c ? 'Mostrar todos' : 'Filtrar'}`}
                >
                  <Text style={[s.classeNome, { color: COR_CLASSE[c].cor }]}>{NOME_CLASSE[c]}</Text>
                  <Text style={s.classeNumero}>{d.classes[c].produtos}</Text>
                  <Text style={e.sub}>{textoPct(d.classes[c].pct)} da venda</Text>
                  <Text style={[e.sub, { fontSize: 11 }]}>{FAIXA_CLASSE[c]}</Text>
                </Pressable>
              ))}
            </View>

            <View style={{ gap: espaco.sm }}>
              <Text style={e.titulo}>{classe === 'todos' ? 'Produtos, do maior para o menor' : `${NOME_CLASSE[classe]} (${daClasse.length})`}</Text>
              <View style={e.lista}>
                {lista.length === 0 ? (
                  <Text style={e.vazio}>{d.total.produtos === 0 ? 'Nenhuma venda neste período.' : 'Nenhum produto nesta classe.'}</Text>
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
                          {p.codigo ? `Cód. ${p.codigo} · ` : ''}
                          {textoQuantidade(p.quantidade)} un. · {p.clientes} {p.clientes === 1 ? 'cliente' : 'clientes'}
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
              {d.produtos_total > d.produtos.length && <Text style={e.sub}>Mostrando os {d.produtos.length} primeiros de {d.produtos_total} produtos.</Text>}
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
