import type { AcaoComunicado, AcaoLocal } from '../comunicados';
import { escrever, getDatabase } from './database';

// Fila do "lido" e do "Li e entendi" feitos sem internet (docs/159). Uma linha por (usuário,
// comunicado, ação): tocar de novo não duplica e a primeira hora fica. A lib/filaComunicados.ts manda
// na passada da fila de envio; sai quando o servidor aceita (ou recusa de vez).

interface Linha {
  id: string;
  comunicado_id: string;
  acao: string;
  em: string;
}

export function idDaAcao(usuarioId: string, comunicadoId: string, acao: AcaoComunicado): string {
  return `${usuarioId}:${comunicadoId}:${acao}`;
}

export async function guardarAcaoComunicado(usuarioId: string, comunicadoId: string, acao: AcaoComunicado, em: string): Promise<void> {
  await escrever(
    'INSERT OR IGNORE INTO fila_comunicados (id, usuario_id, comunicado_id, acao, em, criado_em) VALUES (?, ?, ?, ?, ?, ?)',
    [idDaAcao(usuarioId, comunicadoId, acao), usuarioId, comunicadoId, acao, em, new Date().toISOString()],
  );
}

export async function listarAcoesComunicados(usuarioId: string): Promise<AcaoLocal[]> {
  const db = await getDatabase();
  const linhas = await db.getAllAsync<Linha>('SELECT id, comunicado_id, acao, em FROM fila_comunicados WHERE usuario_id = ? ORDER BY criado_em', [usuarioId]);
  return linhas.map((l) => ({ comunicadoId: l.comunicado_id, acao: l.acao as AcaoComunicado, em: l.em }));
}

export async function excluirAcaoComunicado(usuarioId: string, comunicadoId: string, acao: AcaoComunicado): Promise<void> {
  await escrever('DELETE FROM fila_comunicados WHERE id = ?', [idDaAcao(usuarioId, comunicadoId, acao)]);
}
