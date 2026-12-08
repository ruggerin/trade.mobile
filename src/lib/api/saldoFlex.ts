import { consultaComCache } from '../db/consultasCache';
import type { MovimentoFlexApi, PoliticaFlex } from '../saldoFlex';
import { apiClient } from './client';
import { buscarPoliticaSaldoFlex } from './parametros';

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

/**
 * Na abertura do app (vendedor), com o saldo flex ligado: busca o saldo para ele ficar no aparelho e
 * o primeiro pedido sem internet já partir do saldo certo (sem ele o flex fica "a conferir no envio").
 * Nunca lança.
 */
export async function guardarSaldoFlexNoAparelho(): Promise<void> {
  try {
    if ((await buscarPoliticaSaldoFlex()).habilitado) await buscarMeuSaldoFlex();
  } catch {
    // Sem rede: fica o que já havia.
  }
}
