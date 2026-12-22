import type { LinhaMixComprado, MixCliente } from './api/fichaCliente';
import type { PedidoLoja } from './api/historicoLoja';
import { embalagemInicial } from './condicoesVenda';
import { ehRupturaDeProduto, rupturaVendavel, type AlertaAberto, type PedidoDaVisita } from './encerramentoVisita';
import { acoesNaLoja, rotuloPrazo, type MinhaAcao } from './minhasAcoes';
import type { ItemParaIncluir } from './sugestaoPedido';
import type { ProdutoCatalogo } from '../types/api';

// Sinergia na visita do vendedor (docs/187): aba Mix com "+" que separa a embalagem para o pedido da
// visita e o cartão "Oportunidades desta visita", montado por regras (sem IA) com o que o app já
// tem guardado: alertas do trade, mix da loja, etapas do plano e a reposição da última entrega.

// ——— Separação da visita ("+" no Mix e "Incluir no pedido" do cartão) ———

/** Item separado na visita, em unidade, com a embalagem do "+" (o pedido confere preço e regra). */
export interface ItemSeparado {
  produto_uuid: string;
  descricao: string;
  codigo: string | null;
  quantidade: number;
  codigo_barras_embalagem: string | null;
  /** "FD 6", "CX 12", "UN": o que o "+" soma de cada vez. */
  embalagem: string;
  fator: number;
}

export type Separacao = Record<string, ItemSeparado>;

export interface EmbalagemDoMix {
  rotulo: string;
  fator: number;
  codigo_barras: string | null;
  /** Preço de tabela da embalagem, só de referência: o pedido aplica o plano e a região. */
  preco: number | null;
}

/** A embalagem padrão do catálogo do aparelho; sem o produto lá, uma unidade. */
export function embalagemDoMix(produto: ProdutoCatalogo | null | undefined, precoTabela: number | null | undefined): EmbalagemDoMix {
  const emb = embalagemInicial(produto?.embalagens);
  const fator = emb && emb.fator > 0 ? emb.fator : 1;
  const unidade = (emb?.unidade ?? '').trim().toUpperCase();
  const rotulo = fator === 1 ? unidade || 'UN' : `${unidade || 'EMB'} ${formatarFator(fator)}`;
  const base = produto?.preco_tabela ?? precoTabela ?? null;
  return { rotulo, fator, codigo_barras: emb?.codigo_barras ?? null, preco: base != null ? Math.round(base * fator * 100) / 100 : null };
}

function formatarFator(f: number): string {
  return Number.isInteger(f) ? String(f) : String(f).replace('.', ',');
}

export function somarNaSeparacao(sep: Separacao, produto: { id: string; descricao: string; codigo: string | null }, emb: EmbalagemDoMix): Separacao {
  const atual = sep[produto.id];
  const mesmaEmbalagem = atual && atual.codigo_barras_embalagem === emb.codigo_barras;
  const quantidade = Math.round(((mesmaEmbalagem ? atual.quantidade : 0) + emb.fator) * 1000) / 1000;
  return {
    ...sep,
    [produto.id]: {
      produto_uuid: produto.id,
      descricao: produto.descricao,
      codigo: produto.codigo,
      quantidade,
      codigo_barras_embalagem: emb.codigo_barras,
      embalagem: emb.rotulo,
      fator: emb.fator,
    },
  };
}

export function tirarDaSeparacao(sep: Separacao, produtoId: string): Separacao {
  if (!sep[produtoId]) return sep;
  const { [produtoId]: _fora, ...resto } = sep;
  return resto;
}

/** Quantas embalagens do "+" já estão separadas (o que o botão mostra: "2 FD 6"). */
export function embalagensSeparadas(i: ItemSeparado): number {
  return Math.round((i.quantidade / (i.fator > 0 ? i.fator : 1)) * 1000) / 1000;
}

export function itensDaSeparacao(sep: Separacao): ItemParaIncluir[] {
  return Object.values(sep)
    .filter((i) => i.quantidade > 0)
    .map((i) => ({ produto_uuid: i.produto_uuid, descricao: i.descricao, codigo: i.codigo, quantidade: i.quantidade, codigo_barras_embalagem: i.codigo_barras_embalagem }));
}

/** Linha do cartão do pedido da visita; null = nada separado. */
export function avisoSeparacao(sep: Separacao, estado: PedidoDaVisita['estado']): string | null {
  const n = itensDaSeparacao(sep).length;
  if (!n || estado === 'ENVIADO') return null;
  const onde = estado === 'RASCUNHO' ? 'no rascunho desta visita' : 'no pedido';
  return n === 1 ? `1 item separado na visita entra ${onde}.` : `${n} itens separados na visita entram ${onde}.`;
}

/**
 * O "+" só separa enquanto o pedido da visita não foi emitido: com pedido emitido (ou na fila), o
 * vendedor abre o pedido para mudar, como hoje.
 */
export function podeSeparar(p: Pick<PedidoDaVisita, 'estado'>): boolean {
  return p.estado !== 'ENVIADO';
}

/**
 * Parâmetros do pedido da visita com a separação: rascunho aberto da visita recebe os itens (o
 * pedido espera ele carregar), sem pedido nasce um novo com eles, pedido já emitido não recebe nada.
 */
export function comSeparacao<T extends object>(params: T, sep: Separacao, estado: PedidoDaVisita['estado'], visitaLocalId: string, chave: string = String(Date.now())) {
  const itens = estado === 'ENVIADO' ? [] : itensDaSeparacao(sep);
  if (!itens.length) return params;
  return { ...params, incluirNoPedido: { chave: `visita:${visitaLocalId}:${chave}`, origem: 'VISITA' as const, itens }, separacaoVisita: visitaLocalId };
}

// ——— Aba Mix da visita ———

export type SituacaoMix = 'RUPTURA' | 'COMPRA_SEMPRE' | 'PAROU' | 'NUNCA';

export const LEGENDA_MIX: { situacao: SituacaoMix; nome: string }[] = [
  { situacao: 'RUPTURA', nome: 'Ruptura' },
  { situacao: 'COMPRA_SEMPRE', nome: 'Compra sempre' },
  { situacao: 'PAROU', nome: 'Parou de comprar' },
  { situacao: 'NUNCA', nome: 'Nunca comprou' },
];

export interface LinhaMixVisita {
  produtoId: string;
  descricao: string;
  codigo: string | null;
  precoTabela: number | null;
  situacao: SituacaoMix;
  motivo: string;
}

function dias(n: number): string {
  return `${n} ${n === 1 ? 'dia' : 'dias'}`;
}

function motivoComprado(l: LinhaMixComprado): string {
  return l.frequencia_dias ? `Compra sempre · a cada ${dias(l.frequencia_dias)}, última há ${l.dias_desde_ultima}` : `Compra sempre · última há ${dias(l.dias_desde_ultima)}`;
}

/** "ontem", "hoje", "há 3 dias" a partir da data ISO do alerta. */
export function quandoFoi(iso: string | null | undefined, agora = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const meiaNoite = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const n = Math.round((meiaNoite(agora) - meiaNoite(d)) / 86_400_000);
  if (n <= 0) return 'hoje';
  if (n === 1) return 'ontem';
  return `há ${n} dias`;
}

function motivoRuptura(a: AlertaAberto, agora: Date): string {
  const quem = a.promotor ? `pelo promotor ${a.promotor.split(' ')[0]}` : 'pelo trade';
  const quando = quandoFoi(a.visita_em ?? a.aberto_em, agora);
  return `Ruptura vista ${quem}${quando ? ` ${quando}` : ''}`;
}

/**
 * Uma lista só, na ordem do protótipo: rupturas do trade primeiro (mesmo fora do sortimento), depois
 * compra sempre, parou de comprar e nunca comprou. Produto em ruptura não se repete mais abaixo.
 */
export function linhasMixVisita(mix: MixCliente | null | undefined, rupturas: AlertaAberto[], agora = new Date()): LinhaMixVisita[] {
  const linhas: LinhaMixVisita[] = [];
  const vistos = new Set<string>();
  for (const a of rupturas) {
    if (!rupturaVendavel(a) || vistos.has(a.produto!.id)) continue;
    const p = a.produto!;
    vistos.add(p.id);
    linhas.push({ produtoId: p.id, descricao: p.descricao, codigo: p.codigo_externo, precoTabela: p.preco_tabela, situacao: 'RUPTURA', motivo: motivoRuptura(a, agora) });
  }
  if (!mix) return linhas;
  const juntar = (situacao: SituacaoMix, lista: { produto: { id: string; descricao: string; codigo_externo?: string | null; preco_tabela?: number | null } }[], motivo: (i: number) => string) => {
    lista.forEach((l, i) => {
      if (vistos.has(l.produto.id)) return;
      vistos.add(l.produto.id);
      linhas.push({ produtoId: l.produto.id, descricao: l.produto.descricao, codigo: l.produto.codigo_externo ?? null, precoTabela: l.produto.preco_tabela ?? null, situacao, motivo: motivo(i) });
    });
  };
  juntar('COMPRA_SEMPRE', mix.compra_sempre, (i) => motivoComprado(mix.compra_sempre[i]));
  juntar('PAROU', mix.parou_de_comprar, (i) => `Parou de comprar · última há ${dias(mix.parou_de_comprar[i].dias_desde_ultima)}`);
  juntar('NUNCA', mix.nunca_comprou, () => 'Nunca comprou · está no sortimento da loja');
  return linhas;
}

// ——— Cartão "Oportunidades desta visita" ———

export type TipoOportunidade = 'RUPTURA' | 'PAROU' | 'PLANO' | 'REPOSICAO';
export type AcaoOportunidade = 'INCLUIR' | 'VER_ETAPA' | 'VER_NO_MIX' | 'VER_NA_LOJA';

export interface Oportunidade {
  id: string;
  tipo: TipoOportunidade;
  titulo: string;
  detalhe: string;
  acao: AcaoOportunidade;
  rotulo: string;
  /** Já atendida (no pedido ou separada): o botão vira só o selo. */
  feita: boolean;
  produto?: { id: string; descricao: string; codigo: string | null; precoTabela: number | null };
  etapaId?: string;
}

export interface FontesOportunidades {
  /** null = fonte desligada (sem trade, PEDIDO_VENDA_ALERTAS_TRADE desligado). */
  rupturas: AlertaAberto[] | null;
  mix: MixCliente | null | undefined;
  /** null = PLANO_ACAO_NO_APP desligado. */
  acoes: Pick<MinhaAcao, 'id' | 'titulo' | 'ordem' | 'total_etapas' | 'prazo' | 'status' | 'ponto_venda'>[] | null;
  /** Primeira página dos pedidos da loja; null = sem trade ou sem dado. */
  pedidosLoja: PedidoLoja[] | null;
  pontoVendaId: string;
  noPedido: ReadonlySet<string>;
  separados: Separacao;
  /** Aba Mix na visita ligada: "Parou de comprar" leva ao mix em vez de incluir direto. */
  mixNaVisita: boolean;
  pedidoEmitido: boolean;
  hoje: string;
  agora?: Date;
}

export const MAX_POR_FONTE = 3;
/** Reposição de entrega mais velha que isso não é mais "recente". */
export const DIAS_REPOSICAO_RECENTE = 14;

function diaMes(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-');
  return d && m ? `${d}/${m}` : iso;
}

export function reposicaoRecente(pedidos: PedidoLoja[] | null | undefined, hoje: string): PedidoLoja | null {
  const limite = new Date(`${hoje}T00:00:00`);
  limite.setDate(limite.getDate() - DIAS_REPOSICAO_RECENTE);
  const corte = limite.toISOString().slice(0, 10);
  const com = (pedidos ?? []).filter((p) => !!p.reposicao && (p.entregue_em ?? p.data_pedido ?? '').slice(0, 10) >= corte);
  com.sort((a, b) => (b.entregue_em ?? b.data_pedido).localeCompare(a.entregue_em ?? a.data_pedido));
  return com[0] ?? null;
}

function textoReposicao(p: PedidoLoja): string {
  const r = p.reposicao!;
  if (r.status === 'CONCLUIDA') {
    const quem = r.concluida_por ? r.concluida_por.split(' ')[0] : 'O promotor';
    const naoDeu = r.nao_repostos.length ? ` · ${r.nao_repostos.length} não deu` : '';
    return `${quem} repôs ${r.repostos} de ${r.total} na gôndola${naoDeu}`;
  }
  return r.atrasada ? 'Reposição atrasada: o promotor ainda não repôs' : 'Reposição com o promotor, ainda aberta';
}

/** As linhas do cartão, cada fonte só se estiver ligada; vazio = o cartão não aparece. */
export function montarOportunidades(f: FontesOportunidades): Oportunidade[] {
  const agora = f.agora ?? new Date();
  const lista: Oportunidade[] = [];
  const atendido = (id: string) => f.noPedido.has(id) || !!f.separados[id];
  const usados = new Set<string>();

  for (const a of (f.rupturas ?? []).filter(rupturaVendavel)) {
    const p = a.produto!;
    if (usados.has(p.id)) continue;
    usados.add(p.id);
    if (lista.length >= MAX_POR_FONTE) continue;
    const feita = atendido(p.id);
    lista.push({
      id: `ruptura:${a.id}`,
      tipo: 'RUPTURA',
      titulo: p.descricao,
      detalhe: motivoRuptura(a, agora),
      acao: 'INCLUIR',
      rotulo: feita ? 'No pedido' : f.pedidoEmitido ? 'Pedido emitido' : 'Incluir no pedido',
      feita: feita || f.pedidoEmitido,
      produto: { id: p.id, descricao: p.descricao, codigo: p.codigo_externo, precoTabela: p.preco_tabela },
    });
  }
  // Ruptura sem produto vendável não vira linha: fica na aba Trade, como hoje.
  for (const a of f.rupturas ?? []) if (ehRupturaDeProduto(a)) usados.add(a.produto!.id);

  const parou = (f.mix?.parou_de_comprar ?? []).filter((l) => !usados.has(l.produto.id)).slice(0, MAX_POR_FONTE);
  for (const l of parou) {
    const feita = atendido(l.produto.id);
    const verNoMix = f.mixNaVisita && !feita;
    lista.push({
      id: `parou:${l.produto.id}`,
      tipo: 'PAROU',
      titulo: l.produto.descricao,
      detalhe: `Parou de comprar · última há ${dias(l.dias_desde_ultima)}`,
      acao: verNoMix ? 'VER_NO_MIX' : 'INCLUIR',
      rotulo: feita ? 'No pedido' : verNoMix ? 'Ver no mix' : f.pedidoEmitido ? 'Pedido emitido' : 'Incluir no pedido',
      feita: feita || (!verNoMix && f.pedidoEmitido),
      produto: { id: l.produto.id, descricao: l.produto.descricao, codigo: l.produto.codigo_externo ?? null, precoTabela: l.produto.preco_tabela ?? null },
    });
  }

  if (f.acoes) {
    const abertas = acoesNaLoja(f.acoes, f.pontoVendaId).filter((a) => a.status !== 'FEITA' && a.status !== 'CANCELADA');
    for (const a of abertas.slice(0, MAX_POR_FONTE)) {
      lista.push({
        id: `plano:${a.id}`,
        tipo: 'PLANO',
        titulo: a.titulo,
        detalhe: `Sua etapa ${a.ordem} de ${a.total_etapas} no plano de ação · ${rotuloPrazo(a, f.hoje).toLowerCase()}`,
        acao: 'VER_ETAPA',
        rotulo: 'Ver etapa',
        feita: false,
        etapaId: a.id,
      });
    }
  }

  const rep = reposicaoRecente(f.pedidosLoja, f.hoje);
  if (rep) {
    lista.push({
      id: `reposicao:${rep.reposicao!.id}`,
      tipo: 'REPOSICAO',
      titulo: `Entrega do pedido ${rep.numero_pedido}${rep.entregue_em ? ` em ${diaMes(rep.entregue_em)}` : ''}`,
      detalhe: textoReposicao(rep),
      acao: 'VER_NA_LOJA',
      rotulo: 'Ver na loja',
      feita: false,
    });
  }
  return lista;
}

export function resumoOportunidades(l: Oportunidade[]): string {
  const abertas = l.filter((o) => !o.feita).length;
  if (!abertas) return 'Tudo o que apareceu aqui já está encaminhado.';
  return abertas === 1 ? '1 ponto para olhar nesta loja' : `${abertas} pontos para olhar nesta loja`;
}
