import type { PedidoVenda, PedidoVendaHistorico } from '../types/api';
import { cores } from '../theme';

// Acompanhamento do pedido em esteira (docs/137 §5, Praxis #436): Digitado › Enviado › ERP ›
// Liberado/Bloqueado › Faturado › Entregue, montado só com o que o servidor já tem:
// - status do pedido (RASCUNHO, PENDENTE_AUTORIZACAO, APROVADO, CONCLUIDO, CANCELADO);
// - erp.situacao da fila do ERP (docs/118: AGUARDANDO, RECEBIDO, IMPORTADO, ERRO, CANCELADO_NO_ERP);
// - erp.posicao, a POSICAO da PCPEDC que o extrator manda (L, B, P, M, F, C) ou texto livre;
// - erp.pedido, o Pedido do ERP vinculado (faturamento com permissão; previsão e entrega).
// Empresa sem a fila do ERP não recebe posição nenhuma: a esteira fica Digitado › Enviado › Aprovado ›
// Concluído, sem inventar etapa do ERP.

export type Tom = 'ok' | 'atencao' | 'erro' | 'neutro' | 'info';

export const COR_DO_TOM: Record<Tom, { cor: string; fundo: string }> = {
  ok: { cor: cores.sucessoTexto, fundo: cores.sucessoFundo },
  atencao: { cor: cores.acentoTexto, fundo: cores.acentoClaro },
  erro: { cor: cores.erroTexto, fundo: cores.erroFundo },
  neutro: { cor: cores.textoSecundario, fundo: cores.divisor },
  info: { cor: cores.primariaEscura, fundo: cores.primariaClara },
};

export type PosicaoErp = 'LIBERADO' | 'BLOQUEADO' | 'PENDENTE' | 'MONTADO' | 'FATURADO' | 'CANCELADO';

/** Letra do Winthor (PCPEDC.POSICAO) ou o texto livre que outro ERP mande. Desconhecida = null. */
export function posicaoErp(texto: string | null | undefined): PosicaoErp | null {
  const t = (texto ?? '').trim().toUpperCase();
  if (!t) return null;
  if (t === 'L' || t.startsWith('LIBERAD')) return 'LIBERADO';
  if (t === 'B' || t.startsWith('BLOQUEAD')) return 'BLOQUEADO';
  if (t === 'P' || t.startsWith('PENDENTE')) return 'PENDENTE';
  if (t === 'M' || t.startsWith('MONTAD')) return 'MONTADO';
  if (t === 'F' || t.startsWith('FATURAD')) return 'FATURADO';
  if (t === 'C' || t.startsWith('CANCELAD')) return 'CANCELADO';
  return null;
}

export type EstadoEtapa = 'feita' | 'atual' | 'problema' | 'futura';

export interface Etapa {
  nome: string;
  estado: EstadoEtapa;
}

export interface Esteira {
  etapas: Etapa[];
  /** Selo curto da lista ("Bloqueado no ERP"). */
  selo: string;
  /** Título da faixa do acompanhamento ("Bloqueado no ERP · crédito"). */
  titulo: string;
  texto: string;
  /** ISO do que aconteceu por último, quando o servidor informa. */
  quando: string | null;
  tom: Tom;
  cancelado: boolean;
  /** Empresa sem a fila do ERP: sem etapas de ERP. */
  semErp: boolean;
  faturado: boolean;
  entregue: boolean;
}

const NOMES_ERP = ['Digitado', 'Enviado', 'ERP', 'Liberado', 'Faturado', 'Entregue'];
const NOMES_SEM_ERP = ['Digitado', 'Enviado', 'Aprovado', 'Concluído'];

function etapas(nomes: string[], atual: number, estadoAtual: EstadoEtapa, tudoFeito = false): Etapa[] {
  return nomes.map((nome, i) => ({
    nome,
    estado: tudoFeito || i < atual ? 'feita' : i === atual ? estadoAtual : 'futura',
  }));
}

/** Última mensagem de erro do ERP no histórico (detalhe do pedido), para explicar o bloqueio. */
function ultimaMensagemErro(historico: PedidoVendaHistorico[] | undefined): string | null {
  const erros = (historico ?? []).filter((h) => h.acao === 'MENSAGEM_ERP' && (h.snapshot as { tipo?: string } | null | undefined)?.tipo === 'ERRO');
  const ultima = erros[erros.length - 1];
  return ultima ? (ultima.motivo ?? ultima.descricao) : null;
}

export function esteiraDoPedido(p: PedidoVenda): Esteira {
  const erp = p.erp;
  const posicao = posicaoErp(erp?.posicao);
  const pedidoErp = erp?.pedido ?? null;
  const base = { cancelado: false, semErp: false, faturado: false, entregue: false };

  if (p.status === 'RASCUNHO') {
    if (p.orcamento) {
      return { ...base, etapas: etapas(NOMES_ERP, 0, 'atual'), selo: 'Orçamento', titulo: 'Orçamento', texto: 'Não foi para o ERP. Transforme em pedido quando o cliente aprovar.', quando: p.updated_at, tom: 'info' };
    }
    return { ...base, etapas: etapas(NOMES_ERP, 0, 'atual'), selo: 'Rascunho', titulo: 'Rascunho', texto: 'Ainda não foi enviado.', quando: p.updated_at, tom: 'neutro' };
  }

  const canceladoNoErp = erp?.situacao === 'CANCELADO_NO_ERP' || posicao === 'CANCELADO';
  if (p.status === 'CANCELADO' || canceladoNoErp) {
    const motivo = erp?.mensagem ?? (p.historico ?? []).filter((h) => h.acao === 'CANCELADO' || h.acao === 'CANCELADO_NO_ERP').pop()?.motivo ?? null;
    return {
      ...base,
      cancelado: true,
      etapas: etapas(erp?.situacao ? NOMES_ERP : NOMES_SEM_ERP, -1, 'futura'),
      selo: canceladoNoErp ? 'Cancelado no ERP' : 'Cancelado',
      titulo: canceladoNoErp ? 'Cancelado no ERP' : 'Cancelado',
      texto: motivo ?? 'O pedido foi cancelado.',
      quando: erp?.posicao_em ?? erp?.atualizado_em ?? p.updated_at,
      tom: 'neutro',
    };
  }

  if (p.status === 'PENDENTE_AUTORIZACAO') {
    return {
      ...base,
      etapas: etapas(NOMES_ERP, 1, 'atual'),
      selo: 'Aguardando autorização',
      titulo: 'Aguardando autorização',
      texto: 'Preço abaixo do mínimo ou tipo de venda que pede autorização. O gestor precisa autorizar antes de ir ao ERP.',
      quando: p.updated_at,
      tom: 'atencao',
    };
  }

  // Sem a fila do ERP (empresa sem PEDIDO_VENDA_INTEGRACAO_ERP): aprovado e concluído à mão.
  if (!erp?.situacao) {
    const concluido = p.status === 'CONCLUIDO';
    return {
      ...base,
      semErp: true,
      etapas: etapas(NOMES_SEM_ERP, concluido ? 3 : 2, 'atual', concluido),
      selo: concluido ? 'Concluído' : 'Aprovado',
      titulo: concluido ? 'Concluído' : 'Aprovado',
      texto: concluido ? 'Pedido concluído.' : 'Aprovado. A empresa não recebe a posição do ERP pelo Horus.',
      quando: p.concluido_em ?? p.updated_at,
      tom: concluido ? 'ok' : 'info',
    };
  }

  const quandoErp = erp.atualizado_em ?? p.updated_at;
  if (erp.situacao === 'AGUARDANDO') {
    return { ...base, etapas: etapas(NOMES_ERP, 2, 'atual'), selo: 'Aguardando o ERP', titulo: 'Aguardando o ERP', texto: 'Enviado. O ERP ainda não pegou o pedido.', quando: quandoErp, tom: 'info' };
  }
  if (erp.situacao === 'RECEBIDO') {
    return { ...base, etapas: etapas(NOMES_ERP, 2, 'atual'), selo: 'Recebido pelo ERP', titulo: 'Recebido pelo ERP', texto: 'O ERP pegou o pedido e está importando.', quando: quandoErp, tom: 'info' };
  }
  if (erp.situacao === 'ERRO') {
    return { ...base, etapas: etapas(NOMES_ERP, 2, 'problema'), selo: 'Erro no ERP', titulo: 'Erro no ERP', texto: erp.mensagem ?? 'O ERP recusou o pedido. Veja as críticas.', quando: quandoErp, tom: 'erro' };
  }

  // IMPORTADO: daqui em diante é a posição do ERP e o Pedido do ERP vinculado.
  const numero = erp.numero_pedido ? ` nº ${erp.numero_pedido}` : '';
  const quandoPosicao = erp.posicao_em ?? quandoErp;
  if (pedidoErp?.entregue_em) {
    return { ...base, faturado: true, entregue: true, etapas: etapas(NOMES_ERP, 5, 'feita', true), selo: 'Entregue', titulo: 'Entregue', texto: pedidoErp.numero_nf ? `NF ${pedidoErp.numero_nf}.` : 'Recebido na loja.', quando: pedidoErp.entregue_em, tom: 'ok' };
  }
  if (posicao === 'FATURADO' || pedidoErp?.faturado_em || pedidoErp?.status_faturamento === 'FATURADO') {
    const partes = [pedidoErp?.numero_nf ? `NF ${pedidoErp.numero_nf}` : null, pedidoErp?.data_previsao_entrega ? `Entrega prevista para ${dataCurta(pedidoErp.data_previsao_entrega)}` : null].filter(Boolean);
    return {
      ...base,
      faturado: true,
      etapas: etapas(NOMES_ERP, 4, 'atual'),
      selo: 'Faturado',
      titulo: 'Faturado',
      texto: partes.length ? `${partes.join(' · ')}.` : 'Faturado pelo ERP.',
      quando: pedidoErp?.faturado_em ?? quandoPosicao,
      tom: 'ok',
    };
  }
  if (posicao === 'BLOQUEADO') {
    const nomes = [...NOMES_ERP];
    nomes[3] = 'Bloqueado';
    const motivo = erp.mensagem ?? ultimaMensagemErro(p.historico);
    return { ...base, etapas: etapas(nomes, 3, 'problema'), selo: 'Bloqueado no ERP', titulo: 'Bloqueado no ERP', texto: motivo ?? 'O ERP bloqueou o pedido. Fale com o financeiro ou peça a liberação.', quando: quandoPosicao, tom: 'erro' };
  }
  if (posicao === 'PENDENTE') {
    const nomes = [...NOMES_ERP];
    nomes[3] = 'Pendente';
    return { ...base, etapas: etapas(nomes, 3, 'atual'), selo: 'Pendente no ERP', titulo: 'Pendente no ERP', texto: 'O pedido está no ERP esperando liberação.', quando: quandoPosicao, tom: 'atencao' };
  }
  if (posicao === 'LIBERADO' || posicao === 'MONTADO') {
    return {
      ...base,
      etapas: etapas(NOMES_ERP, 3, 'atual'),
      selo: 'Liberado no ERP',
      titulo: posicao === 'MONTADO' ? 'Liberado · em separação' : 'Liberado',
      texto: `Aceito pelo ERP${numero} e liberado para separação.`,
      quando: quandoPosicao,
      tom: 'ok',
    };
  }
  // Importado sem posição (ou posição que o app não conhece: mostra o texto do ERP).
  return {
    ...base,
    etapas: etapas(NOMES_ERP, 2, 'feita'),
    selo: `No ERP${numero}`,
    titulo: `No ERP${numero}`,
    texto: erp.posicao ? `Posição no ERP: ${erp.posicao}.` : 'Importado. O ERP ainda não informou a liberação.',
    quando: quandoPosicao,
    tom: 'ok',
  };
}

function dataCurta(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}` : iso;
}

// --- Críticas: as mensagens do ERP e a passagem pela fila, do histórico do pedido ---

export type TipoCritica = 'INFO' | 'ALERTA' | 'ERRO';

export interface Critica {
  id: string;
  tipo: TipoCritica;
  texto: string;
  quando: string;
}

const ACOES_ERP = new Set([
  'ENVIADO_AO_ERP',
  'RECEBIDO_PELO_ERP',
  'IMPORTADO_NO_ERP',
  'ERRO_NO_ERP',
  'CANCELADO_NO_ERP',
  'REENVIADO_AO_ERP',
  'POSICAO_ERP',
  'MENSAGEM_ERP',
  'REJEITADO',
]);

export function criticasDoPedido(historico: PedidoVendaHistorico[] | undefined): Critica[] {
  return (historico ?? [])
    .filter((h) => ACOES_ERP.has(h.acao))
    .map((h) => {
      const tipoMensagem = (h.snapshot as { tipo?: string } | null | undefined)?.tipo;
      const tipo: TipoCritica =
        h.acao === 'MENSAGEM_ERP' && (tipoMensagem === 'ERRO' || tipoMensagem === 'ALERTA' || tipoMensagem === 'INFO')
          ? tipoMensagem
          : h.acao === 'ERRO_NO_ERP' || h.acao === 'REJEITADO'
            ? 'ERRO'
            : h.acao === 'CANCELADO_NO_ERP'
              ? 'ALERTA'
              : 'INFO';
      const texto = h.acao === 'MENSAGEM_ERP' && h.motivo ? h.motivo : h.acao === 'REJEITADO' && h.motivo ? `${h.descricao}: ${h.motivo}` : h.descricao;
      return { id: h.id, tipo, texto, quando: h.created_at };
    })
    .sort((a, b) => a.quando.localeCompare(b.quando));
}

// --- Lista de pedidos: aba, título, selo, ícones e menu ---

export type AbaPedidos = 'aberto' | 'orc' | 'enc' | 'todos';

/** Em aberto = ainda pede acompanhamento; encerrado = cancelado, faturado, entregue ou concluído sem ERP. */
export function abaDoPedido(p: PedidoVenda): Exclude<AbaPedidos, 'todos'> {
  if (p.orcamento && p.status === 'RASCUNHO') return 'orc';
  const e = esteiraDoPedido(p);
  if (e.cancelado || e.faturado || e.entregue) return 'enc';
  if (e.semErp && p.status === 'CONCLUIDO') return 'enc';
  return 'aberto';
}

const milhar = new Intl.NumberFormat('pt-BR');

export function tituloDoPedido(p: PedidoVenda): string {
  if (p.orcamento) return p.numero ? `Orçamento ${milhar.format(p.numero)}` : 'Orçamento';
  if (p.status === 'RASCUNHO') return 'Rascunho';
  if (p.numero) return `Pedido ${milhar.format(p.numero)}`;
  if (p.erp?.numero_pedido) return `Pedido ERP ${p.erp.numero_pedido}`;
  return 'Pedido';
}

function inicioDoDia(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Dias até a validade (0 = vence hoje, negativo = vencido). null sem validade. */
export function diasParaVencer(validade: string | null | undefined, hoje: Date = new Date()): number | null {
  const m = validade ? /^(\d{4})-(\d{2})-(\d{2})/.exec(validade) : null;
  if (!m) return null;
  const alvo = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Math.round((alvo - inicioDoDia(hoje)) / 86_400_000);
}

/** "Orçamento · vence amanhã", "vence em 5 dias", "Orçamento vencido em 27/11". */
export function seloOrcamento(p: PedidoVenda, hoje: Date = new Date()): { texto: string; tom: Tom } {
  const dias = diasParaVencer(p.orcamento_validade, hoje);
  if (dias === null) return { texto: 'Orçamento', tom: 'info' };
  if (dias < 0 || p.orcamento_vencido) return { texto: `Orçamento vencido em ${dataCurta(p.orcamento_validade!)}`, tom: 'neutro' };
  if (dias === 0) return { texto: 'Orçamento · vence hoje', tom: 'atencao' };
  if (dias === 1) return { texto: 'Orçamento · vence amanhã', tom: 'atencao' };
  return { texto: `Orçamento · vence em ${dias} dias`, tom: 'info' };
}

export function seloDoPedido(p: PedidoVenda, hoje: Date = new Date()): { texto: string; tom: Tom } {
  if (p.orcamento && p.status === 'RASCUNHO') return seloOrcamento(p, hoje);
  const e = esteiraDoPedido(p);
  return { texto: e.selo, tom: e.tom };
}

export type IconePedido = 'critica' | 'faltas' | 'preco';

/** Na linha, só ícone com legenda (docs/137). "Faltas e cortes" vem do corte por item do ERP (docs/152). */
export const LEGENDA_ICONE: Record<IconePedido, string> = {
  critica: 'Tem crítica do ERP',
  faltas: 'Tem faltas ou cortes',
  preco: 'Preço em autorização',
};

export function iconesDoPedido(p: PedidoVenda): IconePedido[] {
  const icones: IconePedido[] = [];
  if (p.erp?.situacao === 'ERRO' || posicaoErp(p.erp?.posicao) === 'BLOQUEADO' || (!!p.erp?.mensagem && p.status !== 'CANCELADO')) icones.push('critica');
  // quantidade_cortada nula = o ERP não informou; só acende com corte de verdade (docs/141).
  if (p.status !== 'CANCELADO' && (p.itens ?? []).some((i) => (i.quantidade_cortada ?? 0) > 0)) icones.push('faltas');
  if (p.status === 'PENDENTE_AUTORIZACAO' && p.requer_autorizacao) icones.push('preco');
  return icones;
}

export type TipoMenu = 'orcamento' | 'rascunho' | 'pedido';

export function tipoDoMenu(p: PedidoVenda): TipoMenu {
  if (p.orcamento && p.status === 'RASCUNHO') return 'orcamento';
  if (p.status === 'RASCUNHO') return 'rascunho';
  return 'pedido';
}

/** O que a lista pede ao servidor em cada aba (GET /pedidos-venda); a separação fina é `abaDoPedido`. */
export function filtrosDaAba(aba: AbaPedidos): { orcamento?: 0 | 1; status?: PedidoVenda['status'][] } {
  if (aba === 'orc') return { orcamento: 1, status: ['RASCUNHO'] };
  if (aba === 'aberto') return { orcamento: 0, status: ['RASCUNHO', 'PENDENTE_AUTORIZACAO', 'APROVADO', 'CONCLUIDO'] };
  if (aba === 'enc') return { status: ['CONCLUIDO', 'CANCELADO'] };
  return {};
}

export function pedidosDaAba(pedidos: PedidoVenda[], aba: AbaPedidos): PedidoVenda[] {
  return aba === 'todos' ? pedidos : pedidos.filter((p) => abaDoPedido(p) === aba);
}
