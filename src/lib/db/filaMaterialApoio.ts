import type { AcaoMaterial, AcaoMaterialLocal } from '../materialApoio';
import { escrever, getDatabase } from './database';

// Fila do "lido" e do "Li e entendi" do Material de apoio feitos sem internet (tarefa #604). Uma
// linha por (usuário, material, ação, versão): tocar de novo não duplica e a primeira hora fica. A
// lib/filaMaterialApoio.ts manda na passada da fila de envio; sai quando o servidor aceita (ou
// recusa de vez).

interface Linha {
  material_id: string;
  acao: string;
  versao: number;
  em: string;
}

export function idDaAcaoMaterial(usuarioId: string, materialId: string, acao: AcaoMaterial, versao: number): string {
  return `${usuarioId}:${materialId}:${acao}:${versao}`;
}

export async function guardarAcaoMaterial(usuarioId: string, a: AcaoMaterialLocal): Promise<void> {
  await escrever(
    'INSERT OR IGNORE INTO fila_material_apoio (id, usuario_id, material_id, acao, versao, em, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [idDaAcaoMaterial(usuarioId, a.materialId, a.acao, a.versao), usuarioId, a.materialId, a.acao, a.versao, a.em, new Date().toISOString()],
  );
}

export async function listarAcoesMaterial(usuarioId: string): Promise<AcaoMaterialLocal[]> {
  const db = await getDatabase();
  const linhas = await db.getAllAsync<Linha>(
    'SELECT material_id, acao, versao, em FROM fila_material_apoio WHERE usuario_id = ? ORDER BY criado_em',
    [usuarioId],
  );
  return linhas.map((l) => ({ materialId: l.material_id, acao: l.acao as AcaoMaterial, versao: Number(l.versao), em: l.em }));
}

export async function excluirAcaoMaterial(usuarioId: string, a: Pick<AcaoMaterialLocal, 'materialId' | 'acao' | 'versao'>): Promise<void> {
  await escrever('DELETE FROM fila_material_apoio WHERE id = ?', [idDaAcaoMaterial(usuarioId, a.materialId, a.acao, a.versao)]);
}
