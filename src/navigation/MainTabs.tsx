import { MaterialCommunityIcons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { NavigatorScreenParams } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View, type AppStateStatus } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BotaoNotificacoes } from '../components/BotaoNotificacoes';
import { BotaoVoltarInicio } from '../components/BotaoVoltarInicio';
import { FaixaAtualizacao } from '../components/FaixaAtualizacao';
import { FaixaVersaoMinima } from '../components/FaixaVersaoMinima';
import { OfertaBiometriaModal } from '../components/OfertaBiometriaModal';
import { PermissaoRastreamentoModal } from '../components/PermissaoRastreamentoModal';
import { AvisoRastreamento, BloqueioRastreamento } from '../components/RastreamentoExigencia';
import { atualizarCatalogoVendaSeNecessario } from '../lib/api/produtosAuditoria';
import { guardarSaldoFlexNoAparelho } from '../lib/api/saldoFlex';
import { buscarPontuacaoHoje } from '../lib/api/xp';
import { useAuth } from '../lib/auth/AuthContext';
import { modoVendas, podeTirarPedido } from '../lib/pedidoVenda';
import { modoSupervisor } from '../lib/modoSupervisor';
import { planogramaLigado } from '../lib/planograma';
import { entradaMaterial } from '../lib/materialApoio';
import { useMaterialApoio } from '../lib/useMaterialApoio';
import { listarVisitasLocaisPendentesOuRejeitadas } from '../lib/db/filaVisitas';
import { desligarRetentativaAutomatica, ligarRetentativaAutomatica, processarFilaEnvio } from '../lib/filaEnvio';
import { aoReconectar } from '../lib/network';
import { recarregarConsultasDoServidor } from '../lib/consultasDoServidor';
import { ouvirToquesNasNotificacoes, registrarPush } from '../lib/push';
import { useAoServidorMudarPelaFila } from '../lib/useFilaEnvioAtualizada';
import { RastreamentoContext, useRastreamento } from '../lib/useRastreamento';
import { sincronizarSeNecessario } from '../lib/sync';
import { formatarXp, xpVisivel } from '../lib/xp';
import { PerfilScreen } from '../screens/PerfilScreen';
import { PontosScreen } from '../screens/PontosScreen';
import { cores, neutro } from '../theme';
import { estiloDaFonte } from '../theme/fonte';
import { AgendaStack, type AgendaStackParamList } from './AgendaStack';
import { HistoricoStack, type HistoricoStackParamList } from './HistoricoStack';
import { MaterialApoioStack, type MaterialApoioStackParamList } from './MaterialApoioStack';
import { PlanogramasStack, type PlanogramasStackParamList } from './PlanogramasStack';
import { PedidosStack, type PedidosStackParamList } from './PedidosStack';
import { PontosVendaStack } from './PontosVendaStack';
import { VendasStack, type VendasStackParamList } from './VendasStack';

type IconeMdi = keyof typeof MaterialCommunityIcons.glyphMap;

const ICONES_TAB: Record<keyof MainTabsParamList, IconeMdi> = {
  Agenda: 'calendar-check-outline',
  Carteira: 'account-group-outline',
  PontosVenda: 'storefront-outline',
  Pedidos: 'cart-outline',
  Planogramas: 'view-grid-outline',
  MaterialApoio: 'book-open-variant',
  Historico: 'clock-time-four-outline',
  Pontos: 'trophy-outline',
  Perfil: 'account-circle-outline',
};

// Bottom tab bar: Agenda, Lojas, Planogramas, Histórico, Perfil — "Agenda" (Hoje/Semana) e
// "Lojas" são os nomes/formato do protótipo discutido, ver
// docs/13-AGENDA-MOBILE-E-AUTONOMIA.md. Substitui o desenho original de
// docs/05-APP-MOBILE-UX.md §2 (Pontos de Venda, Pendências). "Planogramas" é consulta livre,
// fora do fluxo de visita — ver docs/22-PLANOGRAMA.md.
export type MainTabsParamList = {
  // Aninhado: o Perfil abre "Minha pontuação" dentro desta aba (régua de XP, docs/88 §12).
  Agenda: NavigatorScreenParams<AgendaStackParamList> | undefined;
  PontosVenda: undefined;
  // Modo vendas (docs/120, lib/pedidoVenda.ts modoVendas): carteira de clientes no lugar de Agenda
  // e Lojas, numa empresa só de vendas.
  Carteira: NavigatorScreenParams<VendasStackParamList> | undefined;
  // Só existe no "modo Vendedor" (perfil com pedidos_venda.criar), ver docs/38-PEDIDO-VENDEDOR.md §4.
  Pedidos: NavigatorScreenParams<PedidosStackParamList> | undefined;
  // Aninhado: com o material de apoio ligado, a linha no topo leva para a lista dele (tarefa #604).
  Planogramas: NavigatorScreenParams<PlanogramasStackParamList> | undefined;
  // Material de apoio (tarefa #604): aba própria só com o planograma desligado (lib/materialApoio.ts).
  MaterialApoio: NavigatorScreenParams<MaterialApoioStackParamList> | undefined;
  // Aninhado (não `undefined`) desde que o sino de notificações passou a navegar direto pra
  // dentro desta aba de qualquer lugar do app — ver components/BotaoNotificacoes.tsx e
  // docs/29-NOTIFICACOES-MOBILE.md §4.
  Historico: NavigatorScreenParams<HistoricoStackParamList>;
  // Régua de XP (docs/88): só aparece quando a empresa mostra a pontuação ao promotor.
  Pontos: undefined;
  Perfil: undefined;
};

const Tab = createBottomTabNavigator<MainTabsParamList>();

export function MainTabs() {
  const { usuario, logout, biometria, definirBiometria } = useAuth();
  // `height` fixo no tabBarStyle desliga o ajuste automático de safe area que o bottom-tabs faz
  // sozinho por padrão — sem somar o inset aqui, a barra fica curta e o gesto/home indicator do
  // aparelho cobre o rótulo da última linha.
  const insets = useSafeAreaInsets();
  // Rastreamento em tempo real (docs/11-RASTREAMENTO-TEMPO-REAL.md) — só PROMOTOR. Mantém a
  // tarefa em segundo plano viva e mostra a explicação antes de pedir a permissão "Sempre".
  // docs/47-RASTREAMENTO-EXIGENCIA.md: com exigência AVISO/OBRIGATÓRIO, mostra a faixa de aviso ou
  // bloqueia o app até o promotor resolver (visita em andamento → só aviso, deixa terminar).
  const rastreamento = useRastreamento(usuario?.user_type === 'PROMOTOR', true, usuario?.id);

  // Push (docs/77 §3.1): manda o token se mudou e abre o destino quando o promotor toca no aviso.
  useEffect(() => {
    if (!usuario?.id) return;
    void registrarPush();
    return ouvirToquesNasNotificacoes();
  }, [usuario?.id]);

  // Envios ainda na fila, mostrados na tela de bloqueio ("continuam sendo enviados") — só conta
  // enquanto o bloqueio está aberto.
  const [enviosPendentes, setEnviosPendentes] = useState(0);
  useEffect(() => {
    if (!rastreamento.bloquear || !usuario) return;
    const contar = () =>
      void listarVisitasLocaisPendentesOuRejeitadas(usuario.id)
        .then((v) => setEnviosPendentes(v.length))
        .catch(() => {});
    contar();
    const id = setInterval(contar, 10_000);
    return () => clearInterval(id);
  }, [rastreamento.bloquear, usuario]);

  // Visita finalizada/registro enviado pela fila: Agenda, pendências, Histórico e o histórico da loja
  // vêm do servidor e ficavam mostrando "Em andamento" até o app ser reaberto.
  const queryClient = useQueryClient();
  useAoServidorMudarPelaFila(() => recarregarConsultasDoServidor(queryClient));

  // Catálogo de venda no aparelho (docs/120) — o pedido sem internet busca produto e preço nele.
  // Só para quem emite pedido; baixa de novo quando passa da validade, nunca trava a tela.
  const tiraPedido = podeTirarPedido(usuario);
  useEffect(() => {
    if (!tiraPedido) return;
    void atualizarCatalogoVendaSeNecessario();
    // Saldo flex (docs/160): guardado na abertura para o pedido sem internet partir do saldo real.
    void guardarSaldoFlexNoAparelho();
  }, [tiraPedido, usuario?.id]);

  // Sincronização automática silenciosa de LEITURA (Fase 1, docs/07-ORDEM-DE-SERVICO.md) — ao
  // entrar nas tabs (sessão válida) e sempre que o app volta de background, compara a última
  // sincronização com SYNC_INTERVALO_HORAS e busca novidade se estiver desatualizado. Nunca
  // bloqueia a UI nem mostra erro — é só uma tentativa de antecipar dado novo (badge de
  // pendências, parâmetro alterado), as telas já caem pro cache sozinhas se a rede falhar na hora.
  const appState = useRef(AppState.currentState);

  useEffect(() => {
    // Sincronizou de verdade → as telas abertas recarregam (lojas, formulários, parâmetros...).
    const sincronizar = () =>
      void sincronizarSeNecessario().then((sincronizou) => {
        if (sincronizou) void queryClient.invalidateQueries();
      });

    sincronizar();

    const listener = (proximoEstado: AppStateStatus) => {
      if (appState.current.match(/inactive|background/) && proximoEstado === 'active') {
        sincronizar();
      }
      appState.current = proximoEstado;
    };

    const subscription = AppState.addEventListener('change', listener);
    return () => subscription.remove();
  }, [queryClient]);

  // Fila de ENVIO (check-in/registros/checkout coletados offline, ver lib/filaEnvio.ts e
  // docs/04-APP-MOBILE.md "Fila offline de envio") — ao entrar nas tabs e ao voltar de background
  // liga a retentativa automática (que já faz uma passada e repete sozinha enquanto houver
  // pendência, docs/51 Fase 1); indo pro background, desliga (nenhum timer fica vivo). Reconexão
  // dispara uma passada na hora. `processarFilaEnvio` não perde chamada concorrente.
  useEffect(() => {
    if (!usuario) return;

    ligarRetentativaAutomatica(usuario.id);

    // Estado anterior PRÓPRIO deste efeito: compartilhar o `appState` do efeito de sincronização
    // acima fazia o listener de lá marcar 'active' antes deste conferir — a fila nunca via a
    // volta do background (docs/51).
    let estadoAnterior: AppStateStatus = AppState.currentState;
    const listenerAppState = (proximoEstado: AppStateStatus) => {
      if (estadoAnterior.match(/inactive|background/) && proximoEstado === 'active') {
        ligarRetentativaAutomatica(usuario.id);
      } else if (proximoEstado === 'background') {
        desligarRetentativaAutomatica();
      }
      estadoAnterior = proximoEstado;
    };
    const subscriptionAppState = AppState.addEventListener('change', listenerAppState);
    // `.catch()` é cinto e suspensório — rejeição solta vira erro não tratado que derruba o app
    // num build de produção.
    const pararDeEscutarReconexao = aoReconectar(() => void processarFilaEnvio(usuario.id).catch(() => {}));

    return () => {
      subscriptionAppState.remove();
      pararDeEscutarReconexao();
      desligarRetentativaAutomatica();
    };
    // Depende só do id (valor primitivo), não do objeto `usuario` inteiro — uma referência nova
    // em algum re-render que não seja login/logout de verdade (ex.: refetch de /auth/me
    // devolvendo um objeto novo com os mesmos dados) não precisa desmontar e remontar os
    // listeners de AppState/reconexão à toa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario?.id]);

  // Selo da aba Pontos: quanto ele já fez hoje (mesma query da tela, sem buscar duas vezes).
  const xpHojeQuery = useQuery({ queryKey: ['xp', 'hoje'], queryFn: buscarPontuacaoHoje, enabled: xpVisivel(usuario) });
  const xpHoje = xpHojeQuery.data?.total ?? 0;
  // Modo supervisor (docs/149) usa o app de vendas, sem barra de abas, mesmo sem emitir pedido.
  const vendas = modoVendas(usuario) || modoSupervisor(usuario);
  // Material de apoio (tarefa #604): a lista já vem ao entrar (fica guardada para usar sem internet).
  const material = useMaterialApoio();
  const entrada = entradaMaterial(usuario, vendas);

  return (
    <View style={styles.raiz}>
    <BloqueioRastreamento
      visible={rastreamento.bloquear}
      situacao={rastreamento.situacao}
      detalhe={rastreamento.detalhe}
      enviosPendentes={enviosPendentes}
      resolvendo={rastreamento.resolvendo}
      onResolver={() => void rastreamento.resolver()}
      onSair={() => void logout()}
    />
    {/* Único modal de permissão: o switch do Perfil abre este mesmo (estado compartilhado). */}
    <PermissaoRastreamentoModal
      visible={rastreamento.explicando}
      enviando={rastreamento.pedindo}
      onPermitir={() => void rastreamento.permitir()}
      onAgoraNao={() => void rastreamento.agoraNao()}
      podePausar={rastreamento.exigencia === 'OPCIONAL'}
    />
    {/* Pergunta pós-login da biometria. Espera os avisos de localização: o iOS não abre dois
        Modals ao mesmo tempo. */}
    <OfertaBiometriaModal
      visible={Boolean(biometria?.perguntar) && !rastreamento.explicando && !rastreamento.bloquear}
      onResponder={definirBiometria}
    />
    {/* docs/112 — update OTA baixado: um toque aplica, sem "Forçar parada". Some durante visita. */}
    <FaixaAtualizacao />
    {/* docs/201 — abaixo da última versão mínima conhecida, sem internet: só avisa, nunca trava. */}
    <FaixaVersaoMinima />
    <RastreamentoContext.Provider value={rastreamento}>
    <Tab.Navigator
      // Modo vendas: sem barra de abas — a home do vendedor leva a tudo (as rotas continuam, para o
      // sino e o toque no push abrirem notificações e pedidos).
      tabBar={vendas ? () => null : undefined}
      screenOptions={({ route }) => ({
        tabBarActiveTintColor: cores.primaria,
        tabBarInactiveTintColor: neutro[400],
        tabBarLabelStyle: estiloDaFonte(styles.tabLabel),
        tabBarStyle: [styles.tabBar, { height: 56 + insets.bottom, paddingBottom: 8 + insets.bottom }],
        // Ícone ativo ganha uma "pill" de fundo (índigo claro) atrás — mesmo destaque do
        // protótipo Claude Design (Home.dc.html), só decorativo, não muda a área de toque.
        tabBarIcon: ({ color, size, focused }) => (
          <View style={focused ? styles.tabIconePill : undefined}>
            <MaterialCommunityIcons name={ICONES_TAB[route.name]} size={size} color={color} />
          </View>
        ),
        headerTitleStyle: estiloDaFonte(styles.headerTitulo),
      })}
    >
      {vendas ? (
        <Tab.Screen name="Carteira" component={VendasStack} options={{ title: 'Início', headerShown: false }} />
      ) : (
        <>
          <Tab.Screen name="Agenda" component={AgendaStack} options={{ title: 'Agenda', headerShown: false }} />
          <Tab.Screen
            name="PontosVenda"
            component={PontosVendaStack}
            options={{ title: 'Lojas', headerShown: false }}
          />
        </>
      )}
      {/* "Modo Vendedor" (docs/38-PEDIDO-VENDEDOR.md §4) — sem UserType novo, só a permissão
          pedidos_venda.criar no perfil do promotor. */}
      {podeTirarPedido(usuario) && (
        <Tab.Screen name="Pedidos" component={PedidosStack} options={{ title: 'Pedidos', headerShown: false }} />
      )}
      {/* Planograma é do trade — some no modo vendas e com PLANOGRAMA_HABILITADO desligado (tarefa #603). */}
      {!vendas && planogramaLigado(usuario) && (
        <Tab.Screen
          name="Planogramas"
          component={PlanogramasStack}
          options={{ title: 'Planogramas', headerShown: false }}
        />
      )}
      {/* Material de apoio no lugar da aba Planogramas quando ela está desligada (tarefa #604). Com
          os dois ligados, o material entra como linha no topo da aba Planogramas. */}
      {entrada === 'aba' && (
        <Tab.Screen
          name="MaterialApoio"
          component={MaterialApoioStack}
          options={{
            title: 'Material',
            headerShown: false,
            tabBarBadge: material.selo > 0 ? material.selo : undefined,
            tabBarBadgeStyle: styles.selo,
          }}
        />
      )}
      {/* No modo vendas o Histórico sai da barra, mas a rota fica: o sino e o toque no push abrem
          notificações e o detalhe do pedido por ela. */}
      <Tab.Screen
        name="Historico"
        component={HistoricoStack}
        options={{ title: 'Histórico', headerShown: false, tabBarItemStyle: vendas ? { display: 'none' } : undefined }}
      />
      {/* Aba própria da pontuação (régua de XP, docs/88), só com a empresa mostrando ao promotor.
          O selo diz quanto ele já fez hoje. */}
      {xpVisivel(usuario) && (
        <Tab.Screen
          name="Pontos"
          component={PontosScreen}
          options={{
            title: 'Pontos',
            headerTitle: 'Seus pontos',
            headerLeft: vendas ? () => <BotaoVoltarInicio /> : undefined,
            tabBarBadge: xpHoje ? `+${formatarXp(xpHoje)}` : undefined,
            tabBarBadgeStyle: styles.selo,
          }}
        />
      )}
      <Tab.Screen
        name="Perfil"
        component={PerfilScreen}
        options={{ title: 'Perfil', headerRight: () => <BotaoNotificacoes />, headerLeft: vendas ? () => <BotaoVoltarInicio /> : undefined }}
      />
    </Tab.Navigator>
    </RastreamentoContext.Provider>
    {rastreamento.avisar && (
      <AvisoRastreamento
        situacao={rastreamento.situacao}
        visitaEmAndamento={rastreamento.visitaEmAndamento}
        obrigatorio={rastreamento.exigencia === 'OBRIGATORIO'}
        resolvendo={rastreamento.resolvendo}
        onResolver={() => void rastreamento.resolver()}
      />
    )}
    </View>
  );
}

const styles = StyleSheet.create({
  raiz: {
    flex: 1,
  },
  headerTitulo: {
    fontWeight: '700',
  },
  tabBar: {
    borderTopColor: neutro[100],
    paddingTop: 6,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  selo: {
    backgroundColor: cores.acento,
    color: cores.onAcento,
    fontSize: 10,
    fontWeight: '900',
  },
  tabIconePill: {
    width: 46,
    height: 28,
    borderRadius: 999,
    backgroundColor: cores.primariaClara,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
