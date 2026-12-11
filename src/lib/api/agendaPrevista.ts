import { isAxiosError } from 'axios';
import { apiClient } from './client';

/** Uma loja do roteiro previsto de um dia futuro (GET /agenda-prevista, tarefa #308). */
export interface VisitaPrevista {
  agenda_visita_id: string;
  data: string;
  sequencia: number | null;
  horario_previsto: string | null;
  obrigatoria: boolean;
  ponto_venda: {
    id: string;
    fantasia: string | null;
    razao_social: string | null;
    codigo_externo: string | null;
    endereco: string | null;
    numero: string | null;
    bairro: string | null;
  };
  tipo_visita: string | null;
  objetivo_visita: string | null;
}

/**
 * As OS da agenda só nascem no dia, às 05:00; o roteiro dos próximos dias vem das regras da agenda.
 * API sem o endpoint (versão antiga) devolve 404: a Agenda mostra só as OS que já existem.
 */
export async function buscarAgendaPrevista(de: string, ate: string): Promise<VisitaPrevista[]> {
  try {
    const { data } = await apiClient.get<{ agenda_prevista: VisitaPrevista[] }>('/agenda-prevista', { params: { de, ate } });
    return data.agenda_prevista;
  } catch (err) {
    if (isAxiosError(err) && err.response?.status === 404) return [];
    throw err;
  }
}
