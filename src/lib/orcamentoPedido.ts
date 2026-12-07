import type { PedidoVenda } from '../types/api';

// Orçamento no app do vendedor (docs/136, docs/140). No servidor é a marca `orcamento` num
// rascunho: tem validade, nunca vai ao ERP e vira pedido por "Transformar em pedido".

/** Campos do orçamento que o PedidoVendaResource manda (docs/136 §2.2). Ausentes na API anterior. */
export type PedidoComOrcamento = PedidoVenda & {
  orcamento?: boolean;
  orcamento_validade?: string | null;
  orcamento_vencido?: boolean | null;
};

export const VALIDADES_ORCAMENTO = [3, 7, 15, 30];

/** As opções da folha; a validade da empresa entra na lista quando não é uma delas. */
export function opcoesDeValidade(padrao: number): number[] {
  return [...new Set([...VALIDADES_ORCAMENTO, padrao])].sort((a, b) => a - b);
}

const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** Hoje + dias, em AAAA-MM-DD na data do aparelho. */
export function validadeEmDias(dias: number, hoje: Date = new Date()): string {
  const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + dias);
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
}

const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** "Vale até 14/12/2026 (segunda)". */
export function textoValidade(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number);
  const data = new Date(a, m - 1, d);
  return `Vale até ${doisDigitos(d)}/${doisDigitos(m)}/${a} (${SEMANA[data.getDay()]})`;
}

export function ehOrcamento(pedido: PedidoVenda | null | undefined): boolean {
  return !!(pedido as PedidoComOrcamento | null | undefined)?.orcamento;
}
