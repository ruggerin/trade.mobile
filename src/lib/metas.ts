import type { IndicadorMeta, MetaDoVendedor, ResultadoIndicador } from './api/metas';

// Ritmo e situação da meta (docs/123 §4, protótipo "Metas e ficha do cliente"). O ritmo é a fração
// dos dias úteis do mês já passados: onde a barra deveria estar hoje. Dia útil = segunda a sexta,
// fora os feriados. Os feriados vêm da API (docs/177 §B: o calendário da empresa ou, sem ele, os
// nacionais) junto com as metas e ficam no cache; sem a lista (API antiga), os nacionais embutidos.

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
function pascoa(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}

const FIXOS = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];

/** Feriados do mês como a API manda (`[{ data: 'AAAA-MM-DD' }]`); null/undefined = a lista embutida. */
export type FeriadosDoMes = readonly { data: string }[] | null | undefined;

function chaveDia(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function feriado(d: Date, feriados?: FeriadosDoMes): boolean {
  if (feriados) {
    const k = chaveDia(d);
    return feriados.some((f) => f.data === k);
  }
  const mmdd = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (FIXOS.includes(mmdd)) return true;
  const sextaSanta = pascoa(d.getFullYear());
  sextaSanta.setDate(sextaSanta.getDate() - 2);
  return d.getMonth() === sextaSanta.getMonth() && d.getDate() === sextaSanta.getDate();
}

/** Segunda a sexta, fora os feriados (a régua do ritmo; usada também no modo supervisor). */
export function diaUtil(d: Date, feriados?: FeriadosDoMes): boolean {
  return d.getDay() !== 0 && d.getDay() !== 6 && !feriado(d, feriados);
}

export interface DiasUteis {
  total: number;
  passados: number;
  restantes: number;
  /** 0–100: onde a barra deveria estar hoje. 100 em mês fechado. */
  ritmo: number;
  /** Mês ainda em curso em relação a `hoje`. */
  aberto: boolean;
}

/** Dias úteis do mês `periodo` (AAAA-MM) até `hoje`, contando hoje como passado. */
export function diasUteis(periodo: string, hoje: Date, feriados?: FeriadosDoMes): DiasUteis {
  const [ano, mes] = periodo.split('-').map(Number);
  const ultimo = new Date(ano, mes, 0).getDate();
  const chaveHoje = hoje.getFullYear() * 100 + hoje.getMonth() + 1;
  const chaveMes = ano * 100 + mes;
  const ate = chaveMes < chaveHoje ? ultimo : chaveMes > chaveHoje ? 0 : hoje.getDate();
  let total = 0;
  let passados = 0;
  for (let dia = 1; dia <= ultimo; dia++) {
    const d = new Date(ano, mes - 1, dia);
    if (!diaUtil(d, feriados)) continue;
    total++;
    if (dia <= ate) passados++;
  }
  return { total, passados, restantes: total - passados, ritmo: total ? (passados / total) * 100 : 0, aberto: chaveMes >= chaveHoje };
}

export type Situacao = 'batida' | 'no_ritmo' | 'abaixo' | 'nao_batida';

export const SITUACAO_META: Record<Situacao, string> = {
  batida: 'Batida',
  no_ritmo: 'No ritmo',
  abaixo: 'Abaixo do ritmo',
  nao_batida: 'Não batida',
};

/** Tolerância (pontos percentuais) abaixo do ritmo que ainda conta como "no ritmo". */
const FOLGA = 5;

export function situacaoMeta(r: ResultadoIndicador, dias: DiasUteis): Situacao {
  const pct = r.percentual ?? (r.realizado > 0 ? 100 : 0);
  if (pct >= 100) return 'batida';
  if (!dias.aberto) return 'nao_batida';
  return pct >= dias.ritmo - FOLGA ? 'no_ritmo' : 'abaixo';
}

/** Quanto falta por dia útil restante; null se já bateu ou o mês acabou. */
export function faltaPorDia(r: ResultadoIndicador, dias: DiasUteis): number | null {
  const falta = r.previsto - r.realizado;
  if (falta <= 0 || !dias.aberto || dias.restantes === 0) return null;
  return falta / dias.restantes;
}

export function indicadorGeral(metas: MetaDoVendedor[], indicador: IndicadorMeta): ResultadoIndicador | null {
  return metas.find((m) => m.tipo === 'GERAL')?.indicadores.find((i) => i.indicador === indicador) ?? null;
}

export const ROTULO_INDICADOR: Record<IndicadorMeta, string> = {
  valor: 'Valor vendido',
  quantidade: 'Quantidade',
  positivacao: 'Clientes positivados',
  mix: 'Mix de produtos',
  pedidos: 'Pedidos',
};

export function periodoDe(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function percentualBarra(r: ResultadoIndicador): number {
  return Math.max(0, Math.min(100, r.percentual ?? 0));
}
