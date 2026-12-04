import type { RegistrarNaoVendaPayload } from '../api/naoVendas';
import { escrever, getDatabase } from './database';

// Fila do "não vendeu" sem internet (docs/120). Cada linha é um registro feito no aparelho,
// esperando a lib/filaNaoVendas.ts mandar. O id é o uuid_aparelho: reenviar não duplica.

export interface NaoVendaLocal {
  id: string;
  usuarioId: string;
  // O payload da API, mais o nome do cliente e do motivo para mostrar sem rede.
  payload: RegistrarNaoVendaPayload;
  cliente: { id: string; fantasia: string };
  motivo: { id: string; descricao: string };
  status: 'PENDENTE' | 'ERRO';
  erro: string | null;
}

interface Linha {
  id: string;
  usuario_id: string;
  dados_json: string;
  status: string;
  erro: string | null;
}

type Dados = Pick<NaoVendaLocal, 'payload' | 'cliente' | 'motivo'>;

export async function criarNaoVendaLocal(n: Dados & { usuarioId: string }): Promise<void> {
  const { usuarioId, ...dados } = n;
  // OR IGNORE: tocar duas vezes com o mesmo uuid não cria duas linhas.
  await escrever(
    `INSERT OR IGNORE INTO fila_nao_vendas (id, usuario_id, dados_json, status, erro, criado_em, atualizado_em)
     VALUES (?, ?, ?, 'PENDENTE', NULL, ?, ?)`,
    [dados.payload.uuid_aparelho, usuarioId, JSON.stringify(dados), dados.payload.registrado_em, new Date().toISOString()],
  );
}

export async function listarNaoVendasLocais(usuarioId: string): Promise<NaoVendaLocal[]> {
  const db = await getDatabase();
  const linhas = await db.getAllAsync<Linha>('SELECT * FROM fila_nao_vendas WHERE usuario_id = ? ORDER BY criado_em', [usuarioId]);
  return linhas.map((l) => ({
    ...(JSON.parse(l.dados_json) as Dados),
    id: l.id,
    usuarioId: l.usuario_id,
    status: l.status as NaoVendaLocal['status'],
    erro: l.erro,
  }));
}

export async function marcarNaoVendaLocalComErro(id: string, erro: string): Promise<void> {
  await escrever("UPDATE fila_nao_vendas SET status = 'ERRO', erro = ?, atualizado_em = ? WHERE id = ?", [erro, new Date().toISOString(), id]);
}

/** O servidor aceitou: sai da fila. */
export async function excluirNaoVendaLocal(id: string): Promise<void> {
  await escrever('DELETE FROM fila_nao_vendas WHERE id = ?', [id]);
}

export async function contarNaoVendasLocaisPendentes(usuarioId: string): Promise<number> {
  const db = await getDatabase();
  const linha = await db.getFirstAsync<{ total: number }>("SELECT COUNT(*) AS total FROM fila_nao_vendas WHERE usuario_id = ? AND status = 'PENDENTE'", [usuarioId]);
  return linha?.total ?? 0;
}

/** "Tentar de novo" depois de uma recusa (o motivo voltou a valer, a regra mudou no servidor). */
export async function voltarNaoVendaLocalParaFila(id: string): Promise<void> {
  await escrever("UPDATE fila_nao_vendas SET status = 'PENDENTE', erro = NULL, atualizado_em = ? WHERE id = ?", [new Date().toISOString(), id]);
}
