import { embalagemInicial, emUnidades, pisoDoPreco, produtoNaFilial, resolverPreco } from '../../lib/condicoesVenda';
import { arredondarAoPasso, passoDaEmbalagem, type LinhaParaConferir } from '../../lib/conferenciaPedido';
import { numeroParaMoeda } from '../../lib/mascaraMoeda';
import { numeroDigitado, paraCampo, precoMinimo } from '../../lib/pedidoVenda';
import type { EmbalagemProduto, PedidoVenda, ProdutoCatalogo, RegrasComerciais } from '../../types/api';
import type { UltimaCompra } from '../../lib/api/pedidosVenda';
import type { ItemFinalLeitura } from '../../lib/pedidoPorFoto';
import { precoInformadoDoItem, type LinhaResumo } from '../../lib/pedidoCampanhaFlex';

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

/** Por que o produto não pode entrar no pedido (null = pode). */
export function bloqueioDoProduto(p: ProdutoCatalogo, c: CondicoesDoItem, exigeCodigoErp: boolean): string | null {
  if (exigeCodigoErp && !p.codigo_externo) return 'Sem código do ERP';
  const { preco, naFilial } = dadosDoCatalogo(p, c);
  if (preco.precoTabela === null) return 'Sem preço';
  if (naFilial.bloqueado) return 'Bloqueado nesta filial';
  return null;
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

/**
 * Pedido do servidor: snapshot do que foi gravado (o servidor revalida no envio). A linha de brinde
 * de campanha (docs/153 §3.6) não vira linha: o servidor gera de novo a cada gravação. O preço da
 * linha é o que o vendedor digitou (`campanha.preco_informado`), não o reduzido pela campanha; a
 * tela aplica a campanha por cima (lib/pedidoCampanhaFlex.ts).
 */
export function linhasDoPedido(pedido: PedidoVenda): LinhaItem[] {
  return (pedido.itens ?? []).filter((i) => !i.brinde).map((i) => {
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
      preco: numeroParaMoeda(precoInformadoDoItem(i)),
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

/**
 * Linha para a conferência. Com campanha (docs/160), `ajuste` traz o preço aplicado e o piso efetivo
 * (o preço da campanha não pede autorização); sem ele, o digitado e o piso de sempre.
 */
export function paraConferir(l: LinhaItem, ajuste?: { precoAplicado: number; pisoEfetivo: number } | null): LinhaParaConferir {
  return {
    produtoId: l.produtoId,
    descricao: l.descricao,
    unidades: unidadesDaLinha(l),
    preco: ajuste ? ajuste.precoAplicado : numeroDigitado(l.preco),
    piso: ajuste ? ajuste.pisoEfetivo : l.piso,
    fator: l.fator,
    multiplo: l.multiplo,
    aceitaFracao: l.aceitaFracao,
    estoque: l.estoque,
    estoqueEm: l.estoqueEm,
    bloqueado: l.bloqueado,
  };
}

/**
 * Itens finais do pedido por foto (docs/134) viram linhas da grade, com o preço e as embalagens do
 * catálogo. A quantidade do servidor está em UN; com a embalagem lida, a linha mostra na embalagem
 * (24 UN numa caixa de 12 = 2 CX). Produto sem preço, bloqueado na filial ou sem código do ERP
 * (com a fila do ERP ligada) fica de fora, com o motivo.
 */
export function linhasDaFoto(
  itens: ItemFinalLeitura[],
  produtos: Map<string, ProdutoCatalogo>,
  c: CondicoesDoItem,
  exigeCodigoErp: boolean,
): { linhas: LinhaItem[]; fora: { descricao: string; motivo: string }[] } {
  const linhas: LinhaItem[] = [];
  const fora: { descricao: string; motivo: string }[] = [];
  for (const i of itens) {
    const produto = produtos.get(i.produto_uuid);
    if (!produto) {
      fora.push({ descricao: i.descricao, motivo: 'não foi encontrado no catálogo de venda' });
      continue;
    }
    if (exigeCodigoErp && !produto.codigo_externo) {
      fora.push({ descricao: i.descricao, motivo: 'está sem código do ERP' });
      continue;
    }
    const nova = novaLinha(produto, c);
    if (!nova) {
      fora.push({ descricao: i.descricao, motivo: 'está sem preço ou bloqueado nesta filial' });
      continue;
    }
    const emb = i.codigo_barras_embalagem ? nova.embalagens.find((e) => e.codigo_barras === i.codigo_barras_embalagem && e.fator > 0) : undefined;
    linhas.push({ ...nova, ...naEmbalagemExata(i.quantidade, [{ embalagem: emb?.codigo_barras ?? null, fator: emb ? emb.fator : 1 }], nova.embalagens) });
  }
  return { linhas, fora };
}

/**
 * Quantidade de `unidades` na primeira embalagem que a divide sem resto (a volta para UN fecha
 * exata); sem nenhuma, fica em unidade. Evita "2,417 CX" que volta como 29,004 UN.
 */
export function naEmbalagemExata(
  unidades: number,
  opcoes: { embalagem: string | null; fator: number }[],
  embalagens: EmbalagemProduto[],
): { embalagem: string | null; fator: number; quantidade: string } {
  for (const o of opcoes) {
    const fator = o.fator > 0 ? o.fator : 1;
    const q = Math.round((unidades / fator) * 1000) / 1000;
    if (Math.abs(emUnidades(q, fator) - unidades) < 1e-6) return { embalagem: o.embalagem, fator, quantidade: paraCampo(q) };
  }
  const unidade = embalagens.find((e) => e.fator === 1);
  return { embalagem: unidade?.codigo_barras ?? null, fator: 1, quantidade: paraCampo(Math.round(unidades * 1000) / 1000) };
}

/**
 * Junta as linhas da foto às do pedido: produto que já está soma as unidades (a grade não repete
 * produto). Fica na embalagem da linha que já estava se a soma fecha nela; senão na da foto; senão
 * em unidade. Campo de quantidade apagado conta como zero.
 */
export function juntarLinhas(atual: LinhaItem[], novas: LinhaItem[]): LinhaItem[] {
  const resultado = [...atual];
  const un = (l: LinhaItem) => {
    const v = unidadesDaLinha(l);
    return Number.isFinite(v) ? v : 0;
  };
  for (const n of novas) {
    const k = resultado.findIndex((l) => l.produtoId === n.produtoId);
    if (k < 0) {
      resultado.push(n);
      continue;
    }
    const l = resultado[k];
    const soma = Math.round((un(l) + un(n)) * 1000) / 1000;
    const embalagens = l.embalagens.length ? l.embalagens : n.embalagens;
    resultado[k] = { ...l, ...naEmbalagemExata(soma, [l, n], embalagens) };
  }
  return resultado;
}

/** Linha da tela no formato do cálculo de campanhas e flex (lib/pedidoCampanhaFlex.ts). */
export function paraResumo(l: LinhaItem): LinhaResumo {
  return {
    produtoId: l.produtoId,
    descricao: l.descricao,
    unidades: unidadesDaLinha(l),
    precoInformado: numeroDigitado(l.preco),
    precoTabela: l.precoTabela,
    piso: l.piso,
  };
}

/**
 * Item lido pela câmera (docs/170, #440): entra na embalagem do código lido. Produto que já está no
 * pedido soma uma embalagem da lida (um passo dela, em unidades). Se a linha estava em outra
 * embalagem, a soma fica na lida quando fecha exata nela, senão na da linha, senão em unidade
 * (5 UN + 1 CX de 12 = 17 UN, nunca "1,417 CX"). Produto que não pode ser vendido devolve o motivo.
 */
export function incluirLido(
  atual: LinhaItem[],
  produto: ProdutoCatalogo,
  embalagem: EmbalagemProduto | null,
  c: CondicoesDoItem,
  exigeCodigoErp: boolean,
): { linhas: LinhaItem[]; linha: LinhaItem; nova: boolean } | { erro: string } {
  const bloqueio = bloqueioDoProduto(produto, c, exigeCodigoErp);
  const existente = atual.find((l) => l.produtoId === produto.id);
  if (existente) {
    let linha: LinhaItem;
    if (embalagem && embalagem.codigo_barras !== existente.embalagem) {
      const lida = { embalagem: embalagem.codigo_barras, fator: embalagem.fator > 0 ? embalagem.fator : 1 };
      const atuais = unidadesDaLinha(existente);
      const soma = Math.round(((Number.isFinite(atuais) ? atuais : 0) + passoDaLinha({ ...existente, ...lida }, c.regras) * lida.fator) * 1000) / 1000;
      const embalagens = existente.embalagens.length ? existente.embalagens : produto.embalagens ?? [];
      linha = { ...existente, ...naEmbalagemExata(soma, [lida, existente], embalagens) };
    } else {
      linha = { ...existente, quantidade: paraCampo(somarPasso(existente, 1, c.regras)) };
    }
    return { linhas: atual.map((l) => (l.produtoId === produto.id ? linha : l)), linha, nova: false };
  }
  if (bloqueio) return { erro: bloqueio };
  const nova = novaLinha(produto, c);
  if (!nova) return { erro: 'Sem preço' };
  const linha = embalagem && embalagem.codigo_barras !== nova.embalagem ? comEmbalagem(nova, embalagem, c.regras) : nova;
  // comEmbalagem arredonda as unidades da linha nova para a embalagem lida: sempre 1 passo dela.
  const umPasso = { ...linha, quantidade: paraCampo(passoDaLinha(linha, c.regras)) };
  return { linhas: [...atual, umPasso], linha: umPasso, nova: true };
}
