import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { formatarIndicador, LinhaMeta, SeloSituacao, Trilho } from '../components/BarraMeta';
import { buscarMinhasMetas, type MetaDoVendedor } from '../lib/api/metas';
import { diasUteis, faltaPorDia, indicadorGeral, percentualBarra, periodoDe, ROTULO_INDICADOR, situacaoMeta } from '../lib/metas';
import { formatarMoeda } from '../lib/pedidoVenda';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import { cores, espaco, raio, tipografia } from '../theme';
import { Aviso, Grupo } from './pedidoVenda/ui';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const GRUPOS: [MetaDoVendedor['tipo'], string][] = [
  ['DEPARTAMENTO', 'Por departamento'],
  ['SECAO', 'Por seção'],
  ['PRODUTO', 'Por produto'],
];

// Meta × realizado do vendedor (docs/123 §4, protótipo "Metas e ficha do cliente"): meta geral de
// valor no topo com o ritmo, os outros indicadores gerais e as metas por departamento, seção e
// produto. Mês atual e o anterior (o extrator só traz esses dois).
export function MetasScreen() {
  const hoje = useMemo(() => new Date(), []);
  const atual = periodoDe(hoje);
  const anterior = periodoDe(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1));
  const [periodo, setPeriodo] = useState(atual);
  const query = useQuery({ queryKey: ['metas', periodo], queryFn: () => buscarMinhasMetas(periodo) });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);

  const dias = diasUteis(periodo, hoje, query.data?.feriados);
  const metas = query.data?.metas ?? [];
  const valor = indicadorGeral(metas, 'valor');
  const outros = metas.find((m) => m.tipo === 'GERAL')?.indicadores.filter((i) => i.indicador !== 'valor') ?? [];
  const mesNome = MESES[Number(periodo.slice(5, 7)) - 1];

  return (
    <ScrollView style={s.tela} contentContainerStyle={{ padding: espaco.lg, gap: espaco.xl }} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
      <View style={s.meses} accessibilityRole="radiogroup">
        {[anterior, atual].map((p) => (
          <Pressable key={p} style={[s.mes, periodo === p && s.mesMarcado]} onPress={() => setPeriodo(p)} accessibilityRole="radio" accessibilityState={{ checked: periodo === p }}>
            <Text style={[s.mesTexto, periodo === p && { color: cores.primaria }]}>{MESES[Number(p.slice(5, 7)) - 1].replace(/^./, (c) => c.toUpperCase())}</Text>
          </Pressable>
        ))}
      </View>

      {query.isLoading ? (
        <ActivityIndicator color={cores.primaria} />
      ) : query.isError ? (
        <Aviso nivel="avisa">Não deu para carregar as metas. Puxe para tentar de novo.</Aviso>
      ) : !query.data?.vendedor ? (
        <Aviso nivel="avisa">Seu usuário não está ligado a um vendedor do ERP. Peça ao gestor para fazer o vínculo em Equipe comercial.</Aviso>
      ) : metas.length === 0 ? (
        <Text style={s.vazio}>Nenhuma meta de {mesNome} veio do ERP.</Text>
      ) : (
        <>
          {valor && <Resumo valor={valor} dias={dias} mesNome={mesNome} />}
          {outros.length > 0 && (
            <Grupo titulo={valor ? 'Outros indicadores' : 'Indicadores'}>
              {outros.map((i, n) => (
                <LinhaMeta key={i.indicador} primeira={n === 0} nome={ROTULO_INDICADOR[i.indicador]} resultado={i} dias={dias} />
              ))}
            </Grupo>
          )}
          {GRUPOS.map(([tipo, titulo]) => {
            const linhas = metas.filter((m) => m.tipo === tipo).flatMap((m) => m.indicadores.map((i) => ({ m, i })));
            if (!linhas.length) return null;
            return (
              <Grupo key={tipo} titulo={titulo}>
                {linhas.map(({ m, i }, n) => (
                  <LinhaMeta
                    key={`${m.uuid}-${i.indicador}`}
                    primeira={n === 0}
                    nome={m.indicadores.length > 1 ? `${m.item ?? '—'} · ${ROTULO_INDICADOR[i.indicador].toLowerCase()}` : (m.item ?? '—')}
                    resultado={i}
                    dias={dias}
                  />
                ))}
              </Grupo>
            );
          })}
        </>
      )}
    </ScrollView>
  );
}

function Resumo({ valor, dias, mesNome }: { valor: NonNullable<ReturnType<typeof indicadorGeral>>; dias: ReturnType<typeof diasUteis>; mesNome: string }) {
  const situacao = situacaoMeta(valor, dias);
  const porDia = faltaPorDia(valor, dias);
  const falta = valor.previsto - valor.realizado;
  return (
    <View style={s.resumo}>
      <View style={s.resumoTopo}>
        <View style={{ flex: 1 }}>
          <Text style={s.resumoRotulo}>Valor vendido · {mesNome}</Text>
          <Text style={s.resumoValor}>{formatarMoeda(valor.realizado)}</Text>
          <Text style={s.resumoDe}>de {formatarMoeda(valor.previsto)}</Text>
        </View>
        <Text style={s.resumoPct}>{Math.round(valor.percentual ?? 0)}%</Text>
      </View>
      <Trilho pct={percentualBarra(valor)} ritmo={dias.aberto ? dias.ritmo : null} cor={cores.ticketMeta} fundo={cores.ticketMetaTrilho} corRitmo={cores.ticketTexto} altura={8} />
      <View style={s.resumoLinha}>
        <SeloSituacao situacao={situacao} />
        <Text style={s.resumoTexto}>
          {porDia !== null
            ? `Dia útil ${dias.passados} de ${dias.total}. Faltam ${formatarIndicador('valor', falta)}, ${formatarIndicador('valor', porDia)} por dia útil.`
            : falta <= 0
              ? `${formatarIndicador('valor', -falta)} acima da meta.`
              : `Ficaram faltando ${formatarIndicador('valor', falta)}.`}
        </Text>
      </View>
      {dias.aberto && <Text style={s.legenda}>O traço na barra é onde ela deveria estar hoje, pelos dias úteis já passados.</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  meses: { flexDirection: 'row', alignSelf: 'flex-start', backgroundColor: cores.divisor, borderRadius: raio.pill, padding: 3 },
  mes: { paddingHorizontal: espaco.lg, paddingVertical: 6, borderRadius: raio.pill },
  mesMarcado: { backgroundColor: cores.fundoCard },
  mesTexto: { ...tipografia.legenda, fontSize: 13, color: cores.textoSecundario },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
  resumo: { backgroundColor: cores.ticket, borderRadius: raio.xl, padding: espaco.lg, gap: espaco.md },
  resumoTopo: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.md },
  resumoRotulo: { ...tipografia.rotulo, fontSize: 11, color: cores.ticketTextoSecundario },
  resumoValor: { fontSize: 26, fontWeight: '800', letterSpacing: -0.6, color: cores.ticketTexto, fontVariant: ['tabular-nums'] },
  resumoDe: { fontSize: 12, color: cores.ticketTextoSecundario, fontVariant: ['tabular-nums'] },
  resumoPct: { fontSize: 24, fontWeight: '800', color: cores.ticketMeta, fontVariant: ['tabular-nums'] },
  resumoLinha: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  resumoTexto: { flex: 1, fontSize: 12.5, lineHeight: 18, color: cores.ticketTextoSecundario, fontVariant: ['tabular-nums'] },
  legenda: { fontSize: 11, color: cores.ticketTextoSecundario, opacity: 0.85 },
});
