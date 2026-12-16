import type { OrdemServico } from '../types/api';
import { diaLocalISO } from './prazoAgenda';

/**
 * Agenda de outros dias (tarefa #308): a faixa da semana da Agenda navega de 30 dias para trás até
 * 14 para frente. Datas sempre como dia calendário local do aparelho (YYYY-MM-DD).
 */
export const DIAS_PARA_TRAS = 30;
export const DIAS_PARA_FRENTE = 14;

export type TipoDia = 'passado' | 'hoje' | 'futuro';

function paraData(dia: string): Date {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(a, m - 1, d);
}

export function somarDias(dia: string, n: number): string {
  const d = paraData(dia);
  d.setDate(d.getDate() + n);
  return diaLocalISO(d);
}

/** Dias de `de` até `ate` (positivo = `ate` depois). */
export function diferencaDias(de: string, ate: string): number {
  return Math.round((paraData(ate).getTime() - paraData(de).getTime()) / 86_400_000);
}

/** Segunda-feira da semana do dia. */
export function inicioDaSemana(dia: string): string {
  return somarDias(dia, -((paraData(dia).getDay() + 6) % 7));
}

export function tipoDoDia(dia: string, hoje: string): TipoDia {
  return dia < hoje ? 'passado' : dia > hoje ? 'futuro' : 'hoje';
}

export function dentroDoLimite(dia: string, hoje: string): boolean {
  const d = diferencaDias(hoje, dia);
  return d >= -DIAS_PARA_TRAS && d <= DIAS_PARA_FRENTE;
}

/** Dia calendário local de um instante ISO (a API manda UTC). */
export function diaDoInstante(iso: string): string {
  return diaLocalISO(new Date(iso));
}

/** OS cujo prazo cobre o dia — a mesma regra do filtro prazo_de/prazo_ate da API. */
export function ordensDoDia(ordens: OrdemServico[], dia: string): OrdemServico[] {
  return ordens.filter((os) => diaDoInstante(os.prazo_inicio) <= dia && diaDoInstante(os.prazo_fim) >= dia);
}

const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export function diaSemanaCurto(dia: string): string {
  return DIAS_CURTOS[paraData(dia).getDay()];
}

export function diaDoMes(dia: string): number {
  return paraData(dia).getDate();
}

export function ddmm(dia: string): string {
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}

/**
 * Subtítulo da Agenda com o dia escolhido (tarefa #600; o título é sempre "Agenda"):
 * "Hoje · terça, 16/12", "Ontem · segunda, 15/12", "Amanhã · quarta, 17/12" ou "Quinta, 18/12".
 */
export function rotuloDoDia(dia: string, hoje: string): string {
  const d = diferencaDias(hoje, dia);
  const data = `${DIAS_SEMANA[paraData(dia).getDay()]}, ${ddmm(dia)}`;
  const relativo = d === 0 ? 'Hoje' : d === -1 ? 'Ontem' : d === 1 ? 'Amanhã' : null;
  return relativo ? `${relativo} · ${data}` : data.charAt(0).toUpperCase() + data.slice(1);
}
