import axios from 'axios';
import { criarPedidoVenda, enviarPedidoVenda } from './api/pedidosVenda';
import { ehErroTransitorio } from './db/database';
import { excluirPedidoLocal, listarPedidosLocais, marcarPedidoLocalComErro, type PedidoLocal } from './db/filaPedidosVenda';
import { lerVisitaLocal } from './db/filaVisitas';
import { mensagemErroPedido } from './pedidoVenda';

// Envio dos pedidos de venda fechados sem internet (docs/120). Roda dentro da passada da fila de
// envio (lib/filaEnvio.ts), depois das visitas — assim o check-in feito sem sinal já subiu e o
// pedido vai ligado à visita.
//
// Cada pedido: POST /pedidos-venda com o uuid_aparelho (repetir devolve o que já existe, sem
// duplicar) e, se ele ainda estiver em rascunho, "enviar" (o orçamento só é criado, docs/140). Rede caída ou 5xx: fica na fila para a
// próxima passada. Recusa de regra (4xx): vira ERRO com o motivo, para o vendedor ver e corrigir.

export interface ResultadoPedidos {
  enviados: number;
  comErro: number;
}

type Visita = { pronta: boolean; servidorId: string | null };

async function visitaDoPedido(pedido: PedidoLocal): Promise<Visita> {
  if (pedido.visitaServidorId) return { pronta: true, servidorId: pedido.visitaServidorId };
  if (!pedido.visitaLocalId) return { pronta: true, servidorId: null };
  const visita = await lerVisitaLocal(pedido.visitaLocalId);
  // Visita descartada ou recusada: o pedido sai sem ela e o servidor decide pela regra da empresa.
  if (!visita || visita.status === 'REJEITADA') return { pronta: true, servidorId: null };
  return { pronta: visita.servidorId !== null, servidorId: visita.servidorId };
}

// Sessão expirada não é culpa do pedido: espera o login e tenta de novo.
function deveTentarDeNovo(err: unknown): boolean {
  return ehErroTransitorio(err) || (axios.isAxiosError(err) && err.response?.status === 401);
}

/** Pedido da fila feito dentro desta visita (pelo id local ou pelo id do servidor). */
export function pedidoEhDaVisita(pedido: PedidoLocal, visita: { id: string; servidorId: string | null }): boolean {
  return pedido.visitaLocalId === visita.id || (!!visita.servidorId && pedido.visitaServidorId === visita.servidorId);
}

/**
 * @param daVisita só os pedidos desta visita: a fila de envio manda o pedido da visita ANTES do
 *   checkout dela (docs/161), senão o servidor não acha a ruptura no pedido e recusa o ciente.
 */
export async function enviarPedidosVendaPendentes(
  usuarioId: string,
  daVisita?: { id: string; servidorId: string | null },
): Promise<ResultadoPedidos> {
  const resultado: ResultadoPedidos = { enviados: 0, comErro: 0 };
  const pedidos = (await listarPedidosLocais(usuarioId)).filter(
    (p) => p.status === 'PENDENTE' && (!daVisita || pedidoEhDaVisita(p, daVisita)),
  );

  for (const pedido of pedidos) {
    const visita = await visitaDoPedido(pedido);
    if (!visita.pronta) continue;

    let servidorId: string | null = pedido.servidorId;
    try {
      const criado = await criarPedidoVenda({
        ponto_venda_uuid: pedido.pontoVenda.id,
        visita_uuid: visita.servidorId,
        observacao: pedido.observacao,
        itens: pedido.itens.map(({ produto_uuid, quantidade, preco, codigo_barras_embalagem }) => ({
          produto_uuid,
          quantidade,
          preco,
          ...(codigo_barras_embalagem ? { codigo_barras_embalagem } : {}),
        })),
        ...(pedido.planoPagamentoId ? { plano_pagamento_uuid: pedido.planoPagamentoId } : {}),
        ...(pedido.cobrancaId ? { cobranca_uuid: pedido.cobrancaId } : {}),
        ...(pedido.cabecalho ?? {}),
        ...(pedido.orcamento ? { orcamento: true, orcamento_validade: pedido.orcamento.validade } : {}),
        // Rupturas do trade (docs/168); pedido antigo na fila não tem e sai como antes.
        ...(pedido.rupturas?.length ? { rupturas: pedido.rupturas } : {}),
        uuid_aparelho: pedido.id,
        criado_offline_em: pedido.criadoEm,
      });
      servidorId = criado.pedido_venda.id;
      if (criado.pedido_venda.status === 'RASCUNHO' && !pedido.orcamento) {
        // docs/192 §4: a justificativa escrita sem internet vai junto (pedido antigo na fila não tem).
        await enviarPedidoVenda(servidorId, pedido.justificativa);
      }
      await excluirPedidoLocal(pedido.id);
      resultado.enviados++;
    } catch (err) {
      if (deveTentarDeNovo(err)) continue;
      await marcarPedidoLocalComErro(pedido.id, mensagemErroPedido(err, 'O servidor recusou o pedido.'), servidorId);
      resultado.comErro++;
    }
  }
  return resultado;
}
