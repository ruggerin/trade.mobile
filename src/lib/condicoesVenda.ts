import type { Cobranca, EmbalagemProduto, PlanoPagamento, ProdutoCatalogo } from '../types/api';
import { precoMinimo } from './pedidoVenda';

// Camada comercial do pedido de venda no app (docs/120). Só avisa enquanto o vendedor digita —
// quem decide no envio é o servidor (App\Support\RegrasComerciaisPedido).
//
// A quantidade digitada é na embalagem escolhida ("2" de uma caixa com 12); a API recebe sempre
// em unidade (2 × 12 = 24).

export function embalagemInicial(embalagens: EmbalagemProduto[] | undefined): EmbalagemProduto | null {
  if (!embalagens?.length) return null;
  return embalagens.find((e) => e.padrao) ?? embalagens[0];
}

/**
 * Busca pelo EAN de uma embalagem (vendedor bipou a caixa, docs/120 fase B): essa embalagem vira a
 * padrão do produto na lista, para o "+" e o detalhe já abrirem nela. Sem bater, devolve o mesmo.
 */
export function comEmbalagemBipada(produto: ProdutoCatalogo, busca: string): ProdutoCatalogo {
  const codigo = busca.trim();
  if (!codigo || !produto.embalagens?.some((e) => e.codigo_barras === codigo)) return produto;
  return { ...produto, embalagens: produto.embalagens.map((e) => ({ ...e, padrao: e.codigo_barras === codigo })) };
}

export function emUnidades(quantidadeDigitada: number, fator: number): number {
  return Math.round(quantidadeDigitada * fator * 1000) / 1000;
}



/** Cobranças que aceitam o plano escolhido (sem plano escolhido = todas). */
export function cobrancasDoPlano(cobrancas: Cobranca[], planoId: string | null): Cobranca[] {
  if (!planoId) return cobrancas;
  return cobrancas.filter((c) => c.planos.length === 0 || c.planos.includes(planoId));
}


// ——— Preço e produto por filial (docs/120 §4.6 e §4.7) ———

export interface PrecoResolvido {
  precoTabela: number | null;
  descontoMaximoPct: number | null;
  // Piso do ERP (abaixo dele pede autorização), além do desconto máximo.
  precoMinimo: number | null;
  // De onde veio: tabela da região do cliente, tabela geral ou o preço do cadastro do produto.
  origem: 'REGIAO' | 'GERAL' | 'PRODUTO';
}

/**
 * Mesma regra do servidor (App\Support\ResolucaoPreco): linha da região do cliente, senão a geral
 * (região nula), senão o preco_tabela do produto. A coluna é a do plano; coluna vazia cai na 1.
 */
export function resolverPreco(produto: Pick<ProdutoCatalogo, 'preco_tabela' | 'desconto_maximo_pct' | 'precos'>, regiaoId: string | null, coluna: number | null | undefined): PrecoResolvido {
  const n = Math.min(7, Math.max(1, coluna || 1));
  const naColuna = (l: { colunas: (number | null)[] }) => l.colunas[n - 1] ?? l.colunas[0] ?? null;
  const linhas = produto.precos ?? [];
  const regiao = regiaoId ? linhas.find((l) => l.regiao_id === regiaoId) : undefined;
  const geral = linhas.find((l) => l.regiao_id === null);
  const linha = [regiao, geral].find((l) => l && naColuna(l) !== null);
  if (linha) {
    return {
      precoTabela: naColuna(linha),
      descontoMaximoPct: linha.desconto_maximo_pct,
      precoMinimo: linha.preco_minimo,
      origem: linha.regiao_id === null ? 'GERAL' : 'REGIAO',
    };
  }
  return { precoTabela: produto.preco_tabela ?? null, descontoMaximoPct: produto.desconto_maximo_pct ?? null, precoMinimo: null, origem: 'PRODUTO' };
}

/** Maior entre o piso do ERP e tabela × (1 − desconto máximo) — igual ao servidor. */
export function pisoDoPreco(p: PrecoResolvido): number {
  if (p.precoTabela === null) return 0;
  return Math.max(p.precoMinimo ?? 0, precoMinimo(p.precoTabela, p.descontoMaximoPct));
}

export interface ProdutoNaFilialResolvido {
  estoque: number | null;
  estoqueEm: string | null;
  multiplo: number | null;
  aceitaFracao: boolean | null;
  bloqueado: boolean;
}

/** A linha da filial do pedido; sem ela, a sem filial. Múltiplo e fração caem nos do produto. */
export function produtoNaFilial(produto: Pick<ProdutoCatalogo, 'multiplo_venda' | 'aceita_fracao' | 'estoque_disponivel' | 'por_filial'>, filialId: string | null): ProdutoNaFilialResolvido {
  const linhas = produto.por_filial ?? [];
  const linha = (filialId ? linhas.find((l) => l.filial_id === filialId) : undefined) ?? linhas.find((l) => l.filial_id === null);
  return {
    estoque: linha ? linha.estoque_disponivel : (produto.estoque_disponivel ?? null),
    estoqueEm: linha?.estoque_atualizado_em ?? null,
    multiplo: linha?.multiplo_venda ?? produto.multiplo_venda ?? null,
    aceitaFracao: linha?.aceita_fracao ?? produto.aceita_fracao ?? null,
    bloqueado: linha?.venda_bloqueada ?? false,
  };
}

/** Planos que o cliente pode usar nesta filial: os permitidos ao cliente (vazio = todos) e os da filial (vazio = todas). */
export function planosDisponiveis(planos: PlanoPagamento[], filialId: string | null, permitidos: string[] | undefined): PlanoPagamento[] {
  return planos.filter(
    (p) => (!permitidos?.length || permitidos.includes(p.id)) && (!filialId || !p.filiais?.length || p.filiais.includes(filialId)),
  );
}
