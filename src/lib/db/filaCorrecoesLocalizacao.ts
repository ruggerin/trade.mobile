import type { PedirCorrecaoPayload } from '../api/correcoesLocalizacao';
import { escrever, getDatabase } from './database';

// Fila da correção de localização feita sem internet (docs/151). O GPS foi lido na porta da loja;
// o envio pode esperar a rede. O id é o uuid_aparelho: reenviar não duplica.

export interface CorrecaoLocal {
  id: string;
  usuarioId: string;
  pontoVendaId: string;
  fantasia: string;
  payload: PedirCorrecaoPayload;
  status: 'PENDENTE' | 'ERRO';
  erro: string | null;
}

interface Linha {
  id: string;
  usuario_id: string;
  ponto_venda_id: string;
  dados_json: string;
  status: string;
  erro: string | null;
}

type Dados = Pick<CorrecaoLocal, 'fantasia' | 'payload'>;

export async function criarCorrecaoLocal(c: { usuarioId: string; pontoVendaId: string; fantasia: string; payload: PedirCorrecaoPayload }): Promise<void> {
  const dados: Dados = { fantasia: c.fantasia, payload: c.payload };
  await escrever(
    `INSERT OR IGNORE INTO fila_correcoes_localizacao (id, usuario_id, ponto_venda_id, dados_json, status, erro, criado_em, atualizado_em)
     VALUES (?, ?, ?, ?, 'PENDENTE', NULL, ?, ?)`,
    [c.payload.uuid_aparelho, c.usuarioId, c.pontoVendaId, JSON.stringify(dados), c.payload.capturada_em, new Date().toISOString()],
  );
}

export async function listarCorrecoesLocais(usuarioId: string): Promise<CorrecaoLocal[]> {
  const db = await getDatabase();
  const linhas = await db.getAllAsync<Linha>('SELECT * FROM fila_correcoes_localizacao WHERE usuario_id = ? ORDER BY criado_em', [usuarioId]);
  return linhas.map((l) => ({
    ...(JSON.parse(l.dados_json) as Dados),
    id: l.id,
    usuarioId: l.usuario_id,
    pontoVendaId: l.ponto_venda_id,
    status: l.status as CorrecaoLocal['status'],
    erro: l.erro,
  }));
}

export async function marcarCorrecaoLocalComErro(id: string, erro: string): Promise<void> {
  await escrever("UPDATE fila_correcoes_localizacao SET status = 'ERRO', erro = ?, atualizado_em = ? WHERE id = ?", [erro, new Date().toISOString(), id]);
}

/** O servidor aceitou (ou o usuário desistiu de uma recusada): sai da fila. */
export async function excluirCorrecaoLocal(id: string): Promise<void> {
  await escrever('DELETE FROM fila_correcoes_localizacao WHERE id = ?', [id]);
}

export async function contarCorrecoesLocaisPendentes(usuarioId: string): Promise<number> {
  const db = await getDatabase();
  const linha = await db.getFirstAsync<{ total: number }>("SELECT COUNT(*) AS total FROM fila_correcoes_localizacao WHERE usuario_id = ? AND status = 'PENDENTE'", [usuarioId]);
  return linha?.total ?? 0;
}
