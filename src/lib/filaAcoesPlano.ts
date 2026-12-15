import axios from 'axios';
import { enviarMovimento } from './api/minhasAcoes';
import { ehErroTransitorio } from './db/database';
import { excluirMovimento, listarMovimentos, marcarMovimentoComErro } from './db/filaAcoesPlano';
import { listarPedidosLocais } from './db/filaPedidosVenda';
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
// - 409 PEDIDO_NAO_ENCONTRADO: o pedido ligado ainda não subiu; espera, se ele ainda está na fila de
//   pedidos para subir. Pedido recusado (ERRO) ou que saiu do celular sem chegar ao servidor nunca
//   vai chegar: ERRO com a mensagem, senão a ação ficava para sempre "na fila do celular".
// - 409 ETAPA_JA_FINALIZADA / PLANO_ENCERRADO e 4xx de regra: ERRO com a mensagem (a tela mostra e
//   o usuário descarta).
//
// Ordem por etapa: o movimento que ficou esperando segura os seguintes DA MESMA etapa nesta passada.
// O servidor só reconhece o reenvio pelo último uuid_aparelho gravado: se B passasse na frente de A
// (A aplicado mas com a resposta perdida), o reenvio de A depois de B movimentava de novo.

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

/** Mensagem quando o pedido ligado não vai mais chegar ao servidor; `null` = ainda na fila, esperar. */
async function pedidoQueNaoVaiChegar(usuarioId: string, m: MovimentoLocal): Promise<string | null> {
  const chave = m.pedido?.uuidAparelho;
  if (!chave) return 'O pedido ligado não está no servidor. Descarte esta ação e conclua a etapa de novo, ligando outro pedido.';
  const pedidos = await listarPedidosLocais(usuarioId).catch(() => null);
  if (pedidos === null) return null;
  const local = pedidos.find((p) => p.id === chave);
  if (local?.status === 'PENDENTE') return null;
  return local
    ? 'O pedido ligado foi recusado e não chegou ao servidor. Descarte esta ação e conclua a etapa de novo depois de acertar o pedido.'
    : 'O pedido ligado saiu do celular sem chegar ao servidor. Descarte esta ação e conclua a etapa de novo, ligando outro pedido.';
}

export async function enviarAcoesPlanoPendentes(usuarioId: string): Promise<ResultadoAcoesPlano> {
  const resultado: ResultadoAcoesPlano = { enviadas: 0, comErro: 0 };
  const etapasEsperando = new Set<string>();
  for (const m of (await listarMovimentos(usuarioId)).filter((x) => x.status === 'PENDENTE')) {
    if (etapasEsperando.has(m.etapaId)) continue;
    const esperar = () => etapasEsperando.add(m.etapaId);
    const visitaUuid = await visitaDoServidor(m);
    if (visitaUuid === undefined) {
      esperar();
      continue;
    }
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
      if (ehErroTransitorio(err) || (axios.isAxiosError(err) && err.response?.status === 401)) {
        esperar();
        continue;
      }
      const codigo = axios.isAxiosError(err) ? (err.response?.data as { codigo?: string } | undefined)?.codigo : undefined;
      if (codigo === 'PEDIDO_NAO_ENCONTRADO') {
        const motivo = await pedidoQueNaoVaiChegar(usuarioId, m);
        if (motivo === null) {
          esperar();
          continue;
        }
        await marcarMovimentoComErro(m.id, motivo);
        resultado.comErro++;
        continue;
      }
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
