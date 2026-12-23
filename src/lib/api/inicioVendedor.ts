import { consultaComCache } from '../db/consultasCache';
import type { PendenciasCadastro } from '../pendenciasCadastro';
import { apiClient } from './client';

// Pendências de cadastro e financeiro do Início do vendedor (docs/194 §4):
// GET /inicio-vendedor/pendencias-cadastro. Sem rede, a última resposta guardada no aparelho.
// `ligado: false` (INICIO_VENDEDOR_PENDENCIAS_CADASTRO desligado) = o Início fica como antes.
export function buscarPendenciasCadastro(usuarioId: string | number): Promise<PendenciasCadastro> {
  return consultaComCache(`inicio:pendencias-cadastro:${usuarioId}`, async () => (await apiClient.get<PendenciasCadastro>('/inicio-vendedor/pendencias-cadastro')).data);
}
