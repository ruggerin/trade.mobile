import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type NavigationProp, useNavigation } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatarIndicador, SeloSituacao, Trilho } from '../components/BarraMeta';
import { NaoVendasRecusadas } from '../components/NaoVendasRecusadas';
import { usePedidosNaFila } from '../components/PedidosNaFila';
import { dataLocal } from '../lib/acompanhamentos';
import { buscarAvisosPedido } from '../lib/api/historicoLoja';
import { buscarNaoLidos } from '../lib/api/comentarios';
import { buscarMinhasMetas } from '../lib/api/metas';
import { listarMinhasNaoVendas } from '../lib/api/naoVendas';
import { listarOrdensServicoAgenda } from '../lib/api/ordensServico';
import { listarTodosMeusPedidosVenda } from '../lib/api/pedidosVenda';
import { listarPontosVenda } from '../lib/api/pontosVenda';
import { useAuth } from '../lib/auth/AuthContext';
import { montarCarteira, SITUACAO_CLIENTE } from '../lib/carteira';
import { processarFilaEnvio } from '../lib/filaEnvio';
import { useEstaOnline } from '../lib/network';
import { diasUteis, faltaPorDia, indicadorGeral, percentualBarra, periodoDe, situacaoMeta } from '../lib/metas';
import { formatarMoeda } from '../lib/pedidoVenda';
import { resumoDoPeriodo, situacaoDosPedidos, vendaPorDia, type SituacaoPedido } from '../lib/resumoVendedor';
import { usePendenciasEnvio } from '../lib/useFilaEnvioAtualizada';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import { xpVisivel } from '../lib/xp';
import type { MainTabsParamList } from '../navigation/MainTabs';
import type { VendasStackParamList } from '../navigation/VendasStack';
import { cores, espaco, raio, tipografia } from '../theme';

type Props = NativeStackScreenProps<VendasStackParamList, 'Inicio'>;
type Periodo = 'hoje' | 'mes';
type Icone = keyof typeof MaterialCommunityIcons.glyphMap;

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const SITUACAO: { chave: SituacaoPedido; rotulo: string; cor: string }[] = [
  { chave: 'FILA', rotulo: 'Na fila do aparelho', cor: cores.acento },
  { chave: 'AUTORIZACAO', rotulo: 'Aguardando autorização', cor: cores.acentoEscuro },
  { chave: 'APROVADO', rotulo: 'Aprovados', cor: cores.primaria },
  { chave: 'NO_ERP', rotulo: 'No ERP', cor: cores.sucesso },
  { chave: 'ERRO_ERP', rotulo: 'Erro no ERP', cor: cores.erro },
  { chave: 'RASCUNHO', rotulo: 'Rascunhos', cor: cores.textoTerciario },
];

// Home do vendedor (docs/120, protótipo "Home do Vendedor Horus"): no modo vendas não há barra de
// abas — tudo parte daqui. Topo com o resultado do período, "Emitir pedido", atalhos, rota de hoje
// e a situação dos pedidos. Os números saem dos pedidos do mês (lib/resumoVendedor.ts).
export function HomeVendedorScreen({ navigation }: Props) {
  const abas = useNavigation<NavigationProp<MainTabsParamList>>();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { usuario, logout } = useAuth();
  const online = useEstaOnline();
  const envio = usePendenciasEnvio(usuario?.id);
  const { pedidos: pedidosNaFila } = usePedidosNaFila();
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [menuAberto, setMenuAberto] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);

  const agora = new Date();
  const hoje = dataLocal(agora);
  const inicioMes = `${hoje.slice(0, 8)}01`;

  const clientesQuery = useQuery({ queryKey: ['pontos-venda', 'carteira'], queryFn: () => listarPontosVenda() });
  const rotaQuery = useQuery({
    queryKey: ['ordens-servico-agenda', { prazoDe: hoje, prazoAte: hoje }],
    queryFn: () => listarOrdensServicoAgenda({ prazoDe: hoje, prazoAte: hoje }),
  });
  const pedidosQuery = useQuery({
    queryKey: ['pedidos-venda-mes-todos', inicioMes],
    queryFn: () => listarTodosMeusPedidosVenda({ data_inicio: inicioMes, data_fim: hoje }),
  });
  const naoVendasQuery = useQuery({ queryKey: ['nao-vendas', hoje], queryFn: () => listarMinhasNaoVendas({ de: hoje, ate: hoje }, usuario?.id) });
  const naoLidosQuery = useQuery({ queryKey: ['comentarios-nao-lidos'], queryFn: buscarNaoLidos, retry: false });
  const avisosQuery = useQuery({ queryKey: ['avisos-pedido'], queryFn: buscarAvisosPedido, retry: false });
  // Meta de valor do mês (docs/123 §4); sem meta, sem vínculo com vendedor ou sem rede, a faixa não aparece.
  const metasQuery = useQuery({ queryKey: ['metas', periodoDe(agora)], queryFn: () => buscarMinhasMetas(periodoDe(agora)), retry: false });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(clientesQuery.refetch, rotaQuery.refetch, pedidosQuery.refetch, naoVendasQuery.refetch, metasQuery.refetch);
  const metaValor = indicadorGeral(metasQuery.data?.metas ?? [], 'valor');
  const diasMeta = diasUteis(periodoDe(agora), agora);

  const clientes = clientesQuery.data?.pontos_venda ?? [];
  const pedidosMes = pedidosQuery.data ?? [];
  const pedidosHoje = useMemo(() => pedidosMes.filter((p) => dataLocal(new Date(p.created_at)) === hoje), [pedidosMes, hoje]);
  const idsCarteira = useMemo(() => new Set(clientes.map((c) => c.id)), [clientes]);
  const naFila = useMemo(() => new Set(pedidosNaFila.map((p) => p.pontoVenda.id)), [pedidosNaFila]);
  const carteira = useMemo(
    () => montarCarteira({ clientes, ordensHoje: rotaQuery.data ?? [], pedidosHoje, naoVendasHoje: naoVendasQuery.data ?? [], naFila }),
    [clientes, rotaQuery.data, pedidosHoje, naoVendasQuery.data, naFila],
  );
  const resumo = resumoDoPeriodo(periodo === 'mes' ? pedidosMes : pedidosHoje, idsCarteira);
  const dias = vendaPorDia(pedidosMes, agora.getFullYear(), agora.getMonth() + 1);
  const maiorDia = Math.max(...dias, 1);
  const situacao = situacaoDosPedidos(pedidosMes, pedidosNaFila.length);
  const aguardando = situacaoDosPedidos(pedidosHoje, 0).AUTORIZACAO;
  const notificacoes = (naoLidosQuery.data?.total ?? 0) + (avisosQuery.data?.total ?? 0);
  const pendente = envio.pendentes + pedidosNaFila.length > 0;
  const primeiroNome = (usuario?.nome ?? '').split(' ')[0];
  const saudacao = agora.getHours() < 12 ? 'Bom dia' : agora.getHours() < 18 ? 'Boa tarde' : 'Boa noite';
  const dataExtenso = agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const pct = resumo.carteira ? Math.round((resumo.positivados / resumo.carteira) * 100) : 0;

  async function sincronizar() {
    if (!usuario || sincronizando) return;
    if (!online) {
      Alert.alert('Sem internet', 'Tudo fica salvo no aparelho e é enviado quando a conexão voltar.');
      return;
    }
    setSincronizando(true);
    try {
      await processarFilaEnvio(usuario.id);
      await queryClient.invalidateQueries();
    } finally {
      setSincronizando(false);
    }
  }

  function sair() {
    setMenuAberto(false);
    Alert.alert('Sair do Horus?', 'Você vai precisar entrar de novo.', [
      { text: 'Voltar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: () => void logout() },
    ]);
  }

  const ir = {
    clientes: () => navigation.navigate('Carteira'),
    pedidos: () => abas.navigate('Pedidos', { screen: 'PedidosLista', params: {} }),
    emitir: () => navigation.navigate('PedidoVenda', undefined),
    produtos: () => navigation.navigate('Produtos'),
    desempenho: () => navigation.navigate('Desempenho'),
    metas: () => navigation.navigate('Metas'),
    notificacoes: () => abas.navigate('Historico', { screen: 'Notificacoes' }),
    perfil: () => abas.navigate('Perfil'),
    pontos: () => abas.navigate('Pontos'),
  };
  const doMenu = (f: () => void) => () => {
    setMenuAberto(false);
    f();
  };

  return (
    <View style={s.tela}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + espaco.xl }}
        refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} tintColor={cores.ticketTexto} />}
      >
        <View style={[s.topo, { paddingTop: insets.top + espaco.xs }]}>
          <View style={s.barra}>
            <BotaoTopo icone="menu" rotulo="Abrir o menu" onPress={() => setMenuAberto(true)} />
            <Text style={s.marca}>HORUS</Text>
            <BotaoTopo icone="sync" rotulo={pendente ? 'Sincronizar: há itens na fila' : 'Sincronizar'} onPress={() => void sincronizar()} ponto={pendente} girando={sincronizando} />
            <BotaoTopo icone="bell-outline" rotulo="Notificações" onPress={ir.notificacoes} ponto={notificacoes > 0} />
          </View>
          <View>
            <Text style={s.ola}>
              {saudacao}
              {primeiroNome ? `, ${primeiroNome}` : ''}
            </Text>
            <Text style={s.data}>
              {dataExtenso.charAt(0).toUpperCase() + dataExtenso.slice(1)}
              {carteira.rota.length ? ` · ${carteira.rota.length} ${carteira.rota.length === 1 ? 'cliente' : 'clientes'} na rota` : ''}
            </Text>
          </View>

          <View style={s.mes}>
            <View style={s.mesTopo}>
              <View style={{ flex: 1 }}>
                <Text style={s.mesRotulo}>{periodo === 'mes' ? `Vendido em ${MESES[agora.getMonth()]}` : 'Vendido hoje'}</Text>
                <Text style={s.mesValor} accessibilityLabel={`Vendido ${formatarMoeda(resumo.vendido)}`}>
                  {formatarMoeda(resumo.vendido)}
                </Text>
              </View>
              <View style={s.periodo} accessibilityRole="radiogroup">
                {(['hoje', 'mes'] as Periodo[]).map((p) => (
                  <Pressable key={p} style={[s.periodoBotao, periodo === p && s.periodoMarcado]} onPress={() => setPeriodo(p)} accessibilityRole="radio" accessibilityState={{ checked: periodo === p }}>
                    <Text style={[s.periodoTexto, periodo === p && { color: cores.ticket }]}>{p === 'hoje' ? 'Hoje' : 'Mês'}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
            {periodo === 'mes' && (
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <View style={s.barras}>
                  {dias.map((v, i) => {
                    const dia = i + 1;
                    const futuro = dia > agora.getDate();
                    return (
                      <View
                        key={i}
                        style={[s.barraDia, { height: futuro ? 3 : `${Math.max(6, (v / maiorDia) * 100)}%` }, dia === agora.getDate() && { backgroundColor: cores.ticketMeta }, futuro && { opacity: 0.35 }]}
                      />
                    );
                  })}
                </View>
                <View style={s.eixo}>
                  <Text style={s.eixoTexto}>01</Text>
                  <Text style={s.eixoTexto}>15</Text>
                  <Text style={s.eixoTexto}>{dias.length}</Text>
                </View>
              </View>
            )}
            {periodo === 'mes' && metaValor && (
              <Pressable
                style={({ pressed }) => [s.meta, pressed && { opacity: 0.8 }]}
                onPress={ir.metas}
                accessibilityRole="button"
                accessibilityLabel={`Meta do mês: ${Math.round(metaValor.percentual ?? 0)}% de ${formatarMoeda(metaValor.previsto)}, faturado ${formatarMoeda(metaValor.realizado)}. Abrir metas`}
              >
                <View style={s.metaLinha}>
                  <Text style={s.metaTexto}>
                    Meta <Text style={s.metaForte}>{formatarIndicador('valor', metaValor.previsto)}</Text> · faturado {formatarIndicador('valor', metaValor.realizado)}
                  </Text>
                  <Text style={s.metaForte}>{Math.round(metaValor.percentual ?? 0)}% ›</Text>
                </View>
                <Trilho pct={percentualBarra(metaValor)} ritmo={diasMeta.ritmo} cor={cores.ticketMeta} fundo={cores.ticketMetaTrilho} corRitmo={cores.ticketTexto} altura={8} />
                <View style={s.metaLinha}>
                  <SeloSituacao situacao={situacaoMeta(metaValor, diasMeta)} />
                  {faltaPorDia(metaValor, diasMeta) !== null && (
                    <Text style={[s.metaTexto, { flex: 1, textAlign: 'right' }]} numberOfLines={1}>
                      {formatarIndicador('valor', faltaPorDia(metaValor, diasMeta)!)} por dia útil
                    </Text>
                  )}
                </View>
              </Pressable>
            )}
            <View style={s.indicadores}>
              <View style={s.indicador}>
                <Text style={s.indValor}>
                  {resumo.positivados} de {resumo.carteira}
                </Text>
                <Text style={s.indRotulo}>clientes positivados</Text>
                <View style={s.trilho}>
                  <View style={[s.trilhoBarra, { width: `${pct}%` }]} />
                </View>
              </View>
              <View style={s.indicador}>
                <Text style={s.indValor}>{resumo.pedidos}</Text>
                <Text style={s.indRotulo}>pedidos</Text>
              </View>
              <View style={s.indicador}>
                <Text style={s.indValor} numberOfLines={1} adjustsFontSizeToFit>
                  {resumo.ticketMedio !== null ? formatarMoeda(resumo.ticketMedio).replace(/,\d\d$/, '') : '—'}
                </Text>
                <Text style={s.indRotulo}>ticket médio</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={s.corpo}>
          <Pressable style={({ pressed }) => [s.emitir, pressed && { backgroundColor: cores.primariaEscura }]} onPress={ir.emitir} accessibilityRole="button">
            <View style={s.emitirIcone}>
              <MaterialCommunityIcons name="plus" size={24} color={cores.onPrimaria} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.emitirTitulo}>Emitir pedido</Text>
              <Text style={s.emitirSub}>Escolha o cliente e comece</Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={22} color={cores.onPrimaria} />
          </Pressable>

          <View style={s.atalhos}>
            <Atalho icone="account-group-outline" titulo="Clientes" sub={`${clientes.length} na carteira`} onPress={ir.clientes} />
            <Atalho icone="cart-outline" titulo="Pedidos" sub={`${pedidosHoje.length} hoje`} selo={aguardando ? `${aguardando} aguardando` : null} onPress={ir.pedidos} />
            <Atalho icone="package-variant-closed" titulo="Produtos" sub="Preço e estoque" onPress={ir.produtos} />
            <Atalho icone="chart-bar" titulo="Desempenho" sub={metaValor ? 'Metas e positivação' : 'Positivação e não venda'} onPress={ir.desempenho} />
          </View>

          <NaoVendasRecusadas />

          <Secao titulo="Rota de hoje" acao="Ver todos" onAcao={ir.clientes}>
            {carteira.rota.length === 0 ? (
              <Text style={s.vazio}>Nenhum cliente na rota de hoje.</Text>
            ) : (
              carteira.rota.slice(0, 5).map((item, i) => {
                const sit = SITUACAO_CLIENTE[item.situacao];
                return (
                  <Pressable
                    key={item.cliente.id}
                    style={({ pressed }) => [s.linha, i > 0 && s.divisor, pressed && { backgroundColor: cores.fundo }]}
                    onPress={() => navigation.navigate('Cliente', { cliente: item.cliente, ordemServico: item.ordemServico ?? undefined })}
                    accessibilityRole="button"
                  >
                    <Text style={s.hora}>{item.horario?.slice(0, 5) ?? '—'}</Text>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.linhaTitulo} numberOfLines={1}>
                        {item.cliente.fantasia}
                      </Text>
                      {!!item.cliente.bairro && (
                        <Text style={s.linhaSub} numberOfLines={1}>
                          {item.cliente.bairro}
                        </Text>
                      )}
                    </View>
                    <View style={[s.tag, { backgroundColor: sit.fundo }]}>
                      <Text style={[s.tagTexto, { color: sit.cor }]}>{sit.label}</Text>
                    </View>
                  </Pressable>
                );
              })
            )}
          </Secao>

          <Secao titulo="Situação dos pedidos" acao="No mês" onAcao={ir.pedidos}>
            {SITUACAO.map((st, i) => {
              const q = situacao[st.chave];
              return (
                <Pressable
                  key={st.chave}
                  style={({ pressed }) => [s.linha, i > 0 && s.divisor, q === 0 && { opacity: 0.5 }, pressed && { backgroundColor: cores.fundo }]}
                  onPress={() => abas.navigate('Pedidos', { screen: 'PedidosLista', params: { situacao: st.chave, desde: inicioMes } })}
                  accessibilityRole="button"
                  accessibilityLabel={`${st.rotulo}: ${q}`}
                >
                  <View style={[s.bola, { backgroundColor: st.cor }]} />
                  <Text style={[s.linhaTitulo, { flex: 1, fontSize: 14 }]}>{st.rotulo}</Text>
                  <Text style={s.quantidade}>{q}</Text>
                </Pressable>
              );
            })}
          </Secao>
        </View>
      </ScrollView>

      <Modal visible={menuAberto} transparent animationType="fade" onRequestClose={() => setMenuAberto(false)} statusBarTranslucent>
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <View style={[s.gaveta, { paddingBottom: insets.bottom + espaco.lg }]} accessibilityViewIsModal>
            <View style={[s.gavetaTopo, { paddingTop: insets.top + espaco.xl }]}>
              <View style={s.avatar}>
                <Text style={s.avatarTexto}>
                  {(usuario?.nome ?? '?')
                    .split(' ')
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join('')
                    .toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.gavetaNome} numberOfLines={1}>
                  {usuario?.nome}
                </Text>
                <Text style={s.gavetaSub} numberOfLines={1}>
                  {usuario?.empresa?.nome_fantasia ?? ''}
                </Text>
              </View>
            </View>
            <ScrollView contentContainerStyle={{ padding: espaco.sm }}>
              <ItemMenu icone="account-group-outline" rotulo="Clientes" onPress={doMenu(ir.clientes)} />
              <ItemMenu icone="cart-outline" rotulo="Pedidos" onPress={doMenu(ir.pedidos)} />
              <ItemMenu icone="package-variant-closed" rotulo="Produtos" onPress={doMenu(ir.produtos)} />
              <ItemMenu icone="chart-bar" rotulo="Desempenho" onPress={doMenu(ir.desempenho)} />
              {xpVisivel(usuario) && <ItemMenu icone="trophy-outline" rotulo="Pontos" onPress={doMenu(ir.pontos)} />}
              <View style={s.menuDivisor} />
              <ItemMenu icone="account-circle-outline" rotulo="Perfil e sincronização" onPress={doMenu(ir.perfil)} />
              <ItemMenu icone="logout" rotulo="Sair" onPress={sair} />
            </ScrollView>
            {!online && (
              <View style={s.semInternet}>
                <MaterialCommunityIcons name="cloud-off-outline" size={16} color={cores.acentoTexto} />
                <Text style={s.semInternetTexto}>Sem internet agora. Pode seguir usando: tudo é enviado quando a conexão voltar.</Text>
              </View>
            )}
          </View>
          <Pressable style={s.vela} onPress={() => setMenuAberto(false)} accessibilityLabel="Fechar o menu" />
        </View>
      </Modal>
    </View>
  );
}

function BotaoTopo({ icone, rotulo, onPress, ponto, girando }: { icone: Icone; rotulo: string; onPress: () => void; ponto?: boolean; girando?: boolean }) {
  return (
    <Pressable style={({ pressed }) => [s.botaoTopo, pressed && { backgroundColor: cores.ticketChip }]} onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityLabel={rotulo}>
      <MaterialCommunityIcons name={girando ? 'progress-clock' : icone} size={24} color={cores.ticketTexto} />
      {ponto && <View style={s.ponto} />}
    </Pressable>
  );
}

function Atalho({ icone, titulo, sub, selo, onPress }: { icone: Icone; titulo: string; sub: string; selo?: string | null; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [s.atalho, pressed && { backgroundColor: cores.primariaClara, borderColor: cores.primariaMedia }]} onPress={onPress} accessibilityRole="button">
      <View style={s.atalhoIcone}>
        <MaterialCommunityIcons name={icone} size={22} color={cores.primaria} />
      </View>
      <View>
        <Text style={s.atalhoTitulo}>{titulo}</Text>
        <Text style={s.atalhoSub}>{sub}</Text>
      </View>
      {!!selo && (
        <View style={s.selo}>
          <Text style={s.seloTexto}>{selo}</Text>
        </View>
      )}
    </Pressable>
  );
}

function Secao({ titulo, acao, onAcao, children }: { titulo: string; acao: string; onAcao: () => void; children: ReactNode }) {
  return (
    <View style={{ gap: espaco.sm }}>
      <View style={s.secaoTopo}>
        <Text style={s.secaoTitulo}>{titulo}</Text>
        <Pressable onPress={onAcao} hitSlop={8} accessibilityRole="button">
          <Text style={s.secaoAcao}>{acao}</Text>
        </Pressable>
      </View>
      <View style={s.lista}>{children}</View>
    </View>
  );
}

function ItemMenu({ icone, rotulo, onPress }: { icone: Icone; rotulo: string; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [s.itemMenu, pressed && { backgroundColor: cores.primariaClara }]} onPress={onPress} accessibilityRole="button">
      <MaterialCommunityIcons name={icone} size={22} color={cores.primaria} />
      <Text style={s.itemMenuTexto}>{rotulo}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { backgroundColor: cores.ticket, paddingHorizontal: espaco.lg, paddingBottom: espaco.lg, gap: espaco.md },
  barra: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs },
  botaoTopo: { width: 44, height: 44, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center' },
  ponto: { position: 'absolute', top: 9, right: 9, width: 10, height: 10, borderRadius: 5, backgroundColor: cores.ticketMeta, borderWidth: 2, borderColor: cores.ticket },
  marca: { flex: 1, color: cores.ticketTexto, fontSize: 17, fontWeight: '800', letterSpacing: 1.2, marginLeft: espaco.xs },
  ola: { ...tipografia.tituloGrande, color: cores.ticketTexto },
  data: { ...tipografia.corpoSecundario, color: cores.ticketTextoSecundario },
  mes: { backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: raio.xl, padding: espaco.md, gap: espaco.md },
  mesTopo: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.md },
  mesRotulo: { ...tipografia.rotulo, fontSize: 11, color: cores.ticketTextoSecundario },
  mesValor: { fontSize: 28, fontWeight: '800', letterSpacing: -0.8, color: cores.ticketTexto, fontVariant: ['tabular-nums'] },
  periodo: { flexDirection: 'row', backgroundColor: cores.ticketChip, borderRadius: raio.pill, padding: 3 },
  periodoBotao: { paddingHorizontal: espaco.md, paddingVertical: 5, borderRadius: raio.pill },
  periodoMarcado: { backgroundColor: cores.ticketTexto },
  periodoTexto: { ...tipografia.legenda, color: cores.ticketTextoSecundario },
  barras: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 52 },
  barraDia: { flex: 1, backgroundColor: 'rgba(255,255,255,0.28)', borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  eixo: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  eixoTexto: { fontSize: 10, color: cores.ticketTextoSecundario, fontVariant: ['tabular-nums'] },
  meta: { gap: 6 },
  metaLinha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espaco.sm },
  metaTexto: { fontSize: 12, color: cores.ticketTextoSecundario, fontVariant: ['tabular-nums'] },
  metaForte: { fontSize: 13, fontWeight: '800', color: cores.ticketTexto, fontVariant: ['tabular-nums'] },
  indicadores: { flexDirection: 'row', gap: espaco.sm },
  indicador: { flex: 1, backgroundColor: cores.ticketChip, borderRadius: raio.md, padding: espaco.sm },
  indValor: { fontSize: 16, fontWeight: '800', color: cores.ticketTexto, fontVariant: ['tabular-nums'] },
  indRotulo: { fontSize: 11, color: cores.ticketTextoSecundario },
  trilho: { height: 5, borderRadius: 3, backgroundColor: cores.ticketMetaTrilho, overflow: 'hidden', marginTop: 6 },
  trilhoBarra: { height: 5, backgroundColor: cores.ticketMeta },
  corpo: { padding: espaco.lg, gap: espaco.xl },
  emitir: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, backgroundColor: cores.primaria, borderRadius: raio.lg, padding: espaco.lg },
  emitirIcone: { width: 44, height: 44, borderRadius: raio.md, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  emitirTitulo: { ...tipografia.subtitulo, color: cores.onPrimaria },
  emitirSub: { ...tipografia.corpoSecundario, color: cores.primariaMedia },
  atalhos: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.md },
  atalho: { flexBasis: '47%', flexGrow: 1, minHeight: 116, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.md, gap: espaco.md },
  atalhoIcone: { width: 40, height: 40, borderRadius: raio.md, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  atalhoTitulo: { ...tipografia.destaque, color: cores.texto },
  atalhoSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  selo: { alignSelf: 'flex-start', paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill, backgroundColor: cores.acentoClaro },
  seloTexto: { fontSize: 11, fontWeight: '700', color: cores.acentoTexto },
  secaoTopo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 2 },
  secaoTitulo: { ...tipografia.subtitulo, color: cores.texto },
  secaoAcao: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
  lista: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, overflow: 'hidden' },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.md },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  hora: { width: 44, fontSize: 13, fontWeight: '700', color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  linhaTitulo: { ...tipografia.destaque, fontSize: 14.5, color: cores.texto },
  linhaSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  tag: { paddingHorizontal: espaco.sm, paddingVertical: 3, borderRadius: raio.pill },
  tagTexto: { fontSize: 11, fontWeight: '700' },
  bola: { width: 10, height: 10, borderRadius: 5 },
  quantidade: { fontSize: 15, fontWeight: '800', color: cores.texto, minWidth: 28, textAlign: 'right', fontVariant: ['tabular-nums'] },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.lg },
  vela: { flex: 1, backgroundColor: 'rgba(17,24,39,0.45)' },
  gaveta: { width: '82%', maxWidth: 340, backgroundColor: cores.fundoCard },
  gavetaTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, backgroundColor: cores.ticket, paddingHorizontal: espaco.lg, paddingBottom: espaco.lg },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: cores.ticketChip, alignItems: 'center', justifyContent: 'center' },
  avatarTexto: { color: cores.ticketTexto, fontWeight: '800', fontSize: 16 },
  gavetaNome: { ...tipografia.destaque, color: cores.ticketTexto },
  gavetaSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.ticketTextoSecundario },
  itemMenu: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, borderRadius: raio.md },
  itemMenuTexto: { ...tipografia.destaque, fontSize: 15, color: cores.texto },
  menuDivisor: { height: 1, backgroundColor: cores.borda, marginVertical: espaco.sm, marginHorizontal: espaco.xs },
  semInternet: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start', margin: espaco.lg, padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.acentoClaro },
  semInternetTexto: { flex: 1, fontSize: 12.5, color: cores.acentoTexto },
});
