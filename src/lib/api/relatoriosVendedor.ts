import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';

// Relatórios do próprio vendedor (docs/148, Praxis #457). As contas são feitas na API
// (GET /relatorios/vendedor/*), não no aparelho. Sem rede, cada tela abre com a última resposta
// guardada para o mesmo período (docs/122 §2.3); "Escolher datas" só funciona com rede.

export type PeriodoRelatorio = 'hoje' | 'semana' | 'mes' | 'mes_anterior' | 'datas';

export interface FiltroPeriodo {
  periodo: PeriodoRelatorio;
  /** AAAA-MM-DD, só em "datas". */
  de?: string;
  ate?: string;
}

export interface ResumoRelatorios {
  atualizado_em: string;
  periodo: { de: string; ate: string };
  venda: { valor: number; anterior: number; variacao_pct: number | null };
  positivacao: { carteira: number; positivados: number };
  cortes: { disponivel: boolean; valor: number | null; pedidos: number | null };
}

export interface PeriodoDaResposta {
  id: PeriodoRelatorio;
  de: string;
  ate: string;
  rotulo: string;
}

export interface VendaPorPeriodo {
  periodo: PeriodoDaResposta & { em_andamento: boolean; agrupamento: 'hora' | 'dia' | 'semana' | 'mes' };
  anterior: { de: string; ate: string; rotulo: string; valor: number };
  total: { valor: number; pedidos: number; clientes: number; ticket_medio: number | null };
  /** null quando o período anterior é zero (não há como dar %). */
  variacao_pct: number | null;
  serie: { rotulo: string; valor: number; valor_anterior: number | null }[];
  clientes: { id: string; fantasia: string; bairro: string | null; pedidos: number; valor: number; participacao_pct: number | null }[];
}

export interface PositivacaoDoVendedor {
  periodo: PeriodoDaResposta;
  carteira: number;
  positivados: number;
  positivacao_pct: number | null;
  com_pedido: { id: string; fantasia: string; bairro: string | null; valor: number }[];
  sem_pedido: { id: string; fantasia: string; bairro: string | null }[];
}

export interface CortesDoVendedor {
  periodo: PeriodoDaResposta;
  /** false = o ERP ainda não manda o acompanhamento dos pedidos (docs/141). */
  disponivel: boolean;
  total: { valor_cortado: number; pedidos: number; itens: number };
  motivos: { motivo: string; itens: number; valor: number }[];
  pedidos: { id: string; numero: number | null; cliente: string; data: string; itens_cortados: number; valor_cortado: number }[];
}

const chave = (nome: string, f: FiltroPeriodo, hoje: string) => `relatorio:${nome}:${f.periodo}:${f.de ?? ''}:${f.ate ?? ''}:${hoje}`;
const params = (f: FiltroPeriodo) => (f.periodo === 'datas' ? { periodo: f.periodo, de: f.de, ate: f.ate } : { periodo: f.periodo });

// O dia entra na chave do cache: "hoje" de ontem não pode abrir como hoje sem rede.
export function buscarResumoRelatorios(hoje: string): Promise<ResumoRelatorios> {
  return consultaComCache(`relatorio:resumo:${hoje}`, async () => (await apiClient.get<ResumoRelatorios>('/relatorios/vendedor/resumo')).data);
}

export function buscarVendaPorPeriodo(f: FiltroPeriodo, hoje: string): Promise<VendaPorPeriodo> {
  return consultaComCache(chave('vendas', f, hoje), async () => (await apiClient.get<VendaPorPeriodo>('/relatorios/vendedor/vendas', { params: params(f) })).data);
}

export function buscarPositivacao(f: FiltroPeriodo, hoje: string): Promise<PositivacaoDoVendedor> {
  return consultaComCache(chave('positivacao', f, hoje), async () => (await apiClient.get<PositivacaoDoVendedor>('/relatorios/vendedor/positivacao', { params: params(f) })).data);
}

export function buscarCortes(f: FiltroPeriodo, hoje: string): Promise<CortesDoVendedor> {
  return consultaComCache(chave('cortes', f, hoje), async () => (await apiClient.get<CortesDoVendedor>('/relatorios/vendedor/cortes', { params: params(f) })).data);
}
