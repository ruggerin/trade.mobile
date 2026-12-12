import type { PontoVenda } from '../types/api';

// "Minhas ações" (docs/172 §3): registradas no VendasStack (Início do vendedor) e no AgendaStack
// (Início do promotor), com os mesmos nomes. O detalhe abre o check-in da loja, que as duas pilhas têm.
export type RotasAcoesParamList = {
  MinhasAcoes: undefined;
  AcaoDetalhe: { etapaId: string };
  PontoVendaCheckin: { pontoVenda: PontoVenda };
};
