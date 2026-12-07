import axios from 'axios';
import type { EmbalagemProduto, ProdutoCatalogo } from '../types/api';

// Pedido por foto (docs/134): o vendedor fotografa o pedido escrito (ou cola o texto), o servidor
// manda ao Underlink, casa os itens com o catálogo e o app consulta até a leitura terminar. Aqui
// fica só a lógica sem tela: estado da conferência, pendências, payload da revisão e o polling.

// ——— Contrato (GET /pedidos-venda/leituras/{id}) ———

export type StatusLeitura = 'enviando' | 'lendo' | 'lida' | 'revisada' | 'erro';
export type AutorLeitura = 'vendedor' | 'comprador';

export interface SugestaoLeitura {
  produto_uuid: string;
  descricao: string;
  codigo_externo: string | null;
  // Já em UN: o servidor aplicou o fator da embalagem (ou usou o `convertido` do Underlink).
  quantidade: number | null;
  codigo_barras_embalagem: string | null;
  fator: number | null;
  origem: 'underlink' | 'ean' | 'codigo' | 'descricao';
}

export interface CandidatoLeitura {
  produto_uuid: string;
  descricao: string;
  codigo_externo: string | null;
}

export interface ItemLeitura {
  pedido: number;
  item: number;
  lido: {
    linha_original: string | null;
    descricao: string | null;
    codigo: string | null;
    codigo_barras: string | null;
    quantidade_escrita: string | null;
    quantidade: number | null;
    unidade: string | null;
    confianca: number | string | null;
    motivo: string | null;
    rasura: boolean;
  };
  alertas: string[];
  sugestao: SugestaoLeitura | null;
  candidatos: CandidatoLeitura[];
  precisa_revisar: boolean;
}

export interface ItemFinalLeitura {
  produto_uuid: string;
  descricao: string;
  quantidade: number;
  codigo_barras_embalagem: string | null;
}

export interface LeituraPedido {
  id: string;
  uuid_aparelho: string;
  status: StatusLeitura;
  tipo: 'imagem' | 'texto';
  autor: AutorLeitura;
  fotos: number;
  erro: string | null;
  legivel: boolean | null;
  pedidos_no_documento: number | null;
  itens: ItemLeitura[];
  aviso: string | null;
  itens_finais: ItemFinalLeitura[] | null;
}

export const LEITURA_TERMINOU: StatusLeitura[] = ['lida', 'revisada', 'erro'];

// Limites do servidor (PedidoVendaLeituraController): até 10 folhas, 8 MB cada e 30 MB somados.
export const MAX_FOLHAS = 10;
export const MAX_BYTES_FOLHA = 8 * 1024 * 1024;
export const MAX_BYTES_FOLHAS = 30 * 1024 * 1024;
export const MAX_CARACTERES_TEXTO = 20_000;

// ——— Conferência ———

export interface EmbalagemConferencia {
  ean: string | null;
  fator: number;
  // "CX", "FD"… do catálogo do aparelho; null = sem nome conhecido.
  unidade: string | null;
}

export interface ItemConferencia {
  // "pedido:item" do documento; "f<n>" para o que o vendedor acrescentou.
  chave: string;
  pedido: number | null;
  item: number | null;
  duvidoso: boolean;
  motivo: string | null;
  escrito: string | null;
  produto: { uuid: string; descricao: string; codigo: string | null } | null;
  sugeridoUuid: string | null;
  // Na embalagem (7 caixas). A API recebe em UN: quantidade × fator.
  quantidade: number | null;
  embalagem: EmbalagemConferencia;
  candidatos: CandidatoLeitura[];
  unidadeLida: string | null;
  quantidadeLida: number | null;
  removido: boolean;
  acrescentado: boolean;
  // Produto que não pode entrar no pedido (sem preço, bloqueado na filial, sem código do ERP):
  // vira pendência até trocar ou remover. Conferido antes de gravar a revisão.
  bloqueio?: string | null;
}

const arred = (n: number) => Math.round(n * 1000) / 1000;

function nomeDaEmbalagem(produto: ProdutoCatalogo | undefined, ean: string | null): string | null {
  if (!ean) return null;
  const e = produto?.embalagens?.find((x) => x.codigo_barras === ean);
  return e?.unidade ?? null;
}

/** Por que o item está em dúvida, em texto curto para a tela. */
export function motivoDoItem(i: ItemLeitura): string | null {
  if (!i.precisa_revisar) return null;
  if (i.lido.motivo) return i.lido.motivo;
  if (i.alertas.length) return i.alertas[0];
  if (!i.sugestao && i.candidatos.length > 1) return 'Achei mais de um produto parecido';
  if (!i.sugestao) return 'Não achei com certeza no catálogo';
  if (i.sugestao.quantidade === null) return 'Quantidade não deu para ler';
  if (i.lido.rasura) return 'Tem rasura no papel';
  if (i.sugestao.origem === 'descricao') return 'Achei pelo nome: confira o produto';
  return 'A leitura ficou em dúvida';
}

/**
 * Item lido vira item da conferência. A quantidade do servidor já está em UN: aqui só divide pelo
 * fator da embalagem para mostrar "7 CX"; o payload multiplica de volta (nunca aplica o fator duas vezes).
 */
export function itemDaLeitura(i: ItemLeitura, produtos: Map<string, ProdutoCatalogo>): ItemConferencia {
  const s = i.sugestao;
  const fator = s?.fator && s.fator > 0 ? s.fator : 1;
  const ean = s?.codigo_barras_embalagem ?? null;
  return {
    chave: `${i.pedido}:${i.item}`,
    pedido: i.pedido,
    item: i.item,
    duvidoso: i.precisa_revisar,
    motivo: motivoDoItem(i),
    escrito: i.lido.linha_original ?? i.lido.descricao ?? null,
    produto: s ? { uuid: s.produto_uuid, descricao: s.descricao, codigo: s.codigo_externo } : null,
    sugeridoUuid: s?.produto_uuid ?? null,
    quantidade: s && s.quantidade !== null ? arred(s.quantidade / fator) : null,
    embalagem: { ean, fator, unidade: nomeDaEmbalagem(s ? produtos.get(s.produto_uuid) : undefined, ean) },
    candidatos: i.candidatos ?? [],
    unidadeLida: i.lido.unidade,
    quantidadeLida: i.lido.quantidade,
    removido: false,
    acrescentado: false,
  };
}

/** Itens em dúvida primeiro (na ordem do papel), depois os prontos. */
export function ordenarDuvidososPrimeiro<T extends Pick<ItemConferencia, 'duvidoso' | 'pedido' | 'item'>>(itens: T[]): T[] {
  const ordem = (x: T) => (x.pedido ?? 0) * 10_000 + (x.item ?? 0);
  return [...itens].sort((a, b) => Number(b.duvidoso) - Number(a.duvidoso) || ordem(a) - ordem(b));
}

export function conferenciaDaLeitura(leitura: LeituraPedido, produtos: Map<string, ProdutoCatalogo>): ItemConferencia[] {
  return ordenarDuvidososPrimeiro(leitura.itens.map((i) => itemDaLeitura(i, produtos)));
}

/** Quantidade em UN que vai ao servidor (e à grade do pedido). */
export function unidadesDoItem(i: Pick<ItemConferencia, 'quantidade' | 'embalagem'>): number | null {
  return i.quantidade === null ? null : arred(i.quantidade * i.embalagem.fator);
}

export function rotuloEmbalagem(e: EmbalagemConferencia): string {
  if (e.unidade) return e.unidade;
  return e.fator > 1 ? `emb. ${e.fator}` : 'UN';
}

/** "7 CX" e "= 70 unidades" (ou o convite a informar, quando não deu para ler). */
export function textoQuantidade(i: Pick<ItemConferencia, 'quantidade' | 'embalagem'>): { texto: string; equivale: string } {
  if (i.quantidade === null) return { texto: '?', equivale: 'Toque + para informar' };
  const un = unidadesDoItem(i) ?? 0;
  const numero = i.quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  return {
    texto: `${numero} ${rotuloEmbalagem(i.embalagem)}`,
    equivale: i.embalagem.fator > 1 ? `= ${un.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} unidades` : '',
  };
}

/** + e − andam uma embalagem; "?" com + vira 1. */
export function somarQuantidade(i: ItemConferencia, sinal: 1 | -1): ItemConferencia {
  const atual = i.quantidade ?? 0;
  return { ...i, quantidade: Math.max(0, arred(atual + sinal)) };
}

function embalagemPorUnidade(produto: ProdutoCatalogo | undefined, unidade: string | null): EmbalagemProduto | null {
  if (!produto?.embalagens?.length || !unidade) return null;
  const u = unidade.trim().toUpperCase();
  return produto.embalagens.find((e) => (e.unidade ?? '').trim().toUpperCase() === u && e.fator > 0) ?? null;
}

/**
 * Troca o produto mantendo o que o vendedor quis dizer: "7 CX" continua 7 caixas se o produto novo
 * tem caixa (com o fator dele). Sem embalagem com o mesmo nome, mantém as unidades.
 */
export function trocarProduto(i: ItemConferencia, produto: ProdutoCatalogo): ItemConferencia {
  const unidadeAtual = i.embalagem.unidade ?? (i.produto ? null : i.unidadeLida);
  const mesma = embalagemPorUnidade(produto, unidadeAtual);
  const base = { ...i, bloqueio: null, produto: { uuid: produto.id, descricao: produto.descricao, codigo: produto.codigo_externo ?? null } };
  const quantidadeNaEmbalagem = i.produto ? i.quantidade : (i.quantidade ?? i.quantidadeLida);
  if (mesma) {
    return { ...base, quantidade: quantidadeNaEmbalagem, embalagem: { ean: mesma.codigo_barras, fator: mesma.fator, unidade: mesma.unidade } };
  }
  const un = i.produto ? unidadesDoItem(i) : quantidadeNaEmbalagem;
  return { ...base, quantidade: un, embalagem: { ean: null, fator: 1, unidade: null } };
}

/** Linha que a leitura não pegou: entra na embalagem padrão do produto, com 1. */
export function itemAcrescentado(produto: ProdutoCatalogo, n: number): ItemConferencia {
  const emb = produto.embalagens?.find((e) => e.padrao) ?? produto.embalagens?.[0] ?? null;
  return {
    chave: `f${n}`,
    pedido: null,
    item: null,
    duvidoso: false,
    motivo: null,
    escrito: null,
    produto: { uuid: produto.id, descricao: produto.descricao, codigo: produto.codigo_externo ?? null },
    sugeridoUuid: null,
    quantidade: 1,
    embalagem: emb && emb.fator > 0 ? { ean: emb.codigo_barras, fator: emb.fator, unidade: emb.unidade } : { ean: null, fator: 1, unidade: null },
    candidatos: [],
    unidadeLida: null,
    quantidadeLida: null,
    removido: false,
    acrescentado: true,
  };
}

export function itemPendente(i: ItemConferencia): boolean {
  return !i.removido && (!i.produto || !!i.bloqueio || i.quantidade === null || !(i.quantidade > 0));
}

/** O que ainda falta para incluir no pedido; vazio = botão liberado. */
export function pendencias(itens: ItemConferencia[]): string[] {
  return itens.filter(itemPendente).map((i) => {
    if (!i.produto) return `qual é o produto de “${i.escrito ?? 'item sem descrição'}”`;
    if (i.bloqueio) return `outro produto no lugar de ${i.produto.descricao} (${i.bloqueio.toLowerCase()}), ou remova`;
    return `a quantidade de ${i.produto.descricao}`;
  });
}

export function podeIncluir(itens: ItemConferencia[]): boolean {
  return itens.some((i) => !i.removido) && pendencias(itens).length === 0;
}

export function textoPendencias(itens: ItemConferencia[]): string | null {
  const p = pendencias(itens);
  if (!p.length) return null;
  if (p.length > 2) return `Falta resolver ${p.length} itens em dúvida.`;
  return `Falta informar ${p.join(' e ')}.`;
}

/**
 * Antes de gravar a revisão: todo item que vai entrar precisa estar no catálogo de venda (com preço
 * e embalagens) e poder ser vendido. O que não pode vira pendência (`bloqueio`); o que não carregou
 * (sem rede, fora do catálogo do aparelho) volta em `naoCarregados` para tentar de novo.
 */
export function conferirProdutos(
  itens: ItemConferencia[],
  produtos: Map<string, ProdutoCatalogo>,
  bloqueio: (p: ProdutoCatalogo) => string | null,
): { itens: ItemConferencia[]; bloqueados: number; naoCarregados: string[] } {
  let bloqueados = 0;
  const naoCarregados: string[] = [];
  const conferidos = itens.map((i) => {
    if (i.removido || !i.produto) return i;
    const p = produtos.get(i.produto.uuid);
    if (!p) {
      naoCarregados.push(i.produto.descricao);
      return i;
    }
    const motivo = bloqueio(p);
    if (motivo) bloqueados++;
    return (i.bloqueio ?? null) === motivo ? i : { ...i, bloqueio: motivo };
  });
  return { itens: conferidos, bloqueados, naoCarregados };
}

export interface PayloadRevisao {
  itens: (
    | { pedido: number; item: number; acao: 'remover' }
    | { pedido: number; item: number; acao: 'incluir'; produto_uuid: string; quantidade: number; codigo_barras_embalagem?: string }
  )[];
  faltando: { produto_uuid: string; quantidade: number; codigo_barras_embalagem?: string }[];
}

/** POST /pedidos-venda/leituras/{id}/revisao: todo item lido, uma vez, mais o que foi acrescentado. */
export function payloadRevisao(itens: ItemConferencia[]): PayloadRevisao {
  const payload: PayloadRevisao = { itens: [], faltando: [] };
  for (const i of itens) {
    const ean = i.embalagem.ean ? { codigo_barras_embalagem: i.embalagem.ean } : {};
    if (i.acrescentado) {
      if (i.removido || !i.produto) continue;
      payload.faltando.push({ produto_uuid: i.produto.uuid, quantidade: unidadesDoItem(i) ?? 0, ...ean });
      continue;
    }
    if (i.pedido === null || i.item === null) continue;
    if (i.removido) {
      payload.itens.push({ pedido: i.pedido, item: i.item, acao: 'remover' });
      continue;
    }
    if (!i.produto) throw new Error('Item sem produto não pode ser incluído');
    payload.itens.push({ pedido: i.pedido, item: i.item, acao: 'incluir', produto_uuid: i.produto.uuid, quantidade: unidadesDoItem(i) ?? 0, ...ean });
  }
  return payload;
}

export function itensParaIncluir(itens: ItemConferencia[]): number {
  return itens.filter((i) => !i.removido).length;
}

// ——— Erros ———

type RespostaErro = { message?: string; errors?: Record<string, string[]> };

export interface ErroLeitura {
  mensagem: string;
  // Rede caída ou 5xx: vale tentar de novo. Limite do dia, módulo desligado: não adianta agora.
  podeTentarDeNovo: boolean;
  limiteDoDia: boolean;
}

export const SEM_INTERNET_LEITURA: ErroLeitura = {
  mensagem: 'Sem internet. O pedido por foto precisa de conexão para enviar e ler as folhas. O pedido continua funcionando pela aba Produtos.',
  podeTentarDeNovo: true,
  limiteDoDia: false,
};

export function erroDaLeitura(err: unknown): ErroLeitura {
  if (err instanceof TempoEsgotadoLeitura) {
    return { mensagem: 'A leitura demorou demais. Tente de novo ou monte o pedido pela aba Produtos.', podeTentarDeNovo: true, limiteDoDia: false };
  }
  if (axios.isAxiosError<RespostaErro>(err)) {
    if (!err.response) return SEM_INTERNET_LEITURA;
    const { status, data } = err.response;
    const primeiro = data?.errors ? Object.values(data.errors)[0]?.[0] : undefined;
    const mensagem = primeiro ?? data?.message;
    if (status === 429) {
      return { mensagem: mensagem ?? 'Você já usou as leituras de pedido por foto de hoje. Monte o pedido pela aba Produtos.', podeTentarDeNovo: false, limiteDoDia: true };
    }
    if (status >= 500) {
      return { mensagem: mensagem ?? 'A leitura está indisponível agora. Tente de novo em alguns minutos.', podeTentarDeNovo: true, limiteDoDia: false };
    }
    return { mensagem: mensagem ?? 'Não foi possível ler o pedido.', podeTentarDeNovo: status === 409, limiteDoDia: false };
  }
  return { mensagem: 'Não foi possível ler o pedido.', podeTentarDeNovo: true, limiteDoDia: false };
}

function ehTransitorio(err: unknown): boolean {
  if (!axios.isAxiosError(err)) return true;
  return !err.response || err.response.status >= 500 || err.response.status === 429;
}

// ——— Polling ———

export class TempoEsgotadoLeitura extends Error {
  constructor() {
    super('tempo esgotado');
    this.name = 'TempoEsgotadoLeitura';
  }
}

// 3 s no primeiro minuto (a leitura costuma levar de 10 s a 1 min), 6 s depois. O servidor desiste
// em 15 min; o app para um pouco depois.
export const INTERVALO_INICIAL_MS = 3_000;
export const INTERVALO_DEPOIS_MS = 6_000;
export const TROCA_INTERVALO_MS = 60_000;
export const MAXIMO_POLLING_MS = 16 * 60_000;

export function intervaloDoPolling(decorridoMs: number): number {
  return decorridoMs < TROCA_INTERVALO_MS ? INTERVALO_INICIAL_MS : INTERVALO_DEPOIS_MS;
}

export interface OpcoesPolling {
  buscar: () => Promise<LeituraPedido>;
  aoAtualizar: (l: LeituraPedido) => void;
  aoFalhar: (err: unknown) => void;
  // Sem rede no meio da consulta: segue tentando; a tela pode avisar.
  aoFicarSemRede?: (semRede: boolean) => void;
  agora?: () => number;
}

/** Consulta a leitura até terminar (lida, revisada ou erro). Devolve a função que para. */
export function iniciarPolling(o: OpcoesPolling): () => void {
  const agora = o.agora ?? Date.now;
  const inicio = agora();
  let parado = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const agendar = () => {
    if (parado) return;
    const decorrido = agora() - inicio;
    if (decorrido >= MAXIMO_POLLING_MS) {
      parado = true;
      o.aoFalhar(new TempoEsgotadoLeitura());
      return;
    }
    timer = setTimeout(passo, intervaloDoPolling(decorrido));
  };

  const passo = async () => {
    timer = null;
    if (parado) return;
    try {
      const leitura = await o.buscar();
      if (parado) return;
      o.aoFicarSemRede?.(false);
      o.aoAtualizar(leitura);
      if (LEITURA_TERMINOU.includes(leitura.status)) {
        parado = true;
        return;
      }
    } catch (err) {
      if (parado) return;
      if (!ehTransitorio(err)) {
        parado = true;
        o.aoFalhar(err);
        return;
      }
      o.aoFicarSemRede?.(axios.isAxiosError(err) && !err.response);
    }
    agendar();
  };

  agendar();
  return () => {
    parado = true;
    if (timer) clearTimeout(timer);
  };
}

// ——— Folhas ———

export function cabeNoLimite(bytes: number[]): boolean {
  return bytes.reduce((s, b) => s + b, 0) <= MAX_BYTES_FOLHAS;
}

/** Folhas (contando de 1) que passam dos 8 MB por foto do servidor (ex.: a redução falhou). */
export function folhasGrandes(bytes: number[]): number[] {
  return bytes.flatMap((b, k) => (b > MAX_BYTES_FOLHA ? [k + 1] : []));
}

/** Mensagem antes de enviar quando alguma folha ou a soma passa do limite; null = pode enviar. */
export function erroDoTamanho(bytes: number[]): string | null {
  const grandes = folhasGrandes(bytes);
  if (grandes.length === 1) return `A folha ${grandes[0]} passou de 8 MB. Remova e fotografe de novo.`;
  if (grandes.length > 1) return `As folhas ${grandes.slice(0, -1).join(', ')} e ${grandes[grandes.length - 1]} passaram de 8 MB. Remova e fotografe de novo.`;
  if (!cabeNoLimite(bytes)) return 'As folhas somam mais de 30 MB. Tire menos fotos ou remova alguma.';
  return null;
}

/** jpg vira image/jpeg; o servidor aceita jpg, png, webp e heic. */
export function tipoDaFoto(uri: string): { name: string; type: string } {
  const name = uri.split('/').pop() || 'folha.jpg';
  const ext = /\.(\w+)$/.exec(name)?.[1]?.toLowerCase();
  return { name, type: `image/${!ext || ext === 'jpg' ? 'jpeg' : ext}` };
}
