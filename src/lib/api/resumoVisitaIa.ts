import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';
import { erroDoAssistente, type EstadoAssistente } from './assistente';

// Resumo da visita pela IA (docs/198 §1, VISITA_VENDEDOR_RESUMO_IA). A IA só é chamada quando o
// vendedor toca em "Gerar resumo da visita"; o servidor lê os dados da carteira e devolve o texto.
// A chave da IA nunca vem para o app.

export interface SituacaoResumoVisita {
  disponivel: boolean;
  estado: EstadoAssistente;
  mensagem: string | null;
}

export interface ResumoVisita {
  texto: string;
  ponto_venda_id: string;
  gerado_em: string;
  fonte_em: string | null;
  cortada: boolean;
}

/** O cartão aparece? Sem rede, vale a última situação guardada (o cartão não some no carro). */
export function buscarSituacaoResumoVisita(): Promise<SituacaoResumoVisita> {
  return consultaComCache('resumo-visita-ia:situacao', async () => (await apiClient.get<SituacaoResumoVisita>('/resumo-visita-ia/situacao')).data);
}

/** O servidor espera a IA por até 45 s; a folga cobre a rede do celular. */
export const PRAZO_RESUMO_MS = 60_000;

/** Gera o resumo; a falha já vem no estado da tela (sem internet, teto, desligado...). */
export async function gerarResumoVisita(pontoVendaUuid: string): Promise<ResumoVisita> {
  try {
    return (await apiClient.post<ResumoVisita>(`/pontos-venda/${pontoVendaUuid}/resumo-visita-ia`, {}, { timeout: PRAZO_RESUMO_MS })).data;
  } catch (err) {
    throw erroDoAssistente(err);
  }
}
