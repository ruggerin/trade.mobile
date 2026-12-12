import type { EmbalagemProduto, ProdutoCatalogo } from '../types/api';

// Leitor de código de barras pela câmera (docs/170, Praxis #440). Aqui só a regra, sem câmera:
// código lido → produto e embalagem do catálogo do vendedor, mesma ideia do código digitado na
// busca (comEmbalagemBipada): a embalagem do código lido é a que entra no pedido, com o fator dela.
//
// Leitura de EAN-13, EAN-8, UPC-A e DUN-14 (ITF-14). Os códigos GTIN são comparados com zeros à
// esquerda até 14 dígitos: o "0" que alguns leitores põem na frente (UPC-A lido como EAN-13, EAN-13
// gravado como GTIN-14) não impede de achar o produto.

/** Tipos que a câmera procura (nomes do expo-camera). */
export const TIPOS_LIDOS = ['ean13', 'ean8', 'upc_a', 'itf14'] as const;

export type ResultadoLeitura =
  | { tipo: 'achou'; codigo: string; produto: ProdutoCatalogo; embalagem: EmbalagemProduto | null }
  | { tipo: 'invalido'; codigo: string }
  | { tipo: 'nao_encontrado'; codigo: string };

/** Tira espaços e o caractere de controle que alguns leitores mandam; só dígitos fica só dígitos. */
export function normalizarCodigoLido(bruto: string): string {
  const limpo = (bruto ?? '').replace(/[\s\u0000-\u001f]/g, '');
  return limpo;
}

function soDigitos(codigo: string): boolean {
  return /^\d+$/.test(codigo);
}

/** Dígito verificador GS1 (módulo 10) de EAN-8, UPC-A, EAN-13 e DUN-14. Outro tamanho: false. */
export function digitoVerificadorOk(codigo: string): boolean {
  if (!soDigitos(codigo) || ![8, 12, 13, 14].includes(codigo.length)) return false;
  const digitos = codigo.split('').map(Number);
  const verificador = digitos.pop()!;
  // Da direita para a esquerda, peso 3, 1, 3, 1...
  const soma = digitos.reverse().reduce((total, d, i) => total + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === verificador;
}

/** Chave de comparação: GTIN com zeros à esquerda até 14; outro código, como veio. */
export function chaveDoCodigo(codigo: string): string {
  const c = normalizarCodigoLido(codigo);
  return soDigitos(c) && c.length >= 8 && c.length <= 14 ? c.padStart(14, '0') : c;
}

export function mesmoCodigo(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return chaveDoCodigo(a) === chaveDoCodigo(b);
}

/** O que buscar no catálogo (texto LIKE no aparelho e busca do servidor): sem os zeros da frente. */
export function termoDeBusca(codigo: string): string {
  const c = normalizarCodigoLido(codigo);
  return soDigitos(c) ? c.replace(/^0+(?=\d{8})/, '') : c;
}

/**
 * Produto e embalagem do código, entre os produtos dados. Primeiro a embalagem com esse código (a
 * caixa bipada entra como caixa); depois o código de barras do produto, na embalagem de fator 1 se
 * houver (a unidade), senão na padrão (null).
 */
export function acharNoCatalogo(produtos: ProdutoCatalogo[], codigo: string): { produto: ProdutoCatalogo; embalagem: EmbalagemProduto | null } | null {
  for (const produto of produtos) {
    const embalagem = produto.embalagens?.find((e) => mesmoCodigo(e.codigo_barras, codigo));
    if (embalagem) return { produto, embalagem };
  }
  for (const produto of produtos) {
    if (mesmoCodigo(produto.codigo_barras, codigo)) {
      const unidade = produto.embalagens?.find((e) => e.fator === 1) ?? null;
      return { produto, embalagem: unidade };
    }
  }
  return null;
}

/** Código lido + produtos candidatos → resultado para a tela. */
export function avaliarLeitura(bruto: string, produtos: ProdutoCatalogo[]): ResultadoLeitura {
  const codigo = normalizarCodigoLido(bruto);
  if (!codigo) return { tipo: 'invalido', codigo };
  const achado = acharNoCatalogo(produtos, codigo);
  if (achado) return { tipo: 'achou', codigo, ...achado };
  // Fora do catálogo e com o verificador errado: quase sempre leitura ruim (reflexo, código cortado).
  if (soDigitos(codigo) && [8, 12, 13, 14].includes(codigo.length) && !digitoVerificadorOk(codigo)) return { tipo: 'invalido', codigo };
  if (soDigitos(codigo) && codigo.length < 8) return { tipo: 'invalido', codigo };
  return { tipo: 'nao_encontrado', codigo };
}

/** Códigos que a câmera está vendo (chave do código → último quadro em que apareceu, em ms). */
export type CodigosVistos = Record<string, number>;

/**
 * Um quadro da câmera com `codigo`. A câmera avisa o mesmo código várias vezes por segundo enquanto
 * ele está na frente dela, então um código só conta de novo depois de sumir da câmera por
 * `intervaloMs` (o vendedor tira a caixa e põe de volta): cada quadro em que ele aparece renova o
 * horário, mesmo quando não conta. Vale também para o código fora do catálogo (não vibra de novo) e
 * para dois códigos na frente da câmera ao mesmo tempo (cada um conta uma vez). Código novo
 * enquanto a leitura anterior ainda está sendo processada (`ocupado`) não é marcado: conta no
 * primeiro quadro depois dela.
 */
export function avaliarQuadro(
  codigo: string,
  agora: number,
  vistos: CodigosVistos,
  ocupado: boolean,
  intervaloMs = 1500,
): { processar: boolean; vistos: CodigosVistos } {
  const recentes: CodigosVistos = {};
  for (const [chave, em] of Object.entries(vistos)) if (agora - em < intervaloMs) recentes[chave] = em;
  if (!codigo) return { processar: false, vistos: recentes };
  const chave = chaveDoCodigo(codigo);
  if (chave in recentes) return { processar: false, vistos: { ...recentes, [chave]: agora } };
  if (ocupado) return { processar: false, vistos: recentes };
  return { processar: true, vistos: { ...recentes, [chave]: agora } };
}

/** Texto do aviso para o vendedor. */
export function mensagemDaLeitura(r: Exclude<ResultadoLeitura, { tipo: 'achou' }>): { titulo: string; texto: string } {
  if (r.tipo === 'invalido') {
    return { titulo: 'Não deu para ler', texto: 'Aproxime a câmera do código, sem reflexo, e tente de novo.' };
  }
  return { titulo: 'Código fora do seu catálogo', texto: `O código ${r.codigo} não está no catálogo de venda deste aparelho. Confira o produto ou procure pelo nome.` };
}
