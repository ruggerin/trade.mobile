import { consultaComCache } from '../db/consultasCache';
import type { CaixaComunicados, Comunicado } from '../comunicados';
import { apiClient } from './client';

// Caixa de comunicados do app (docs/155 §4.1). A lista inteira (com o histórico) fica guardada no
// aparelho por usuário: a caixa, o sino e o comunicado que pede confirmação abrem sem internet.

export function chaveCaixa(usuarioId: string): string {
  return `comunicados-caixa:${usuarioId}`;
}

/** Vigentes, vencidos e encerrados (`historico=1`): o filtro "Todos" mostra o histórico. */
export function buscarCaixaComunicados(usuarioId: string): Promise<CaixaComunicados> {
  return consultaComCache(chaveCaixa(usuarioId), async () => {
    const { data } = await apiClient.get<CaixaComunicados>('/comunicados/caixa', { params: { historico: 1 } });
    return data;
  });
}

export async function buscarComunicado(id: string): Promise<Comunicado> {
  const { data } = await apiClient.get<{ comunicado: Comunicado }>(`/comunicados/caixa/${id}`);
  return data.comunicado;
}

/** `em` = hora em que a pessoa leu no aparelho (a fila manda depois quando estava sem internet). */
export async function marcarComunicadoLido(id: string, em: string): Promise<Comunicado> {
  const { data } = await apiClient.post<{ comunicado: Comunicado }>(`/comunicados/caixa/${id}/lido`, { em });
  return data.comunicado;
}

export async function confirmarComunicado(id: string, em: string): Promise<Comunicado> {
  const { data } = await apiClient.post<{ comunicado: Comunicado }>(`/comunicados/caixa/${id}/confirmar`, { em });
  return data.comunicado;
}
