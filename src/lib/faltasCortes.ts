import type { AcompanhamentoErpPedido, CriticaErp, ItemAcompanhamentoErp, PedidoVendaHistorico, SituacaoItemErp } from '../types/api';
import { criticasDoPedido, type Critica, type Tom } from './esteiraPedido';

// Faltas, cortes e críticas do ERP no acompanhamento do pedido (docs/152, Praxis #437), lidos de
// GET /pedidos-venda/{uuid}/acompanhamento (docs/141 §5). O app não calcula corte: só mostra o que o
// ERP mandou. Sem retorno (extrator desligado), as telas ficam no estado vazio honesto.

export const SELO_SITUACAO_ITEM: Record<SituacaoItemErp, { texto: string; tom: Tom }> = {
  CORTADO: { texto: 'Ficou todo de fora', tom: 'erro' },
  CORTE_PARCIAL: { texto: 'Corte parcial', tom: 'atencao' },
  FATURADO: { texto: 'Faturado', tom: 'ok' },
  ATENDIDO: { texto: 'Atendido', tom: 'info' },
  SEM_RETORNO: { texto: 'Sem retorno do ERP', tom: 'neutro' },
};

const ORDEM_SITUACAO: Record<SituacaoItemErp, number> = { CORTADO: 0, CORTE_PARCIAL: 1, ATENDIDO: 2, FATURADO: 2, SEM_RETORNO: 3 };

/** Itens com corte primeiro (os que pedem atenção); no resto, a ordem do pedido. */
export function itensDaAbaFaltas(a: AcompanhamentoErpPedido): ItemAcompanhamentoErp[] {
  return a.itens
    .map((item, n) => ({ item, n }))
    .sort((x, y) => ORDEM_SITUACAO[x.item.situacao] - ORDEM_SITUACAO[y.item.situacao] || x.n - y.n)
    .map((x) => x.item);
}

/** Algum item ficou de fora (no todo ou em parte). */
export function acompanhamentoTemCorte(a: AcompanhamentoErpPedido | null | undefined): boolean {
  return !!a && (a.resumo.itens_com_corte > 0 || a.resumo.valor_cortado > 0);
}

const quantidadeFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });

/** Quantidade do ERP para a grade; nula vira "—" (o ERP não informou). */
export function quantidadeErp(q: number | null | undefined): string {
  return q === null || q === undefined ? '—' : quantidadeFmt.format(q);
}

/** "1 de 2 itens com corte". */
export function textoItensComCorte(a: AcompanhamentoErpPedido): string {
  const { itens_com_corte: n, itens } = a.resumo;
  return `${n} de ${itens} ${itens === 1 ? 'item' : 'itens'} com corte`;
}

export interface CriticaComProduto extends Critica {
  produto?: string | null;
}

const TIPOS = new Set(['INFO', 'ALERTA', 'ERRO']);

function horario(iso: string | null | undefined): number {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Aba Críticas: as críticas estruturadas do ERP (nível, mensagem, produto e hora) mais a passagem pela
 * fila que só existe no histórico (enviado, importado, posição, erro, cancelado). Cada crítica nova
 * também vira uma linha MENSAGEM_ERP no histórico (docs/141 §1), então a linha do histórico que repete
 * uma crítica (pelo `snapshot.critica` ou pelo mesmo nível e texto) sai, para não aparecer duas vezes.
 * Pedido de antes da #437 não tem crítica estruturada e segue só com o histórico, como antes.
 */
export function criticasDoAcompanhamento(historico: PedidoVendaHistorico[] | undefined, criticasErp: CriticaErp[] | null | undefined): CriticaComProduto[] {
  const estruturadas: CriticaComProduto[] = (criticasErp ?? [])
    .filter((c) => TIPOS.has(c.nivel))
    .map((c) => ({ id: `erp:${c.id}`, tipo: c.nivel, texto: c.mensagem, quando: c.ocorreu_em ?? '', produto: c.item?.descricao ?? null }));
  const idsCritica = new Set((criticasErp ?? []).map((c) => c.id));
  const textos = new Set(estruturadas.map((c) => `${c.tipo}|${c.texto.trim()}`));

  const repetidas = new Set(
    (historico ?? [])
      .filter((h) => {
        if (h.acao !== 'MENSAGEM_ERP') return false;
        const snap = (h.snapshot ?? {}) as { critica?: string; tipo?: string };
        if (snap.critica && idsCritica.has(snap.critica)) return true;
        return !!h.motivo && textos.has(`${snap.tipo ?? ''}|${h.motivo.trim()}`);
      })
      .map((h) => h.id),
  );
  const doHistorico = criticasDoPedido(historico).filter((c) => !repetidas.has(c.id));

  return [...doHistorico, ...estruturadas].sort((a, b) => horario(a.quando) - horario(b.quando));
}
