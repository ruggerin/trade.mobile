import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';

// Motivos da ruptura do trade que ficou fora do pedido (GET /motivos-ruptura-pedido, docs/168).
// Catálogo da empresa, com cache no aparelho (offline-first). Lista vazia = o app usa a padrão
// (lib/rupturasPedido.ts, motivosDisponiveis).

export interface MotivoRupturaPedido {
  id: string;
  descricao: string;
  ativo: boolean;
}

export function listarMotivosRuptura(): Promise<MotivoRupturaPedido[]> {
  return consultaComCache('motivos_ruptura_pedido', async () =>
    (await apiClient.get<{ motivos_ruptura_pedido: MotivoRupturaPedido[] }>('/motivos-ruptura-pedido', { params: { ativo: 1 } })).data.motivos_ruptura_pedido,
  );
}
