import axios from 'axios';
import { lerConsultaCache, salvarConsultaCache } from '../db/consultasCache';
import type { AcaoEtapa, MinhaAcao, RespostaMinhasAcoes } from '../minhasAcoes';
import { redeComPrazo } from '../redeComPrazo';
import { apiClient } from './client';

// "Minhas ações" (docs/172 §3): GET /minhas-acoes, guardado por usuário para abrir sem internet, e
// POST /minhas-acoes/{etapa} com a movimentação que a fila offline guardou.

function chave(usuarioId: string): string {
  return `minhas-acoes:${usuarioId}`;
}

export const MINHAS_ACOES_DESLIGADO: RespostaMinhasAcoes = {
  habilitado: false,
  hoje: '',
  gerado_em: '',
  resumo: { abertas: 0, atrasadas: 0, hoje: 0, concluidas: 0 },
  abertas: [],
  concluidas: [],
};

/** Sem rede e sem nada guardado: null (a tela diz que precisa conectar uma vez). */
export async function buscarMinhasAcoes(usuarioId: string): Promise<RespostaMinhasAcoes | null> {
  const lerCache = () => lerConsultaCache<RespostaMinhasAcoes>(chave(usuarioId));
  try {
    return await redeComPrazo({
      rede: async () => (await apiClient.get<RespostaMinhasAcoes>('/minhas-acoes')).data,
      salvar: (d) => salvarConsultaCache(chave(usuarioId), d),
      lerCache,
    });
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 403 && (err.response.data as { codigo?: string } | undefined)?.codigo === 'PLANO_ACAO_NO_APP_DESLIGADO') {
      return MINHAS_ACOES_DESLIGADO;
    }
    if (axios.isAxiosError(err) && err.response) throw err;
    return lerCache().catch(() => null);
  }
}

export interface MovimentoPayload {
  acao: AcaoEtapa;
  uuid_aparelho: string;
  observacao?: string | null;
  motivo?: string | null;
  fotos?: string[];
  pedido_uuid?: string | null;
  pedido_uuid_aparelho?: string | null;
  visita_uuid?: string | null;
  registrado_em: string;
}

export async function enviarMovimento(etapaId: string, p: MovimentoPayload): Promise<MinhaAcao> {
  const form = new FormData();
  form.append('acao', p.acao);
  form.append('uuid_aparelho', p.uuid_aparelho);
  form.append('registrado_em', p.registrado_em);
  if (p.observacao) form.append('observacao', p.observacao);
  if (p.motivo) form.append('motivo', p.motivo);
  if (p.pedido_uuid) form.append('pedido_uuid', p.pedido_uuid);
  if (p.pedido_uuid_aparelho) form.append('pedido_uuid_aparelho', p.pedido_uuid_aparelho);
  if (p.visita_uuid) form.append('visita_uuid', p.visita_uuid);
  (p.fotos ?? []).forEach((uri, i) => {
    const nome = uri.split('/').pop() ?? `foto-${i + 1}.jpg`;
    const extensao = /\.(\w+)$/.exec(nome)?.[1]?.toLowerCase();
    form.append('fotos[]', { uri, name: nome, type: `image/${extensao === 'jpg' || !extensao ? 'jpeg' : extensao}` } as unknown as Blob);
  });
  const { data } = await apiClient.post<{ etapa: MinhaAcao }>(`/minhas-acoes/${etapaId}`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 90_000,
  });
  return data.etapa;
}
