import { dataLocal } from './acompanhamentos';
import type { PedidoVenda } from '../types/api';

// Números da home do vendedor (docs/120): tudo calculado no app a partir dos pedidos do período,
// com a mesma regra do relatório de positivação do admin — conta o pedido ENVIADO (rascunho e
// cancelado não contam); positivado = cliente da carteira com pedido enviado no período.

const ENVIADO: ReadonlySet<PedidoVenda['status']> = new Set(['PENDENTE_AUTORIZACAO', 'APROVADO', 'CONCLUIDO']);

export const pedidoEnviado = (p: PedidoVenda): boolean => ENVIADO.has(p.status);

export interface ResumoPeriodo {
  vendido: number;
  pedidos: number;
  ticketMedio: number | null;
  positivados: number;
  carteira: number;
}

export function resumoDoPeriodo(pedidos: PedidoVenda[], carteira: ReadonlySet<string>): ResumoPeriodo {
  const enviados = pedidos.filter(pedidoEnviado);
  const vendido = Math.round(enviados.reduce((t, p) => t + (p.total ?? 0), 0) * 100) / 100;
  const comPedido = new Set(enviados.map((p) => p.ponto_venda?.id).filter((id): id is string => !!id && carteira.has(id)));
  return {
    vendido,
    pedidos: enviados.length,
    ticketMedio: enviados.length ? Math.round((vendido / enviados.length) * 100) / 100 : null,
    positivados: comPedido.size,
    carteira: carteira.size,
  };
}

/** Valor enviado por dia do mês (índice 0 = dia 1), pela data local de criação. */
export function vendaPorDia(pedidos: PedidoVenda[], ano: number, mes: number): number[] {
  const dias = new Array<number>(new Date(ano, mes, 0).getDate()).fill(0);
  const prefixo = `${ano}-${String(mes).padStart(2, '0')}-`;
  for (const p of pedidos.filter(pedidoEnviado)) {
    const dia = dataLocal(new Date(p.created_at));
    if (dia.startsWith(prefixo)) dias[Number(dia.slice(8, 10)) - 1] += p.total ?? 0;
  }
  return dias;
}

export type SituacaoPedido = 'FILA' | 'AUTORIZACAO' | 'APROVADO' | 'NO_ERP' | 'ERRO_ERP' | 'RASCUNHO';

/**
 * Quantos pedidos em cada situação, do que precisa de atenção ao que já foi. Com a fila do ERP
 * ligada, aprovado vira "enviado ao ERP" até o ERP confirmar; sem ela, fica "aprovado".
 */
/** Em que situação o pedido do servidor está (cancelado não entra em nenhuma). */
export function situacaoDoPedido(p: PedidoVenda): Exclude<SituacaoPedido, 'FILA'> | null {
  if (p.status === 'CANCELADO') return null;
  if (p.status === 'RASCUNHO') return 'RASCUNHO';
  if (p.status === 'PENDENTE_AUTORIZACAO') return 'AUTORIZACAO';
  if (p.erp?.situacao === 'ERRO') return 'ERRO_ERP';
  if (p.erp?.situacao === 'IMPORTADO' || p.status === 'CONCLUIDO') return 'NO_ERP';
  return 'APROVADO';
}

export function situacaoDosPedidos(pedidos: PedidoVenda[], naFilaDoAparelho: number): Record<SituacaoPedido, number> {
  const c: Record<SituacaoPedido, number> = { FILA: naFilaDoAparelho, AUTORIZACAO: 0, APROVADO: 0, NO_ERP: 0, ERRO_ERP: 0, RASCUNHO: 0 };
  for (const p of pedidos) {
    const sit = situacaoDoPedido(p);
    if (sit) c[sit]++;
  }
  return c;
}

export const ROTULO_SITUACAO: Record<SituacaoPedido, string> = {
  FILA: 'Na fila do aparelho',
  AUTORIZACAO: 'Aguardando autorização',
  APROVADO: 'Aprovados',
  NO_ERP: 'No ERP',
  ERRO_ERP: 'Erro no ERP',
  RASCUNHO: 'Rascunhos',
};

export interface IndicadoresCliente {
  // Dias desde a última compra (pedido enviado no app ou faturado no ERP); null = nunca comprou.
  diasDesdeUltimaCompra: number | null;
  // Intervalo médio entre compras nos últimos 180 dias; null com menos de duas compras.
  frequenciaDias: number | null;
  // Ticket médio dos pedidos enviados no app nos últimos 90 dias (o ERP não manda valor).
  ticketMedio: number | null;
  compradoEm90Dias: number;
  pedidosEm90Dias: number;
}

const DIA_MS = 24 * 60 * 60 * 1000;
const meiaNoite = (dia: string) => new Date(`${dia}T00:00:00`).getTime();

/** Indicadores da ficha do cliente. `datasErp` em AAAA-MM-DD (data do pedido faturado). */
export function indicadoresDoCliente(pedidosApp: PedidoVenda[], datasErp: string[], hoje: string): IndicadoresCliente {
  const enviados = pedidosApp.filter(pedidoEnviado);
  const dias = [...new Set([...enviados.map((p) => dataLocal(new Date(p.created_at))), ...datasErp])].sort();
  const hojeMs = meiaNoite(hoje);
  const recentes = dias.filter((d) => hojeMs - meiaNoite(d) <= 180 * DIA_MS);
  const intervalos = recentes.slice(1).map((d, i) => (meiaNoite(d) - meiaNoite(recentes[i])) / DIA_MS);
  const em90 = enviados.filter((p) => hojeMs - meiaNoite(dataLocal(new Date(p.created_at))) <= 90 * DIA_MS);
  const comprado = Math.round(em90.reduce((t, p) => t + (p.total ?? 0), 0) * 100) / 100;
  return {
    diasDesdeUltimaCompra: dias.length ? Math.round((hojeMs - meiaNoite(dias[dias.length - 1])) / DIA_MS) : null,
    frequenciaDias: intervalos.length ? Math.round(intervalos.reduce((t, n) => t + n, 0) / intervalos.length) : null,
    ticketMedio: em90.length ? Math.round((comprado / em90.length) * 100) / 100 : null,
    compradoEm90Dias: comprado,
    pedidosEm90Dias: em90.length,
  };
}
