import axios from 'axios';
import { buscarCaixaComunicados, chaveCaixa, confirmarComunicado, marcarComunicadoLido } from './api/comunicados';
import { lerConsultaCache, salvarConsultaCache } from './db/consultasCache';
import { excluirAcaoComunicado, guardarAcaoComunicado, listarAcoesComunicados } from './db/filaComunicados';
import { aplicarAcoesLocais, destinoDaFalha, trocarNaCaixa, type AcaoComunicado, type CaixaComunicados, type Comunicado } from './comunicados';

// Lido e "Li e entendi" offline-first (docs/159): grava no aparelho primeiro (a tela e o sino já
// mudam), tenta mandar na hora e, sem internet, a passada da fila de envio (lib/filaEnvio.ts) manda
// quando o sinal voltar, com a hora em que a pessoa fez.

export interface ResultadoComunicados {
  enviadas: number;
}

function mandar(comunicadoId: string, acao: AcaoComunicado, em: string): Promise<Comunicado> {
  return acao === 'CONFIRMAR' ? confirmarComunicado(comunicadoId, em) : marcarComunicadoLido(comunicadoId, em);
}

/**
 * Grava o comunicado que o servidor devolveu por cima da caixa guardada no aparelho. Sem isso, ao
 * apagar a ação da fila, a próxima entrada sem internet leria a cópia velha (sem lido/confirmado) e
 * pediria a confirmação de novo (revisão docs/159).
 */
async function gravarNaCaixaGuardada(usuarioId: string, comunicado: Comunicado): Promise<void> {
  const chave = chaveCaixa(usuarioId);
  const caixa = await lerConsultaCache<CaixaComunicados>(chave);
  if (!caixa) return;
  await salvarConsultaCache(chave, trocarNaCaixa(caixa, comunicado));
}

/** Uma ação: true = o servidor já tem (ou recusou de vez); false = ficou na fila. */
async function tentar(usuarioId: string, comunicadoId: string, acao: AcaoComunicado, em: string): Promise<boolean> {
  try {
    const atualizado = await mandar(comunicadoId, acao, em);
    // Se a gravação local falhar, a ação fica na fila (o servidor aceita de novo, é idempotente) e
    // continua valendo por cima da cópia guardada.
    await gravarNaCaixaGuardada(usuarioId, atualizado);
    await excluirAcaoComunicado(usuarioId, comunicadoId, acao);
    return true;
  } catch (err) {
    const status = axios.isAxiosError(err) ? (err.response?.status ?? null) : null;
    if (destinoDaFalha(status) === 'DESCARTAR') {
      await excluirAcaoComunicado(usuarioId, comunicadoId, acao);
      return true;
    }
    return false;
  }
}

export async function registrarAcaoComunicado(usuarioId: string, comunicadoId: string, acao: AcaoComunicado, em: string = new Date().toISOString()): Promise<void> {
  await guardarAcaoComunicado(usuarioId, comunicadoId, acao, em);
  // Best-effort: sem rede fica guardado e a fila manda depois.
  void tentar(usuarioId, comunicadoId, acao, em).catch(() => {});
}

export async function enviarAcoesComunicadosPendentes(usuarioId: string): Promise<ResultadoComunicados> {
  const resultado: ResultadoComunicados = { enviadas: 0 };
  for (const a of await listarAcoesComunicados(usuarioId)) {
    if (await tentar(usuarioId, a.comunicadoId, a.acao, a.em)) resultado.enviadas++;
  }
  return resultado;
}

/** Lidos/confirmados feitos no aparelho que o servidor ainda não recebeu (entra no "falta enviar"). */
export async function contarAcoesComunicadosPendentes(usuarioId: string): Promise<number> {
  return (await listarAcoesComunicados(usuarioId).catch(() => [])).length;
}

/** Caixa do servidor (ou a guardada, sem internet) com o que a pessoa fez no aparelho por cima. */
export async function caixaComAcoesLocais(usuarioId: string): Promise<CaixaComunicados> {
  const [caixa, acoes] = await Promise.all([buscarCaixaComunicados(usuarioId), listarAcoesComunicados(usuarioId).catch(() => [])]);
  return { ...caixa, comunicados: aplicarAcoesLocais(caixa.comunicados ?? [], acoes) };
}

/** Só o que está guardado no aparelho (sem rede nenhuma), já com as ações locais. */
export async function caixaGuardada(usuarioId: string): Promise<CaixaComunicados | null> {
  const caixa = await lerConsultaCache<CaixaComunicados>(chaveCaixa(usuarioId));
  if (!caixa) return null;
  const acoes = await listarAcoesComunicados(usuarioId).catch(() => []);
  return { ...caixa, comunicados: aplicarAcoesLocais(caixa.comunicados ?? [], acoes) };
}
