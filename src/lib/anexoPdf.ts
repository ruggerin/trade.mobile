import { requireOptionalNativeModule } from 'expo';
import * as FileSystem from 'expo-file-system/legacy';
import type { PedidoVenda } from '../types/api';

// Anexo do PDF no compartilhar do celular (Praxis #585 item 1, docs/170 "Anexo do PDF"). O PDF continua
// saindo do servidor por link assinado (docs/135); aqui o app baixa esse link para o cache e abre o
// compartilhar com o ARQUIVO (WhatsApp, e-mail…), em vez de mandar só o link.
//
// Genérico de propósito: recebe a URL assinada e o nome do arquivo. Serve ao espelho do pedido e ao do
// orçamento (docs/136: o mesmo endpoint gera o PDF com o selo "Orçamento — válido até"); o nome do
// arquivo e o título do compartilhar seguem o tipo, como o `nomeArquivoDe` da API.
//
// expo-sharing é módulo nativo novo: só existe no APK da Entrega 5. O pacote JS chama o módulo nativo
// já no `import` e quebraria num APK antigo recebendo OTA; por isso é carregado só aqui, sob demanda,
// depois de conferir que o módulo nativo existe (mesmo padrão de lib/camera.ts). Sem ele, quem chama
// manda o link como antes.

export type ModuloSharing = typeof import('expo-sharing');

/** Resultado do anexo: `anexo` = a folha do sistema abriu com o arquivo; os demais = mandar o link. */
export type ResultadoAnexoPdf = 'anexo' | 'sem_modulo' | 'falha_download';

/** Pasta só destes PDFs no cache: apagada inteira antes de cada download (não acumula arquivos). */
export const PASTA_PDF_COMPARTILHAR = `${FileSystem.cacheDirectory ?? ''}pdf-compartilhar/`;

const TAMANHO_MAXIMO_NOME = 80;

let carregado: ModuloSharing | null | undefined;

export function compartilharArquivoDisponivel(): boolean {
  try {
    return requireOptionalNativeModule('ExpoSharing') != null;
  } catch {
    return false;
  }
}

/** O expo-sharing, ou null se o aparelho não tem o módulo nativo. Carrega uma vez só. */
export function carregarSharing(): ModuloSharing | null {
  if (carregado !== undefined) return carregado;
  if (!compartilharArquivoDisponivel()) {
    carregado = null;
    return carregado;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    carregado = require('expo-sharing') as ModuloSharing;
  } catch {
    carregado = null;
  }
  return carregado;
}

/** Só para os testes: esquece o módulo carregado. */
export function _reiniciarSharingParaTeste(): void {
  carregado = undefined;
}

/**
 * Nome de arquivo legível e seguro em qualquer aparelho/app: sem acento, sem \ / : * ? " < > | nem
 * controle, espaços viram hífen, até 80 caracteres, sempre com ".pdf". Partes vazias são puladas.
 * Ex.: ['Pedido', '12345', 'Mercado São João'] → "Pedido-12345-Mercado-Sao-Joao.pdf".
 */
export function nomeArquivoPdf(partes: (string | number | null | undefined)[]): string {
  const limpo = partes
    .map((p) => (p === null || p === undefined ? '' : String(p)))
    .map((p) =>
      p
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        // eslint-disable-next-line no-control-regex
        .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ')
        .replace(/[^A-Za-z0-9 ._()-]/g, ' ')
        .trim()
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^[.-]+|[.-]+$/g, ''),
    )
    .filter((p) => p.length > 0)
    .join('-')
    .slice(0, TAMANHO_MAXIMO_NOME)
    .replace(/[.-]+$/g, '');
  return `${limpo || 'documento'}.pdf`;
}

/** Texto não vazio (sem espaços nas pontas) ou null. */
function preenchido(v: string | number | null | undefined): string | null {
  const t = v === null || v === undefined ? '' : String(v).trim();
  return t.length > 0 ? t : null;
}

/**
 * "Pedido-<número>-<cliente>.pdf" ("Orcamento-…" no orçamento). O número segue o do próprio PDF
 * (EspelhoPedidoVenda::nomeArquivoDe): o número na empresa (docs/124); na API anterior, o do ERP; sem
 * nenhum, o começo do id.
 */
export function nomeArquivoPedido(pedido: PedidoVenda): string {
  const numero = preenchido(pedido.numero) ?? preenchido(pedido.erp?.numero_pedido) ?? pedido.id.slice(0, 8);
  return nomeArquivoPdf([pedido.orcamento ? 'Orcamento' : 'Pedido', numero, pedido.ponto_venda?.fantasia]);
}

/** Título da folha de compartilhar do sistema (aparece no Android como cabeçalho). */
export function tituloCompartilharPdf(pedido: PedidoVenda): string {
  return pedido.orcamento ? 'Enviar espelho do orçamento' : 'Enviar espelho do pedido';
}

/** Apaga os PDFs baixados antes (só a pasta deste recurso). Nunca falha. */
export async function limparPdfsCompartilhados(): Promise<void> {
  await FileSystem.deleteAsync(PASTA_PDF_COMPARTILHAR, { idempotent: true }).catch(() => {});
}

/**
 * Baixa o PDF da URL assinada para o cache e devolve o caminho local; null se falhou (sem internet,
 * link vencido, resposta vazia). Baixar é separado de abrir o compartilhar porque a folha do app
 * precisa fechar antes (iOS), e o download acontece com ela aberta, mostrando "Baixando…".
 */
export async function baixarPdfParaCompartilhar(url: string, nomeArquivo: string): Promise<string | null> {
  try {
    await limparPdfsCompartilhados();
    await FileSystem.makeDirectoryAsync(PASTA_PDF_COMPARTILHAR, { intermediates: true });
    const destino = `${PASTA_PDF_COMPARTILHAR}${nomeArquivo}`;
    const r = await FileSystem.downloadAsync(url, destino);
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    const info = await FileSystem.getInfoAsync(destino);
    if (!info.exists || !info.size) throw new Error('PDF vazio');
    return destino;
  } catch {
    await limparPdfsCompartilhados();
    return null;
  }
}

/** Abre a folha de compartilhar do sistema com o arquivo PDF local. */
export async function abrirCompartilharPdf(caminho: string, titulo: string, sharing: ModuloSharing): Promise<void> {
  await sharing.shareAsync(caminho, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: titulo });
}

/**
 * Tudo de uma vez, para quem não tem folha própria: baixa e compartilha o arquivo. Sem o módulo
 * nativo ou com falha no download devolve o motivo, e quem chama manda o link como antes.
 */
export async function compartilharPdfComoAnexo(url: string, nomeArquivo: string, titulo: string): Promise<ResultadoAnexoPdf> {
  const sharing = carregarSharing();
  if (!sharing) return 'sem_modulo';
  const caminho = await baixarPdfParaCompartilhar(url, nomeArquivo);
  if (!caminho) return 'falha_download';
  await abrirCompartilharPdf(caminho, titulo, sharing);
  return 'anexo';
}
