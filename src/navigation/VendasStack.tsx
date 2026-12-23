import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { fonteDoPeso } from '../theme/fonte';
import { BotaoNotificacoes } from '../components/BotaoNotificacoes';
import { AlertasPedidoScreen, type AlertasPedidoParams } from '../screens/AlertasPedidoScreen';
import { AssistenteScreen, type AssistenteParams } from '../screens/AssistenteScreen';
import { CarteiraScreen } from '../screens/CarteiraScreen';
import { ComissaoScreen } from '../screens/ComissaoScreen';
import { DesempenhoScreen } from '../screens/DesempenhoScreen';
import { DoTradeScreen } from '../screens/DoTradeScreen';
import { HomeVendedorScreen } from '../screens/HomeVendedorScreen';
import { MetasScreen } from '../screens/MetasScreen';
import { ExtratoFlexScreen } from '../screens/ExtratoFlexScreen';
import { CorrigirLocalizacaoScreen, type CorrigirLocalizacaoParams } from '../screens/mapa/CorrigirLocalizacaoScreen';
import { MapaClientesScreen } from '../screens/mapa/MapaClientesScreen';
import { ClienteScreen, type ClienteParams } from '../screens/ClienteScreen';
import { LimiteAumentoScreen, type LimiteAumentoParams } from '../screens/cliente/LimiteAumentoScreen';
import { NaoVendaScreen, type NaoVendaParams } from '../screens/NaoVendaScreen';
import { PedidoDetalheScreen } from '../screens/PedidoDetalheScreen';
import { PedidoVendaScreen } from '../screens/PedidoVendaScreen';
import { SugestaoPedidoScreen, type SugestaoPedidoParams } from '../screens/sugestaoPedido/SugestaoPedidoScreen';
import { PontoVendaCheckinScreen } from '../screens/PontoVendaCheckinScreen';
import { PontosVendedorScreen } from '../screens/PontosVendedorScreen';
import { PontuacaoVisitaScreen } from '../screens/PontuacaoVisitaScreen';
import { ProdutosConsultaScreen } from '../screens/ProdutosConsultaScreen';
import { ReagendarCompromissoScreen } from '../screens/ReagendarCompromissoScreen';
import { VisitaAndamentoScreen } from '../screens/VisitaAndamentoScreen';
import { VisitaDetalheScreen } from '../screens/VisitaDetalheScreen';
import type { PontosVendaStackParamList } from './PontosVendaStack';
import { AcompanhamentoPedidoScreen } from '../screens/posVenda/AcompanhamentoPedidoScreen';
import { DuplicarPedidoScreen } from '../screens/posVenda/DuplicarPedidoScreen';
import { OQueMudouScreen } from '../screens/posVenda/OQueMudouScreen';
import { OrcamentoScreen } from '../screens/posVenda/OrcamentoScreen';
import type { RotasPosVendaParamList } from './rotasPosVenda';
import { ClienteNovoAcompanharScreen } from '../screens/clienteNovo/ClienteNovoAcompanharScreen';
import { ClienteNovoCadastroScreen } from '../screens/clienteNovo/ClienteNovoCadastroScreen';
import { ClientesNovosScreen } from '../screens/clienteNovo/ClientesNovosScreen';
import type { RotasClienteNovoParamList } from './rotasClienteNovo';
import { CortesScreen } from '../screens/relatorios/CortesScreen';
import { CurvaAbcScreen } from '../screens/relatorios/CurvaAbcScreen';
import { NaoVendasScreen } from '../screens/relatorios/NaoVendasScreen';
import { VisitasPedidosScreen } from '../screens/relatorios/VisitasPedidosScreen';
import { PositivacaoScreen } from '../screens/relatorios/PositivacaoScreen';
import { RelatoriosScreen } from '../screens/relatorios/RelatoriosScreen';
import { VendaPeriodoScreen } from '../screens/relatorios/VendaPeriodoScreen';
import { useAuth } from '../lib/auth/AuthContext';
import { modoSupervisor } from '../lib/modoSupervisor';
import { AutorizacoesScreen } from '../screens/supervisor/AutorizacoesScreen';
import { CortesEquipeScreen } from '../screens/supervisor/CortesEquipeScreen';
import { EquipeScreen } from '../screens/supervisor/EquipeScreen';
import { InicioSupervisorScreen } from '../screens/supervisor/InicioSupervisorScreen';
import type { RotasSupervisorParamList } from './rotasSupervisor';
import { PrioridadesScreen, type PrioridadesParams } from '../screens/PrioridadesScreen';
import { AcaoDetalheScreen } from '../screens/acoes/AcaoDetalheScreen';
import { MinhasAcoesScreen } from '../screens/acoes/MinhasAcoesScreen';
import type { RotasAcoesParamList } from './rotasAcoes';

// Modo vendas (docs/120): a home do vendedor é o ponto de partida (sem barra de abas) e abre a
// carteira, os produtos e o desempenho. Check-in, visita e pedido são as mesmas telas do app de
// trade — por isso as mesmas rotas do PontosVendaStack.
export type VendasStackParamList = Omit<PontosVendaStackParamList, 'PontosVendaLista'> & RotasPosVendaParamList & RotasClienteNovoParamList & RotasSupervisorParamList & RotasAcoesParamList & {
  Inicio: undefined;
  Carteira: undefined;
  Produtos: undefined;
  Desempenho: undefined;
  Metas: undefined;
  // Extrato do saldo flex (docs/160).
  ExtratoFlex: undefined;
  // Relatórios do vendedor (docs/148).
  Relatorios: undefined;
  RelatorioVendas: undefined;
  RelatorioPositivacao: undefined;
  RelatorioCortes: undefined;
  // docs/194: curva ABC e visitas × pedidos (cada uma só com o próprio parâmetro).
  RelatorioCurvaAbc: undefined;
  RelatorioVisitas: undefined;
  RelatorioNaoVendas: undefined;
  // Comissão prevista (docs/163): aberta pelo cartão do Início.
  Comissao: undefined;
  Cliente: ClienteParams;
  LimiteAumento: LimiteAumentoParams;
  NaoVenda: NaoVendaParams;
  SugestaoPedido: SugestaoPedidoParams;
  AlertasPedido: AlertasPedidoParams;
  // docs/151: clientes no mapa e correção de localização.
  MapaClientes: undefined;
  CorrigirLocalizacao: CorrigirLocalizacaoParams;
  // docs/159: "Ver todas" do bloco "Do trade na sua carteira" do Início.
  DoTrade: undefined;
  // docs/162: pontos do vendedor (só com XP_VENDEDOR = LIGADO).
  MinhaPontuacao: undefined;
  // docs/171: assistente de IA do vendedor (cartão do Início e aba da ficha do cliente).
  Assistente: AssistenteParams | undefined;
  // docs/172: "Prioridades de hoje" (carteira priorizada) aberta pelo bloco do Início.
  Prioridades: PrioridadesParams;
};

const Stack = createNativeStackNavigator<VendasStackParamList>();

export function VendasStack() {
  const { usuario } = useAuth();
  return (
    // Modo supervisor (docs/149): quem aprova pedido abre no Início do supervisor.
    <Stack.Navigator initialRouteName={modoSupervisor(usuario) ? 'InicioSupervisor' : 'Inicio'} screenOptions={{ headerTitleStyle: fonteDoPeso('700') }}>
      <Stack.Screen name="Inicio" component={HomeVendedorScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Carteira" component={CarteiraScreen} options={{ title: 'Clientes', headerRight: () => <BotaoNotificacoes /> }} />
      <Stack.Screen name="Produtos" component={ProdutosConsultaScreen} options={{ title: 'Produtos' }} />
      <Stack.Screen name="Desempenho" component={DesempenhoScreen} options={{ title: 'Desempenho no mês' }} />
      <Stack.Screen name="Metas" component={MetasScreen} options={{ title: 'Metas' }} />
      <Stack.Screen name="ExtratoFlex" component={ExtratoFlexScreen} options={{ title: 'Saldo flex' }} />
      <Stack.Screen name="MinhaPontuacao" component={PontosVendedorScreen} options={{ title: 'Minha pontuação' }} />
      <Stack.Screen name="Relatorios" component={RelatoriosScreen} options={{ title: 'Relatórios' }} />
      <Stack.Screen name="RelatorioVendas" component={VendaPeriodoScreen} options={{ title: 'Venda por período' }} />
      <Stack.Screen name="RelatorioPositivacao" component={PositivacaoScreen} options={{ title: 'Positivação' }} />
      <Stack.Screen name="RelatorioCortes" component={CortesScreen} options={{ title: 'Cortes e faltas' }} />
      <Stack.Screen name="RelatorioCurvaAbc" component={CurvaAbcScreen} options={{ title: 'Venda por produto' }} />
      <Stack.Screen name="RelatorioVisitas" component={VisitasPedidosScreen} options={{ title: 'Visitas × pedidos' }} />
      <Stack.Screen name="RelatorioNaoVendas" component={NaoVendasScreen} options={{ title: 'Não vendas por motivo' }} />
      <Stack.Screen name="Comissao" component={ComissaoScreen} options={{ title: 'Comissão prevista' }} />
      <Stack.Screen name="Cliente" component={ClienteScreen} options={{ title: 'Cliente' }} />
      <Stack.Screen name="LimiteAumento" component={LimiteAumentoScreen} options={{ title: 'Pedir aumento de limite' }} />
      <Stack.Screen name="MapaClientes" component={MapaClientesScreen} options={{ title: 'Clientes no mapa' }} />
      <Stack.Screen name="CorrigirLocalizacao" component={CorrigirLocalizacaoScreen} options={{ title: 'Corrigir localização' }} />
      <Stack.Screen name="Assistente" component={AssistenteScreen} options={{ headerShown: false }} />
      {/* docs/172: Prioridades de hoje e Minhas ações (cabeçalho próprio, como no protótipo). */}
      <Stack.Screen name="Prioridades" component={PrioridadesScreen} options={{ headerShown: false }} />
      <Stack.Screen name="MinhasAcoes" component={MinhasAcoesScreen} options={{ headerShown: false }} />
      <Stack.Screen name="AcaoDetalhe" component={AcaoDetalheScreen} options={{ headerShown: false }} />
      <Stack.Screen name="DoTrade" component={DoTradeScreen} options={{ title: 'Do trade na sua carteira' }} />
      <Stack.Screen name="NaoVenda" component={NaoVendaScreen} options={{ title: 'Não vendeu' }} />
      <Stack.Screen name="PedidoVenda" component={PedidoVendaScreen} options={{ title: 'Pedido' }} />
      <Stack.Screen name="SugestaoPedido" component={SugestaoPedidoScreen} options={{ title: 'Sugestão de pedido' }} />
      <Stack.Screen name="AlertasPedido" component={AlertasPedidoScreen} options={{ headerShown: false }} />
      <Stack.Screen name="PontoVendaCheckin" component={PontoVendaCheckinScreen} options={{ title: 'Check-in' }} />
      <Stack.Screen name="ReagendarCompromisso" component={ReagendarCompromissoScreen} options={{ title: 'Reagendar' }} />
      <Stack.Screen name="VisitaAndamento" component={VisitaAndamentoScreen} options={{ headerShown: false }} />
      <Stack.Screen name="VisitaDetalhe" component={VisitaDetalheScreen} options={{ title: 'Detalhe da visita' }} />
      <Stack.Screen name="PedidoDetalhe" component={PedidoDetalheScreen} options={{ title: 'Pedido' }} />
      <Stack.Screen name="PontuacaoVisita" component={PontuacaoVisitaScreen} options={{ title: 'Pontuação da visita' }} />
      {/* Depois do envio (docs/137): as mesmas telas do PedidosStack, para o Início e a ficha do cliente. */}
      <Stack.Screen name="AcompanhamentoPedido" component={AcompanhamentoPedidoScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Orcamento" component={OrcamentoScreen} options={{ headerShown: false }} />
      <Stack.Screen name="DuplicarPedido" component={DuplicarPedidoScreen} options={{ headerShown: false }} />
      <Stack.Screen name="OQueMudou" component={OQueMudouScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ClientesNovos" component={ClientesNovosScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ClienteNovoCadastro" component={ClienteNovoCadastroScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ClienteNovoAcompanhar" component={ClienteNovoAcompanharScreen} options={{ headerShown: false }} />
      <Stack.Screen name="InicioSupervisor" component={InicioSupervisorScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Autorizacoes" component={AutorizacoesScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Equipe" component={EquipeScreen} options={{ headerShown: false }} />
      <Stack.Screen name="CortesEquipe" component={CortesEquipeScreen} options={{ headerShown: false }} />
    </Stack.Navigator>
  );
}
