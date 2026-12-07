import type { ClienteParams } from '../screens/ClienteScreen';
import type { PedidoVendaParams } from '../screens/PedidoVendaScreen';
import type { PontoVenda } from '../types/api';

// Cadastro de cliente novo do app do vendedor (docs/147, Praxis #468), registrado no VendasStack:
// a lista "Clientes novos" (atalho do Início), os 4 passos (também para corrigir o que o escritório
// pediu) e o acompanhamento de um cadastro (do servidor, por `id`, ou ainda no aparelho, por `localId`).
export type RotasClienteNovoParamList = {
  ClientesNovos: undefined;
  ClienteNovoCadastro: { corrigirId?: string } | undefined;
  ClienteNovoAcompanhar: { id: string };
};

/** O que as telas do cliente novo usam para navegar. */
export type NavegacaoClienteNovo = RotasClienteNovoParamList & {
  Inicio: undefined;
  Cliente: ClienteParams;
  PedidoVenda: PedidoVendaParams | undefined;
  PontoVendaCheckin: { pontoVenda: PontoVenda };
  Orcamento: { pedidoId: string };
};
