import { consultaComCache } from '../db/consultasCache';
import type { MovimentoFlexApi, PoliticaFlex } from '../saldoFlex';
import { apiClient } from './client';

// Saldo flex do vendedor (docs/153 §2.6, docs/160). GET /saldo-flex devolve a política, o saldo no
// servidor e os últimos movimentos; a última resposta fica no aparelho para o pedido e o extrato
// funcionarem sem internet (o saldo mostrado desconta a fila do aparelho, lib/saldoFlex.ts).

export interface MeuSaldoFlex extends PoliticaFlex {
  saldo: number;
  disponivel: number;
  movimentos: MovimentoFlexApi[];
}

export const CHAVE_SALDO_FLEX = 'saldo-flex';

export function buscarMeuSaldoFlex(): Promise<MeuSaldoFlex> {
  return consultaComCache(CHAVE_SALDO_FLEX, async () => {
    const { data } = await apiClient.get<MeuSaldoFlex>('/saldo-flex', { params: { limite: 100 } });
    return data;
  });
}
