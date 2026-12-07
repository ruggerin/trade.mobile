import type { MudancaPedido } from './api/posVendaPedido';

// "O que mudou" (docs/137 §4): as `mudancas` que o duplicar e o transformar devolvem (docs/136 §1.3),
// agrupadas como no protótipo — saíram, preço subiu, preço caiu, outros ajustes — e quantos itens
// ficaram iguais.

export interface ResumoMudancas {
  sairam: MudancaPedido[];
  subiu: MudancaPedido[];
  caiu: MudancaPedido[];
  ajustes: MudancaPedido[];
  /** Itens do pedido novo sem nenhuma mudança. */
  semMudanca: number;
}

const MOTIVO_SAIDA: Record<string, string> = {
  removido_fora_catalogo: 'Saiu do catálogo de venda',
  removido_sem_preco: 'Sem preço na tabela de hoje',
  removido_bloqueado: 'Venda bloqueada nesta filial',
};

export function motivoDaSaida(m: MudancaPedido): string {
  return MOTIVO_SAIDA[m.tipo] ?? m.mensagem;
}

export function resumirMudancas(mudancas: MudancaPedido[], itensNoPedidoNovo: number): ResumoMudancas {
  const sairam = mudancas.filter((m) => m.tipo.startsWith('removido_'));
  const subiu = mudancas.filter((m) => m.tipo === 'preco_subiu');
  const caiu = mudancas.filter((m) => m.tipo === 'preco_caiu');
  const ajustes = mudancas.filter((m) => !m.tipo.startsWith('removido_') && m.tipo !== 'preco_subiu' && m.tipo !== 'preco_caiu');
  // Um item pode ter mais de uma mudança (preço e múltiplo): conta o produto uma vez só.
  const mudados = new Set([...subiu, ...caiu, ...ajustes].map((m) => m.produto?.id ?? m.mensagem));
  return { sairam, subiu, caiu, ajustes, semMudanca: Math.max(0, itensNoPedidoNovo - mudados.size) };
}

/** +1,7% / −7,6% entre dois preços. */
export function variacao(de: number, para: number): string {
  if (!de) return '';
  const pct = ((para - de) / de) * 100;
  const texto = Math.abs(pct).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${pct >= 0 ? '+' : '−'}${texto}%`;
}
