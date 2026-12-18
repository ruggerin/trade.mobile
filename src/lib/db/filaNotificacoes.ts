import type { AcaoNotificacao } from '../notificacoes';
import { escrever, getDatabase } from './database';

// Fila da central de notificações (Praxis #602): lida, não lida e "marcar todas" feitas sem
// internet. Uma linha por notificação (a última escolha substitui a anterior) e uma por "marcar
// todas" (pelo `ate`). A lib/filaNotificacoes.ts manda na passada da fila de envio.

interface Linha {
  id: string;
  acao: string;
  alvo: string;
  em: string;
}

export function idDaAcaoNotificacao(usuarioId: string, acao: AcaoNotificacao['acao'], alvo: string): string {
  return acao === 'LER_TODAS' ? `${usuarioId}:ler-todas:${alvo}` : `${usuarioId}:${alvo}`;
}

export async function guardarAcaoNotificacao(usuarioId: string, a: AcaoNotificacao): Promise<void> {
  await escrever('INSERT OR REPLACE INTO fila_notificacoes (id, usuario_id, acao, alvo, em, criado_em) VALUES (?, ?, ?, ?, ?, ?)', [
    idDaAcaoNotificacao(usuarioId, a.acao, a.alvo),
    usuarioId,
    a.acao,
    a.alvo,
    a.em,
    new Date().toISOString(),
  ]);
}

export async function listarAcoesNotificacoes(usuarioId: string): Promise<AcaoNotificacao[]> {
  const db = await getDatabase();
  const linhas = await db.getAllAsync<Linha>('SELECT id, acao, alvo, em FROM fila_notificacoes WHERE usuario_id = ? ORDER BY criado_em, rowid', [usuarioId]);
  return linhas.map((l) => ({ acao: l.acao as AcaoNotificacao['acao'], alvo: l.alvo, em: l.em }));
}

/** Só apaga se a linha ainda é a mesma ação (a pessoa pode ter mudado de ideia durante o envio). */
export async function excluirAcaoNotificacao(usuarioId: string, a: AcaoNotificacao): Promise<void> {
  await escrever('DELETE FROM fila_notificacoes WHERE id = ? AND acao = ? AND em = ?', [idDaAcaoNotificacao(usuarioId, a.acao, a.alvo), a.acao, a.em]);
}

/** "Desfazer" do "marcar todas" ainda não enviado: tira da fila. Devolve se havia. */
export async function cancelarLerTodas(usuarioId: string, ate: string): Promise<boolean> {
  const r = await escrever('DELETE FROM fila_notificacoes WHERE id = ?', [idDaAcaoNotificacao(usuarioId, 'LER_TODAS', ate)]);
  return (r?.changes ?? 0) > 0;
}
