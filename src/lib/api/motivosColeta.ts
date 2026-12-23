import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';

// Motivos da "Só coleta" no desfecho da visita (docs/195): catálogo da empresa, guardado no
// aparelho (offline-first). Vazio = o app usa a lista fixa de antes (COLETAS).

export interface MotivoColeta {
  id: string;
  descricao: string;
  ativo?: boolean;
}

export function listarMotivosColeta(): Promise<MotivoColeta[]> {
  return consultaComCache('motivos-coleta', async () => {
    const { data } = await apiClient.get<{ motivos_coleta: MotivoColeta[] }>('/motivos-coleta', { params: { ativo: 1 } });
    return data.motivos_coleta;
  });
}
