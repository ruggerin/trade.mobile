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

/** Catálogo do pedido pelos códigos (externo ou de barras, casamento exato), numa chamada só. */
export async function buscarProdutosPorCodigos(codigos: string[]): Promise<ProdutoCatalogo[]> {
  const { data } = await apiClient.get<{ produtos: ProdutoCatalogo[] }>('/produtos-auditoria', {
    params: { ativo: 1, para_pedido: 1, codigos: codigos.join(','), por_pagina: 1000 },
  });
  return data.produtos;
}

// Buscas pelo nome quando o produto não tem código ou o código não achou.
const MAX_BUSCAS_POR_NOME = 20;

/**
 * Produtos da leitura com preço, embalagens e estoque (para a grade do pedido): primeiro o catálogo
 * do aparelho; o que faltar, pela rede — todos os códigos numa chamada e, para o resto, a busca
 * pelo nome (até 20). Nunca lança: quem chama confere o que não veio (conferirProdutos) antes de
 * gravar a revisão.
 */
export async function produtosDaLeitura(
  pedidos: { uuid: string; codigo: string | null; descricao: string }[],
  conhecidos: Map<string, ProdutoCatalogo> = new Map(),
): Promise<Map<string, ProdutoCatalogo>> {
  const mapa = new Map(conhecidos);
  const faltam = () => pedidos.filter((p) => !mapa.has(p.uuid));
  if (!faltam().length) return mapa;
  try {
    for (const p of await buscarProdutosVendaPorIds(faltam().map((p) => p.uuid))) mapa.set(p.id, p);
  } catch {
    // Sem catálogo no aparelho: tenta a rede.
  }
  const codigos = [...new Set(faltam().flatMap((p) => (p.codigo?.trim() ? [p.codigo.trim()] : [])))];
  if (codigos.length) {
    try {
      for (const achado of await buscarProdutosPorCodigos(codigos)) if (!mapa.has(achado.id)) mapa.set(achado.id, achado);
    } catch {
      // Segue para a busca pelo nome; se a rede caiu, ela também para.
    }
  }
  const vistos = new Set<string>();
  for (const p of faltam()) {
    if (vistos.size >= MAX_BUSCAS_POR_NOME) break;
    if (mapa.has(p.uuid)) continue;
    const termo = p.descricao.trim();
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
