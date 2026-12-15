import { createNavigationContainerRef } from '@react-navigation/native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type * as NotificationsTipo from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { apiClient } from './api/client';
import { listarPontosVenda } from './api/pontosVenda';
import { destinoRuptura } from './rupturasPedido';
import { contestarSaidaDetectada } from './api/visitas';
import { lerVisitaLocalPorServidorId } from './db/filaVisitas';

/**
 * Push notifications — docs/77-PUSH-NOTIFICATIONS.md §3.1. O servidor manda pela Expo (App\Support\Push)
 * pro aparelho ativo do promotor; aqui o app registra o token, cria os canais Android e, no toque,
 * abre o mesmo destino que o sino (NotificacoesScreen, docs/29 §4).
 *
 * O push só leva `tipo` + ids (LGPD, §3.3): o conteúdo é buscado na API, já autenticado, ao abrir.
 */

/** Ref do NavigationContainer — o toque na notificação chega fora de qualquer tela. */
export const navegacaoRef = createNavigationContainerRef();

/** Último token que o servidor confirmou — só manda de novo quando muda (§3.1, "Registro do token"). */
const CHAVE_TOKEN_ENVIADO = 'pdv_push_token_enviado';

/** Mesmos ids de App\Support\Push::CANAL_* — o promotor silencia cada um nos ajustes do Android. */
const CANAIS: { id: string; nome: string; descricao: string }[] = [
  { id: 'comentarios', nome: 'Comentários do gestor', descricao: 'Quando o gestor comenta num registro seu.' },
  { id: 'pedidos', nome: 'Pedidos', descricao: 'Pedido a caminho ou entregue numa loja sua.' },
  { id: 'agenda', nome: 'Agenda', descricao: 'Visita nova na sua agenda.' },
  // docs/159: o servidor só manda channelId 'comunicados' a quem avisou ter o canal (canaisCriados).
  { id: 'comunicados', nome: 'Comunicados', descricao: 'Comunicado novo do seu gestor.' },
  // docs/168: ruptura numa loja da carteira do vendedor; mesmo esquema do canal de comunicados.
  { id: 'rupturas', nome: 'Rupturas nas lojas', descricao: 'Produto em falta numa loja da sua carteira.' },
  // docs/172: etapa de plano de ação com o usuário vencendo hoje ou atrasada.
  { id: 'acoes', nome: 'Minhas ações', descricao: 'Etapa de plano de ação com você vencendo ou atrasada.' },
];

/** Ids dos canais que este app cria — vão com o token, para o servidor saber o que pode usar. */
export const CANAIS_CRIADOS = CANAIS.map((c) => c.id);

/** O que já foi confirmado no servidor: o token e os canais (canal novo = manda de novo). */
export function assinaturaDoRegistro(token: string, canais: readonly string[] = CANAIS_CRIADOS): string {
  return `${token}|${[...canais].sort().join(',')}`;
}

/**
 * Botões da notificação "visita ainda aberta" (docs/92 §6, protótipo tela 4) — o servidor manda
 * `categoryId: 'saida_detectada'`. Os dois abrem o app: no Android o toque num botão com o app
 * fechado não garante rodar o JS sem abrir.
 */
const CATEGORIA_SAIDA = 'saida_detectada';
const ACAO_FINALIZAR = 'finalizar';
const ACAO_AINDA_NA_LOJA = 'ainda_na_loja';

async function criarCategorias(): Promise<void> {
  await Notifications().setNotificationCategoryAsync(CATEGORIA_SAIDA, [
    { identifier: ACAO_FINALIZAR, buttonTitle: 'Finalizar', options: { opensAppToForeground: true } },
    { identifier: ACAO_AINDA_NA_LOJA, buttonTitle: 'Ainda estou na loja', options: { opensAppToForeground: true } },
  ]).catch(() => {});
}

/** Expo Go não recebe push desde o SDK 53 (docs/77 §4) — lá tudo aqui vira no-op. */
function suportado(): boolean {
  return Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
}

/**
 * expo-notifications é carregado só quando o push é suportado: o pacote exige módulos nativos já no
 * import (ex.: ExpoTopicSubscriptionModule no Android) que o Expo Go não tem, e um import no topo
 * derrubava o app no Expo Go antes de qualquer checagem de suportado().
 */
let notificacoes: typeof NotificationsTipo | null = null;
function Notifications(): typeof NotificationsTipo {
  if (!notificacoes) notificacoes = require('expo-notifications') as typeof NotificationsTipo;
  return notificacoes;
}

// App aberto: mostra o aviso mesmo assim (banner), senão o promotor não fica sabendo.
if (suportado()) {
  Notifications().setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function criarCanais(): Promise<void> {
  await criarCategorias();
  if (Platform.OS !== 'android') return;
  await Promise.all(
    CANAIS.map((c) =>
      Notifications().setNotificationChannelAsync(c.id, {
        name: c.nome,
        description: c.descricao,
        importance: Notifications().AndroidImportance.HIGH,
        lightColor: '#4f46e5',
      }),
    ),
  );
}

/** Situação da permissão sem pedir nada — usada pelo "Preparar o celular" (preparoAparelho.ts). */
export async function permissaoNotificacoes(): Promise<{ status: string; canAskAgain: boolean }> {
  if (!suportado()) return { status: 'granted', canAskAgain: false };
  const { status, canAskAgain } = await Notifications().getPermissionsAsync();
  return { status, canAskAgain };
}

/** Android 13+ mostra o pedido do sistema; os canais precisam existir antes (senão o pedido não aparece). */
export async function pedirPermissaoNotificacoes(): Promise<void> {
  if (!suportado()) return;
  await criarCanais();
  await Notifications().requestPermissionsAsync();
  await registrarPush();
}

/**
 * Depois do login e a cada abertura: com permissão, pega o token Expo e manda pro servidor se
 * mudou. Sem permissão, não pede (quem pede é a tela de preparo) e não faz nada. Best-effort: sem
 * rede, a próxima abertura tenta de novo.
 */
export async function registrarPush(): Promise<void> {
  if (!suportado()) return;
  try {
    await criarCanais();
    if ((await Notifications().getPermissionsAsync()).status !== 'granted') return;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const { data: token } = await Notifications().getExpoPushTokenAsync({ projectId });
    if (__DEV__) console.log('[push] token', token);
    // Só no Android os canais existem; no iOS a lista vai vazia (o servidor manda sem canal novo).
    const canais = Platform.OS === 'android' ? CANAIS_CRIADOS : [];
    const assinatura = assinaturaDoRegistro(token, canais);
    if ((await SecureStore.getItemAsync(CHAVE_TOKEN_ENVIADO)) === assinatura) return;

    await apiClient.put('/dispositivos/atual/push-token', { token, canais });
    await SecureStore.setItemAsync(CHAVE_TOKEN_ENVIADO, assinatura);
  } catch (err) {
    if (__DEV__) console.log('[push] não registrou', err);
  }
}

/**
 * Logout explícito: apaga o token no servidor ANTES de limpar a sessão (o DELETE precisa dela),
 * senão o próximo promotor no mesmo celular receberia os avisos de quem saiu.
 */
export async function apagarPushNoLogout(): Promise<void> {
  try {
    if (suportado()) await apiClient.delete('/dispositivos/atual/push-token');
  } catch {
    // Best-effort: o servidor também troca o token de dono no próximo login neste celular.
  }
  await esquecerPushLocal();
}

/** Sessão caiu (401): não dá pra chamar a API, só esquece o "já enviado" pro próximo login mandar de novo. */
export async function esquecerPushLocal(): Promise<void> {
  await SecureStore.deleteItemAsync(CHAVE_TOKEN_ENVIADO).catch(() => {});
}

type DadosPush = {
  tipo?: string;
  visita_id?: string;
  registro_id?: string;
  pedido_id?: string;
  comunicado_id?: string;
  // Ruptura numa loja da carteira (docs/168): loja, produto e até quando o aviso vale.
  ponto_venda_id?: string;
  produto_id?: string;
  expira_em?: string;
  // Etapa de plano de ação com o usuário (docs/172).
  etapa_id?: string;
};

async function abrirClienteDoPush(dados: DadosPush): Promise<void> {
  // O cliente vem da carteira guardada no aparelho (funciona sem internet).
  const carteira = await listarPontosVenda().catch(() => null);
  const cliente = carteira?.pontos_venda.find((p) => p.id === dados.ponto_venda_id);
  if (!cliente || !navegacaoRef.isReady()) return;
  const navegar = navegacaoRef.navigate as (aba: string, params: object) => void;
  navegar('Carteira', { screen: 'Cliente', params: { cliente, ...destinoRuptura(dados) } });
}

/**
 * Mesmo destino do sino (NotificacoesScreen): conversa do registro ou detalhe do pedido. Saída
 * detectada (docs/92): "Ainda estou na loja" contesta no servidor; o toque ou "Finalizar" abre a
 * visita deste aparelho já no "Finalizar visita".
 */
function abrirDestino(dados: DadosPush, acao?: string): void {
  if ((dados.tipo === 'saida_detectada' || dados.tipo === 'visita_finalizada_automaticamente') && dados.visita_id) {
    void abrirVisitaDoPush(dados.tipo, dados.visita_id, acao);
    return;
  }
  if (dados.tipo === 'ruptura_loja' && dados.ponto_venda_id) {
    void abrirClienteDoPush(dados);
    return;
  }
  if (!navegacaoRef.isReady()) return;
  // A tipagem do ref é genérica (as abas aninham pilhas tipadas) — mesmo formato do BotaoNotificacoes.
  const navegar = navegacaoRef.navigate as (aba: string, params: object) => void;
  if (dados.tipo === 'comentario' && dados.visita_id) {
    navegar('Historico', { screen: 'VisitaDetalhe', params: { visitaId: dados.visita_id, abrirRegistroId: dados.registro_id } });
  } else if (dados.tipo === 'pedido' && dados.pedido_id) {
    navegar('Historico', { screen: 'PedidoDetalhe', params: { pedidoId: dados.pedido_id } });
  } else if (dados.tipo === 'comunicado' && dados.comunicado_id) {
    // docs/159: abre o comunicado (e marca como lido ao abrir).
    navegar('Historico', { screen: 'ComunicadoDetalhe', params: { comunicadoId: dados.comunicado_id } });
  } else if (dados.tipo === 'acao_plano' && dados.etapa_id) {
    // docs/172: o detalhe da etapa, na pilha do Início (Carteira no modo vendas, Agenda no promotor).
    navegar(abaDasVisitas(), { screen: 'AcaoDetalhe', params: { etapaId: dados.etapa_id } });
  }
}

// A visita em andamento abre pela Agenda; no modo vendas (docs/120) não há Agenda, e a pilha da
// Carteira tem a mesma tela.
function abaDasVisitas(): 'Agenda' | 'Carteira' {
  const abas = navegacaoRef.getRootState()?.routes.find((r) => r.state?.type === 'tab')?.state;
  return abas?.routeNames?.includes('Carteira') ? 'Carteira' : 'Agenda';
}

async function abrirVisitaDoPush(tipo: string, visitaServidorId: string, acao?: string): Promise<void> {
  if (tipo === 'saida_detectada' && acao === ACAO_AINDA_NA_LOJA) {
    await contestarSaidaDetectada(visitaServidorId).catch(() => {});
    return;
  }
  const visita = await lerVisitaLocalPorServidorId(visitaServidorId).catch(() => null);
  if (!visita || !navegacaoRef.isReady()) return;
  const navegar = navegacaoRef.navigate as (aba: string, params: object) => void;
  navegar(abaDasVisitas(), {
    screen: 'VisitaAndamento',
    params: { visitaLocalId: visita.id, abrirFinalizar: tipo === 'saida_detectada' },
  });
}

/**
 * Escuta o toque nas notificações enquanto o promotor está nas abas. Também trata a notificação que
 * ABRIU o app (estava fechado): ela chega antes deste listener existir.
 */
export function ouvirToquesNasNotificacoes(): () => void {
  if (!suportado()) return () => {};
  const assinatura = Notifications().addNotificationResponseReceivedListener((resposta) => {
    abrirDestino(resposta.notification.request.content.data as DadosPush, resposta.actionIdentifier);
  });
  const ultima = Notifications().getLastNotificationResponse();
  if (ultima) {
    abrirDestino(ultima.notification.request.content.data as DadosPush, ultima.actionIdentifier);
    Notifications().clearLastNotificationResponse();
  }
  return () => assinatura.remove();
}
