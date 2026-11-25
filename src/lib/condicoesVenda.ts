import type { Cobranca, EmbalagemProduto, PlanoPagamento } from '../types/api';

// Camada comercial do pedido de venda no app (docs/120). Só avisa enquanto o vendedor digita —
// quem decide no envio é o servidor (App\Support\RegrasComerciaisPedido).
//
// A quantidade digitada é na embalagem escolhida ("2" de uma caixa com 12); a API recebe sempre
// em unidade (2 × 12 = 24).

export interface DadosVendaItem {
  // Embalagem escolhida (código de barras) e o fator dela; sem embalagem = unidade.
  embalagem: string | null;
  fator: number;
  multiplo: number | null;
  aceitaFracao: boolean | null;
  estoque: number | null;
}

export function embalagemInicial(embalagens: EmbalagemProduto[] | undefined): EmbalagemProduto | null {
  if (!embalagens?.length) return null;
  return embalagens.find((e) => e.padrao) ?? embalagens[0];
}

export function emUnidades(quantidadeDigitada: number, fator: number): number {
  return Math.round(quantidadeDigitada * fator * 1000) / 1000;
}

const inteiro = (v: number) => Math.abs(v - Math.round(v)) < 0.0005;
const numero = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/** O aviso mais importante do item (ou null): fração, múltiplo, embalagem, estoque. */
export function avisoDoItem(unidades: number, dados: DadosVendaItem): string | null {
  if (!(unidades > 0)) return null;
  if (dados.aceitaFracao === false && !inteiro(unidades)) return 'Vendido só em quantidade inteira.';
  if (dados.multiplo && !inteiro(unidades / dados.multiplo)) {
    return `Vendido de ${numero(dados.multiplo)} em ${numero(dados.multiplo)} unidades.`;
  }
  if (dados.fator > 1 && !inteiro(unidades / dados.fator)) return `A embalagem vai de ${numero(dados.fator)} em ${numero(dados.fator)}.`;
  if (dados.estoque !== null && unidades > dados.estoque) return `Acima do estoque: disponível ${numero(Math.max(0, dados.estoque))} un.`;
  return null;
}

/** Cobranças que aceitam o plano escolhido (sem plano escolhido = todas). */
export function cobrancasDoPlano(cobrancas: Cobranca[], planoId: string | null): Cobranca[] {
  if (!planoId) return cobrancas;
  return cobrancas.filter((c) => c.planos.length === 0 || c.planos.includes(planoId));
}

/** Aviso do cabeçalho: valor mínimo do plano/cobrança e crédito do cliente. */
export function avisoDoPagamento(
  total: number,
  plano: PlanoPagamento | null,
  cobranca: Cobranca | null,
  creditoDisponivel: number | null | undefined,
): string | null {
  const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  for (const c of [plano, cobranca]) {
    if (c?.valor_minimo && total > 0 && total < c.valor_minimo) return `"${c.descricao}" pede pedido mínimo de ${moeda(c.valor_minimo)}.`;
  }
  if (creditoDisponivel !== null && creditoDisponivel !== undefined && total > creditoDisponivel) {
    return `Passa do crédito disponível do cliente (${moeda(creditoDisponivel)}).`;
  }
  return null;
}
