import type { MotivoNaoCompra, NaoVenda } from '../../types/api';
import { apiClient } from './client';

// Não venda (docs/120): "passei no cliente e não vendeu", com motivo do catálogo da empresa. Ver
// App\Http\Controllers\NaoVendaController — mesmas permissões e a mesma regra de visita do pedido.

export async function listarMotivosNaoCompra(): Promise<MotivoNaoCompra[]> {
  const { data } = await apiClient.get<{ motivos_nao_compra: MotivoNaoCompra[] }>('/motivos-nao-compra', {
    params: { ativo: 1 },
  });
  return data.motivos_nao_compra;
}

// As do próprio vendedor no período (AAAA-MM-DD) — a API já filtra por quem pergunta.
export async function listarMinhasNaoVendas(filtros: { de: string; ate: string }): Promise<NaoVenda[]> {
  const { data } = await apiClient.get<{ nao_vendas: NaoVenda[] }>('/nao-vendas', { params: filtros });
  return data.nao_vendas;
}

export interface RegistrarNaoVendaPayload {
  ponto_venda_uuid: string;
  motivo_nao_compra_uuid: string;
  visita_uuid?: string | null;
  observacao?: string | null;
  // Reenviar com o mesmo uuid devolve a que já existe (200), sem duplicar.
  uuid_aparelho: string;
  registrado_em: string;
}

export async function registrarNaoVenda(payload: RegistrarNaoVendaPayload): Promise<NaoVenda> {
  const { data } = await apiClient.post<{ nao_venda: NaoVenda }>('/nao-vendas', payload);
  return data.nao_venda;
}
