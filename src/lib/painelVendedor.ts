import { dataLocal } from './acompanhamentos';
import type { PedidoLocal } from './db/filaPedidosVenda';
import { esteiraDoPedido, diasParaVencer, seloOrcamento, tituloDoPedido, type Tom } from './esteiraPedido';
import { pedidoEnviado } from './resumoVendedor';
import type { PedidoVenda } from '../types/api';

// Início do vendedor em painel (docs/137 §2, Praxis #438). Tudo sai dos pedidos do vendedor que o app
// já busca (GET /pedidos-venda) e da meta (GET /metas, docs/123): nenhum número é estimado.
// "Transmitido" = pedido enviado (aguardando autorização, aprovado ou concluído), a mesma regra do
// relatório de positivação do admin; rascunho, orçamento e cancelado não contam.

export interface Transmitido {
  valor: number;
  pedidos: number;
  clientes: number;
}

export function transmitido(pedidos: PedidoVenda[], de: string, ate: string): Transmitido {
  const enviados = pedidos.filter((p) => {
    if (!pedidoEnviado(p)) return false;
    const dia = dataLocal(new Date(p.created_at));
    return dia >= de && dia <= ate;
  });
  return {
    valor: Math.round(enviados.reduce((t, p) => t + (p.total ?? 0), 0) * 100) / 100,
    pedidos: enviados.length,
    clientes: new Set(enviados.map((p) => p.ponto_venda?.id).filter(Boolean)).size,
  };
}

export interface Semana {
  /** Segunda-feira da semana, AAAA-MM-DD. */
  inicio: string;
  /** "09/11" ou "Esta". */
  rotulo: string;
  valor: number;
  atual: boolean;
}

/** Segunda-feira da semana de `d` (meia-noite local). */
export function segundaDaSemana(d: Date): Date {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}

/** Valor transmitido nas últimas `quantas` semanas (segunda a domingo), a atual por último. */
export function vendaPorSemana(pedidos: PedidoVenda[], hoje: Date, quantas = 5): Semana[] {
  const atual = segundaDaSemana(hoje);
  const semanas: Semana[] = [];
  for (let i = quantas - 1; i >= 0; i--) {
    const inicio = new Date(atual);
    inicio.setDate(inicio.getDate() - i * 7);
    const fim = new Date(inicio);
    fim.setDate(fim.getDate() + 6);
    const de = dataLocal(inicio);
    semanas.push({
      inicio: de,
      rotulo: i === 0 ? 'Esta' : `${de.slice(8, 10)}/${de.slice(5, 7)}`,
      valor: transmitido(pedidos, de, dataLocal(fim)).valor,
      atual: i === 0,
    });
  }
  return semanas;
}

/** Primeiro dia que o painel precisa buscar: o menor entre o dia 1 do mês e a segunda de N−1 semanas atrás. */
export function inicioDaBusca(hoje: Date, semanas = 5): string {
  const seg = segundaDaSemana(hoje);
  seg.setDate(seg.getDate() - (semanas - 1) * 7);
  const primeiro = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  return dataLocal(seg < primeiro ? seg : primeiro);
}

/**
 * Linha da meta no gráfico semanal: a meta de valor do mês dividida pelos dias úteis do mês, vezes
 * os 5 dias úteis de uma semana cheia. null sem meta.
 */
export function metaSemanal(metaMes: number | null | undefined, diasUteisDoMes: number): number | null {
  if (!metaMes || metaMes <= 0 || diasUteisDoMes <= 0) return null;
  return Math.round((metaMes / diasUteisDoMes) * 5 * 100) / 100;
}

/** "R$ 6,8 mil", "R$ 950". */
export function valorCurto(v: number): string {
  if (Math.abs(v) >= 1000) return `R$ ${(v / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mil`;
  return `R$ ${Math.round(v).toLocaleString('pt-BR')}`;
}

// --- Pedidos com pendência: o que pede uma ação do vendedor ---

export type DestinoPendencia = 'acompanhar' | 'continuar' | 'orcamento' | 'fila';

export interface Pendencia {
  chave: string;
  pedidoId: string | null;
  cliente: string;
  texto: string;
  selo: string;
  tom: Tom;
  destino: DestinoPendencia;
  ordem: number;
}

/** Orçamento entra na lista de pendências quando vence hoje, amanhã ou depois de amanhã. */
export const ORCAMENTO_VENCENDO_DIAS = 2;

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function pendenciasDoVendedor(pedidos: PedidoVenda[], fila: PedidoLocal[], hoje: Date = new Date()): Pendencia[] {
  const lista: Pendencia[] = [];
  for (const f of fila) {
    const recusado = f.status === 'ERRO';
    lista.push({
      chave: `fila:${f.id}`,
      pedidoId: f.servidorId ?? null,
      cliente: f.pontoVenda.fantasia,
      texto: recusado ? `Recusado: ${f.erro ?? 'veja o motivo em Pedidos'}` : 'No aparelho, esperando internet para enviar',
      selo: recusado ? 'Recusado' : 'No aparelho',
      tom: recusado ? 'erro' : 'atencao',
      destino: 'fila',
      ordem: recusado ? 0 : 3,
    });
  }
  const vistos = new Set<string>();
  for (const p of pedidos) {
    if (vistos.has(p.id)) continue;
    vistos.add(p.id);
    const cliente = [p.ponto_venda?.fantasia ?? '—', p.numero ? tituloDoPedido(p).replace('Pedido ', '') : null].filter(Boolean).join(' · ');
    const base = { chave: p.id, pedidoId: p.id, cliente };
    if (p.status === 'RASCUNHO' && p.orcamento) {
      const dias = diasParaVencer(p.orcamento_validade, hoje);
      if (dias === null || dias < 0 || dias > ORCAMENTO_VENCENDO_DIAS) continue;
      const selo = seloOrcamento(p, hoje).texto.replace('Orçamento · ', '');
      lista.push({ ...base, texto: `Orçamento de ${moeda(p.total)}`, selo: selo.charAt(0).toUpperCase() + selo.slice(1), tom: 'info', destino: 'orcamento', ordem: 5 });
      continue;
    }
    if (p.status === 'RASCUNHO') {
      const itens = p.total_itens ?? p.itens?.length ?? 0;
      lista.push({ ...base, texto: `Rascunho de ${quandoCurto(p.updated_at, hoje)}, ${plural(itens, 'item', 'itens')}`, selo: 'Rascunho', tom: 'neutro', destino: 'continuar', ordem: 4 });
      continue;
    }
    if (p.status === 'PENDENTE_AUTORIZACAO') {
      const n = (p.itens ?? []).filter((i) => i.requer_autorizacao).length;
      lista.push({ ...base, texto: n ? `${plural(n, 'item pede', 'itens pedem')} autorização de preço` : 'Aguardando autorização do gestor', selo: 'Autorização', tom: 'atencao', destino: 'acompanhar', ordem: 2 });
      continue;
    }
    const e = esteiraDoPedido(p);
    if (e.tom === 'erro' && !e.cancelado) {
      const bloqueado = e.selo === 'Bloqueado no ERP';
      lista.push({ ...base, texto: bloqueado ? `ERP bloqueou${p.erp?.mensagem ? `: ${p.erp.mensagem}` : ''}` : `Erro no ERP${p.erp?.mensagem ? `: ${p.erp.mensagem}` : ''}`, selo: bloqueado ? 'Bloqueado' : 'Erro no ERP', tom: 'erro', destino: 'acompanhar', ordem: 1 });
    }
  }
  return lista.sort((a, b) => a.ordem - b.ordem);
}

function moeda(v: number | null | undefined): string {
  return (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** "hoje", "ontem" ou "dd/mm". */
export function quandoCurto(iso: string, hoje: Date = new Date()): string {
  const dia = dataLocal(new Date(iso));
  const h = dataLocal(hoje);
  const ontem = new Date(hoje);
  ontem.setDate(ontem.getDate() - 1);
  if (dia === h) return 'hoje';
  if (dia === dataLocal(ontem)) return 'ontem';
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}
