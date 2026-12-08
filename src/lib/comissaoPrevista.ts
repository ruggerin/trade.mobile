import { cores } from '../theme/cores';
import type { ComissaoDoMes, RespostaComissao, SituacaoComissao } from './api/comissaoPrevista';
import { formatarMoeda } from './pedidoVenda';

// Regras de tela da comissão prevista (docs/163, protótipo V3 "Comissao", "Inicio" e "PedidoFechar").
// O número do mês vem pronto do servidor; aqui só a previsão do pedido que está sendo fechado (no
// aparelho, para funcionar sem internet) e os textos. O % é sempre o do ERP: o do produto, senão o
// do vendedor. Sem nenhum, não se mostra número (zero seria falso).

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export const SUB_FECHAR = '% do ERP · oficial só depois de faturar';

/** "3,0%": uma casa, como no protótipo. */
export function textoPct(v: number | null | undefined): string {
  return v === null || v === undefined ? '—' : `${v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`;
}

/** % do item: o do produto (ERP), senão o do vendedor; null = o ERP não informou nenhum. */
export function percentualDoItem(produto: number | null | undefined, vendedor: number | null | undefined): number | null {
  if (produto !== null && produto !== undefined && Number.isFinite(produto)) return produto;
  if (vendedor !== null && vendedor !== undefined && Number.isFinite(vendedor)) return vendedor;
  return null;
}

export interface ItemPrevisao {
  /** Quantidade em unidades (a embalagem já convertida). */
  unidades: number;
  preco: number;
  percentual: number | null;
}

export interface PrevisaoPedido {
  valor: number;
  /** null = nenhum item com % do ERP. */
  comissao: number | null;
  itensComPercentual: number;
  itensSemPercentual: number;
  percentualMedio: number | null;
}

/**
 * Preço do item para a comissão: o que o pedido cobra, com o desconto da campanha (docs/160), igual ao
 * total do Fechar e ao que o servidor grava no item (CampanhasVenda::aplicar). Sem campanha, o digitado.
 */
export function precoParaComissao(digitado: number, aplicadoPelaCampanha: number | null | undefined): number {
  return aplicadoPelaCampanha ?? digitado;
}

/** Comissão prevista do pedido aberto: quantidade × preço × % de cada item, como o servidor. */
export function previstaDoPedido(itens: ItemPrevisao[]): PrevisaoPedido {
  let valor = 0;
  let comissao: number | null = null;
  let valorComPct = 0;
  let com = 0;
  let sem = 0;
  for (const i of itens) {
    if (!(i.unidades > 0) || !(i.preco >= 0)) continue;
    const v = Math.round(i.unidades * i.preco * 100) / 100;
    valor += v;
    if (i.percentual === null) {
      sem++;
      continue;
    }
    com++;
    comissao = (comissao ?? 0) + (v * i.percentual) / 100;
    valorComPct += v;
  }
  return {
    valor: Math.round(valor * 100) / 100,
    comissao: comissao === null ? null : Math.round(comissao * 100) / 100,
    itensComPercentual: com,
    itensSemPercentual: sem,
    percentualMedio: comissao !== null && valorComPct > 0 ? Math.round(((comissao * 100) / valorComPct) * 100) / 100 : null,
  };
}

/** Linha "Comissão prevista" do Fechar. */
export function linhaFechar(p: PrevisaoPedido): { valor: string; sub: string } {
  if (p.comissao === null) {
    return { valor: 'Sem dado', sub: 'o ERP ainda não manda o % de comissão' };
  }
  const total = p.itensComPercentual + p.itensSemPercentual;
  return {
    valor: formatarMoeda(p.comissao),
    sub: p.itensSemPercentual > 0 ? `% do ERP em ${p.itensComPercentual} de ${total} itens · oficial só depois de faturar` : SUB_FECHAR,
  };
}

/** Mês atual e o anterior (fechado), como os chips do protótipo. `mes` = AAAA-MM. */
export function mesesDaTela(hoje: Date): { mes: string; nome: string }[] {
  const atual = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const anterior = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
  return [atual, anterior].map((d) => ({ mes: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, nome: MESES[d.getMonth()] }));
}

export function nomeDoMes(mes: string): string {
  return MESES[Number(mes.slice(5, 7)) - 1] ?? mes;
}

/** Resumo do topo da tela: mês aberto mostra o previsto sobre o transmitido; fechado, o faturado. */
export function resumoDoMes(d: ComissaoDoMes): { rotulo: string; prevista: string; sub: string } {
  const nome = nomeDoMes(d.mes);
  if (!d.tem_dado) {
    return {
      rotulo: d.fechado ? `${nome} (mês fechado)` : `Prevista em ${nome.toLowerCase()} (até hoje)`,
      prevista: 'Sem dado',
      sub: 'O ERP ainda não manda o % de comissão por produto ou por vendedor. Quando mandar, a previsão aparece aqui.',
    };
  }
  if (d.fechado) {
    return {
      rotulo: `${nome} (mês fechado)`,
      prevista: formatarMoeda(d.faturado.comissao),
      sub: `sobre ${formatarMoeda(d.faturado.valor)} faturados${d.faturado.percentual_medio !== null ? ` · ${textoPct(d.faturado.percentual_medio)} em média` : ''}`,
    };
  }
  return {
    rotulo: `Prevista em ${nome.toLowerCase()} (até hoje)`,
    prevista: formatarMoeda(d.transmitido.comissao),
    sub: `sobre ${formatarMoeda(d.transmitido.valor)} transmitidos${d.transmitido.percentual_medio !== null ? ` · ${textoPct(d.transmitido.percentual_medio)} em média` : ''}`,
  };
}

/** Cartão do Início; null = não mostra (parâmetro desligado ou nada guardado). */
export function cartaoInicio(r: RespostaComissao | null | undefined): { valor: string; sub: string } | null {
  if (!r || !r.habilitado) return null;
  if (!r.tem_dado) return { valor: 'Sem dado', sub: 'o ERP ainda não manda o %' };
  return { valor: formatarMoeda(r.transmitido.comissao ?? 0), sub: 'no mês, sobre o transmitido' };
}

/**
 * Valor à direita de cada pedido da lista: a comissão sobre o transmitido, para fechar com o valor e
 * o % mostrados ao lado (valor × % = comissão, como no protótipo). O faturado vai na linha de baixo.
 */
export function comissaoDaLinha(p: { comissao: number | null; situacao: SituacaoComissao }): string {
  if (p.situacao === 'CANCELADO') return formatarMoeda(0);
  return p.comissao === null ? '—' : formatarMoeda(p.comissao);
}

/**
 * Linha do faturado do pedido, só quando o faturado difere do transmitido (corte ou devolução):
 * "Faturado R$ 220,00 · comissão R$ 9,00". null = não faturou ou faturou igual ao transmitido.
 */
export function faturadoDaLinha(p: {
  valor: number;
  comissao: number | null;
  valor_faturado: number | null;
  comissao_faturada: number | null;
  situacao: SituacaoComissao;
}): string | null {
  if (p.situacao === 'CANCELADO' || p.valor_faturado === null) return null;
  const mesmoValor = Math.abs(p.valor_faturado - p.valor) < 0.005;
  const cf = p.comissao_faturada;
  const mesmaComissao = cf === null || p.comissao === null ? cf === p.comissao : Math.abs(cf - p.comissao) < 0.005;
  if (mesmoValor && mesmaComissao) return null;
  const com = p.comissao_faturada === null ? '' : ` · comissão ${formatarMoeda(p.comissao_faturada)}`;
  return `Faturado ${formatarMoeda(p.valor_faturado)}${com}`;
}

export const COR_SITUACAO: Record<SituacaoComissao, { fundo: string; cor: string }> = {
  FATURADO: { fundo: cores.sucessoFundo, cor: cores.sucessoTexto },
  FATURADO_CORTE: { fundo: cores.sucessoFundo, cor: cores.sucessoTexto },
  FATURADO_DEVOLUCAO: { fundo: cores.sucessoFundo, cor: cores.sucessoTexto },
  AGUARDANDO_FATURAR: { fundo: cores.primariaClara, cor: cores.primariaTexto },
  AGUARDANDO_AUTORIZACAO: { fundo: cores.acentoClaro, cor: cores.acentoTexto },
  BLOQUEADO: { fundo: cores.erroFundo, cor: cores.erroTexto },
  CANCELADO: { fundo: cores.divisor, cor: cores.textoSecundario },
};

/** "Atualizado às 10:42" (ou "em 07/12 às 10:42" quando não é de hoje): é o último dado guardado. */
export function textoAtualizado(iso: string | null | undefined, agora: Date): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const mesmoDia = d.getFullYear() === agora.getFullYear() && d.getMonth() === agora.getMonth() && d.getDate() === agora.getDate();
  return mesmoDia ? `Atualizado às ${hora}` : `Atualizado em ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${hora}`;
}
