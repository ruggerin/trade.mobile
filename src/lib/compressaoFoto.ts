import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/**
 * Foto reduzida logo na captura, antes de entrar na fila de envio. A câmera entrega a resolução
 * cheia do sensor (2–5 MB num celular atual mesmo com `quality: 0.7`); em rede lenta isso não
 * sobe dentro do timeout, recomeça do zero e trava a fila — o check-out vai junto. 1600 px no
 * lado maior ainda dá pra ler preço, validade e etiqueta de gôndola na auditoria; JPEG 0,6 fica
 * na faixa de 150–300 KB.
 */
export const LADO_MAXIMO_FOTO_PX = 1600;
export const QUALIDADE_FOTO = 0.6;

/** Novo tamanho mantendo a proporção, ou `null` quando a foto já cabe (não amplia). */
export function dimensoesReduzidas(largura: number, altura: number, ladoMaximo = LADO_MAXIMO_FOTO_PX): { width: number } | { height: number } | null {
  if (!largura || !altura || Math.max(largura, altura) <= ladoMaximo) return null;
  return largura >= altura ? { width: ladoMaximo } : { height: ladoMaximo };
}

/**
 * Devolve o caminho da foto comprimida. Se a compressão falhar por qualquer motivo, devolve a
 * original: foto grande demora pra subir, mas foto perdida é evidência de campo perdida.
 */
export async function comprimirFoto(
  foto: { uri: string; width: number; height: number },
  opcoes: { ladoMaximo?: number; qualidade?: number } = {},
): Promise<string> {
  try {
    const contexto = ImageManipulator.manipulate(foto.uri);
    const reduzir = dimensoesReduzidas(foto.width, foto.height, opcoes.ladoMaximo);
    if (reduzir) contexto.resize(reduzir);
    const imagem = await contexto.renderAsync();
    const salva = await imagem.saveAsync({ compress: opcoes.qualidade ?? QUALIDADE_FOTO, format: SaveFormat.JPEG });
    return salva.uri;
  } catch (err) {
    if (__DEV__) console.warn('[foto] compressão falhou, segue a original', err);
    return foto.uri;
  }
}

/**
 * Folha do pedido por foto (docs/134): letra à mão pede mais detalhe que a foto de gôndola. 2048 px
 * e JPEG 0,75 ficam em ~400–800 KB por folha: 10 folhas cabem com folga nos 30 MB do servidor.
 */
export const LADO_MAXIMO_FOLHA_PX = 2048;
export const QUALIDADE_FOLHA = 0.75;

export function comprimirFolhaPedido(foto: { uri: string; width: number; height: number }): Promise<string> {
  return comprimirFoto(foto, { ladoMaximo: LADO_MAXIMO_FOLHA_PX, qualidade: QUALIDADE_FOLHA });
}
