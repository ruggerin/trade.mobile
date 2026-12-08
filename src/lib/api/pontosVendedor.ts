import { consultaComCache } from '../db/consultasCache';
import type { PontosDaVisitaVendedor, PontuacaoVendedor, RankingVendedor } from '../../types/api';
import { apiClient } from './client';

// Pontos do vendedor (docs/162). Calculados no servidor; o app só mostra. As leituras guardam a
// última resposta no aparelho (docs/122): sem internet a tela abre com ela, e o que o vendedor
// fizer agora conta quando o pedido subir.

export function buscarPontuacaoVendedor(): Promise<PontuacaoVendedor> {
  return consultaComCache('xp-vendedor-eu', async () => {
    const { data } = await apiClient.get<{ pontuacao: PontuacaoVendedor }>('/xp/vendedor/eu');
    return data.pontuacao;
  });
}

export function buscarRankingVendedor(periodo: 'semana' | 'mes'): Promise<RankingVendedor> {
  return consultaComCache(`xp-vendedor-ranking-${periodo}`, async () => {
    const { data } = await apiClient.get<{ ranking: RankingVendedor }>('/xp/vendedor/ranking', { params: { periodo } });
    return data.ranking;
  });
}

/**
 * Pontos de uma visita: pela visita (uuid do servidor) e/ou pelos pedidos dela (uuid do servidor ou
 * do aparelho, para o pedido feito sem internet que ainda não ligou a visita).
 */
export function buscarPontosDaVisita(params: { visita?: string | null; pedidos?: string[] }): Promise<PontosDaVisitaVendedor> {
  const pedidos = (params.pedidos ?? []).slice(0, 20);
  const chave = `xp-vendedor-visita-${params.visita ?? ''}-${pedidos.join(',')}`;
  return consultaComCache(chave, async () => {
    const { data } = await apiClient.get<{ pontos: PontosDaVisitaVendedor }>('/xp/vendedor/visita', {
      params: { visita: params.visita ?? undefined, pedidos: pedidos.length ? pedidos : undefined },
    });
    return data.pontos;
  });
}
