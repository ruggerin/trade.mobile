import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { buscarPontuacaoVendedor, buscarRankingVendedor } from '../lib/api/pontosVendedor';
import { useAuth } from '../lib/auth/AuthContext';
import { useEstaOnline } from '../lib/network';
import { formatarPontos, ligaVendedorVisivel, linhaVisitaHoje, placar, progressoDesafio, resumoVisitasHoje, textoFechamento, type PeriodoPontos } from '../lib/pontosVendedor';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import { formatarXp } from '../lib/xp';
import { amber, cores, espaco, primaria, raio, tipografia, verde } from '../theme';
import type { DesafioVendedor, PontuacaoVendedor, RankingVendedor, VisitaHojeVendedor } from '../types/api';

const PERIODOS: { chave: PeriodoPontos; rotulo: string }[] = [
  { chave: 'hoje', rotulo: 'Hoje' },
  { chave: 'semana', rotulo: 'Semana' },
  { chave: 'mes', rotulo: 'Mês' },
];

// "Minha pontuação" do vendedor (docs/162 §6, protótipo V3 "Pontos"). Os pontos são calculados no
// servidor a partir dos pedidos emitidos; a tela só mostra. Sem internet abre com a última resposta
// guardada no aparelho (docs/122).
export function PontosVendedorScreen() {
  const { usuario } = useAuth();
  const online = useEstaOnline();
  const [periodo, setPeriodo] = useState<PeriodoPontos>('semana');
  const ligaVisivel = ligaVendedorVisivel(usuario);
  const periodoLiga = periodo === 'mes' ? 'mes' : 'semana';

  const pontosQuery = useQuery({ queryKey: ['xp-vendedor', 'eu'], queryFn: buscarPontuacaoVendedor, retry: false });
  const ligaQuery = useQuery({
    queryKey: ['xp-vendedor', 'ranking', periodoLiga],
    queryFn: () => buscarRankingVendedor(periodoLiga),
    enabled: ligaVisivel,
    retry: false,
  });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(pontosQuery.refetch, ...(ligaVisivel ? [ligaQuery.refetch] : []));
  const p = pontosQuery.data;

  return (
    <ScrollView style={s.tela} contentContainerStyle={s.corpo} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
      {!online && (
        <View style={s.semInternet}>
          <MaterialCommunityIcons name="cloud-off-outline" size={16} color={cores.acentoTexto} />
          <Text style={s.semInternetTexto}>Sem internet: estes são os últimos pontos guardados. O que você emitir agora conta quando o pedido subir.</Text>
        </View>
      )}

      <View style={s.periodos} accessibilityRole="tablist">
        {PERIODOS.map((x) => {
          const ativo = periodo === x.chave;
          return (
            <Pressable
              key={x.chave}
              style={[s.periodo, ativo && s.periodoAtivo]}
              onPress={() => setPeriodo(x.chave)}
              accessibilityRole="tab"
              accessibilityState={{ selected: ativo }}
            >
              <Text style={[s.periodoTexto, ativo && s.periodoTextoAtivo]}>{x.rotulo}</Text>
            </Pressable>
          );
        })}
      </View>

      {!p ? (
        <Text style={s.vazio}>{pontosQuery.isLoading ? 'Carregando seus pontos...' : 'Não foi possível carregar os pontos agora. Puxe para atualizar quando tiver conexão.'}</Text>
      ) : (
        <>
          <Placar p={p} periodo={periodo} />
          {!!p.dica && (
            <View style={s.dica}>
              <MaterialCommunityIcons name="lightbulb-on-outline" size={18} color={cores.acentoTexto} />
              <Text style={s.dicaTexto}>{p.dica}</Text>
            </View>
          )}

          {p.desafios.length > 0 && (
            <Secao titulo="Desafios do gestor">
              {p.desafios.map((d) => (
                <CartaoDesafio key={d.id} d={d} />
              ))}
            </Secao>
          )}

          {periodo === 'hoje' && Array.isArray(p.visitas_hoje) && <VisitasDeHoje visitas={p.visitas_hoje} />}

          {periodo === 'hoje' && (
            <Secao titulo="Pedidos de hoje">
              {p.pedidos_hoje.length === 0 ? (
                <Text style={s.vazio}>Nenhum pedido emitido hoje. Os pontos aparecem aqui depois do envio.</Text>
              ) : (
                p.pedidos_hoje.map((x, i) => (
                  <View key={x.pedido_id} style={[s.linha, i > 0 && s.divisor]}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.linhaTitulo} numberOfLines={1}>
                        {x.loja ?? 'Cliente'}
                      </Text>
                      <Text style={s.linhaSub}>
                        {x.hora}
                        {x.aguarda_faturar ? ' · "sem corte" aguarda faturar' : ''}
                      </Text>
                    </View>
                    <Text style={[s.linhaPontos, x.pontos > 0 ? s.verde : s.cinza]}>{x.pontos > 0 ? `+${formatarXp(x.pontos)}` : '0'}</Text>
                  </View>
                ))
              )}
            </Secao>
          )}

          {ligaVisivel && <Liga r={ligaQuery.data} carregando={ligaQuery.isLoading} />}

          <Secao titulo="Como ganhar pontos">
            {p.regras.map((r, i) => (
              <View key={r.chave} style={[s.linha, i > 0 && s.divisor]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.linhaTitulo}>{r.nome}</Text>
                  <Text style={s.linhaSub}>{r.sub}</Text>
                </View>
                <Text style={[s.linhaPontos, s.primaria]}>
                  +{formatarXp(r.pontos)}
                  {r.por_produto ? '/produto' : ''}
                </Text>
              </View>
            ))}
          </Secao>
        </>
      )}
    </ScrollView>
  );
}

function Placar({ p, periodo }: { p: PontuacaoVendedor; periodo: PeriodoPontos }) {
  const x = placar(p, periodo);
  return (
    <View style={s.placar} accessible accessibilityLabel={`${x.total}${x.posicao ? `, ${x.posicao}` : ''}${x.detalhe ? `, ${x.detalhe}` : ''}`}>
      <Text style={s.placarRotulo}>{periodo === 'hoje' ? 'Pontos de hoje' : periodo === 'semana' ? 'Pontos da semana' : 'Pontos do mês'}</Text>
      <Text style={s.placarTotal}>{x.total}</Text>
      {(x.posicao || x.detalhe) && (
        <Text style={s.placarDetalhe}>
          {x.posicao ? `${x.posicao} na equipe` : ''}
          {x.posicao && x.detalhe ? ' · ' : ''}
          {x.detalhe ?? ''}
        </Text>
      )}
    </View>
  );
}

function CartaoDesafio({ d }: { d: DesafioVendedor }) {
  const pr = progressoDesafio(d);
  return (
    <View style={s.desafio} accessible accessibilityLabel={`${d.titulo}: ${pr.texto}${pr.premio ? `. Prêmio: ${pr.premio}` : ''}`}>
      <View style={s.linhaEntre}>
        <Text style={s.desafioTitulo}>{d.titulo}</Text>
        {d.concluido && <MaterialCommunityIcons name="check-decagram" size={20} color={verde[700]} />}
      </View>
      <View style={s.trilho}>
        <View style={[s.trilhoCheio, { width: `${pr.pct}%` }, d.concluido && { backgroundColor: verde[600] }]} />
      </View>
      <Text style={s.desafioTexto}>{pr.texto}</Text>
      {pr.premio && <Text style={s.desafioPremio}>Prêmio: {pr.premio}</Text>}
    </View>
  );
}

function Liga({ r, carregando }: { r: RankingVendedor | undefined; carregando: boolean }) {
  return (
    <Secao titulo={r ? `Liga da equipe · ${r.periodo === 'mes' ? 'mês' : 'semana'}` : 'Liga da equipe'}>
      {!r ? (
        <Text style={s.vazio}>{carregando ? 'Carregando a liga...' : 'Liga indisponível agora.'}</Text>
      ) : (
        <>
          {r.linhas.map((l, i) => (
            <View key={`${l.posicao}-${l.nome}`}>
              {i > 0 && r.escondidos > 0 && r.linhas[i - 1].posicao + 1 < l.posicao && <Text style={s.reticencias}>…</Text>}
              <View style={[s.linha, l.eu && s.linhaEu]}>
                <Text style={s.posicao}>{l.posicao}º</Text>
                <Text style={[s.linhaTitulo, { flex: 1 }, l.eu && { color: primaria[800] }]} numberOfLines={1}>
                  {l.eu ? 'Você' : l.nome}
                </Text>
                <Text style={[s.linhaPontos, s.primaria]}>{formatarPontos(l.pontos)}</Text>
              </View>
            </View>
          ))}
          {r.alvo && (
            <Text style={s.linhaSub}>
              Faltam {formatarXp(r.alvo.faltam)} pts para passar {r.alvo.nome}.
            </Text>
          )}
          <Text style={s.linhaSub}>{textoFechamento(r.periodo)}</Text>
        </>
      )}
    </Secao>
  );
}

// "Visitas de hoje" (docs/205, protótipo V3 "Pontos"): a rota do dia, feita e por fazer, com o que
// cada cliente rendeu. Só com XP_VENDEDOR_VISITAS_HOJE ligado (a API manda a lista); os pedidos de
// hoje continuam logo abaixo.
function VisitasDeHoje({ visitas }: { visitas: VisitaHojeVendedor[] }) {
  return (
    <Secao titulo="Visitas de hoje" sub={visitas.length > 0 ? resumoVisitasHoje(visitas) : null}>
      {visitas.length === 0 ? (
        <Text style={s.vazio}>Nenhuma visita hoje. Os clientes da sua rota de hoje aparecem aqui.</Text>
      ) : (
        visitas.map((v, i) => {
          const l = linhaVisitaHoje(v);
          return (
            <View
              key={v.ponto_venda_id ?? `v${i}`}
              style={[s.linha, i > 0 && s.divisor]}
              accessible
              accessibilityLabel={`${v.loja ?? 'Cliente'}, ${l.sub}, ${l.valor}`}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.linhaTitulo} numberOfLines={1}>
                  {v.loja ?? 'Cliente'}
                </Text>
                <Text style={s.linhaSub}>{l.sub}</Text>
              </View>
              <Text style={[s.linhaPontos, l.ganhou ? s.primaria : s.cinza]}>{l.valor}</Text>
            </View>
          );
        })
      )}
    </Secao>
  );
}

function Secao({ titulo, sub, children }: { titulo: string; sub?: string | null; children: ReactNode }) {
  return (
    <View style={s.secao}>
      <View style={s.linhaEntre}>
        <Text style={s.secaoTitulo}>{titulo}</Text>
        {!!sub && <Text style={s.linhaSub}>{sub}</Text>}
      </View>
      <View style={s.cartao}>{children}</View>
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { padding: espaco.lg, gap: espaco.md, paddingBottom: espaco.xxl },
  semInternet: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start', backgroundColor: cores.acentoClaro, borderColor: cores.acentoBorda, borderWidth: 1, borderRadius: raio.md, padding: espaco.md },
  semInternetTexto: { flex: 1, ...tipografia.legenda, color: cores.acentoTexto },
  periodos: { flexDirection: 'row', backgroundColor: cores.primariaMedia, borderRadius: raio.pill, padding: 4 },
  periodo: { flex: 1, minHeight: 40, borderRadius: raio.pill, alignItems: 'center', justifyContent: 'center' },
  periodoAtivo: { backgroundColor: cores.fundoCard },
  periodoTexto: { fontSize: 15, fontWeight: '700', color: primaria[700] },
  periodoTextoAtivo: { color: primaria[900] },
  placar: { backgroundColor: cores.primaria, borderRadius: raio.xl, padding: espaco.lg, gap: 2 },
  placarRotulo: { fontSize: 13, fontWeight: '700', color: primaria[100], textTransform: 'uppercase', letterSpacing: 0.4 },
  placarTotal: { fontSize: 36, fontWeight: '900', color: cores.onPrimaria },
  placarDetalhe: { fontSize: 14, color: primaria[100] },
  dica: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start', backgroundColor: cores.acentoClaro, borderRadius: raio.md, padding: espaco.md },
  dicaTexto: { flex: 1, fontSize: 14, color: cores.acentoTexto },
  secao: { gap: espaco.sm },
  secaoTitulo: { fontSize: 16, fontWeight: '800', color: cores.texto },
  cartao: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, padding: espaco.md, gap: espaco.sm },
  vazio: { fontSize: 14, color: cores.textoSecundario },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, paddingVertical: 6 },
  linhaEu: { backgroundColor: cores.primariaClara, borderRadius: raio.sm, paddingHorizontal: espaco.sm },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  linhaTitulo: { fontSize: 15, fontWeight: '600', color: cores.texto },
  linhaSub: { fontSize: 13, color: cores.textoSecundario },
  linhaPontos: { fontSize: 15, fontWeight: '800' },
  linhaEntre: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espaco.sm },
  verde: { color: verde[700] },
  cinza: { color: cores.textoSecundario },
  primaria: { color: primaria[700] },
  posicao: { width: 32, fontSize: 15, fontWeight: '800', color: cores.textoSecundario },
  reticencias: { textAlign: 'center', color: cores.textoTerciario },
  desafio: { gap: 6, paddingVertical: 4 },
  desafioTitulo: { flex: 1, fontSize: 15, fontWeight: '700', color: cores.texto },
  trilho: { height: 8, borderRadius: 4, backgroundColor: amber[100], overflow: 'hidden' },
  trilhoCheio: { height: 8, borderRadius: 4, backgroundColor: amber[500] },
  desafioTexto: { fontSize: 13, color: amber[900] },
  desafioPremio: { fontSize: 13, fontWeight: '700', color: amber[800] },
});
