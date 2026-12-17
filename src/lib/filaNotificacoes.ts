import axios from 'axios';
import { lerTodasNotificacoes, marcarNotificacoes } from './api/notificacoes';
import { destinoDaFalha } from './comunicados';
import { cancelarLerTodas, excluirAcaoNotificacao, guardarAcaoNotificacao, listarAcoesNotificacoes } from './db/filaNotificacoes';
import type { AcaoNotificacao } from './notificacoes';

// Lida, não lida e "marcar todas" offline-first (Praxis #602), no molde de filaComunicados.ts: grava
// no aparelho primeiro (a tela e o sino já mudam), tenta mandar na hora e, sem internet, a passada da
// fila de envio (lib/filaEnvio.ts) manda quando o sinal voltar. O servidor aceita de novo sem
// problema (marcar o que já está marcado não muda nada).

/** Ids que o servidor marcou em cada "marcar todas" enviado — o "Desfazer" volta todos eles. */
const marcadasPeloServidor = new Map<string, string[]>();

/** Lote do servidor (NotificacaoController::MAX_LOTE). */
const LOTE = 500;

export interface ResultadoNotificacoes {
  enviadas: number;
}

/** Um envio por vez, em ordem: a mesma ação não vai duas vezes e a que chega depois espera a vez. */
let filaDeEnvio: Promise<unknown> = Promise.resolve();

async function mandar(usuarioId: string, grupo: AcaoNotificacao[]): Promise<void> {
  const primeira = grupo[0];
  if (primeira.acao === 'LER_TODAS') {
    const r = await lerTodasNotificacoes(primeira.alvo, primeira.em);
    marcadasPeloServidor.set(`${usuarioId}:${primeira.alvo}`, r.ids ?? []);
    return;
  }
  for (let i = 0; i < grupo.length; i += LOTE) {
    const lote = grupo.slice(i, i + LOTE);
    // `em` da primeira do lote: a hora da leitura de cada uma varia em segundos, não muda o uso.
    await marcarNotificacoes(lote.map((a) => a.alvo), primeira.acao === 'LIDA', lote[0].em);
  }
}

/** Ações seguidas do mesmo tipo vão juntas; "marcar todas" vai sozinho. A ordem é mantida. */
export function agruparAcoes(acoes: AcaoNotificacao[]): AcaoNotificacao[][] {
  const grupos: AcaoNotificacao[][] = [];
  for (const a of acoes) {
    const ultimo = grupos.at(-1);
    if (ultimo && a.acao !== 'LER_TODAS' && ultimo[0].acao === a.acao) ultimo.push(a);
    else grupos.push([a]);
  }
  return grupos;
}

async function enviarAgora(usuarioId: string): Promise<ResultadoNotificacoes> {
  const resultado: ResultadoNotificacoes = { enviadas: 0 };
  for (const grupo of agruparAcoes(await listarAcoesNotificacoes(usuarioId))) {
    try {
      await mandar(usuarioId, grupo);
    } catch (err) {
      const status = axios.isAxiosError(err) ? (err.response?.status ?? null) : null;
      // Sem rede ou erro do servidor: para aqui e mantém a ordem para a próxima passada.
      if (destinoDaFalha(status) === 'TENTAR_DE_NOVO') return resultado;
    }
    for (const a of grupo) await excluirAcaoNotificacao(usuarioId, a);
    resultado.enviadas += grupo.length;
  }
  return resultado;
}

export function enviarNotificacoesPendentes(usuarioId: string): Promise<ResultadoNotificacoes> {
  const envio = filaDeEnvio.then(() => enviarAgora(usuarioId));
  filaDeEnvio = envio.catch(() => undefined);
  return envio;
}

export async function contarNotificacoesPendentes(usuarioId: string): Promise<number> {
  return (await listarAcoesNotificacoes(usuarioId).catch(() => [])).length;
}

export function listarAcoesLocais(usuarioId: string): Promise<AcaoNotificacao[]> {
  return listarAcoesNotificacoes(usuarioId).catch(() => []);
}

/** Marca uma notificação como lida ou não lida: no aparelho já, no servidor quando der. */
export async function registrarLeitura(usuarioId: string, notificacaoId: string, lida: boolean, em: string = new Date().toISOString()): Promise<void> {
  await guardarAcaoNotificacao(usuarioId, { acao: lida ? 'LIDA' : 'NAO_LIDA', alvo: notificacaoId, em });
  void enviarNotificacoesPendentes(usuarioId).catch(() => {});
}

/** "Marcar todas como lidas" até `ate` (a mais nova que a pessoa viu). */
export async function registrarLerTodas(usuarioId: string, ate: string, em: string = new Date().toISOString()): Promise<void> {
  await guardarAcaoNotificacao(usuarioId, { acao: 'LER_TODAS', alvo: ate, em });
  void enviarNotificacoesPendentes(usuarioId).catch(() => {});
}

/**
 * "Desfazer" do "marcar todas": tira da fila se ainda não foi e, de todo jeito, volta como não lidas
 * as que a tela marcou e as que o servidor disse ter marcado. Mandar "não lida" para uma que nunca
 * foi marcada não muda nada, então serve também quando o envio estava no meio do caminho.
 */
export async function desfazerLerTodas(usuarioId: string, ate: string, idsDaTela: string[]): Promise<void> {
  // Envio em andamento: espera ele terminar. Senão o "marcar todas" chega ao servidor depois de lida a
  // lista de ids marcados (ainda vazia) e as que não estavam carregadas na tela ficam lidas.
  await filaDeEnvio.catch(() => undefined);
  await cancelarLerTodas(usuarioId, ate).catch(() => false);
  const ids = new Set([...idsDaTela, ...(marcadasPeloServidor.get(`${usuarioId}:${ate}`) ?? [])]);
  marcadasPeloServidor.delete(`${usuarioId}:${ate}`);
  const em = new Date().toISOString();
  for (const id of ids) await guardarAcaoNotificacao(usuarioId, { acao: 'NAO_LIDA', alvo: id, em });
  void enviarNotificacoesPendentes(usuarioId).catch(() => {});
}
