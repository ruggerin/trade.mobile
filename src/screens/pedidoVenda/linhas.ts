import { embalagemInicial, emUnidades, pisoDoPreco, produtoNaFilial, resolverPreco } from '../../lib/condicoesVenda';
import { arredondarAoPasso, passoDaEmbalagem, type LinhaParaConferir } from '../../lib/conferenciaPedido';
import { numeroParaMoeda } from '../../lib/mascaraMoeda';
import { numeroDigitado, paraCampo, precoMinimo } from '../../lib/pedidoVenda';
import type { EmbalagemProduto, PedidoVenda, ProdutoCatalogo, RegrasComerciais } from '../../types/api';
import type { UltimaCompra } from '../../lib/api/pedidosVenda';

// Linha do pedido na tela (docs/121). Quantidade e preço ficam como o vendedor digitou (texto);
// a API recebe a quantidade em unidade e o preço por unidade.

export interface LinhaItem {
  produtoId: string;
  descricao: string;
  codigo: string | null;
  marca: string | null;
  precoTabela: number;
  descontoMaximoPct: number | null;
  // Abaixo dele pede autorização: max(mínimo do ERP, tabela × (1 − desconto)) — docs/120 §4.6.
  piso: number;
  precoMinimoErp: number | null;
  origemPreco: 'REGIAO' | 'GERAL' | 'PRODUTO' | null;
  // Do catálogo (item adicionado agora): refaz preço e estoque quando muda plano ou filial.
  produto?: ProdutoCatalogo;
  // Na embalagem escolhida ("2" caixas); a API recebe em unidade.
  quantidade: string;
  preco: string;
  embalagens: EmbalagemProduto[];
  embalagem: string | null;
  fator: number;
  multiplo: number | null;
  aceitaFracao: boolean | null;
  estoque: number | null;
  estoqueEm: string | null;
  bloqueado: boolean;
}

// Condições do pedido que mudam preço e estoque do item: região do cliente, coluna do plano e
// filial que fatura.
export interface CondicoesDoItem {
  regiaoId: string | null;
  coluna: number | null;
  filialId: string | null;
  regras: RegrasComerciais | undefined;
}

const SEM_DADOS_DE_VENDA = {
  embalagens: [] as EmbalagemProduto[],
  embalagem: null,
  fator: 1,
  multiplo: null,
  aceitaFracao: null,
  estoque: null,
  estoqueEm: null,
  bloqueado: false,
  precoMinimoErp: null,
  origemPreco: null,
};

export function unidadesDaLinha(l: Pick<LinhaItem, 'quantidade' | 'fator'>): number {
  return emUnidades(numeroDigitado(l.quantidade), l.fator);
}

export function dadosDoCatalogo(produto: ProdutoCatalogo, c: CondicoesDoItem) {
  const preco = resolverPreco(produto, c.regiaoId, c.coluna);
  return { preco, naFilial: produtoNaFilial(produto, c.filialId), piso: pisoDoPreco(preco) };
}

export function passoDaLinha(l: Pick<LinhaItem, 'multiplo' | 'aceitaFracao' | 'fator'>, regras: RegrasComerciais | undefined): number {
  return passoDaEmbalagem(l, regras);
}

/** Produto do catálogo vira linha nova (ou null quando não pode ser vendido). */
export function novaLinha(produto: ProdutoCatalogo, c: CondicoesDoItem): LinhaItem | null {
  const { preco, naFilial, piso } = dadosDoCatalogo(produto, c);
  if (preco.precoTabela === null || naFilial.bloqueado) return null;
  const embalagem = embalagemInicial(produto.embalagens);
  const base = {
    multiplo: naFilial.multiplo,
    aceitaFracao: naFilial.aceitaFracao,
    fator: embalagem && embalagem.fator > 0 ? embalagem.fator : 1,
  };
  return {
    produtoId: produto.id,
    descricao: produto.descricao,
    codigo: produto.codigo_externo ?? produto.codigo_barras ?? null,
    marca: produto.marca?.descricao ?? null,
    precoTabela: preco.precoTabela,
    descontoMaximoPct: preco.descontoMaximoPct,
    piso,
    precoMinimoErp: preco.precoMinimo,
    origemPreco: preco.origem,
    produto,
    quantidade: paraCampo(passoDaLinha(base, c.regras)),
    preco: numeroParaMoeda(preco.precoTabela),
    embalagens: produto.embalagens ?? [],
    embalagem: embalagem?.codigo_barras ?? null,
    ...base,
    estoque: naFilial.estoque,
    estoqueEm: naFilial.estoqueEm,
    bloqueado: false,
  };
}

/** Plano ou filial mudou: refaz tabela, piso e estoque; o preço digitado só acompanha se era o de tabela. */
export function comCondicoes(l: LinhaItem, c: CondicoesDoItem): LinhaItem {
  if (!l.produto) return l;
  const { preco, naFilial, piso } = dadosDoCatalogo(l.produto, c);
  if (preco.precoTabela === null) return l;
  const eraTabela = numeroDigitado(l.preco) === l.precoTabela;
  return {
    ...l,
    precoTabela: preco.precoTabela,
    descontoMaximoPct: preco.descontoMaximoPct,
    piso,
    precoMinimoErp: preco.precoMinimo,
    origemPreco: preco.origem,
    preco: eraTabela ? numeroParaMoeda(preco.precoTabela) : l.preco,
    multiplo: naFilial.multiplo,
    aceitaFracao: naFilial.aceitaFracao,
    estoque: naFilial.estoque,
    estoqueEm: naFilial.estoqueEm,
    bloqueado: naFilial.bloqueado,
  };
}

/** Soma (ou tira) um passo; devolve a quantidade nova em texto. */
export function somarPasso(l: LinhaItem, sinal: 1 | -1, regras: RegrasComerciais | undefined): number {
  const passo = passoDaLinha(l, regras);
  return Math.max(0, Math.round((numeroDigitado(l.quantidade) + sinal * passo) * 1000) / 1000);
}

/** Troca a embalagem mantendo as unidades (arredondando ao passo da embalagem nova). */
export function comEmbalagem(l: LinhaItem, e: EmbalagemProduto, regras: RegrasComerciais | undefined): LinhaItem {
  const fator = e.fator > 0 ? e.fator : 1;
  const nova = { ...l, embalagem: e.codigo_barras, fator };
  const qtd = arredondarAoPasso(unidadesDaLinha(l) / fator, passoDaLinha(nova, regras));
  return { ...nova, quantidade: paraCampo(Math.round(qtd * 1000) / 1000) };
}

/** Pedido do servidor: snapshot do que foi gravado (o servidor revalida no envio). */
export function linhasDoPedido(pedido: PedidoVenda): LinhaItem[] {
  return (pedido.itens ?? []).map((i) => {
    const fator = i.fator_embalagem && i.fator_embalagem > 0 ? i.fator_embalagem : 1;
    return {
      produtoId: i.produto?.id ?? '',
      descricao: i.produto?.descricao ?? '—',
      codigo: i.produto?.codigo_externo ?? i.produto?.codigo_barras ?? null,
      marca: null,
      precoTabela: i.preco_tabela,
      descontoMaximoPct: i.desconto_maximo_pct,
      piso: i.preco_minimo,
      ...SEM_DADOS_DE_VENDA,
      embalagem: i.codigo_barras_embalagem ?? null,
      fator,
      quantidade: paraCampo(i.quantidade / fator),
      preco: numeroParaMoeda(i.preco),
    };
  });
}

/** Última compra repetida no preço de hoje (sem dado comercial: o servidor confere no envio). */
export function linhasDaUltimaCompra(itens: UltimaCompra['itens']): LinhaItem[] {
  return itens.map((i) => ({
    produtoId: i.produto.id,
    descricao: i.produto.descricao,
    codigo: i.produto.codigo_externo ?? i.produto.codigo_barras ?? null,
    marca: null,
    precoTabela: i.produto.preco_tabela,
    descontoMaximoPct: i.produto.desconto_maximo_pct,
    piso: precoMinimo(i.produto.preco_tabela, i.produto.desconto_maximo_pct),
    ...SEM_DADOS_DE_VENDA,
    quantidade: paraCampo(i.quantidade),
    preco: numeroParaMoeda(i.produto.preco_tabela),
  }));
}

export function paraConferir(l: LinhaItem): LinhaParaConferir {
  return {
    produtoId: l.produtoId,
    descricao: l.descricao,
    unidades: unidadesDaLinha(l),
    preco: numeroDigitado(l.preco),
    piso: l.piso,
    fator: l.fator,
    multiplo: l.multiplo,
    aceitaFracao: l.aceitaFracao,
    estoque: l.estoque,
    estoqueEm: l.estoqueEm,
    bloqueado: l.bloqueado,
  };
}
