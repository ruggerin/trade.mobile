import {
  aplicarCampanhas,
  arredondar,
  campanhasDoProduto,
  faixaDaCampanha,
  faixasParaTela,
  numeroCampanha,
  proximaFaixa,
  quantidadeNaCampanha,
  type BrindeDaCampanha,
  type CampanhaDaLinha,
  type CampanhaVendaApp,
  type LinhaParaCampanha,
  type ResultadoCampanhas,
} from './campanhasVenda';
import { avaliarFlex, calcularFlex, type AvaliacaoFlex, type ContaFlex, type PoliticaFlex } from './saldoFlex';
import type { PedidoVendaItem } from '../types/api';

// Junta campanhas e saldo flex no pedido em edição (docs/160). Tudo puro: a tela passa as linhas, as
// campanhas do cache e o saldo; daqui saem o preço aplicado por item, o piso efetivo (o preço da
// campanha não pede autorização: ResolucaoPreco::doItem usa o menor entre ele e o mínimo), o resumo
// do Fechar e o que o card do produto mostra. Com os dois parâmetros desligados nada muda: preço
// aplicado = digitado, piso = o de sempre, sem resumo.

/** O mínimo que a tela precisa de cada linha (preços por unidade, quantidade em unidade). */
export interface LinhaResumo {
  produtoId: string;
  descricao: string;
  unidades: number;
  precoInformado: number;
  precoTabela: number;
  piso: number;
}

export interface SituacaoDaLinha {
  campanha: CampanhaDaLinha | null;
  precoAplicado: number;
  precoCampanha: number | null;
  // Abaixo dele pede autorização (ou consome flex): min(piso, preço da campanha).
  pisoEfetivo: number;
  // Valor no saldo flex (null com o flex fora).
  valorFlex: number | null;
}

export interface CampanhaAplicada {
  campanhaId: string;
  nome: string;
  tipo: 'PROGRESSIVO' | 'BRINDE';
  // "▲ −3%" / "+ Brinde".
  selo: string;
  texto: string;
  // Atalho "Completar …": o primeiro produto do pedido na campanha e quanto falta (unidades).
  completar: { produtoId: string; falta: number; rotulo: string } | null;
}

export interface ResumoPedido {
  porProduto: Map<string, SituacaoDaLinha>;
  brindes: BrindeDaCampanha[];
  tabela: number;
  descontoCampanha: number;
  // Desconto do vendedor sobre a referência (tabela ou campanha); negativo = acima da tabela.
  seuDesconto: number;
  total: number;
  aplicadas: CampanhaAplicada[];
  // Saldo flex: null quando o pedido não participa (flex desligado, orçamento, bonificação).
  flex: (ContaFlex & AvaliacaoFlex) | null;
}

export interface ContextoResumo {
  campanhasLigadas: boolean;
  // Já filtradas por vigência e cliente.
  campanhas: CampanhaVendaApp[];
  precoBrinde: (produtoId: string) => number | null;
  politica: PoliticaFlex;
  // O pedido mexe no saldo (flex ligado, não é orçamento nem bonificação).
  participaFlex: boolean;
  // Saldo de partida (servidor − fila do aparelho − o que este pedido já lançou). `null` = o aparelho
  // ainda não tem o saldo (carregando, erro, sem internet e sem cache): o flex fica a conferir no envio.
  saldoBase: number | null;
  // Campanhas como o servidor gravou (pedido salvo, sem mudança na tela): mostra o que ele devolveu.
  doServidor?: ResultadoCampanhas | null;
}

const centavos = (v: number) => arredondar(v, 2);

/** Itens do servidor (pedido salvo) no formato do cálculo do aparelho. */
export function campanhasDoServidor(itens: PedidoVendaItem[]): ResultadoCampanhas {
  const linhas: CampanhaDaLinha[] = [];
  const brindes: BrindeDaCampanha[] = [];
  for (const i of itens) {
    const c = i.campanha ?? null;
    const produtoId = i.produto?.id ?? '';
    if (i.brinde) {
      brindes.push({
        campanhaId: c?.id ?? '',
        nome: c?.nome ?? 'Campanha',
        produtoId,
        descricao: i.produto?.descricao ?? '—',
        quantidade: i.quantidade,
        precoTabela: i.preco_tabela,
        motivo: c?.motivo ?? '',
      });
      continue;
    }
    linhas.push({
      produtoId,
      campanhaId: c?.id ?? null,
      nome: c?.nome ?? null,
      tipo: c?.tipo ?? null,
      descontoPct: c?.desconto_pct ?? null,
      precoCampanha: c?.preco_campanha ?? null,
      precoAplicado: i.preco,
      motivo: c?.motivo ?? null,
    });
  }
  return { linhas, brindes };
}

/** Preço que o vendedor digitou: o servidor devolve o reduzido pela campanha em `preco`. */
export function precoInformadoDoItem(i: Pick<PedidoVendaItem, 'preco' | 'campanha'>): number {
  return i.campanha?.preco_informado ?? i.preco;
}

function paraCampanha(l: LinhaResumo): LinhaParaCampanha {
  return { produtoId: l.produtoId, quantidade: l.unidades > 0 ? l.unidades : 0, precoInformado: l.precoInformado, precoTabela: l.precoTabela };
}

export function calcularCampanhasDasLinhas(linhas: LinhaResumo[], ctx: Pick<ContextoResumo, 'campanhasLigadas' | 'campanhas' | 'precoBrinde' | 'doServidor'>): ResultadoCampanhas {
  if (ctx.doServidor) return ctx.doServidor;
  const validas = linhas.filter((l) => l.unidades > 0 && l.precoInformado > 0);
  if (!ctx.campanhasLigadas || !ctx.campanhas.length) return { linhas: [], brindes: [] };
  return aplicarCampanhas(validas.map(paraCampanha), ctx.campanhas, ctx.precoBrinde);
}

/** Resumo do pedido: preço por item, descontos, campanhas aplicadas e o saldo flex. */
export function resumirPedido(linhas: LinhaResumo[], ctx: ContextoResumo, unidadeDe: (produtoId: string) => { fator: number; unidade: string } = () => ({ fator: 1, unidade: 'un' })): ResumoPedido {
  const r = calcularCampanhasDasLinhas(linhas, ctx);
  const porCampanha = new Map(r.linhas.map((x) => [x.produtoId, x]));
  const porProduto = new Map<string, SituacaoDaLinha>();
  let tabela = 0;
  let descontoCampanha = 0;
  let seuDesconto = 0;
  let total = 0;
  const itensFlex: Parameters<typeof calcularFlex>[0] = [];
  for (const l of linhas) {
    const c = porCampanha.get(l.produtoId) ?? null;
    const comCampanha = c?.campanhaId ? c : null;
    const precoCampanha = comCampanha?.precoCampanha ?? null;
    const precoAplicado = precoCampanha !== null ? Math.min(l.precoInformado, precoCampanha) : (c?.precoAplicado ?? l.precoInformado);
    const pisoEfetivo = precoCampanha !== null ? Math.min(l.piso, precoCampanha) : l.piso;
    porProduto.set(l.produtoId, { campanha: comCampanha, precoAplicado, precoCampanha, pisoEfetivo, valorFlex: null });
    if (!(l.unidades > 0) || !(l.precoInformado > 0)) continue;
    const referencia = precoCampanha ?? l.precoTabela;
    tabela += l.unidades * l.precoTabela;
    descontoCampanha += l.unidades * (l.precoTabela - referencia);
    seuDesconto += l.unidades * (referencia - precoAplicado);
    total += l.unidades * precoAplicado;
    itensFlex.push({ produtoId: l.produtoId, quantidade: l.unidades, preco: precoAplicado, precoTabela: l.precoTabela, precoCampanha });
  }

  let flex: ResumoPedido['flex'] = null;
  if (ctx.politica.habilitado && ctx.participaFlex) {
    const conta = calcularFlex(itensFlex, ctx.politica.credito_pct);
    flex = { ...conta, ...avaliarFlex(ctx.saldoBase, conta.liquido, ctx.politica) };
    for (const [id, v] of Object.entries(conta.itens)) {
      const s = porProduto.get(id);
      if (s) porProduto.set(id, { ...s, valorFlex: v });
    }
  }

  return {
    porProduto,
    brindes: r.brindes,
    tabela: centavos(tabela),
    descontoCampanha: centavos(descontoCampanha),
    seuDesconto: centavos(seuDesconto),
    total: centavos(total),
    aplicadas: ctx.doServidor ? aplicadasDoServidor(r) : campanhasAplicadas(linhas, ctx.campanhas, r, unidadeDe),
    flex,
  };
}

function aplicadasDoServidor(r: ResultadoCampanhas): CampanhaAplicada[] {
  const vistas = new Map<string, CampanhaAplicada>();
  for (const l of r.linhas) {
    if (!l.campanhaId || vistas.has(l.campanhaId)) continue;
    vistas.set(l.campanhaId, {
      campanhaId: l.campanhaId,
      nome: l.nome ?? 'Campanha',
      tipo: l.tipo ?? 'PROGRESSIVO',
      selo: l.tipo === 'BRINDE' ? '+ Brinde' : `▲ −${numeroCampanha(l.descontoPct ?? 0)}%`,
      texto: l.motivo ?? '',
      completar: null,
    });
  }
  return [...vistas.values()];
}

/** Faltam N na embalagem da linha, arredondando para cima ("2 fd"). */
export function faltaNaEmbalagem(falta: number, fator: number, unidade: string): string {
  const f = fator > 0 ? fator : 1;
  const n = Math.ceil(arredondar(falta / f, 6));
  return `${numeroCampanha(n)} ${f > 1 ? unidade : 'un.'}`;
}

function campanhasAplicadas(linhas: LinhaResumo[], campanhas: CampanhaVendaApp[], r: ResultadoCampanhas, unidadeDe: (produtoId: string) => { fator: number; unidade: string }): CampanhaAplicada[] {
  const out: CampanhaAplicada[] = [];
  for (const c of campanhas) {
    const minhas = r.linhas.filter((l) => l.campanhaId === c.id);
    if (!minhas.length) continue;
    const quantidade = minhas.reduce((s, l) => s + (linhas.find((x) => x.produtoId === l.produtoId)?.unidades ?? 0), 0);
    const primeira = linhas.find((x) => x.produtoId === minhas[0].produtoId)!;
    const { fator, unidade } = unidadeDe(primeira.produtoId);
    const prox = proximaFaixa(c, quantidade);
    const nomes = minhas.length === 1 ? primeira.descricao : `${minhas.length} itens`;
    let texto: string;
    let selo: string;
    if (c.tipo === 'PROGRESSIVO') {
      const f = faixaDaCampanha(c, quantidade);
      selo = `▲ −${numeroCampanha(f?.desconto_pct ?? 0)}%`;
      texto = `${nomes}: ${faltaNaEmbalagem(quantidade, fator, unidade)} na faixa de −${numeroCampanha(f?.desconto_pct ?? 0)}%.`;
    } else {
      const b = r.brindes.find((x) => x.campanhaId === c.id);
      selo = '+ Brinde';
      texto = `${nomes}: ganha ${b ? `${numeroCampanha(b.quantidade)} un. de ${b.descricao}` : 'brinde'}.`;
    }
    if (prox) texto += ` Com mais ${faltaNaEmbalagem(prox.falta, fator, unidade)} ${c.tipo === 'PROGRESSIVO' ? `vai a ${prox.ganho}` : `ganha mais ${prox.ganho}`}.`;
    out.push({
      campanhaId: c.id,
      nome: c.nome,
      tipo: c.tipo,
      selo,
      texto,
      completar: prox
        ? { produtoId: primeira.produtoId, falta: prox.falta, rotulo: `Completar ${faltaNaEmbalagem(quantidade + prox.falta, fator, unidade)} de ${primeira.descricao}` }
        : null,
    });
  }
  return out;
}

// ——— Card do produto (aba Produtos) ———

export interface InfoCampanhaCard {
  selos: { tipo: 'PROGRESSIVO' | 'BRINDE'; texto: string }[];
  faixas: { rotulo: string; desconto: string; atual: boolean }[] | null;
  dica: string | null;
  // Preço de tabela riscado quando a faixa reduziu (por unidade).
  precoDe: number | null;
  brinde: string | null;
  rodape: string | null;
}

const dataCurta = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/');

/**
 * O que o card mostra: selos das campanhas que cobrem o produto, as faixas da campanha (a que o item
 * pegou ou, fora do pedido, a primeira que cobre), a próxima faixa e o brinde que entrou.
 */
export function infoCampanhaDoProduto(
  produtoId: string,
  campanhas: CampanhaVendaApp[],
  linhas: LinhaResumo[],
  resumo: ResumoPedido | null,
  fator: number,
  unidade: string,
): InfoCampanhaCard | null {
  const cobrem = campanhasDoProduto(campanhas, produtoId);
  if (!cobrem.length) return null;
  const situacao = resumo?.porProduto.get(produtoId);
  const aplicada = situacao?.campanha?.campanhaId ? cobrem.find((c) => c.id === situacao.campanha!.campanhaId) : undefined;
  const progressiva = aplicada?.tipo === 'PROGRESSIVO' ? aplicada : cobrem.find((c) => c.tipo === 'PROGRESSIVO');
  const mostrada = aplicada ?? progressiva ?? cobrem[0];
  const quantidadeDe = (c: CampanhaVendaApp) =>
    aplicada?.id === c.id && resumo
      ? linhas.filter((l) => resumo.porProduto.get(l.produtoId)?.campanha?.campanhaId === c.id).reduce((s, l) => s + Math.max(0, l.unidades), 0)
      : quantidadeNaCampanha(c, linhas.map((l) => ({ produtoId: l.produtoId, quantidade: l.unidades })));

  let faixas: InfoCampanhaCard['faixas'] = null;
  if (progressiva) {
    const q = quantidadeDe(progressiva);
    const atual = faixaDaCampanha(progressiva, q);
    faixas = faixasParaTela(progressiva, fator, unidade).map((f) => ({ rotulo: f.rotulo, desconto: f.desconto, atual: atual ? f.minimo === atual.quantidade_minima : f.minimo === 0 }));
  }
  const q = quantidadeDe(mostrada);
  const prox = proximaFaixa(mostrada, q);
  const dica = prox
    ? `Com mais ${faltaNaEmbalagem(prox.falta, fator, unidade)} ${mostrada.tipo === 'PROGRESSIVO' ? `vai a ${prox.ganho}` : `ganha ${prox.ganho}`}`
    : mostrada.tipo === 'PROGRESSIVO'
      ? 'Maior desconto garantido'
      : 'Brinde no máximo da campanha';
  const brinde = aplicada?.tipo === 'BRINDE' ? resumo?.brindes.find((b) => b.campanhaId === aplicada.id) : undefined;
  return {
    selos: [
      ...(cobrem.some((c) => c.tipo === 'PROGRESSIVO') ? [{ tipo: 'PROGRESSIVO' as const, texto: 'Por quantidade' }] : []),
      ...(cobrem.some((c) => c.tipo === 'BRINDE') ? [{ tipo: 'BRINDE' as const, texto: 'Brinde' }] : []),
    ],
    faixas,
    dica,
    precoDe: situacao && situacao.precoCampanha !== null && situacao.precoAplicado < (situacao.precoCampanha ?? 0) + 1e-9 ? linhas.find((l) => l.produtoId === produtoId)?.precoTabela ?? null : null,
    brinde: brinde ? `${numeroCampanha(brinde.quantidade)} un. de ${brinde.descricao}, como bonificação. Motivo: ${brinde.motivo}` : null,
    rodape: `${mostrada.nome} · até ${dataCurta(mostrada.fim)}`,
  };
}

// ——— Tela do item (ItemPreco) ———

export interface SimulacaoItem {
  situacao: SituacaoDaLinha;
  campanha: CampanhaDaLinha | null;
  proxima: string | null;
  flex: {
    antes: number;
    valor: number;
    depois: number;
    coberto: boolean;
    requerAutorizacao: boolean;
    impedeEnvio: boolean;
    // false: saldo não carregado no aparelho; `antes`/`depois` vêm zerados e o servidor confere no envio.
    saldoConhecido: boolean;
    creditoPct: number;
    limite: number;
  } | null;
}

/**
 * Simula o pedido com a linha como está na tela do item: faixa da campanha com a quantidade nova e o
 * saldo antes (os outros itens) e depois (com este).
 */
export function simularItem(linha: LinhaResumo, outras: LinhaResumo[], ctx: ContextoResumo, fator: number, unidade: string): SimulacaoItem {
  const todas = [...outras.filter((l) => l.produtoId !== linha.produtoId), linha];
  const ctxLocal = { ...ctx, doServidor: null };
  const com = resumirPedido(todas, ctxLocal);
  const situacao = com.porProduto.get(linha.produtoId)!;
  let proxima: string | null = null;
  const c = situacao.campanha?.campanhaId ? ctx.campanhas.find((x) => x.id === situacao.campanha!.campanhaId) : ctx.campanhas.find((x) => x.tipo === 'PROGRESSIVO' && x.produtos.includes(linha.produtoId));
  if (c && ctx.campanhasLigadas) {
    const q = quantidadeNaCampanha(c, todas.map((l) => ({ produtoId: l.produtoId, quantidade: l.unidades })));
    const p = proximaFaixa(c, q);
    if (p) proxima = `Com mais ${faltaNaEmbalagem(p.falta, fator, unidade)} ${c.tipo === 'PROGRESSIVO' ? `vai a ${p.ganho}` : `ganha ${p.ganho}`} (${c.nome}).`;
  }
  let flex: SimulacaoItem['flex'] = null;
  if (com.flex) {
    const sem = resumirPedido(outras.filter((l) => l.produtoId !== linha.produtoId), ctxLocal);
    const antes = ctx.saldoBase === null ? 0 : centavos(ctx.saldoBase + (sem.flex?.liquido ?? 0));
    const valor = situacao.valorFlex ?? 0;
    flex = {
      antes,
      valor,
      depois: com.flex.saldoApos,
      coberto: com.flex.coberto,
      requerAutorizacao: com.flex.requerAutorizacao,
      impedeEnvio: com.flex.impedeEnvio,
      saldoConhecido: com.flex.saldoConhecido,
      creditoPct: ctx.politica.credito_pct,
      limite: ctx.politica.limite_negativo,
    };
  }
  return { situacao, campanha: situacao.campanha, proxima, flex };
}
