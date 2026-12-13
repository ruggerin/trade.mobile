import type { MovimentoLocal } from '../minhasAcoes';
import { escrever, getDatabase } from './database';

// Fila das etapas de plano de ação movimentadas no aparelho (docs/172 §3.5): concluir (foto,
// observação, pedido ligado), travar e "não se aplica". O id é o uuid_aparelho: reenviar não
// movimenta de novo no servidor. A lib/filaAcoesPlano.ts manda na passada da fila de envio.

interface Linha {
  id: string;
  usuario_id: string;
  etapa_id: string;
  dados_json: string;
  status: string;
  erro: string | null;
  criado_em: string;
}

type Dados = Omit<MovimentoLocal, 'id' | 'etapaId' | 'status' | 'erro' | 'em'>;

export async function guardarMovimento(usuarioId: string, m: Omit<MovimentoLocal, 'status' | 'erro'>): Promise<void> {
  const { id, etapaId, em, ...dados } = m;
  await escrever(
    `INSERT OR IGNORE INTO fila_acoes_plano (id, usuario_id, etapa_id, dados_json, status, erro, criado_em, atualizado_em)
     VALUES (?, ?, ?, ?, 'PENDENTE', NULL, ?, ?)`,
    [id, usuarioId, etapaId, JSON.stringify(dados satisfies Dados), em, new Date().toISOString()],
  );
}

export async function listarMovimentos(usuarioId: string): Promise<MovimentoLocal[]> {
  const db = await getDatabase();
  const linhas = await db.getAllAsync<Linha>('SELECT * FROM fila_acoes_plano WHERE usuario_id = ? ORDER BY criado_em', [usuarioId]);
  return linhas.map((l) => ({
    ...(JSON.parse(l.dados_json) as Dados),
    id: l.id,
    etapaId: l.etapa_id,
    em: l.criado_em,
    status: l.status as MovimentoLocal['status'],
    erro: l.erro,
  }));
}

export async function marcarMovimentoComErro(id: string, erro: string): Promise<void> {
  await escrever("UPDATE fila_acoes_plano SET status = 'ERRO', erro = ?, atualizado_em = ? WHERE id = ?", [erro, new Date().toISOString(), id]);
}

/** Aceito pelo servidor, recusado de vez ou desfeito antes de enviar: sai da fila. */
export async function excluirMovimento(id: string): Promise<void> {
  await escrever('DELETE FROM fila_acoes_plano WHERE id = ?', [id]);
}

export async function contarMovimentosPendentes(usuarioId: string): Promise<number> {
  const db = await getDatabase();
  const linha = await db.getFirstAsync<{ total: number }>("SELECT COUNT(*) AS total FROM fila_acoes_plano WHERE usuario_id = ? AND status = 'PENDENTE'", [usuarioId]);
  return linha?.total ?? 0;
}
