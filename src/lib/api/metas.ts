import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';

// Meta × realizado do vendedor no mês (docs/123 §4): a meta vem do ERP e o realizado é calculado
// na API pelos pedidos faturados (GET /api/metas). Só leitura; sem rede, a última resposta do mês.

export type IndicadorMeta = 'valor' | 'quantidade' | 'positivacao' | 'mix' | 'pedidos';

export interface ResultadoIndicador {
  indicador: IndicadorMeta;
  previsto: number;
  realizado: number;
  /** null quando o previsto é zero. */
  percentual: number | null;
}

export interface MetaDoVendedor {
  uuid: string;
  tipo: 'GERAL' | 'DEPARTAMENTO' | 'SECAO' | 'PRODUTO';
  /** Departamento, seção ou produto; null na meta geral. */
  item: string | null;
  /** Só os indicadores que têm previsto. */
  indicadores: ResultadoIndicador[];
}

export interface MetasDoMes {
  periodo: string;
  vendedor: { uuid: string; codigo: string; nome: string } | null;
  metas: MetaDoVendedor[];
  /** Feriados do mês para o ritmo (docs/177 §B); ausente em API antiga. */
  feriados?: { data: string; nome: string }[];
}

/** Metas do próprio vendedor; `periodo` no formato AAAA-MM (padrão: mês atual na API). */
export function buscarMinhasMetas(periodo: string): Promise<MetasDoMes> {
  return consultaComCache(`metas:${periodo}`, async () => (await apiClient.get<MetasDoMes>('/metas', { params: { periodo } })).data);
}
