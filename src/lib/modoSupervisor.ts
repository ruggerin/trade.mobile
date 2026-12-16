import type { CorteDoItem, LinhaRanking, OcorrenciaCorte, PeriodoEquipe, RankingEquipe } from './api/equipeVendas';
import { diaUtil, diasUteis, type FeriadosDoMes } from './metas';
import type { Usuario } from '../types/api';

// Modo supervisor no app (docs/149, Praxis #444, decisão 4 do protótipo V2): quem tem
// pedidos_venda.aprovar abre num Início próprio, com Autorizações, Equipe e Cortes da equipe.

/** Aprova pedido: o perfil tem pedidos_venda.aprovar (ADMIN sempre), com o módulo contratado. */
export function podeAprovarPedido(usuario: Usuario | null): boolean {
  if (!usuario?.empresa?.pedidos_venda_habilitado) return false;
  if (usuario.user_type === 'ADMIN') return true;
  return usuario.perfil?.permissoes?.includes('pedidos_venda.aprovar') ?? false;
}

/**
 * O app abre no Início do supervisor: aprova pedido e usa o app de vendas — empresa só de vendas ou
 * perfil marcado "Usar o app como vendedor" (a mesma condição do modo vendas, sem exigir que ele
 * emita pedido). Em empresa com trade, o gestor sem essa marca segue no app de sempre: o modo
 * promotor não muda.
 */
export function modoSupervisor(usuario: Usuario | null): boolean {
  if (!podeAprovarPedido(usuario)) return false;
  return usuario?.empresa?.trade_habilitado === false || (usuario?.perfil?.permissoes?.includes('pedidos_venda.modo_vendedor') ?? false);
}

function data(iso: string): Date {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(a, m - 1, d);
}

function chave(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Dias úteis de `de` a `ate` (AAAA-MM-DD), os dois inclusive. */
export function diasUteisEntre(de: string, ate: string, feriados?: FeriadosDoMes): number {
  let n = 0;
  for (let d = data(de); chave(d) <= ate; d.setDate(d.getDate() + 1)) {
    if (diaUtil(d, feriados)) n++;
  }
  return n;
}

export interface RegraDoPeriodo {
  /** Parte da meta do mês que cabe no período (0–1); null = o período não tem dia útil. */
  fracaoDaMeta: number | null;
  /** 0–100: onde a equipe deveria estar hoje dentro do período. */
  esperado: number;
  texto: string;
}

/**
 * A meta é mensal (metas_vendedor). Hoje e semana usam a parte dela pelos dias úteis, a mesma régua
 * do ritmo das metas do vendedor: hoje = 1 dia útil do mês (esperado 100%, é a meta do dia); semana =
 * os dias úteis de segunda a domingo dentro do mês (o servidor já corta no dia 1), esperado = os que
 * já passaram, contando hoje.
 */
export function regraDoPeriodo(r: Pick<RankingEquipe, 'periodo' | 'mes' | 'inicio' | 'hoje' | 'feriados'>): RegraDoPeriodo {
  const hoje = data(r.hoje);
  const doMes = diasUteis(r.mes, hoje, r.feriados);
  if (r.periodo === 'mes') {
    return { fracaoDaMeta: 1, esperado: Math.round(doMes.ritmo), texto: `esperado até hoje: ${Math.round(doMes.ritmo)}%` };
  }
  if (r.periodo === 'hoje') {
    if (!diaUtil(hoje, r.feriados) || doMes.total === 0) return { fracaoDaMeta: null, esperado: 0, texto: 'hoje não é dia útil' };
    return { fracaoDaMeta: 1 / doMes.total, esperado: 100, texto: 'meta do dia' };
  }
  const domingo = new Date(data(r.inicio));
  domingo.setDate(domingo.getDate() + ((7 - domingo.getDay()) % 7));
  const fimDoMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
  const fim = chave(domingo < fimDoMes ? domingo : fimDoMes);
  const daSemana = diasUteisEntre(r.inicio, fim, r.feriados);
  if (daSemana === 0 || doMes.total === 0) return { fracaoDaMeta: null, esperado: 0, texto: 'semana sem dia útil' };
  const passados = diasUteisEntre(r.inicio, r.hoje, r.feriados);
  const esperado = Math.round((passados / daSemana) * 100);
  return { fracaoDaMeta: daSemana / doMes.total, esperado, texto: `esperado até hoje: ${esperado}%` };
}

export interface LinhaEquipe extends LinhaRanking {
  posicao: number;
  metaPeriodo: number | null;
  /** % da meta do período; null sem meta. */
  pct: number | null;
  /** Abaixo do esperado até hoje. */
  atrasado: boolean;
  positivacaoPct: number | null;
}

/** Ranking por % da meta do período (maior primeiro); sem meta vai para o fim, pelo vendido. */
export function linhasDaEquipe(r: RankingEquipe, regra: RegraDoPeriodo): LinhaEquipe[] {
  return r.vendedores
    .map((v) => {
      const metaPeriodo = v.meta_mes && regra.fracaoDaMeta !== null ? Math.round(v.meta_mes * regra.fracaoDaMeta * 100) / 100 : null;
      const pct = metaPeriodo ? Math.round((v.vendido / metaPeriodo) * 100) : null;
      return {
        ...v,
        posicao: 0,
        metaPeriodo,
        pct,
        atrasado: pct !== null && pct < regra.esperado,
        positivacaoPct: v.carteira > 0 ? Math.round((v.positivados / v.carteira) * 100) : null,
      };
    })
    .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.vendido - a.vendido || (a.vendedor.nome ?? '').localeCompare(b.vendedor.nome ?? ''))
    .map((v, i) => ({ ...v, posicao: i + 1 }));
}

/** "JP" de "Juliana Prado"; "?" sem nome. */
export function iniciais(nome: string | null): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

const qtd = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/** "Óleo 900 ml: pediu 60, saíram 24 (Falta no Winthor)". */
export function textoDoCorte(c: CorteDoItem): string {
  const saiu = c.quantidade_atendida ?? Math.max(0, c.quantidade_pedida - c.quantidade_cortada);
  const base = `${c.produto ?? 'Produto'}: pediu ${qtd(c.quantidade_pedida)}, ${saiu === 0 ? 'cortado inteiro' : `saíram ${qtd(saiu)}`}`;
  return c.motivo ? `${base} (${c.motivo})` : base;
}

export type FiltroCortes = 'todos' | 'BLOQUEADO' | 'CORTE';

export function filtrarCortes(itens: OcorrenciaCorte[], filtro: FiltroCortes): OcorrenciaCorte[] {
  return filtro === 'todos' ? itens : itens.filter((i) => i.tipo === filtro);
}

// --- Recusa: motivo obrigatório (o vendedor vê) ---

/** Atalhos de texto para o motivo; "Outro" pede que ele escreva. O servidor só exige um texto. */
export const MOTIVOS_RECUSA = ['Preço abaixo da política', 'Cliente com atraso', 'Item já está em promoção', 'Outro'] as const;

/** O texto que vai como motivo, ou null se ainda falta escrever. */
export function motivoDaRecusa(escolhido: string | null, observacao: string): string | null {
  const obs = observacao.trim();
  if (!escolhido) return null;
  if (escolhido === 'Outro') return obs || null;
  return obs ? `${escolhido}: ${obs}` : escolhido;
}

/** "há 12 min", "há 3 h", "ontem", "02/12". */
export function haQuanto(iso: string | null, agora: Date = new Date()): string {
  if (!iso) return '';
  const quando = new Date(iso);
  const min = Math.max(0, Math.floor((agora.getTime() - quando.getTime()) / 60_000));
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60 && quando.getDate() === agora.getDate()) return `há ${Math.floor(min / 60)} h`;
  const ontem = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1);
  if (chave(quando) === chave(ontem)) return 'ontem';
  return `${String(quando.getDate()).padStart(2, '0')}/${String(quando.getMonth() + 1).padStart(2, '0')}`;
}

/** Último pedido: "10:42" hoje, "ontem", "02/12"; "sem pedido". */
export function ultimoPedido(iso: string | null, agora: Date = new Date()): string {
  if (!iso) return 'sem pedido';
  const quando = new Date(iso);
  if (chave(quando) === chave(agora)) return quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return haQuanto(iso, agora);
}

export const ROTULO_PERIODO: Record<PeriodoEquipe, string> = { hoje: 'Hoje', semana: 'Semana', mes: 'Mês' };

/** Segundos para desfazer a decisão antes de ela ir ao servidor (o servidor não desfaz depois). */
export const SEGUNDOS_PARA_DESFAZER = 5;
