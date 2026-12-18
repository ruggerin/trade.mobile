import { apagarPasta, arquivoGuardado, baixarArquivo, pastaDoApp } from './arquivoGuardado';
import { nomeArquivoLocal, type AnexoComunicado } from './comunicados';

// Anexo do comunicado (imagem ou PDF, docs/155) guardado no aparelho (docs/159): baixado uma vez com
// o token (a URL exige autenticação) para a pasta do app, abre sem internet daí em diante. O download
// e a abertura são comuns com o Material de apoio (lib/arquivoGuardado.ts).

export { abrirArquivoLocal } from './arquivoGuardado';

const PASTA = pastaDoApp('comunicados');

export function caminhoLocal(comunicadoId: string, anexo: AnexoComunicado): string {
  return `${PASTA}${nomeArquivoLocal(comunicadoId, anexo)}`;
}

/** Caminho do arquivo se já foi baixado, senão null. */
export function anexoBaixado(comunicadoId: string, anexo: AnexoComunicado): Promise<string | null> {
  return arquivoGuardado(PASTA, nomeArquivoLocal(comunicadoId, anexo));
}

/** Baixa (se ainda não tem) e devolve o caminho local. Erro = sem rede ou recusado. */
export function baixarAnexo(comunicadoId: string, anexo: AnexoComunicado): Promise<string> {
  return baixarArquivo(PASTA, nomeArquivoLocal(comunicadoId, anexo), anexo.url);
}

/** Apaga os anexos guardados (logout/troca de usuário não precisa: o nome é o uuid do comunicado). */
export async function apagarAnexosGuardados(): Promise<void> {
  await apagarPasta(PASTA);
}
