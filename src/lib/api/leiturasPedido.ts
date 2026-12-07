import type { ProdutoCatalogo } from '../../types/api';
import { buscarProdutosVendaPorIds } from '../db/produtosVendaCache';
import { tipoDaFoto, type AutorLeitura, type ItemFinalLeitura, type LeituraPedido, type PayloadRevisao } from '../pedidoPorFoto';
import { tamanhoDoArquivo, timeoutDeEnvio } from '../timeoutEnvio';
import { apiClient } from './client';
import { listarProdutosCatalogo } from './produtosAuditoria';

// Pedido por foto (docs/134). Só online: a leitura depende do servidor (Underlink). O pedido em si
// segue o fluxo normal (POST /pedidos-venda), com ou sem internet.

export interface EnvioLeitura {
  pontoVendaId: string;
  visitaId?: string | null;
  // Gerado no app: reenviar o mesmo depois de perder a resposta devolve a leitura que já existe.
  uuidAparelho: string;
  autor: AutorLeitura;
  fotos?: string[];
  texto?: string;
}

export async function enviarLeitura(e: EnvioLeitura): Promise<LeituraPedido> {
  const form = new FormData();
  form.append('ponto_venda_uuid', e.pontoVendaId);
  if (e.visitaId) form.append('visita_uuid', e.visitaId);
  form.append('uuid_aparelho', e.uuidAparelho);
  form.append('autor', e.autor);
  const fotos = e.fotos ?? [];
  if (fotos.length) {
    // 'fotos[]' repetido: o Laravel lê como lista de arquivos (mesmo formato de lib/api/visitas.ts).
    for (const uri of fotos) form.append('fotos[]', { uri, ...tipoDaFoto(uri) } as unknown as Blob);
  } else {
    form.append('texto', e.texto ?? '');
  }
  const bytes = (await Promise.all(fotos.map(tamanhoDoArquivo))).reduce((s, b) => s + b, 0);
  const { data } = await apiClient.post<{ leitura: LeituraPedido }>('/pedidos-venda/leituras', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: timeoutDeEnvio(bytes),
  });
  return data.leitura;
}

export async function buscarLeitura(id: string): Promise<LeituraPedido> {
  const { data } = await apiClient.get<{ leitura: LeituraPedido }>(`/pedidos-venda/leituras/${id}`);
  return data.leitura;
}

export async function revisarLeitura(id: string, payload: PayloadRevisao): Promise<{ leitura: LeituraPedido; itens: ItemFinalLeitura[] }> {
  const { data } = await apiClient.post<{ leitura: LeituraPedido; itens: ItemFinalLeitura[] }>(`/pedidos-venda/leituras/${id}/revisao`, payload, {
    timeout: 20_000,
  });
  return data;
}

/**
 * Produtos da leitura com preço, embalagens e estoque (para a grade do pedido): primeiro o catálogo
 * do aparelho; o que faltar, pela busca do pedido (pelo código do ERP). Nunca lança.
 */
export async function produtosDaLeitura(
  pedidos: { uuid: string; codigo: string | null; descricao: string }[],
  conhecidos: Map<string, ProdutoCatalogo> = new Map(),
): Promise<Map<string, ProdutoCatalogo>> {
  const mapa = new Map(conhecidos);
  const faltam = () => pedidos.filter((p) => !mapa.has(p.uuid));
  try {
    for (const p of await buscarProdutosVendaPorIds(faltam().map((p) => p.uuid))) mapa.set(p.id, p);
  } catch {
    // Sem catálogo no aparelho: tenta a rede.
  }
  const vistos = new Set<string>();
  for (const p of faltam().slice(0, 20)) {
    const termo = (p.codigo || p.descricao).trim();
    if (!termo || vistos.has(termo)) continue;
    vistos.add(termo);
    try {
      const { produtos } = await listarProdutosCatalogo({ busca: termo, paraPedido: true });
      for (const achado of produtos) if (!mapa.has(achado.id)) mapa.set(achado.id, achado);
    } catch {
      break;
    }
  }
  return mapa;
}
