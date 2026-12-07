import type { PedidoLimiteCredito } from './api/limiteCredito';
import type { TituloCliente } from './api/pontosVenda';
import { formatarMoeda } from './pedidoVenda';
import { cores } from '../theme';

// Aba Financeiro da ficha do cliente (docs/150): atraso dos títulos, texto para compartilhar e
// selos do histórico de pedidos de limite. Os dias são contados no aparelho a partir do vencimento:
// a lista guardada sem internet continua com o atraso certo no dia seguinte.

/** AAAA-MM-DD → DD/MM/AAAA (data pura, sem fuso). */
export function dataBr(data: string): string {
  const [ano, mes, dia] = data.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

/** Dias entre duas datas puras (AAAA-MM-DD): positivo quando `ate` vem depois de `de`. */
export function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate.slice(0, 10)}T00:00:00Z`) - Date.parse(`${de.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
}

/** Dias de atraso (0 = não venceu) no dia `hoje`. */
export function diasDeAtraso(t: Pick<TituloCliente, 'vencimento'>, hoje: string): number {
  return Math.max(0, diasEntre(t.vencimento, hoje));
}

export interface SeloTitulo {
  texto: string;
  cor: string;
  fundo: string;
  vencido: boolean;
}

export function seloDoTitulo(t: Pick<TituloCliente, 'vencimento'>, hoje: string): SeloTitulo {
  const dias = diasEntre(hoje, t.vencimento);
  if (dias < 0) {
    const atraso = -dias;
    return { texto: `${atraso} ${atraso === 1 ? 'dia' : 'dias'} de atraso`, cor: cores.erroTexto, fundo: cores.erroFundo, vencido: true };
  }
  if (dias === 0) return { texto: 'vence hoje', cor: cores.acentoTexto, fundo: cores.acentoClaro, vencido: false };
  return { texto: `vence em ${dias} ${dias === 1 ? 'dia' : 'dias'}`, cor: cores.texto, fundo: cores.divisor, vencido: false };
}

export interface ResumoVencido {
  valor: number;
  quantidade: number;
  maiorAtraso: number;
}

/** Vencidos contados dos títulos no dia `hoje`. */
export function resumoVencido(titulos: Pick<TituloCliente, 'vencimento' | 'valor'>[], hoje: string): ResumoVencido {
  return titulos.reduce<ResumoVencido>(
    (r, t) => {
      const atraso = diasDeAtraso(t, hoje);
      if (atraso === 0) return r;
      return { valor: Math.round((r.valor + t.valor) * 100) / 100, quantidade: r.quantidade + 1, maiorAtraso: Math.max(r.maiorAtraso, atraso) };
    },
    { valor: 0, quantidade: 0, maiorAtraso: 0 },
  );
}

export function rotuloDoTitulo(t: Pick<TituloCliente, 'documento' | 'parcela' | 'codigo_externo'>): string {
  return [t.documento ? `Doc. ${t.documento}` : t.codigo_externo, t.parcela ? `parcela ${t.parcela}` : null].filter(Boolean).join(' · ');
}

/**
 * Mensagem do "Compartilhar título": documento, parcela, valor e vencimento. Sem linha digitável nem
 * PDF do boleto: o ERP ainda não manda (docs/150 §5).
 */
export function textoDoTituloParaCliente(
  t: Pick<TituloCliente, 'documento' | 'parcela' | 'codigo_externo' | 'vencimento' | 'valor'>,
  cliente: { fantasia: string; contato_nome?: string | null },
  hoje: string,
): string {
  const saudacao = cliente.contato_nome ? `Olá, ${cliente.contato_nome}!` : 'Olá!';
  const doc = t.documento ? `documento ${t.documento}` : `título ${t.codigo_externo}`;
  const atraso = diasDeAtraso(t, hoje);
  const vencimento = atraso > 0 ? `venceu em ${dataBr(t.vencimento)} (${atraso} ${atraso === 1 ? 'dia' : 'dias'} em atraso)` : `vence em ${dataBr(t.vencimento)}`;
  return [
    saudacao,
    `Título em aberto de ${cliente.fantasia}:`,
    `${doc[0].toUpperCase()}${doc.slice(1)}${t.parcela ? `, parcela ${t.parcela}` : ''}`,
    `Valor: ${formatarMoeda(t.valor)}`,
    `${vencimento[0].toUpperCase()}${vencimento.slice(1)}`,
  ].join('\n');
}

/**
 * Valor digitado no "Novo limite": "20.000", "20.000,50", "20000", "R$ 20.000,00". Diferente do
 * numeroDigitado do pedido, ponto sem vírgula em grupos de 3 é milhar (ninguém pede limite com
 * centavos separados por ponto). Vazio ou inválido = NaN.
 */
export function valorDigitado(v: string): number {
  const t = v.replace(/R\$/i, '').replace(/\s/g, '');
  if (t === '') return Number.NaN;
  if (t.includes(',')) return Number(t.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''));
  return Number(t);
}

export function pedidoEmAnalise(pedidos: PedidoLimiteCredito[] | undefined): PedidoLimiteCredito | null {
  return pedidos?.find((p) => p.status === 'PENDENTE') ?? null;
}

export const SELO_PEDIDO_LIMITE: Record<PedidoLimiteCredito['status'], { texto: string; cor: string; fundo: string }> = {
  PENDENTE: { texto: 'Em análise', cor: cores.acentoTexto, fundo: cores.acentoClaro },
  APROVADO: { texto: 'Aprovado', cor: cores.sucessoTexto, fundo: cores.sucessoFundo },
  RECUSADO: { texto: 'Recusado', cor: cores.erroTexto, fundo: cores.erroFundo },
};

/** "R$ 12.000,00 → R$ 15.000,00" (ou só o pedido, quando o ERP não tinha mandado o limite). */
export function valoresDoPedidoLimite(p: PedidoLimiteCredito): string {
  const pedido = formatarMoeda(p.limite_solicitado);
  return p.limite_atual !== null ? `${formatarMoeda(p.limite_atual)} → ${pedido}` : `Pedido: ${pedido}`;
}

/** Linha de baixo do histórico: quem pediu e quando; quem decidiu, o valor aprovado e o motivo. */
export function detalheDoPedidoLimite(p: PedidoLimiteCredito): string {
  const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
  const pedido = [p.solicitado_por?.nome, quando(p.created_at)].filter(Boolean).join(', ');
  if (p.status === 'PENDENTE') return `${pedido} · aguardando quem aprova`;
  const quem = p.decidido_por?.nome ?? 'gestor';
  if (p.status === 'APROVADO') {
    const outroValor = p.limite_aprovado !== null && p.limite_aprovado !== p.limite_solicitado ? ` (aprovou ${formatarMoeda(p.limite_aprovado)})` : '';
    const obs = p.observacao_decisao ? `: "${p.observacao_decisao}"` : '';
    return `${pedido} · ${quem} aprovou em ${quando(p.decidido_em)}${outroValor}${obs}`;
  }
  return `${pedido} · ${quem} recusou em ${quando(p.decidido_em)}${p.observacao_decisao ? `: "${p.observacao_decisao}"` : ''}`;
}
