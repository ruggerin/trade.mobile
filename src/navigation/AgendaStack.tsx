import { PontuacaoVisitaScreen, type PontuacaoVisitaParams } from '../screens/PontuacaoVisitaScreen';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { CorrigirLocalizacaoScreen, type CorrigirLocalizacaoParams, type RetornoCorrecao } from '../screens/mapa/CorrigirLocalizacaoScreen';
import { fonteDoPeso } from '../theme/fonte';
import { AgendaScreen } from '../screens/AgendaScreen';
import { NovoCompromissoScreen } from '../screens/NovoCompromissoScreen';
import { PontoVendaCheckinScreen } from '../screens/PontoVendaCheckinScreen';
import { ReagendarCompromissoScreen } from '../screens/ReagendarCompromissoScreen';
import { VisitaAndamentoScreen } from '../screens/VisitaAndamentoScreen';
import { PedidoVendaScreen, type PedidoVendaParams } from '../screens/PedidoVendaScreen';
import { PedidoDetalheScreen, type PedidoDetalheParams } from '../screens/PedidoDetalheScreen';
import { VisitaDetalheScreen, type VisitaDetalheParams } from '../screens/VisitaDetalheScreen';
import type { OrdemServico, PontoVenda } from '../types/api';
import type { PedidoInicialRota } from '../lib/navegacaoVendedor';
import { AcaoDetalheScreen } from '../screens/acoes/AcaoDetalheScreen';
import { MinhasAcoesScreen } from '../screens/acoes/MinhasAcoesScreen';

// Reaproveita os mesmos componentes de tela de PontosVendaStack (PontoVendaCheckin,
// VisitaAndamento) numa stack própria — mais simples que navegação cross-tab tipada, e as duas
// telas já são componentes sem estado global, então não há problema em existirem duas
// instâncias independentes (uma por tab). Ver docs/13-AGENDA-MOBILE-E-AUTONOMIA.md.
export type AgendaStackParamList = {
  AgendaLista: undefined;
  NovoCompromisso: undefined;
  ReagendarCompromisso: { ordemServico: OrdemServico };
  // ordemServicoEscolhida: veio do card da Agenda — o check-in usa exatamente essa OS (docs/07).
  // `foraDaVez`: o perfil segue a sequência do dia e este compromisso não é o da vez (docs/74) — a
  // mensagem de quem vem antes; a tela abre pra consulta, sem iniciar.
  // `correcao`: volta da correção da localização (docs/185) — ver CorrigirLocalizacaoScreen.
  PontoVendaCheckin: { pontoVenda: PontoVenda; ordemServico?: OrdemServico; ordemServicoEscolhida?: boolean; foraDaVez?: string; pedidoInicial?: PedidoInicialRota; correcao?: RetornoCorrecao };
  // Check-in recusado pela distância: "A loja é aqui? Corrigir localização" (docs/185).
  CorrigirLocalizacao: CorrigirLocalizacaoParams;
  // Ver comentário equivalente em PontosVendaStack.tsx.
  // `abrirFinalizar`: veio do push "visita ainda aberta" (docs/92) — já abre o "Finalizar visita".
  // pedidoInicial: itens que o pedido novo da visita já traz (assistente, repetir pedido; docs/171).
  VisitaAndamento: { visitaLocalId: string; abrirFinalizar?: boolean; pedidoInicial?: PedidoInicialRota };
  // Ver comentário equivalente em PontosVendaStack.tsx.
  VisitaDetalhe: VisitaDetalheParams;
  // Detalhe do pedido do ERP (docs/54) — aberto pelo cartão da loja ou pelo sino.
  PedidoDetalhe: PedidoDetalheParams;
  // Régua de XP (docs/88 §12): Minha pontuação, pontuação da visita e ranking da equipe.
  PontuacaoVisita: PontuacaoVisitaParams;
  // Pedido de Venda a partir da visita ("Emitir pedido") — mesma tela da aba Pedidos, ver
  // PedidosStack.tsx e docs/38-PEDIDO-VENDEDOR.md §8.
  PedidoVenda: PedidoVendaParams | undefined;
  // docs/172: "Minhas ações" do promotor (etapas de plano de ação com ele), abertas pela Agenda.
  MinhasAcoes: undefined;
  AcaoDetalhe: { etapaId: string };
};

const Stack = createNativeStackNavigator<AgendaStackParamList>();

export function AgendaStack() {
  return (
    <Stack.Navigator screenOptions={{ headerTitleStyle: fonteDoPeso('700') }}>
      {/* Header nativo escondido: a própria tela já tem cabeçalho (saudação + sino), ver
          AgendaScreen.tsx — deixar os dois juntos duplicava o sino de notificações. */}
      <Stack.Screen name="AgendaLista" component={AgendaScreen} options={{ headerShown: false }} />
      <Stack.Screen name="NovoCompromisso" component={NovoCompromissoScreen} options={{ title: 'Novo compromisso' }} />
      <Stack.Screen
        name="ReagendarCompromisso"
        component={ReagendarCompromissoScreen}
        options={{ title: 'Reagendar' }}
      />
      <Stack.Screen name="PontoVendaCheckin" component={PontoVendaCheckinScreen} options={{ title: 'Check-in' }} />
      <Stack.Screen name="CorrigirLocalizacao" component={CorrigirLocalizacaoScreen} options={{ title: 'Corrigir localização' }} />
      {/* Header nativo escondido: o protótipo (Visita Andamento.dc.html) usa uma única linha
          própria com "‹ Voltar" + cronômetro lado a lado — um header nativo em cima dela virava
          duas barras empilhadas, tela bem menos "full screen" do que o protótipo. */}
      <Stack.Screen name="VisitaAndamento" component={VisitaAndamentoScreen} options={{ headerShown: false }} />
      <Stack.Screen name="VisitaDetalhe" component={VisitaDetalheScreen} options={{ title: 'Detalhe da visita' }} />
      <Stack.Screen name="PedidoDetalhe" component={PedidoDetalheScreen} options={{ title: 'Pedido' }} />
      <Stack.Screen name="PontuacaoVisita" component={PontuacaoVisitaScreen} options={{ title: 'Pontuação da visita' }} />
      <Stack.Screen name="PedidoVenda" component={PedidoVendaScreen} options={{ title: 'Pedido' }} />
      <Stack.Screen name="MinhasAcoes" component={MinhasAcoesScreen} options={{ headerShown: false }} />
      <Stack.Screen name="AcaoDetalhe" component={AcaoDetalheScreen} options={{ headerShown: false }} />
    </Stack.Navigator>
  );
}
