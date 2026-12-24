import type { FiltroCortes } from '../lib/modoSupervisor';
import type { AssistenteParams } from '../screens/AssistenteScreen';
import type { ClienteParams } from '../screens/ClienteScreen';
import type { RotasPosVendaParamList } from './rotasPosVenda';

// Modo supervisor (docs/149): rotas registradas no VendasStack. O Início do supervisor é a rota
// inicial do VendasStack para quem tem pedidos_venda.aprovar (lib/modoSupervisor.ts). "Ver pedido"
// abre o AcompanhamentoPedido (rotasPosVenda) e "Minha carteira" o Início do vendedor.
export type RotasSupervisorParamList = {
  InicioSupervisor: undefined;
  // docs/192: o push "Pedido esperando sua autorização" abre com o pedido do aviso em cima.
  Autorizacoes: { pedidoId?: string } | undefined;
  Equipe: undefined;
  CortesEquipe: { filtro?: FiltroCortes } | undefined;
};

/** O que as telas do supervisor usam para navegar. */
export type NavegacaoSupervisor = RotasSupervisorParamList & Pick<RotasPosVendaParamList, 'AcompanhamentoPedido'> & {
  Inicio: undefined;
  // Atalhos para quem também vende (os números são de quem consulta): Relatórios (docs/148) e Mapa (docs/151).
  Relatorios: undefined;
  MapaClientes: undefined;
  // Assistente da equipe (docs/198 §2): a mesma tela do vendedor com escopo "equipe".
  Assistente: AssistenteParams | undefined;
  // Leitura comercial do cliente da equipe (docs/203): a ficha do cliente, a partir das Autorizações.
  Cliente: ClienteParams;
};
