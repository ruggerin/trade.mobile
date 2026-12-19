import { PontuacaoVisitaScreen, type PontuacaoVisitaParams } from '../screens/PontuacaoVisitaScreen';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { CorrigirLocalizacaoScreen, type CorrigirLocalizacaoParams, type RetornoCorrecao } from '../screens/mapa/CorrigirLocalizacaoScreen';
import { fonteDoPeso } from '../theme/fonte';
import { PontoVendaCheckinScreen } from '../screens/PontoVendaCheckinScreen';
import { PontosVendaListScreen } from '../screens/PontosVendaListScreen';
import { ReagendarCompromissoScreen } from '../screens/ReagendarCompromissoScreen';
import { VisitaAndamentoScreen } from '../screens/VisitaAndamentoScreen';
import { PedidoVendaScreen, type PedidoVendaParams } from '../screens/PedidoVendaScreen';
import { PedidoDetalheScreen, type PedidoDetalheParams } from '../screens/PedidoDetalheScreen';
import { VisitaDetalheScreen, type VisitaDetalheParams } from '../screens/VisitaDetalheScreen';
import type { OrdemServico, PontoVenda } from '../types/api';
import type { PedidoInicialRota } from '../lib/navegacaoVendedor';

// docs/05-APP-MOBILE-UX.md §2 — "Visita em Andamento" é uma pilha aberta a partir de Pontos
// de Venda, por isso essa aba vira sua própria stack em vez de uma tela solta na tab bar.
export type PontosVendaStackParamList = {
  PontosVendaLista: undefined;
  // ordemServico presente quando o check-in nasce de uma OS direcionada (badge nesta tela ou
  // vindo da aba Agenda, ver AgendaStack) — ausente pra check-in espontâneo, que continua o
  // fluxo comum. Ver docs/07-ORDEM-DE-SERVICO.md.
  // ordemServicoEscolhida: veio do card da Agenda — o check-in usa exatamente essa OS (docs/07).
  // `foraDaVez`: o perfil segue a sequência do dia e este compromisso não é o da vez (docs/74) — a
  // mensagem de quem vem antes; a tela abre pra consulta, sem iniciar.
  // `correcao`: volta da correção da localização (docs/185) — ver CorrigirLocalizacaoScreen.
  PontoVendaCheckin: { pontoVenda: PontoVenda; ordemServico?: OrdemServico; ordemServicoEscolhida?: boolean; foraDaVez?: string; pedidoInicial?: PedidoInicialRota; correcao?: RetornoCorrecao };
  // Check-in recusado pela distância: "A loja é aqui? Corrigir localização" (docs/185).
  CorrigirLocalizacao: CorrigirLocalizacaoParams;
  // Aberto a partir das ações do compromisso dentro da tela da loja (AcoesCompromisso).
  ReagendarCompromisso: { ordemServico: OrdemServico };
  // Só o id local (fila_visitas) — a visita nasce e vive na fila de envio até o checkout ser
  // confirmado pelo servidor, nunca chega aqui como um objeto Visita "de servidor" (ver
  // lib/visitaLocal.ts e docs/04-APP-MOBILE.md "Fila offline de envio").
  // `abrirFinalizar`: veio do push "visita ainda aberta" (docs/92) — já abre o "Finalizar visita".
  // pedidoInicial: itens que o pedido novo da visita já traz (assistente, repetir pedido; docs/171).
  VisitaAndamento: { visitaLocalId: string; abrirFinalizar?: boolean; pedidoInicial?: PedidoInicialRota };
  // Mesma tela de VisitaDetalheScreen, registrada aqui também (e em AgendaStack) além de
  // HistoricoStack — "Últimas visitas" (HistoricoLojaPanel) abre isso a partir do check-in/da
  // visita em andamento, e sem a tela existir NESTA stack o "voltar" pulava pro índice do
  // Histórico em vez de voltar pra loja/visita que o promotor estava vendo.
  VisitaDetalhe: VisitaDetalheParams;
  // Detalhe do pedido do ERP (docs/54) — aberto pelo cartão da loja ou pelo sino.
  PedidoDetalhe: PedidoDetalheParams;
  // Régua de XP (docs/88 §12): Minha pontuação, pontuação da visita e ranking da equipe.
  PontuacaoVisita: PontuacaoVisitaParams;
  // Pedido de Venda a partir da visita ("Emitir pedido") — mesma tela da aba Pedidos, ver
  // PedidosStack.tsx e docs/38-PEDIDO-VENDEDOR.md §8.
  PedidoVenda: PedidoVendaParams | undefined;
};

const Stack = createNativeStackNavigator<PontosVendaStackParamList>();

export function PontosVendaStack() {
  return (
    <Stack.Navigator screenOptions={{ headerTitleStyle: fonteDoPeso('700') }}>
      {/* Header nativo escondido: a própria tela já tem cabeçalho (título + sino), ver
          PontosVendaListScreen.tsx — deixar os dois juntos duplicava o sino de notificações. */}
      <Stack.Screen name="PontosVendaLista" component={PontosVendaListScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="PontoVendaCheckin"
        component={PontoVendaCheckinScreen}
        options={{ title: 'Check-in' }}
      />
      <Stack.Screen name="CorrigirLocalizacao" component={CorrigirLocalizacaoScreen} options={{ title: 'Corrigir localização' }} />
      <Stack.Screen name="ReagendarCompromisso" component={ReagendarCompromissoScreen} options={{ title: 'Reagendar' }} />
      {/* Header nativo escondido: mesmo motivo do AgendaStack.tsx — ver comentário lá. */}
      <Stack.Screen name="VisitaAndamento" component={VisitaAndamentoScreen} options={{ headerShown: false }} />
      <Stack.Screen name="VisitaDetalhe" component={VisitaDetalheScreen} options={{ title: 'Detalhe da visita' }} />
      <Stack.Screen name="PedidoDetalhe" component={PedidoDetalheScreen} options={{ title: 'Pedido' }} />
      <Stack.Screen name="PontuacaoVisita" component={PontuacaoVisitaScreen} options={{ title: 'Pontuação da visita' }} />
      <Stack.Screen name="PedidoVenda" component={PedidoVendaScreen} options={{ title: 'Pedido' }} />
    </Stack.Navigator>
  );
}
