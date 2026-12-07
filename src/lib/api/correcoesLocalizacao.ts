import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';

// Correção da localização do cliente com o GPS de quem está na porta (docs/151, #449). O app pede,
// o gestor aprova no admin; até aprovar, check-in e mapa seguem com a coordenada antiga.

export type MotivoCorrecao = 'PINO_ERRADO' | 'MUDOU_ENDERECO' | 'ENTRADA_OUTRA_RUA' | 'SEM_LOCALIZACAO' | 'OUTRO';
export type StatusCorrecao = 'PENDENTE' | 'APROVADA' | 'RECUSADA';

export interface CorrecaoLocalizacao {
  id: string;
  uuid_aparelho: string | null;
  status: StatusCorrecao;
  motivo: MotivoCorrecao;
  motivo_rotulo: string;
  observacao: string | null;
  latitude: number;
  longitude: number;
  precisao_metros: number;
  capturada_em: string | null;
  latitude_anterior: number | null;
  longitude_anterior: number | null;
  distancia_metros: number | null;
  solicitado_por: { id: string; nome: string } | null;
  eu_pedi: boolean;
  decidido_por: { id: string; nome: string } | null;
  decidido_em: string | null;
  motivo_recusa: string | null;
  created_at: string | null;
}

export interface EstadoCorrecaoLoja {
  habilitado: boolean;
  precisao_maxima_metros: number;
  motivos: { id: MotivoCorrecao; rotulo: string }[];
  pendente: CorrecaoLocalizacao | null;
  historico: CorrecaoLocalizacao[];
}

export interface PedirCorrecaoPayload {
  uuid_aparelho: string;
  latitude: number;
  longitude: number;
  precisao_metros: number;
  capturada_em: string;
  motivo: MotivoCorrecao;
  observacao: string | null;
}

/** Estado da loja: com rede, a resposta nova; sem rede, a última guardada. */
export function buscarCorrecoesDaLoja(pontoVendaId: string): Promise<EstadoCorrecaoLoja> {
  return consultaComCache(`correcoes-localizacao:${pontoVendaId}`, async () => {
    const { data } = await apiClient.get<EstadoCorrecaoLoja>(`/pontos-venda/${pontoVendaId}/correcoes-localizacao`);
    return data;
  });
}

export async function pedirCorrecaoLocalizacao(pontoVendaId: string, payload: PedirCorrecaoPayload): Promise<CorrecaoLocalizacao> {
  const { data } = await apiClient.post<{ correcao: CorrecaoLocalizacao }>(`/pontos-venda/${pontoVendaId}/correcoes-localizacao`, payload);
  return data.correcao;
}
