import type { ProdutoCatalogo } from '../../types/api';
import { buscarProdutosVendaCache } from '../db/produtosVendaCache';
import { acharNoCatalogo, avaliarLeitura, termoDeBusca, type ResultadoLeitura } from '../leitorCodigoBarras';
import { buscarProdutosParaPedido } from './produtosAuditoria';

/**
 * Código lido pela câmera → produto (docs/170). Primeiro o catálogo do aparelho (rápido e sem
 * internet, o leitor contínuo não espera a rede); não achando, a busca do pedido (rede, e o cache de
 * novo se a rede cair). Nunca lança: sem catálogo nenhum, o código fica "fora do catálogo".
 */
export async function lerCodigoNoCatalogo(codigo: string): Promise<ResultadoLeitura> {
  const termo = termoDeBusca(codigo);
  let candidatos: ProdutoCatalogo[] = [];
  try {
    candidatos = await buscarProdutosVendaCache(termo, 20);
  } catch {
    // Sem catálogo no aparelho: tenta a rede.
  }
  if (!termo || acharNoCatalogo(candidatos, codigo)) return avaliarLeitura(codigo, candidatos);
  try {
    candidatos = [...candidatos, ...(await buscarProdutosParaPedido(termo)).produtos];
  } catch {
    // Sem rede e sem cache: fica o que havia.
  }
  return avaliarLeitura(codigo, candidatos);
}
