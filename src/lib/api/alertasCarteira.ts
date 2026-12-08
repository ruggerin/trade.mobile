import { lerConsultaCache, salvarConsultaCache } from '../db/consultasCache';
import { DO_TRADE_VAZIO, juntarDoTrade, type DoTrade, type RespostaDoTrade } from '../doTrade';
import { redeComPrazo } from '../redeComPrazo';
import { apiClient } from './client';

// "Do trade na sua carteira" (docs/159): GET /alertas/carteira com `?versao=` da lista guardada. Sem
// internet, a última lista guardada no aparelho (por usuário).

function chave(usuarioId: string): string {
  return `alertas-carteira:${usuarioId}`;
}

export function buscarDoTrade(usuarioId: string): Promise<DoTrade> {
  const lerCache = () => lerConsultaCache<DoTrade>(chave(usuarioId));
  return redeComPrazo({
    rede: async () => {
      const guardado = await lerCache().catch(() => null);
      const { data } = await apiClient.get<RespostaDoTrade>('/alertas/carteira', {
        params: guardado?.versao ? { versao: guardado.versao } : undefined,
      });
      return juntarDoTrade(data, guardado);
    },
    salvar: (dados) => salvarConsultaCache(chave(usuarioId), dados),
    lerCache,
  }).catch(async () => (await lerCache().catch(() => null)) ?? DO_TRADE_VAZIO);
}
