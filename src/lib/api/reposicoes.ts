import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';

// Reposição depois da entrega (docs/173 §2, Praxis #429): o pedido do ERP entregue na loja vira
// "Repor o que chegou" na visita do promotor. GET /reposicoes com cache no aparelho (a rota abre
// sem internet com a última lista); a conclusão vai pela fila (lib/filaReposicoes.ts).

export type SituacaoItemReposicao = 'REPOSTO' | 'NAO_DEU';

export interface ItemReposicao {
  id: string;
  produto_id: string | null;
  codigo_externo_produto: string | null;
  descricao: string;
  quantidade: number | null;
  situacao: SituacaoItemReposicao | null;
  motivo: string | null;
  motivo_texto: string | null;
}

export interface Reposicao {
  id: string;
  ponto_venda_id: string;
  ponto_venda: string | null;
  status: 'ABERTA' | 'CONCLUIDA';
  atrasada: boolean;
  modo: 'PROXIMA_VISITA' | 'VISITA_EXTRA';
  continuacao: boolean;
  entregue_em: string;
  prazo: string;
  exige_foto: boolean;
  pedido: { id: string; numero: string; numero_nf: string | null; vendedor: string | null } | null;
  ordem_servico_id: string | null;
  usuario: { id: string; nome: string } | null;
  concluida_em: string | null;
  concluida_por: { id: string; nome: string } | null;
  tem_foto: boolean;
  itens: ItemReposicao[];
  /**
   * Onde encaixar a visita extra na rota de hoje (docs/189 §4, REPOSICAO_SUGERIR_ENCAIXE): a API
   * manda só para o promotor, sobre a rota dele. Ausente = parâmetro desligado (ou API antiga);
   * null = sem sugestão (loja sem coordenadas, rota sem coordenadas ou loja já na rota).
   */
  encaixe?: EncaixeReposicao | null;
}

export interface EncaixeReposicao {
  depois_de: number;
  antes_de: number | null;
  km_a_mais: number;
  /** "entre a 2ª e a 3ª loja · +1,8 km" */
  texto: string;
}

export interface MotivoReposicao {
  codigo: string;
  rotulo: string;
}

export interface ListaReposicoes {
  reposicoes: Reposicao[];
  motivos: MotivoReposicao[];
  ligada: boolean;
}

/** Motivos do "Não deu" quando o servidor ainda não respondeu (mesma lista da API). */
export const MOTIVOS_PADRAO: MotivoReposicao[] = [
  { codigo: 'DEPOSITO', rotulo: 'Ainda no depósito da loja' },
  { codigo: 'SEM_ESPACO', rotulo: 'Sem espaço na gôndola' },
  { codigo: 'NAO_VEIO', rotulo: 'Não veio na entrega' },
  { codigo: 'LOJA_NAO_DEIXOU', rotulo: 'Loja não deixou repor' },
];

export function listarReposicoes(): Promise<ListaReposicoes> {
  return consultaComCache('reposicoes', async () => {
    const { data } = await apiClient.get<ListaReposicoes>('/reposicoes', { timeout: 20_000 });
    return data;
  });
}

export interface ConcluirReposicaoPayload {
  uuid_aparelho: string;
  visita_id: string | null;
  concluida_em: string;
  itens: { id: string; situacao: SituacaoItemReposicao; motivo: string | null }[];
}

/** POST multipart (a foto vai junto). Reenviar com o mesmo uuid_aparelho não duplica. */
export async function concluirReposicao(id: string, payload: ConcluirReposicaoPayload, fotoUri: string | null): Promise<{ reposicao: Reposicao; concluida_agora: boolean }> {
  const form = new FormData();
  form.append('uuid_aparelho', payload.uuid_aparelho);
  if (payload.visita_id) form.append('visita_id', payload.visita_id);
  form.append('concluida_em', payload.concluida_em);
  payload.itens.forEach((item, i) => {
    form.append(`itens[${i}][id]`, item.id);
    form.append(`itens[${i}][situacao]`, item.situacao);
    if (item.motivo) form.append(`itens[${i}][motivo]`, item.motivo);
  });
  if (fotoUri) {
    const nome = fotoUri.split('/').pop() ?? 'gondola.jpg';
    form.append('foto', { uri: fotoUri, name: nome, type: 'image/jpeg' } as unknown as Blob);
  }
  const { data } = await apiClient.post<{ reposicao: Reposicao; concluida_agora: boolean }>(`/reposicoes/${id}/concluir`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 90_000,
  });
  return data;
}
