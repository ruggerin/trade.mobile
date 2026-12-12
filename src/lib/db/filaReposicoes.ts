import type { ConcluirReposicaoPayload } from '../api/reposicoes';
import { escrever, getDatabase } from './database';

// Fila da conclusão da reposição depois da entrega (docs/173 §2). Cada linha é uma reposição
// concluída no aparelho, esperando a lib/filaReposicoes.ts mandar. O id é o uuid_aparelho: reenviar
// não duplica. A foto já está no armazenamento persistente do app (copiarImagemParaArmazenamentoPersistente).

export interface ReposicaoLocal {
  id: string;
  usuarioId: string;
  reposicaoId: string;
  payload: ConcluirReposicaoPayload;
  fotoUri: string | null;
  /** Visita do aparelho onde foi feita: o id do servidor só existe depois que o check-in sobe. */
  visitaLocalId: string | null;
  status: 'PENDENTE' | 'ERRO';
  erro: string | null;
}

interface Linha {
  id: string;
  usuario_id: string;
  reposicao_id: string;
  dados_json: string;
  status: string;
  erro: string | null;
}

type Dados = Pick<ReposicaoLocal, 'payload' | 'fotoUri' | 'visitaLocalId'>;

export async function criarReposicaoLocal(r: Dados & { usuarioId: string; reposicaoId: string }): Promise<void> {
  const { usuarioId, reposicaoId, ...dados } = r;
  // OR IGNORE: tocar duas vezes com o mesmo uuid não cria duas linhas.
  await escrever(
    `INSERT OR IGNORE INTO fila_reposicoes (id, usuario_id, reposicao_id, dados_json, status, erro, criado_em, atualizado_em)
     VALUES (?, ?, ?, ?, 'PENDENTE', NULL, ?, ?)`,
    [dados.payload.uuid_aparelho, usuarioId, reposicaoId, JSON.stringify(dados), dados.payload.concluida_em, new Date().toISOString()],
  );
}

export async function listarReposicoesLocais(usuarioId: string): Promise<ReposicaoLocal[]> {
  const db = await getDatabase();
  const linhas = await db.getAllAsync<Linha>('SELECT * FROM fila_reposicoes WHERE usuario_id = ? ORDER BY criado_em', [usuarioId]);
  return linhas.map((l) => ({
    ...(JSON.parse(l.dados_json) as Dados),
    id: l.id,
    usuarioId: l.usuario_id,
    reposicaoId: l.reposicao_id,
    status: l.status as ReposicaoLocal['status'],
    erro: l.erro,
  }));
}

export async function marcarReposicaoLocalComErro(id: string, erro: string): Promise<void> {
  await escrever("UPDATE fila_reposicoes SET status = 'ERRO', erro = ?, atualizado_em = ? WHERE id = ?", [erro, new Date().toISOString(), id]);
}

/** O servidor aceitou (ou já estava concluída): sai da fila. */
export async function excluirReposicaoLocal(id: string): Promise<void> {
  await escrever('DELETE FROM fila_reposicoes WHERE id = ?', [id]);
}

export async function contarReposicoesLocaisPendentes(usuarioId: string): Promise<number> {
  const db = await getDatabase();
  const linha = await db.getFirstAsync<{ total: number }>("SELECT COUNT(*) AS total FROM fila_reposicoes WHERE usuario_id = ? AND status = 'PENDENTE'", [usuarioId]);
  return linha?.total ?? 0;
}
