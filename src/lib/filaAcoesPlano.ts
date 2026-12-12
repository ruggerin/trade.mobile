import axios from 'axios';
import { enviarMovimento } from './api/minhasAcoes';
import { ehErroTransitorio } from './db/database';
import { excluirMovimento, listarMovimentos, marcarMovimentoComErro } from './db/filaAcoesPlano';
import { apagarImagemPersistente } from './db/filaRegistros';
import { lerVisitaLocal } from './db/filaVisitas';
import type { MovimentoLocal } from './minhasAcoes';
import { mensagemErroPedido } from './pedidoVenda';

// Envio das etapas de plano de ação movimentadas sem internet (docs/172 §3.5), na passada da fila
// de envio (lib/filaEnvio.ts), DEPOIS das visitas e dos pedidos: a etapa concluída na visita vai com
// a visita do servidor e o pedido ligado já chegou. POST /minhas-acoes/{etapa} com o uuid_aparelho:
// repetir não movimenta de novo.
//
// - Rede caída, 5xx, sessão expirada: fica para a próxima passada.
// - Visita ainda sem id do servidor (check-in na fila): espera.
// - 409 PEDIDO_NAO_ENCONTRADO: o pedido ligado ainda não subiu; espera.
// - 409 ETAPA_JA_FINALIZADA / PLANO_ENCERRADO e 4xx de regra: ERRO com a mensagem (a tela mostra e
//   o usuário descarta).

export interface ResultadoAcoesPlano {
  enviadas: number;
  comErro: number;
}

/** Visita do servidor da etapa concluída na visita; `undefined` = ainda não subiu, esperar. */
async function visitaDoServidor(m: MovimentoLocal): Promise<string | null | undefined> {
  if (!m.visitaLocalId) return null;
  const visita = await lerVisitaLocal(m.visitaLocalId).catch(() => null);
  if (!visita) return null;
  if (visita.servidorId) return visita.servidorId;
  return visita.status === 'REJEITADA' ? null : undefined;
}

export async function enviarAcoesPlanoPendentes(usuarioId: string): Promise<ResultadoAcoesPlano> {
  const resultado: ResultadoAcoesPlano = { enviadas: 0, comErro: 0 };
  for (const m of (await listarMovimentos(usuarioId)).filter((x) => x.status === 'PENDENTE')) {
    const visitaUuid = await visitaDoServidor(m);
    if (visitaUuid === undefined) continue;
    try {
      await enviarMovimento(m.etapaId, {
        acao: m.acao,
        uuid_aparelho: m.id,
        observacao: m.observacao,
        motivo: m.motivo,
        fotos: m.fotos,
        pedido_uuid: m.pedido?.uuid ?? null,
        pedido_uuid_aparelho: m.pedido?.uuid ? null : (m.pedido?.uuidAparelho ?? null),
        visita_uuid: visitaUuid,
        registrado_em: m.em,
      });
      await excluirMovimento(m.id);
      for (const f of m.fotos) await apagarImagemPersistente(f, 'enviada_ao_servidor').catch(() => undefined);
      resultado.enviadas++;
    } catch (err) {
      if (ehErroTransitorio(err) || (axios.isAxiosError(err) && err.response?.status === 401)) continue;
      const codigo = axios.isAxiosError(err) ? (err.response?.data as { codigo?: string } | undefined)?.codigo : undefined;
      if (codigo === 'PEDIDO_NAO_ENCONTRADO') continue;
      await marcarMovimentoComErro(m.id, mensagemErroPedido(err, 'O servidor recusou a ação.'));
      resultado.comErro++;
    }
  }
  return resultado;
}

/** "Descartar" depois de uma recusa, ou "Desfazer (antes de enviar)": sai da fila e as fotos vão junto. */
export async function descartarMovimento(m: MovimentoLocal): Promise<void> {
  await excluirMovimento(m.id);
  for (const f of m.fotos) await apagarImagemPersistente(f, 'promotor_removeu').catch(() => undefined);
}
