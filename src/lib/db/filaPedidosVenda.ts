import type { PagamentoPedidoPayload } from '../api/pedidosVenda';
import type { RupturaPedidoPayload } from '../rupturasPedido';
import { escrever, getDatabase } from './database';

// Fila do pedido de venda sem internet (docs/120). Cada linha é um pedido fechado no aparelho,
// esperando a lib/filaPedidosVenda.ts mandar. O id é o uuid_aparelho do pedido.

export interface ItemPedidoLocal {
  produto_uuid: string;
  descricao: string;
  // Em unidade (docs/120); a embalagem escolhida vai junto.
  quantidade: number;
  preco: number;
  codigo_barras_embalagem?: string | null;
}

export interface PedidoLocal {
  id: string;
  usuarioId: string;
  pontoVenda: { id: string; fantasia: string };
  // Visita já no servidor na hora do pedido, ou a local (check-in também sem sinal): o envio espera
  // ela subir para mandar o pedido ligado à visita.
  visitaServidorId: string | null;
  visitaLocalId: string | null;
  observacao: string | null;
  itens: ItemPedidoLocal[];
  total: number;
  // Escolhidos pelo vendedor; ausentes = o padrão do cliente (docs/120). Pedido antigo na fila não tem.
  planoPagamentoId?: string | null;
  cobrancaId?: string | null;
  // Cabeçalho (docs/121), já com os nomes da API. Pedido antigo na fila não tem.
  cabecalho?: CabecalhoPedidoLocal;
  // Orçamento salvo sem internet (docs/136 §1.7, docs/140): a fila só cria, nunca envia. A validade
  // vai como foi escolhida, mesmo que chegue vencida.
  orcamento?: { validade: string };
  // Saldo flex (docs/160): o líquido que o pedido vai lançar, calculado no aparelho. O saldo mostrado
  // desconta a fila até o servidor lançar no envio. Pedido antigo na fila não tem.
  flex?: { liquido: number };
  // Rupturas do trade vistas no pedido (docs/168), já no formato da API. Pedido antigo na fila não tem.
  rupturas?: RupturaPedidoPayload[];
  // Justificativa para quem autoriza (docs/192 §4), escrita no "Antes de enviar". Pedido antigo na fila não tem.
  justificativa?: string | null;
  criadoEm: string;
  status: 'PENDENTE' | 'ERRO';
  erro: string | null;
  // Preenchido quando o servidor já criou o pedido mas recusou o envio: o vendedor corrige por ele.
  servidorId: string | null;
}

export type CabecalhoPedidoLocal = Pick<PagamentoPedidoPayload, 'filial_uuid' | 'tipo_venda_uuid' | 'numero_pedido_cliente' | 'previsao_entrega' | 'observacao_entrega'>;

type Dados = Pick<PedidoLocal, 'pontoVenda' | 'visitaServidorId' | 'visitaLocalId' | 'observacao' | 'itens' | 'total' | 'planoPagamentoId' | 'cobrancaId' | 'cabecalho' | 'orcamento' | 'flex' | 'rupturas' | 'justificativa'>;

interface Linha {
  id: string;
  usuario_id: string;
  dados_json: string;
  status: string;
  erro: string | null;
  servidor_id: string | null;
  criado_em: string;
}

function paraPedido(l: Linha): PedidoLocal {
  const dados = JSON.parse(l.dados_json) as Dados;
  return {
    ...dados,
    id: l.id,
    usuarioId: l.usuario_id,
    criadoEm: l.criado_em,
    status: l.status as PedidoLocal['status'],
    erro: l.erro,
    servidorId: l.servidor_id,
  };
}

export async function criarPedidoLocal(pedido: Dados & { id: string; usuarioId: string; criadoEm: string }): Promise<void> {
  const { id, usuarioId, criadoEm, ...dados } = pedido;
  // OR IGNORE: tocar "Enviar" duas vezes com o mesmo uuid não cria duas linhas.
  await escrever(
    `INSERT OR IGNORE INTO fila_pedidos_venda (id, usuario_id, dados_json, status, erro, servidor_id, criado_em, atualizado_em)
     VALUES (?, ?, ?, 'PENDENTE', NULL, NULL, ?, ?)`,
    [id, usuarioId, JSON.stringify(dados), criadoEm, new Date().toISOString()],
  );
}

export async function listarPedidosLocais(usuarioId: string): Promise<PedidoLocal[]> {
  const db = await getDatabase();
  const linhas = await db.getAllAsync<Linha>(
    'SELECT * FROM fila_pedidos_venda WHERE usuario_id = ? ORDER BY criado_em',
    [usuarioId],
  );
  return linhas.map(paraPedido);
}

export async function contarPedidosLocaisPendentes(usuarioId: string): Promise<number> {
  const db = await getDatabase();
  const linha = await db.getFirstAsync<{ total: number }>(
    "SELECT COUNT(*) AS total FROM fila_pedidos_venda WHERE usuario_id = ? AND status = 'PENDENTE'",
    [usuarioId],
  );
  return linha?.total ?? 0;
}

export async function marcarPedidoLocalComErro(id: string, erro: string, servidorId: string | null): Promise<void> {
  await escrever(
    "UPDATE fila_pedidos_venda SET status = 'ERRO', erro = ?, servidor_id = COALESCE(?, servidor_id), atualizado_em = ? WHERE id = ?",
    [erro, servidorId, new Date().toISOString(), id],
  );
}

/** O servidor aceitou (ou o vendedor descartou): sai da fila. */
export async function excluirPedidoLocal(id: string): Promise<void> {
  await escrever('DELETE FROM fila_pedidos_venda WHERE id = ?', [id]);
}

/** "Tentar de novo" depois de uma recusa (o vendedor ajustou algo, ou a regra mudou no servidor). */
export async function voltarPedidoLocalParaFila(id: string): Promise<void> {
  await escrever("UPDATE fila_pedidos_venda SET status = 'PENDENTE', erro = NULL, atualizado_em = ? WHERE id = ?", [
    new Date().toISOString(),
    id,
  ]);
}
