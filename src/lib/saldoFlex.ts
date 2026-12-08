import { arredondar } from './campanhasVenda';
import type { PedidoLocal } from './db/filaPedidosVenda';

// Saldo flex no aparelho (docs/153 §2, docs/160; Praxis #443). Espelho de App\Support\SaldoFlex:
// o app calcula sem internet quanto o pedido tira ou devolve do saldo do vendedor e se o saldo
// cobre, e o servidor confere (e é quem lança) no envio. O saldo mostrado já desconta os pedidos que
// estão na fila do aparelho e ainda não chegaram ao servidor.
//
// Valor de um item (fora brinde): (preço − referência) × quantidade, com a referência = preço da
// campanha quando há (desconto de campanha não sai do flex) ou o preço de tabela. Negativo é débito;
// positivo vira crédito × CREDITO_PCT. O pedido lança o líquido. Hoje o Horus é o dono do saldo e
// qualquer desconto sobre a tabela debita (docs/153 §5.2 e §5.3, decisões pendentes).

export type ModoSemSaldo = 'AUTORIZA' | 'IMPEDE';

export interface PoliticaFlex {
  habilitado: boolean;
  credito_pct: number;
  limite_negativo: number;
  sem_saldo: ModoSemSaldo;
}

export const POLITICA_DESLIGADA: PoliticaFlex = { habilitado: false, credito_pct: 100, limite_negativo: 0, sem_saldo: 'AUTORIZA' };

export interface ItemParaFlex {
  produtoId: string;
  // Em unidade.
  quantidade: number;
  // Preço por unidade que o item cobra (já com a campanha).
  preco: number;
  precoTabela: number;
  precoCampanha: number | null;
  brinde?: boolean;
}

export interface ContaFlex {
  creditos: number;
  debitos: number;
  liquido: number;
  // Valor de cada item (positivo = volta ao saldo; negativo = sai), por produto.
  itens: Record<string, number>;
}

/** Bruto do item antes do % de crédito: + acima da referência, − abaixo; brinde = 0. */
export function valorBrutoDoItem(i: ItemParaFlex): number {
  if (i.brinde || !(i.quantidade > 0)) return 0;
  const referencia = i.precoCampanha !== null ? i.precoCampanha : i.precoTabela;
  return arredondar((i.preco - referencia) * i.quantidade, 2);
}

/** Valor do item no saldo, já com o % de crédito. */
export function valorDoItem(i: ItemParaFlex, creditoPct: number): number {
  const bruto = valorBrutoDoItem(i);
  return bruto > 0 ? arredondar((bruto * creditoPct) / 100, 2) : bruto;
}

export function calcularFlex(itens: ItemParaFlex[], creditoPct: number): ContaFlex {
  let creditos = 0;
  let debitos = 0;
  const porItem: Record<string, number> = {};
  for (const i of itens) {
    const v = valorDoItem(i, creditoPct);
    if (v > 0) creditos += v;
    else debitos += -v;
    porItem[i.produtoId] = v;
  }
  return { creditos: arredondar(creditos, 2), debitos: arredondar(debitos, 2), liquido: arredondar(creditos - debitos, 2), itens: porItem };
}

export interface AvaliacaoFlex {
  // Saldo antes do pedido (servidor menos a fila do aparelho).
  saldo: number;
  disponivel: number;
  liquido: number;
  saldoApos: number;
  coberto: boolean;
  // O que o envio faz: AUTORIZA vai para autorização; IMPEDE não deixa enviar.
  requerAutorizacao: boolean;
  impedeEnvio: boolean;
  // false = o aparelho ainda não tem o saldo (carregando, erro ou sem internet e sem cache): o flex
  // fica "a conferir no envio" — não trava o item nem o envio e não manda para autorização; o servidor
  // confere com o saldo dele ao receber. Os valores de saldo vêm zerados e a tela não os mostra.
  saldoConhecido: boolean;
}

/**
 * Cobre = líquido ≥ 0 ou saldo + líquido ≥ −limite (com a mesma folga de centavo do servidor).
 * Saldo `null` (não carregado): nada trava nem pede autorização; `saldoConhecido = false`.
 */
export function avaliarFlex(saldo: number | null, liquido: number, politica: PoliticaFlex): AvaliacaoFlex {
  if (saldo === null) {
    return { saldo: 0, disponivel: 0, liquido, saldoApos: 0, coberto: false, requerAutorizacao: false, impedeEnvio: false, saldoConhecido: false };
  }
  const limite = Math.max(0, politica.limite_negativo);
  const saldoApos = arredondar(saldo + liquido, 2);
  const coberto = liquido >= 0 || saldoApos >= -limite - 0.004;
  return {
    saldo: arredondar(saldo, 2),
    disponivel: arredondar(saldo + limite, 2),
    liquido,
    saldoApos,
    coberto,
    requerAutorizacao: !coberto && politica.sem_saldo === 'AUTORIZA',
    impedeEnvio: !coberto && politica.sem_saldo === 'IMPEDE',
    saldoConhecido: true,
  };
}

/** Pedido da fila do aparelho, para descontar do saldo. */
export interface PedidoNaFilaFlex {
  id: string;
  cliente: string;
  criadoEm: string;
  flexLiquido: number | null | undefined;
  orcamento?: boolean;
}

/** O que a fila do aparelho ainda vai lançar (orçamento não entra). */
/** Pedido da fila do aparelho no formato do saldo flex. */
export function filaParaFlex(pedidos: PedidoLocal[]): PedidoNaFilaFlex[] {
  return pedidos.map((p) => ({ id: p.id, cliente: p.pontoVenda.fantasia, criadoEm: p.criadoEm, flexLiquido: p.flex?.liquido ?? null, orcamento: !!p.orcamento }));
}

export function liquidoDaFila(fila: PedidoNaFilaFlex[], excetoId?: string | null): number {
  return arredondar(
    fila.filter((p) => !p.orcamento && p.id !== excetoId).reduce((s, p) => s + (p.flexLiquido ?? 0), 0),
    2,
  );
}

/**
 * Saldo de partida para o pedido na tela: o do servidor, menos a fila do aparelho e, se este pedido
 * já lançou no servidor (pedido aprovado que voltou para edição), sem o lançamento dele — a edição
 * estorna e o reenvio lança de novo.
 */
export function saldoParaOPedido(saldoServidor: number, fila: PedidoNaFilaFlex[], pedidoAtualId: string | null, lancadoDoPedido: number | null): number;
export function saldoParaOPedido(saldoServidor: number | null, fila: PedidoNaFilaFlex[], pedidoAtualId: string | null, lancadoDoPedido: number | null): number | null;
export function saldoParaOPedido(saldoServidor: number | null, fila: PedidoNaFilaFlex[], pedidoAtualId: string | null, lancadoDoPedido: number | null): number | null {
  // Sem o saldo do servidor (nunca carregado) não há de onde partir: o flex fica a conferir no envio.
  if (saldoServidor === null) return null;
  return arredondar(saldoServidor + liquidoDaFila(fila, pedidoAtualId) - (lancadoDoPedido ?? 0), 2);
}

// ——— Extrato ———

export type OrigemMovimento = 'PEDIDO' | 'ESTORNO' | 'AJUSTE' | 'ERP';

/** Movimento como vem de GET /saldo-flex. */
export interface MovimentoFlexApi {
  id: string;
  origem: OrigemMovimento;
  valor: number;
  saldo_apos: number;
  motivo: string | null;
  pedido: { id: string; numero: number | string | null; cliente?: string | null } | null;
  criado_por: { id: string; nome: string } | null;
  detalhe: Record<string, unknown> | null;
  created_at: string;
}

export interface MovimentoExtrato {
  id: string;
  titulo: string;
  texto: string;
  data: string;
  valor: number;
  // No aparelho, ainda não chegou ao servidor ("confere ao enviar").
  local: boolean;
}

const ORIGEM: Record<OrigemMovimento, string> = { PEDIDO: 'Pedido', ESTORNO: 'Estorno', AJUSTE: 'Ajuste do gestor', ERP: 'Carga do ERP' };

const ddmm = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${`${d.getDate()}`.padStart(2, '0')}/${`${d.getMonth() + 1}`.padStart(2, '0')}`;
};

const numeroPedido = (n: number | string | null | undefined) => (n === null || n === undefined ? '' : ` ${Number(n).toLocaleString('pt-BR')}`);

export function movimentoParaExtrato(m: MovimentoFlexApi): MovimentoExtrato {
  const cliente = m.pedido?.cliente ? ` · ${m.pedido.cliente}` : '';
  const titulo =
    m.origem === 'PEDIDO' || m.origem === 'ESTORNO'
      ? `${m.origem === 'ESTORNO' ? 'Estorno do pedido' : 'Pedido'}${numeroPedido(m.pedido?.numero)}${cliente}`
      : ORIGEM[m.origem] ?? m.origem;
  const texto = [m.motivo, m.origem === 'AJUSTE' && m.criado_por ? m.criado_por.nome : null, m.detalhe?.forcado ? 'autorizado pelo gestor' : null].filter(Boolean).join(' · ');
  return { id: m.id, titulo, texto: texto || (m.valor >= 0 ? 'entrada no saldo' : 'saída do saldo'), data: ddmm(m.created_at), valor: m.valor, local: false };
}

export function pedidoDaFilaParaExtrato(p: PedidoNaFilaFlex): MovimentoExtrato | null {
  if (p.orcamento || !p.flexLiquido || Math.abs(p.flexLiquido) < 0.005) return null;
  return {
    id: `fila:${p.id}`,
    titulo: `Pedido no aparelho · ${p.cliente}`,
    texto: p.flexLiquido < 0 ? 'desconto abaixo da tabela' : 'venda acima da tabela',
    data: ddmm(p.criadoEm),
    valor: p.flexLiquido,
    local: true,
  };
}

export type FiltroExtrato = 'todos' | 'saidas' | 'entradas';

/** Fila do aparelho primeiro (é o mais novo), depois o extrato do servidor; com o filtro. */
export function montarExtrato(movimentos: MovimentoFlexApi[], fila: PedidoNaFilaFlex[], filtro: FiltroExtrato): MovimentoExtrato[] {
  const locais = fila.map(pedidoDaFilaParaExtrato).filter((m): m is MovimentoExtrato => m !== null);
  const todos = [...locais, ...movimentos.map(movimentoParaExtrato)];
  if (filtro === 'saidas') return todos.filter((m) => m.valor < 0);
  if (filtro === 'entradas') return todos.filter((m) => m.valor > 0);
  return todos;
}

/** "volta 50% do acréscimo" / "não volta" — a linha da regra no extrato. */
export function textoCredito(pct: number): string {
  if (pct <= 0) return 'não volta ao saldo';
  return pct >= 100 ? 'volta todo o acréscimo' : `volta ${arredondar(pct, 2).toLocaleString('pt-BR')}% do acréscimo`;
}
