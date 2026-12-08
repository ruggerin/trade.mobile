// App novo (OTA) com a API ainda sem a rota nova: o Laravel responde 404 "The route api/... could
// not be found." ou 405 "The POST method is not supported for route ...", em inglês. As telas
// mostram o `message` da resposta, então o texto é trocado aqui por um aviso claro em português.
// Um 404 com outra mensagem (registro não encontrado) não muda.
export const MENSAGEM_ROTA_AUSENTE = 'Esta função ainda não está disponível no servidor da sua empresa. Avise o suporte.';

const ROTA_NAO_ENCONTRADA = /^The route .* could not be found\.?$/i;
const METODO_NAO_SUPORTADO = /method is not supported for route/i;

export function ehRotaAusente(status: number | undefined, mensagem: unknown): boolean {
  if (typeof mensagem !== 'string') return false;
  if (status === 404) return ROTA_NAO_ENCONTRADA.test(mensagem.trim());
  if (status === 405) return METODO_NAO_SUPORTADO.test(mensagem);
  return false;
}

/** Troca a mensagem do corpo da resposta (in place) quando a rota não existe na API. */
export function traduzirRotaAusente(status: number | undefined, dados: unknown): void {
  if (!dados || typeof dados !== 'object') return;
  const corpo = dados as { message?: unknown };
  if (ehRotaAusente(status, corpo.message)) corpo.message = MENSAGEM_ROTA_AUSENTE;
}

/** A consulta falhou porque a API ainda não tem a rota (a mensagem já foi trocada pelo interceptor). */
export function falhouPorRotaAusente(erro: unknown): boolean {
  const resposta = (erro as { response?: { status?: number; data?: { message?: unknown } } } | null)?.response;
  const mensagem = resposta?.data?.message;
  return mensagem === MENSAGEM_ROTA_AUSENTE || ehRotaAusente(resposta?.status, mensagem);
}

/** Texto da falha de uma consulta: o aviso de rota ausente, ou o texto padrão da tela. */
export function textoDaFalha(erro: unknown, padrao: string): string {
  return falhouPorRotaAusente(erro) ? MENSAGEM_ROTA_AUSENTE : padrao;
}
