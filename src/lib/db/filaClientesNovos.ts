import type { LeituraCartaoCnpj } from '../clienteNovo';
import { escrever, getDatabase } from './database';

// Fila do cadastro de cliente novo feito sem internet (docs/147). Cada linha é um cadastro esperando
// a lib/filaClientesNovos.ts mandar. O id é o uuid_aparelho: reenviar não duplica (docs/143 §3).
// A tabela nasce aqui, na primeira vez que é usada, para não mexer no esquema central do aparelho.
//
// status: PENDENTE (o cadastro ainda não subiu), FOTO (subiu; falta a foto da fachada) e ERRO
// (o servidor recusou: CNPJ já cliente, baixado...; o vendedor vê o motivo e descarta ou corrige).
// A foto do cartão CNPJ (docs/195) vai no dados_json, sem coluna nova: FOTO cobre as duas fotos.

export interface ClienteNovoLocal {
  id: string;
  usuarioId: string;
  payload: Record<string, unknown>;
  /** Para mostrar na lista sem rede. */
  nome: string;
  cnpjFormatado: string;
  fotoUri: string | null;
  /** Foto do cartão CNPJ (docs/195) e o que a IA leu nela; ausentes em linha gravada antes. */
  cartaoUri?: string | null;
  cartaoLeitura?: LeituraCartaoCnpj | null;
  servidorId: string | null;
  status: 'PENDENTE' | 'FOTO' | 'ERRO';
  erro: string | null;
  criadoEm: string;
}

interface Linha {
  id: string;
  usuario_id: string;
  dados_json: string;
  foto_uri: string | null;
  servidor_id: string | null;
  status: string;
  erro: string | null;
  criado_em: string;
}

let tabelaPronta: Promise<void> | null = null;

function garantirTabela(): Promise<void> {
  tabelaPronta ??= (async () => {
    const db = await getDatabase();
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS fila_clientes_novos (
        id TEXT PRIMARY KEY NOT NULL,
        usuario_id TEXT NOT NULL,
        dados_json TEXT NOT NULL,
        foto_uri TEXT,
        servidor_id TEXT,
        status TEXT NOT NULL,
        erro TEXT,
        criado_em TEXT NOT NULL,
        atualizado_em TEXT NOT NULL
      );
    `);
  })().catch((err) => {
    tabelaPronta = null;
    throw err;
  });
  return tabelaPronta;
}

/** `servidorId`: o cadastro já subiu (com internet) e só a foto ficou para depois. */
export async function criarClienteNovoLocal(c: {
  id: string;
  usuarioId: string;
  payload: Record<string, unknown>;
  nome: string;
  cnpjFormatado: string;
  fotoUri: string | null;
  cartaoUri?: string | null;
  cartaoLeitura?: LeituraCartaoCnpj | null;
  servidorId?: string;
}): Promise<void> {
  await garantirTabela();
  const agora = new Date().toISOString();
  // OR IGNORE: tocar "Enviar" duas vezes com o mesmo uuid não cria duas linhas.
  await escrever(
    `INSERT OR IGNORE INTO fila_clientes_novos (id, usuario_id, dados_json, foto_uri, servidor_id, status, erro, criado_em, atualizado_em)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    [c.id, c.usuarioId, JSON.stringify({ payload: c.payload, nome: c.nome, cnpjFormatado: c.cnpjFormatado, cartaoUri: c.cartaoUri ?? null, cartaoLeitura: c.cartaoLeitura ?? null }), c.fotoUri, c.servidorId ?? null, c.servidorId ? 'FOTO' : 'PENDENTE', agora, agora],
  );
}

export async function listarClientesNovosLocais(usuarioId: string): Promise<ClienteNovoLocal[]> {
  await garantirTabela();
  const db = await getDatabase();
  const linhas = await db.getAllAsync<Linha>('SELECT * FROM fila_clientes_novos WHERE usuario_id = ? ORDER BY criado_em', [usuarioId]);
  return linhas.map((l) => {
    const dados = JSON.parse(l.dados_json) as { payload: Record<string, unknown>; nome: string; cnpjFormatado: string; cartaoUri?: string | null; cartaoLeitura?: LeituraCartaoCnpj | null };
    return {
      id: l.id,
      usuarioId: l.usuario_id,
      payload: dados.payload,
      nome: dados.nome,
      cnpjFormatado: dados.cnpjFormatado,
      fotoUri: l.foto_uri,
      cartaoUri: dados.cartaoUri ?? null,
      cartaoLeitura: dados.cartaoLeitura ?? null,
      servidorId: l.servidor_id,
      status: l.status as ClienteNovoLocal['status'],
      erro: l.erro,
      criadoEm: l.criado_em,
    };
  });
}

/** O cadastro subiu e falta a foto: guarda o id do servidor para o POST da fachada. */
export async function marcarClienteNovoCriado(id: string, servidorId: string): Promise<void> {
  await escrever("UPDATE fila_clientes_novos SET status = 'FOTO', servidor_id = ?, erro = NULL, atualizado_em = ? WHERE id = ?", [servidorId, new Date().toISOString(), id]);
}

export async function marcarClienteNovoComErro(id: string, erro: string): Promise<void> {
  await escrever("UPDATE fila_clientes_novos SET status = 'ERRO', erro = ?, atualizado_em = ? WHERE id = ?", [erro, new Date().toISOString(), id]);
}

export async function excluirClienteNovoLocal(id: string): Promise<void> {
  await garantirTabela();
  await escrever('DELETE FROM fila_clientes_novos WHERE id = ?', [id]);
}

export async function contarClientesNovosLocaisPendentes(usuarioId: string): Promise<number> {
  await garantirTabela();
  const db = await getDatabase();
  const linha = await db.getFirstAsync<{ total: number }>("SELECT COUNT(*) AS total FROM fila_clientes_novos WHERE usuario_id = ? AND status != 'ERRO'", [usuarioId]);
  return linha?.total ?? 0;
}
