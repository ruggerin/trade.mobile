import { escrever, getDatabase } from './database';

// Aba Pendências da visita (docs/186): as respostas do promotor aos alertas abertos da loja, na
// fila do aparelho até o servidor aceitar. Uma por alerta em cada visita.

export type RespostaConferencia = 'RESOLVIDO' | 'CONTINUA' | 'NAO_VIU';

export interface ConferenciaLocal {
  /** Também é o uuid do envio (idempotente). */
  id: string;
  visitaLocalId: string;
  /** Id do alerta (uuid do registro que representa o alvo). */
  registroUuid: string;
  resposta: RespostaConferencia;
  /** Número do pedido do ERP entregue depois da ruptura, quando o cartão mostrou a entrega. */
  pedido: string | null;
  status: 'PENDENTE' | 'ENVIADO';
  erro: string | null;
  criadoEm: string;
}

interface Linha {
  id: string;
  visita_local_id: string;
  registro_uuid: string;
  resposta: string;
  pedido: string | null;
  status: string;
  erro: string | null;
  criado_em: string;
}

const paraConferencia = (l: Linha): ConferenciaLocal => ({
  id: l.id,
  visitaLocalId: l.visita_local_id,
  registroUuid: l.registro_uuid,
  resposta: l.resposta as RespostaConferencia,
  pedido: l.pedido,
  status: l.status as ConferenciaLocal['status'],
  erro: l.erro,
  criadoEm: l.criado_em,
});

export async function criarConferenciaLocal(dados: {
  id: string;
  visitaLocalId: string;
  registroUuid: string;
  resposta: RespostaConferencia;
  pedido: string | null;
}): Promise<void> {
  const agora = new Date().toISOString();
  await escrever(
    `INSERT INTO fila_conferencias_alerta (id, visita_local_id, registro_uuid, resposta, pedido, status, erro, criado_em, atualizado_em)
     VALUES (?, ?, ?, ?, ?, 'PENDENTE', NULL, ?, ?)`,
    [dados.id, dados.visitaLocalId, dados.registroUuid, dados.resposta, dados.pedido, agora, agora],
  );
}

/** Desfazer: só o que ainda não saiu do aparelho. */
export async function desfazerConferenciaPendente(id: string): Promise<void> {
  await escrever("DELETE FROM fila_conferencias_alerta WHERE id = ? AND status = 'PENDENTE'", [id]);
}

export async function listarConferenciasDaVisita(visitaLocalId: string): Promise<ConferenciaLocal[]> {
  const db = await getDatabase();
  const linhas = await db.getAllAsync<Linha>('SELECT * FROM fila_conferencias_alerta WHERE visita_local_id = ? ORDER BY criado_em', [
    visitaLocalId,
  ]);
  return linhas.map(paraConferencia);
}

/**
 * Alertas dados como resolvidos em OUTRA visita deste aparelho — ainda na fila, ou enviados hoje
 * (a lista guardada da loja pode não ter atualizado ainda): somem da aba para ninguém responder de novo.
 */
export async function resolvidosEmOutrasVisitas(visitaAtualId: string): Promise<Set<string>> {
  const db = await getDatabase();
  const inicioDoDia = new Date();
  inicioDoDia.setHours(0, 0, 0, 0);
  const linhas = await db.getAllAsync<{ registro_uuid: string }>(
    `SELECT DISTINCT registro_uuid FROM fila_conferencias_alerta
      WHERE visita_local_id <> ? AND resposta = 'RESOLVIDO' AND (status = 'PENDENTE' OR criado_em >= ?)`,
    [visitaAtualId, inicioDoDia.toISOString()],
  );
  return new Set(linhas.map((l) => l.registro_uuid));
}

export async function marcarConferenciaEnviada(id: string, erro: string | null = null): Promise<void> {
  await escrever("UPDATE fila_conferencias_alerta SET status = 'ENVIADO', erro = ?, atualizado_em = ? WHERE id = ?", [
    erro,
    new Date().toISOString(),
    id,
  ]);
}

export async function excluirConferenciasDaVisita(visitaLocalId: string): Promise<void> {
  await escrever('DELETE FROM fila_conferencias_alerta WHERE visita_local_id = ?', [visitaLocalId]);
}
