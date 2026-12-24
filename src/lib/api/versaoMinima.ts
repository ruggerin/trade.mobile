import { apiClient } from './client';

export interface RespostaVersaoMinima {
  versao_minima: string | null;
  abaixo_da_minima: boolean;
  mensagem: string | null;
}

/**
 * GET /app/versao-minima (docs/201). Pública: sem token devolve só a mínima do ambiente; com o
 * token do app, a da empresa. O interceptor do apiClient já lê o cabeçalho X-App-Versao-Minima e
 * bloqueia se for o caso; quem chama só precisa disparar a consulta.
 */
export async function consultarVersaoMinima(): Promise<RespostaVersaoMinima> {
  const { data } = await apiClient.get<RespostaVersaoMinima>('/app/versao-minima', { timeout: 6000 });
  return data;
}
