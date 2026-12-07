import type { ProdutoCatalogo } from '../../types/api';
import { comTransacao, getDatabase } from './database';

// Catálogo de venda no aparelho (docs/120): só produto com preço, para o pedido sem internet.
// Substitui tudo a cada carga — o que veio agora é o catálogo inteiro.

export function textoDeBusca(p: ProdutoCatalogo): string {
  // Com o EAN de cada embalagem: sem internet, bipar a caixa também acha o produto.
  const eans = (p.embalagens ?? []).map((e) => e.codigo_barras);
  return [p.descricao, p.codigo_barras, p.codigo_externo, ...eans].filter(Boolean).join(' ').toLowerCase();
}

export async function salvarProdutosVendaCache(produtos: ProdutoCatalogo[]): Promise<void> {
  const db = await getDatabase();
  const agora = new Date().toISOString();
  await comTransacao(db, async () => {
    await db.runAsync('DELETE FROM produtos_venda');
    for (const p of produtos) {
      await db.runAsync('INSERT INTO produtos_venda (id, busca, dados, atualizado_em) VALUES (?, ?, ?, ?)', [
        p.id,
        textoDeBusca(p),
        JSON.stringify(p),
        agora,
      ]);
    }
  });
}

/** Cada palavra digitada precisa aparecer (nome, código de barras ou código do ERP). */
export async function buscarProdutosVendaCache(busca: string, limite = 50): Promise<ProdutoCatalogo[]> {
  const db = await getDatabase();
  const termos = busca.toLowerCase().split(/\s+/).filter(Boolean);
  const where = termos.map(() => 'busca LIKE ?').join(' AND ');
  const linhas = await db.getAllAsync<{ dados: string }>(
    `SELECT dados FROM produtos_venda ${where ? `WHERE ${where}` : ''} ORDER BY busca LIMIT ?`,
    [...termos.map((t) => `%${t}%`), limite],
  );
  return linhas.map((l) => JSON.parse(l.dados) as ProdutoCatalogo);
}

/** Quando o catálogo foi baixado pela última vez — null = nunca. */
export async function produtosVendaAtualizadoEm(): Promise<string | null> {
  const db = await getDatabase();
  const linha = await db.getFirstAsync<{ em: string | null }>('SELECT MAX(atualizado_em) AS em FROM produtos_venda');
  return linha?.em ?? null;
}

/** Produtos do catálogo do aparelho pelo uuid (itens do pedido por foto, docs/134). */
export async function buscarProdutosVendaPorIds(ids: string[]): Promise<ProdutoCatalogo[]> {
  if (!ids.length) return [];
  const db = await getDatabase();
  const linhas = await db.getAllAsync<{ dados: string }>(
    `SELECT dados FROM produtos_venda WHERE id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
  return linhas.map((l) => JSON.parse(l.dados) as ProdutoCatalogo);
}
