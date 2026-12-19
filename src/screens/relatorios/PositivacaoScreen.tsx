import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { dataLocal } from '../../lib/acompanhamentos';
import { listarPontosVenda } from '../../lib/api/pontosVenda';
import { buscarPositivacao, type FiltroPeriodo } from '../../lib/api/relatoriosVendedor';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { PERIODOS_DO_MES } from '../../lib/relatoriosVendedor';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { VendasStackParamList } from '../../navigation/VendasStack';
import { cores, espaco, raio } from '../../theme';
import { Cartao, EstadoConsulta, estilosRelatorio as e, SeletorPeriodo } from './ui';

type Props = NativeStackScreenProps<VendasStackParamList, 'RelatorioPositivacao'>;
type Aba = 'sem' | 'com';

// Positivação da carteira (docs/148 §5): quantos clientes da carteira compraram no período e quem
// ainda não comprou. Mesma carteira do relatório do admin (docs/120), calculada na API.
export function PositivacaoScreen({ navigation }: Props) {
  const hoje = dataLocal(new Date());
  const [filtro, setFiltro] = useState<FiltroPeriodo>({ periodo: 'mes' });
  const [aba, setAba] = useState<Aba>('sem');
  const query = useQuery({ queryKey: ['relatorios-vendedor', 'positivacao', filtro, hoje], queryFn: () => buscarPositivacao(filtro, hoje), retry: false });
  const carteiraQuery = useQuery({ queryKey: ['pontos-venda', 'carteira'], queryFn: () => listarPontosVenda() });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);
  const d = query.data;
  const pct = d?.positivacao_pct ?? 0;
  const lista = d ? (aba === 'sem' ? d.sem_pedido.map((c) => ({ ...c, valor: null as number | null })) : d.com_pedido) : [];

  return (
    <View style={e.tela}>
      <SeletorPeriodo opcoes={PERIODOS_DO_MES} filtro={filtro} onMudar={setFiltro} />
      <ScrollView contentContainerStyle={e.corpo} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {!d ? (
          <EstadoConsulta carregando={query.isLoading} erro={query.error} onTentar={() => void query.refetch()} />
        ) : (
          <>
            <Cartao rotulo="Positivação">
              <Text style={e.rotulo}>{d.periodo.rotulo}</Text>
              <Text style={s.grande}>
                {d.positivados} de {d.carteira} <Text style={s.pct}>{d.positivacao_pct !== null ? `(${Math.round(pct)}%)` : ''}</Text>
              </Text>
              <View style={s.trilho} accessibilityLabel={`${Math.round(pct)}% da carteira comprou`}>
                <View style={[s.barra, { width: `${Math.min(100, pct)}%` }]} />
              </View>
              <Text style={e.sub}>{d.carteira === 0 ? 'Você ainda não tem clientes na carteira.' : 'clientes da carteira com pedido enviado no período'}</Text>
            </Cartao>

            <View style={s.abas} accessibilityRole="tablist">
              <BotaoAba ativo={aba === 'sem'} texto={`Sem pedido (${d.sem_pedido.length})`} onPress={() => setAba('sem')} />
              <BotaoAba ativo={aba === 'com'} texto={`Com pedido (${d.com_pedido.length})`} onPress={() => setAba('com')} />
            </View>

            <View style={e.lista}>
              {lista.length === 0 ? (
                <Text style={e.vazio}>{aba === 'sem' ? 'Toda a carteira já comprou neste período.' : 'Nenhum cliente da carteira comprou neste período.'}</Text>
              ) : (
                lista.map((c, i) => {
                  const loja = carteiraQuery.data?.pontos_venda.find((p) => p.id === c.id);
                  return (
                    <Pressable
                      key={c.id}
                      disabled={!loja}
                      onPress={() => loja && navigation.navigate('Cliente', { cliente: loja })}
                      style={({ pressed }) => [e.linha, i > 0 && e.divisor, pressed && { backgroundColor: cores.fundo }]}
                      accessibilityRole={loja ? 'button' : undefined}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={e.linhaTexto} numberOfLines={1}>
                          {c.fantasia}
                        </Text>
                        {!!c.bairro && <Text style={e.sub}>{c.bairro}</Text>}
                      </View>
                      {c.valor !== null && <Text style={e.valor}>{formatarMoeda(c.valor)}</Text>}
                    </Pressable>
                  );
                })
              )}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function BotaoAba({ ativo, texto, onPress }: { ativo: boolean; texto: string; onPress: () => void }) {
  return (
    <Pressable style={[s.aba, ativo && s.abaAtiva]} onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: ativo }}>
      <Text style={[s.abaTexto, ativo && s.abaTextoAtiva]}>{texto}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  grande: { fontSize: 28, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  pct: { fontSize: 18, fontWeight: '700', color: cores.textoSecundario },
  trilho: { height: 8, borderRadius: 4, backgroundColor: cores.primariaMedia, overflow: 'hidden' },
  barra: { height: 8, backgroundColor: cores.primaria },
  abas: { flexDirection: 'row', gap: espaco.sm },
  aba: { flex: 1, minHeight: 44, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard, alignItems: 'center', justifyContent: 'center' },
  abaAtiva: { backgroundColor: cores.primariaClara, borderColor: cores.primaria },
  abaTexto: { fontSize: 14, fontWeight: '600', color: cores.textoSecundario },
  abaTextoAtiva: { color: cores.primariaEscura, fontWeight: '700' },
});
