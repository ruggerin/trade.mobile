import axios from 'axios';
import { buscarCaixaComunicados, chaveCaixa, confirmarComunicado, marcarComunicadoLido } from './api/comunicados';
import { lerConsultaCache } from './db/consultasCache';
import { excluirAcaoComunicado, guardarAcaoComunicado, listarAcoesComunicados } from './db/filaComunicados';
import { aplicarAcoesLocais, destinoDaFalha, type AcaoComunicado, type CaixaComunicados } from './comunicados';

// Lido e "Li e entendi" offline-first (docs/159): grava no aparelho primeiro (a tela e o sino já
// mudam), tenta mandar na hora e, sem internet, a passada da fila de envio (lib/filaEnvio.ts) manda
// quando o sinal voltar, com a hora em que a pessoa fez.

export interface ResultadoComunicados {
  enviadas: number;
}

async function mandar(comunicadoId: string, acao: AcaoComunicado, em: string): Promise<void> {
  if (acao === 'CONFIRMAR') await confirmarComunicado(comunicadoId, em);
  else await marcarComunicadoLido(comunicadoId, em);
}

/** Uma ação: true = o servidor já tem (ou recusou de vez); false = ficou na fila. */
async function tentar(usuarioId: string, comunicadoId: string, acao: AcaoComunicado, em: string): Promise<boolean> {
  try {
    await mandar(comunicadoId, acao, em);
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
