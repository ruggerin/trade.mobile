import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';

// Correção da localização do cliente com o GPS de quem está na porta (docs/151, #449). O app pede,
// o gestor aprova no admin; até aprovar, check-in e mapa seguem com a coordenada antiga.

export type MotivoCorrecao = 'PINO_ERRADO' | 'MUDOU_ENDERECO' | 'ENTRADA_OUTRA_RUA' | 'SEM_LOCALIZACAO' | 'OUTRO';
// APLICADA (na vez da loja), APROVADA_CODIGO (com o código do admin) e DESFEITA: docs/185.
export type StatusCorrecao = 'PENDENTE' | 'APROVADA' | 'RECUSADA' | 'APLICADA' | 'APROVADA_CODIGO' | 'DESFEITA';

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
  sem_aprovacao?: boolean;
  created_at: string | null;
}

/** Selo da loja (docs/185): a coordenada de hoje foi conferida? */
export interface ConfiancaLoja {
  confirmada: boolean;
  em: string | null;
  origem: 'CORRECAO' | 'ADMIN' | 'CHECKIN' | null;
  origem_rotulo: string | null;
  por: { id: string; nome: string } | null;
  capturada_no_checkin: boolean;
}

/** Correção na hora pelo app (docs/185). Ausente = API antiga: só a fila. */
export interface CorrecaoNaHora {
  habilitado: boolean;
  vezes_por_loja: number;
  vezes_usadas: number;
  vez_disponivel: boolean;
  /** Por que não há vez: as vezes da loja acabaram ou o admin conferiu a coordenada. Ausente = API antiga. */
  sem_vez_motivo?: 'VEZ_USADA' | 'CONFIRMADA_ADMIN' | null;
  /** 0 = sem limite. */
  distancia_maxima_metros: number;
  ultima: { por: { id: string; nome: string } | null; em: string | null } | null;
}

export type ModoCorrecao = 'FILA' | 'NA_HORA' | 'CODIGO';

export interface EstadoCorrecaoLoja {
  habilitado: boolean;
  precisao_maxima_metros: number;
  motivos: { id: MotivoCorrecao; rotulo: string }[];
  pendente: CorrecaoLocalizacao | null;
  historico: CorrecaoLocalizacao[];
  na_hora?: CorrecaoNaHora;
  /** Check-in fora do raio enquanto a correção espera o admin. */
  pendente_checkin?: 'BLOQUEIA' | 'LIBERA';
  confianca?: ConfiancaLoja;
}

export interface PedirCorrecaoPayload {
  uuid_aparelho: string;
  latitude: number;
  longitude: number;
  precisao_metros: number;
  capturada_em: string;
  motivo: MotivoCorrecao;
  observacao: string | null;
  /** docs/185: ausente = FILA (o que a fila offline manda). */
  modo?: ModoCorrecao;
  codigo?: string;
  posicao_simulada?: boolean;
}

export interface RespostaCorrecao {
  correcao: CorrecaoLocalizacao;
  confianca: ConfiancaLoja | null;
}

/** Estado da loja: com rede, a resposta nova; sem rede, a última guardada. */
export function buscarCorrecoesDaLoja(pontoVendaId: string): Promise<EstadoCorrecaoLoja> {
  return consultaComCache(`correcoes-localizacao:${pontoVendaId}`, async () => {
    const { data } = await apiClient.get<EstadoCorrecaoLoja>(`/pontos-venda/${pontoVendaId}/correcoes-localizacao`);
    return data;
  });
}

export async function pedirCorrecaoLocalizacao(pontoVendaId: string, payload: PedirCorrecaoPayload): Promise<CorrecaoLocalizacao> {
  return (await enviarCorrecaoLocalizacao(pontoVendaId, payload)).correcao;
}

/** Igual a pedirCorrecaoLocalizacao, com o selo da loja depois da correção (docs/185). */
export async function enviarCorrecaoLocalizacao(pontoVendaId: string, payload: PedirCorrecaoPayload): Promise<RespostaCorrecao> {
  const { data } = await apiClient.post<{ correcao: CorrecaoLocalizacao; confianca?: ConfiancaLoja | null }>(`/pontos-venda/${pontoVendaId}/correcoes-localizacao`, payload);
  return { correcao: data.correcao, confianca: data.confianca ?? null };
}
