import axios from 'axios';
import { consultaComCache, salvarConsultaCache } from '../db/consultasCache';
import type { DadosNotificacao } from '../destinoNotificacao';
import { apiClient } from './client';

// Central de notificações (Praxis #602). A primeira página de cada aba fica guardada no aparelho
// (abre sem internet); as seguintes ("Carregar mais") só com rede. Lida, não lida e "marcar todas"
// vão pela fila offline (lib/filaNotificacoes.ts).

export type FiltroNotificacoes = 'nao_lidas' | 'todas';

export interface Notificacao {
  id: string;
  tipo: string;
  titulo: string;
  corpo: string | null;
  dados: DadosNotificacao;
  lida: boolean;
  lida_em: string | null;
  em: string;
  /** Comunicado que pede confirmação e ainda não foi confirmado (ler aqui não confirma). */
  falta_confirmar: boolean;
}

export interface PaginaNotificacoes {
  notificacoes: Notificacao[];
  proximo_cursor: string | null;
  nao_lidas: number;
  retencao_dias: number;
}

export function chavePrimeiraPagina(usuarioId: string, filtro: FiltroNotificacoes): string {
  return `notificacoes:${filtro}:${usuarioId}`;
}

export function chaveContador(usuarioId: string): string {
  return `notificacoes-contador:${usuarioId}`;
}

/** API ainda sem a central (deploy pendente): o app volta ao sino de antes. */
export function ehApiSemCentral(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 404;
}

async function buscarPagina(filtro: FiltroNotificacoes, cursor: string | null): Promise<PaginaNotificacoes> {
  const { data } = await apiClient.get<PaginaNotificacoes>('/notificacoes', { params: { filtro, ...(cursor ? { cursor } : {}) } });
  return data;
}

export function buscarNotificacoes(usuarioId: string, filtro: FiltroNotificacoes, cursor: string | null = null): Promise<PaginaNotificacoes> {
  return cursor ? buscarPagina(filtro, cursor) : consultaComCache(chavePrimeiraPagina(usuarioId, filtro), () => buscarPagina(filtro, null));
}

/** Não lidas do sino; `null` = a API não tem a central (404), use as consultas antigas. */
export async function buscarContadorNotificacoes(usuarioId: string): Promise<number | null> {
  try {
    const dados = await consultaComCache(chaveContador(usuarioId), async () => (await apiClient.get<{ nao_lidas: number }>('/notificacoes/contador')).data);
    return dados.nao_lidas;
  } catch (err) {
    if (ehApiSemCentral(err)) return null;
    throw err;
  }
}

/** Número do sino mudado no aparelho (lida, não lida, marcar todas): a leitura sem internet já vem certa. */
export function guardarContador(usuarioId: string, naoLidas: number): Promise<void> {
  return salvarConsultaCache(chaveContador(usuarioId), { nao_lidas: naoLidas });
}

export async function marcarNotificacoes(ids: string[], lida: boolean, em: string): Promise<{ marcadas: number; nao_lidas: number }> {
  const { data } = await apiClient.post<{ marcadas: number; nao_lidas: number }>('/notificacoes/marcar', { ids, lida, em });
  return data;
}

export async function lerTodasNotificacoes(ate: string, em: string): Promise<{ ids: string[]; marcadas: number; nao_lidas: number }> {
  const { data } = await apiClient.post<{ ids: string[]; marcadas: number; nao_lidas: number }>('/notificacoes/ler-todas', { ate, em });
  return data;
}
