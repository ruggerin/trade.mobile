import { consultaComCache } from '../db/consultasCache';
import type { CampanhaVendaApp } from '../campanhasVenda';
import { apiClient } from './client';

// Campanhas de venda no aparelho (docs/160 §3). GET /campanhas-venda/sincronizar traz as campanhas
// de hoje e dos próximos dias com os produtos e clientes já resolvidos; a última resposta fica no
// aparelho (junto do catálogo de venda) e o pedido calcula a faixa e o brinde sem internet. O
// servidor confere de novo ao receber.

export interface CampanhasSincronizadas {
  habilitado: boolean;
  hoje: string;
  campanhas: CampanhaVendaApp[];
}

export const CHAVE_CAMPANHAS_VENDA = 'campanhas-venda';

export function buscarCampanhasVenda(): Promise<CampanhasSincronizadas> {
  return consultaComCache(CHAVE_CAMPANHAS_VENDA, async () => {
    const { data } = await apiClient.get<CampanhasSincronizadas>('/campanhas-venda/sincronizar');
    return data;
  });
}
