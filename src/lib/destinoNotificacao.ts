import { destinoRuptura } from './rupturasPedido';

/**
 * Para onde leva uma notificação (Praxis #602). Um mapa só para o toque no push (lib/push.ts) e para
 * o item da central de notificações (NotificacoesScreen): os dois abrem o mesmo lugar.
 *
 * Função pura: recebe os `dados` do push (só `tipo` + ids, LGPD) e as abas que existem neste modo do
 * app, e devolve o que fazer. Quem executa é `abrirDestinoNotificacao`, com a navegação de quem chamou.
 * Tipo desconhecido (app mais velho que o servidor) = nenhum destino: o item fica sem toque útil,
 * nunca dá erro.
 */

export type DadosNotificacao = {
  tipo?: string;
  visita_id?: string;
  registro_id?: string;
  pedido_id?: string;
  comunicado_id?: string;
  // Ruptura numa loja da carteira (docs/168) e correção de localização (loja da correção).
  ponto_venda_id?: string;
  produto_id?: string;
  expira_em?: string;
  // Etapa de plano de ação com o usuário (docs/172).
  etapa_id?: string;
  correcao_id?: string;
  // Material de apoio publicado (tarefa #604).
  material_id?: string;
  // Avisos entre vendedor e supervisor (docs/192).
  situacao?: string;
  cliente_pendente_id?: string;
  pedido_limite_id?: string;
  desafio_id?: string;
};

export type Destino =
  | { tipo: 'navegar'; aba: string; params: object }
  // Saída detectada / visita finalizada: a visita local deste aparelho; sem ela, o detalhe do servidor.
  | { tipo: 'visita'; visitaId: string; abrirFinalizar: boolean; aba: string }
  // Loja da carteira guardada no aparelho (modo vendas): abre a ficha do cliente.
  | { tipo: 'cliente'; pontoVendaId: string; params: object; reserva: Destino }
  | { tipo: 'nenhum' };

/** A visita em andamento abre pela Agenda; no modo vendas (docs/120) não há Agenda, e a pilha da Carteira tem a mesma tela. */
export function abaDasVisitas(abas: readonly string[]): 'Agenda' | 'Carteira' {
  return abas.includes('Carteira') ? 'Carteira' : 'Agenda';
}

export function destinoDaNotificacao(dados: DadosNotificacao | null | undefined, abas: readonly string[], agora = new Date()): Destino {
  if (!dados?.tipo) return { tipo: 'nenhum' };
  const vendas = abas.includes('Carteira');

  switch (dados.tipo) {
    case 'saida_detectada':
    case 'visita_finalizada_automaticamente':
      return dados.visita_id
        ? { tipo: 'visita', visitaId: dados.visita_id, abrirFinalizar: dados.tipo === 'saida_detectada', aba: abaDasVisitas(abas) }
        : { tipo: 'nenhum' };
    case 'ruptura_loja':
      return dados.ponto_venda_id
        ? { tipo: 'cliente', pontoVendaId: dados.ponto_venda_id, params: destinoRuptura(dados, agora), reserva: { tipo: 'nenhum' } }
        : { tipo: 'nenhum' };
    case 'comentario':
      return dados.visita_id
        ? { tipo: 'navegar', aba: 'Historico', params: { screen: 'VisitaDetalhe', params: { visitaId: dados.visita_id, abrirRegistroId: dados.registro_id } } }
        : { tipo: 'nenhum' };
    case 'pedido':
      return dados.pedido_id ? { tipo: 'navegar', aba: 'Historico', params: { screen: 'PedidoDetalhe', params: { pedidoId: dados.pedido_id } } } : { tipo: 'nenhum' };
    case 'comunicado':
      // docs/159: abre o comunicado (e marca como lido ao abrir); confirmar e anexo ficam lá.
      return dados.comunicado_id
        ? { tipo: 'navegar', aba: 'Historico', params: { screen: 'ComunicadoDetalhe', params: { comunicadoId: dados.comunicado_id } } }
        : { tipo: 'nenhum' };
    case 'acao_plano':
      // docs/172: o detalhe da etapa, na pilha do Início (Carteira no modo vendas, Agenda no promotor).
      return dados.etapa_id ? { tipo: 'navegar', aba: abaDasVisitas(abas), params: { screen: 'AcaoDetalhe', params: { etapaId: dados.etapa_id } } } : { tipo: 'nenhum' };
    case 'correcao_localizacao': {
      // Antes não abria nada. A lista de lojas é a reserva (aviso antigo sem a loja, ou loja fora da carteira).
      const lista: Destino = vendas
        ? { tipo: 'navegar', aba: 'Carteira', params: { screen: 'Carteira' } }
        : abas.includes('PontosVenda')
          ? { tipo: 'navegar', aba: 'PontosVenda', params: { screen: 'PontosVendaLista' } }
          : { tipo: 'nenhum' };
      return vendas && dados.ponto_venda_id ? { tipo: 'cliente', pontoVendaId: dados.ponto_venda_id, params: {}, reserva: lista } : lista;
    }
    case 'material_apoio': {
      // Tarefa #604: o detalhe do material, na aba dele (planograma desligado) ou dentro dos Planogramas.
      // Desligado ou modo vendas: nenhum destino, o toque só abre o app.
      const aba = abas.includes('MaterialApoio') ? 'MaterialApoio' : abas.includes('Planogramas') && !vendas ? 'Planogramas' : null;
      return aba && dados.material_id
        ? { tipo: 'navegar', aba, params: { screen: 'MaterialApoioDetalhe', params: { materialId: dados.material_id } } }
        : { tipo: 'nenhum' };
    }
    // docs/192: avisos entre vendedor e supervisor — só existem no modo vendas (pilha da Carteira).
    case 'autorizacao_pedido':
      return vendas ? { tipo: 'navegar', aba: 'Carteira', params: { screen: 'Autorizacoes', params: dados.pedido_id ? { pedidoId: dados.pedido_id } : undefined } } : { tipo: 'nenhum' };
    case 'autorizacao_decidida':
      if (!vendas || !dados.pedido_id) return { tipo: 'nenhum' };
      // Recusado volta para rascunho: abre o pedido para corrigir. Aprovado: o acompanhamento.
      return dados.situacao === 'RECUSADO'
        ? { tipo: 'navegar', aba: 'Carteira', params: { screen: 'PedidoVenda', params: { pedidoId: dados.pedido_id } } }
        : { tipo: 'navegar', aba: 'Carteira', params: { screen: 'AcompanhamentoPedido', params: { pedidoId: dados.pedido_id } } };
    case 'cliente_novo_decidido':
      return vendas && dados.cliente_pendente_id
        ? { tipo: 'navegar', aba: 'Carteira', params: { screen: 'ClienteNovoAcompanhar', params: { id: dados.cliente_pendente_id } } }
        : { tipo: 'nenhum' };
    case 'limite_decidido':
      return vendas && dados.ponto_venda_id
        ? { tipo: 'cliente', pontoVendaId: dados.ponto_venda_id, params: { abrirAba: 'financeiro' }, reserva: { tipo: 'nenhum' } }
        : { tipo: 'nenhum' };
    case 'desafio_batido':
    case 'liga_subiu':
      return vendas ? { tipo: 'navegar', aba: 'Carteira', params: { screen: 'MinhaPontuacao' } } : { tipo: 'nenhum' };
    default:
      return { tipo: 'nenhum' };
  }
}

export interface ExecutorDestino {
  navegar: (aba: string, params: object) => void;
  /** Id local da visita deste aparelho pelo id do servidor (null = não está aqui). */
  visitaLocal: (visitaServidorId: string) => Promise<string | null>;
  /** Cliente da carteira guardada no aparelho (null = não está). */
  cliente: (pontoVendaId: string) => Promise<object | null>;
}

/** Executa o destino. Devolve false quando não havia para onde ir. */
export async function abrirDestinoNotificacao(destino: Destino, ex: ExecutorDestino): Promise<boolean> {
  switch (destino.tipo) {
    case 'navegar':
      ex.navegar(destino.aba, destino.params);
      return true;
    case 'visita': {
      const local = await ex.visitaLocal(destino.visitaId).catch(() => null);
      if (local) {
        ex.navegar(destino.aba, { screen: 'VisitaAndamento', params: { visitaLocalId: local, abrirFinalizar: destino.abrirFinalizar } });
      } else {
        // Outro aparelho ou dados limpos: o detalhe da visita pelo servidor.
        ex.navegar('Historico', { screen: 'VisitaDetalhe', params: { visitaId: destino.visitaId } });
      }
      return true;
    }
    case 'cliente': {
      const cliente = await ex.cliente(destino.pontoVendaId).catch(() => null);
      if (cliente) {
        ex.navegar('Carteira', { screen: 'Cliente', params: { cliente, ...destino.params } });
        return true;
      }
      return abrirDestinoNotificacao(destino.reserva, ex);
    }
    default:
      return false;
  }
}
