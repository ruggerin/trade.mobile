import type { Separacao } from '../sinergiaVisita';
import { escrever, getDatabase } from './database';

// Separação da visita do vendedor (docs/187): o que o "+" da aba Mix e o "Incluir no pedido" das
// Oportunidades juntaram, por visita local. No SQLite para sobreviver ao app fechar e funcionar sem
// internet; ao abrir o pedido da visita os itens entram nele e, quando o pedido é salvo ou vai para
// a fila, a separação é apagada.

export async function lerSeparacaoVisita(visitaLocalId: string): Promise<Separacao> {
  const db = await getDatabase();
  const linha = await db.getFirstAsync<{ dados_json: string }>('SELECT dados_json FROM separacao_visita WHERE visita_local_id = ?', [visitaLocalId]);
  if (!linha) return {};
  try {
    return JSON.parse(linha.dados_json) as Separacao;
  } catch {
    return {};
  }
}

export async function salvarSeparacaoVisita(visitaLocalId: string, sep: Separacao): Promise<void> {
  if (Object.keys(sep).length === 0) {
    await apagarSeparacaoVisita(visitaLocalId);
    return;
  }
  await escrever(
    `INSERT INTO separacao_visita (visita_local_id, dados_json, atualizado_em) VALUES (?, ?, ?)
     ON CONFLICT (visita_local_id) DO UPDATE SET dados_json = excluded.dados_json, atualizado_em = excluded.atualizado_em`,
    [visitaLocalId, JSON.stringify(sep), new Date().toISOString()],
  );
}

export async function apagarSeparacaoVisita(visitaLocalId: string): Promise<void> {
  await escrever('DELETE FROM separacao_visita WHERE visita_local_id = ?', [visitaLocalId]);
}
