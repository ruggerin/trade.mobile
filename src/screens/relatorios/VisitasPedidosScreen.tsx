import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { dataLocal } from '../../lib/acompanhamentos';
import { buscarVisitasPedidos, type FiltroPeriodo, type NumerosVisitas } from '../../lib/api/relatoriosVendedor';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { diaDaSemana, PERIODOS, partesDoDia, textoPct } from '../../lib/relatoriosVendedor';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { VendasStackParamList } from '../../navigation/VendasStack';
import { cores, espaco, raio } from '../../theme';
import { Cartao, EstadoConsulta, estilosRelatorio as e, SeletorPeriodo } from './ui';

type Props = NativeStackScreenProps<VendasStackParamList, 'RelatorioVisitas'>;
type Grupo = 'com_pedido' | 'nao_venda' | 'coleta' | 'sem_desfecho';

const GRUPOS: { chave: Grupo; nome: string; cor: string }[] = [
  { chave: 'com_pedido', nome: 'Com pedido', cor: cores.primaria },
  { chave: 'nao_venda', nome: 'Não venda', cor: cores.erro },
  { chave: 'coleta', nome: 'Só coleta', cor: cores.acento },
  { chave: 'sem_desfecho', nome: 'Sem desfecho', cor: cores.bordaForte },
];
const COR: Record<Grupo, string> = Object.fromEntries(GRUPOS.map((g) => [g.chave, g.cor])) as Record<Grupo, string>;

// Visitas × pedidos × coletas (docs/194 §3): por dia e no total, quantas visitas viraram pedido,
// quantas terminaram em não venda ou só coleta (desfecho da visita, docs/161), a conversão e o valor
// médio por visita com pedido. As contas são da API.
export function VisitasPedidosScreen(_props: Props) {
  const hoje = dataLocal(new Date());
  const [filtro, setFiltro] = useState<FiltroPeriodo>({ periodo: 'mes' });
  const query = useQuery({ queryKey: ['relatorios-vendedor', 'visitas', filtro, hoje], queryFn: () => buscarVisitasPedidos(filtro, hoje), retry: false });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);
  const d = query.data;

  return (
    <View style={e.tela}>
      <SeletorPeriodo opcoes={PERIODOS} filtro={filtro} onMudar={setFiltro} />
      <ScrollView contentContainerStyle={e.corpo} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {!d ? (
          <EstadoConsulta carregando={query.isLoading} erro={query.error} onTentar={() => void query.refetch()} />
        ) : (
          <>
            <Cartao rotulo="Conversão das visitas">
              <Text style={e.rotulo}>{d.periodo.rotulo}</Text>
              <Text style={s.grande}>{textoPct(d.total.conversao_pct)}</Text>
              <Text style={e.sub}>
                {d.total.visitas === 0
                  ? 'Nenhuma visita encerrada neste período.'
                  : `${d.total.com_pedido} de ${d.total.visitas} ${d.total.visitas === 1 ? 'visita' : 'visitas'} com pedido`}
              </Text>
              <Barra numeros={d.total} altura={10} />
              <View style={s.duas}>
                <View style={{ flex: 1 }}>
                  <Text style={e.sub}>Valor dos pedidos das visitas</Text>
                  <Text style={s.medio}>{formatarMoeda(d.total.valor)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={e.sub}>Valor médio por visita com pedido</Text>
                  <Text style={s.medio}>{d.total.valor_medio !== null ? formatarMoeda(d.total.valor_medio) : '—'}</Text>
                </View>
              </View>
            </Cartao>

            <View style={s.grupos}>
              {GRUPOS.map((g) => (
                <View key={g.chave} style={s.grupo} accessible accessibilityLabel={`${g.nome}: ${d.total[g.chave]}`}>
                  <View style={[s.bola, { backgroundColor: g.cor }]} />
                  <Text style={s.grupoNumero}>{d.total[g.chave]}</Text>
                  <Text style={[e.sub, { textAlign: 'center' }]}>{g.nome}</Text>
                </View>
              ))}
            </View>

            {d.fora_de_visita.pedidos > 0 && (
              <Text style={e.sub}>
                Mais {d.fora_de_visita.pedidos} {d.fora_de_visita.pedidos === 1 ? 'pedido enviado' : 'pedidos enviados'} fora de visita ({formatarMoeda(d.fora_de_visita.valor)}).
              </Text>
            )}

            <View style={{ gap: espaco.sm }}>
              <Text style={e.titulo}>Por dia</Text>
              <View style={e.lista}>
                {d.dias.length === 0 ? (
                  <Text style={e.vazio}>Nenhuma visita neste período.</Text>
                ) : (
                  d.dias.map((dia, i) => (
                    <View key={dia.data} style={[e.linha, i > 0 && e.divisor, { flexDirection: 'column', alignItems: 'stretch', gap: 6 }]}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: espaco.sm }}>
                        <Text style={[e.linhaTexto, { flex: 1 }]}>{diaDaSemana(dia.data)}</Text>
                        <Text style={e.valor}>{textoPct(dia.conversao_pct)}</Text>
                      </View>
                      <Barra numeros={dia} altura={8} />
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: espaco.sm }}>
                        <Text style={[e.sub, { flex: 1 }]}>
                          {dia.visitas} {dia.visitas === 1 ? 'visita' : 'visitas'} · {dia.com_pedido} com pedido · {dia.nao_venda} não venda · {dia.coleta} coleta
                        </Text>
                        <Text style={e.sub}>{formatarMoeda(dia.valor)}</Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

/** Barra empilhada: com pedido, não venda, só coleta e sem desfecho, em % das visitas. */
function Barra({ numeros, altura }: { numeros: NumerosVisitas; altura: number }) {
  const partes = partesDoDia(numeros);
  return (
    <View style={[s.trilho, { height: altura, borderRadius: altura / 2 }]}>
      {partes.map((p) => (
        <View key={p.chave} style={{ width: `${p.pct}%`, backgroundColor: COR[p.chave] }} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  grande: { fontSize: 28, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  medio: { fontSize: 17, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  duas: { flexDirection: 'row', gap: espaco.md, marginTop: espaco.xs },
  trilho: { flexDirection: 'row', backgroundColor: cores.divisor, overflow: 'hidden' },
  grupos: { flexDirection: 'row', gap: espaco.sm },
  grupo: { flex: 1, alignItems: 'center', gap: 2, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, paddingVertical: espaco.md, paddingHorizontal: espaco.xs },
  bola: { width: 10, height: 10, borderRadius: 5 },
  grupoNumero: { fontSize: 20, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
});
