import type { MotivoNaoCompra, NaoVenda } from '../../types/api';
import { dataLocal } from '../acompanhamentos';
import { escrever, getDatabase } from '../db/database';
import { listarNaoVendasLocais } from '../db/filaNaoVendas';
import { redeComPrazo } from '../redeComPrazo';
import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';

// Não venda (docs/120): "passei no cliente e não vendeu", com motivo do catálogo da empresa. Ver
// App\Http\Controllers\NaoVendaController — mesmas permissões e a mesma regra de visita do pedido.
// Funciona sem internet: motivos guardados no aparelho e registro na fila (lib/filaNaoVendas.ts).

const CACHE_MOTIVOS = 'motivos_nao_compra';

async function lerMotivos(): Promise<MotivoNaoCompra[] | null> {
  const db = await getDatabase();
  const linha = await db.getFirstAsync<{ dados: string }>('SELECT dados FROM condicoes_pagamento WHERE id = ?', [CACHE_MOTIVOS]);
  return linha ? (JSON.parse(linha.dados) as MotivoNaoCompra[]) : null;
}

async function salvarMotivos(motivos: MotivoNaoCompra[]): Promise<void> {
  await escrever('INSERT OR REPLACE INTO condicoes_pagamento (id, dados, atualizado_em) VALUES (?, ?, ?)', [CACHE_MOTIVOS, JSON.stringify(motivos), new Date().toISOString()]);
}

export async function listarMotivosNaoCompra(): Promise<MotivoNaoCompra[]> {
  return redeComPrazo({
    rede: async () => (await apiClient.get<{ motivos_nao_compra: MotivoNaoCompra[] }>('/motivos-nao-compra', { params: { ativo: 1 } })).data.motivos_nao_compra,
    salvar: salvarMotivos,
    lerCache: lerMotivos,
  });
}

/**
 * As do próprio vendedor no período (AAAA-MM-DD) — a API já filtra por quem pergunta — somadas às
 * que ainda estão na fila do aparelho. Sem rede, só as da fila.
 */
export async function listarMinhasNaoVendas(filtros: { de: string; ate: string }, usuarioId?: string | null): Promise<NaoVenda[]> {
  const locais = usuarioId ? (await listarNaoVendasLocais(usuarioId)).filter((n) => n.status === 'PENDENTE') : [];
  let doServidor: NaoVenda[] = [];
  try {
    doServidor = await consultaComCache(`nao-vendas:${filtros.de}:${filtros.ate}`, async () =>
      (await apiClient.get<{ nao_vendas: NaoVenda[] }>('/nao-vendas', { params: filtros })).data.nao_vendas,
    );
  } catch (err) {
    if (!locais.length) throw err;
  }
  const jaNoServidor = new Set(doServidor.map((n) => n.uuid_aparelho).filter(Boolean));
  const daFila: NaoVenda[] = locais
    .filter((n) => !jaNoServidor.has(n.id) && dataLocal(new Date(n.payload.registrado_em)) >= filtros.de && dataLocal(new Date(n.payload.registrado_em)) <= filtros.ate)
    .map((n) => ({
      id: n.id,
      uuid_aparelho: n.id,
      ponto_venda: n.cliente,
      motivo: n.motivo,
      observacao: n.payload.observacao ?? null,
      registrado_em: n.payload.registrado_em,
    }));
  return [...doServidor, ...daFila];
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
