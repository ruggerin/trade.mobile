// Visita do vendedor: aba Trade, ciente das ocorrências ao encerrar e desfecho único (docs/161,
// Praxis #461, #472 e #458). Só regras puras aqui (testadas em encerramentoVisita.test.ts); as telas
// ficam em components/encerramento/.
//
// - Ocorrências = GET /pontos-venda/{uuid}/alertas-abertos (App\Support\AlertasAbertosDaLoja, docs/154),
//   guardadas no aparelho com a `versao` (offline-first).
// - Ruptura "no pedido" = o produto está num pedido ENVIADO desta visita (no servidor ou na fila do
//   aparelho). Rascunho não conta: ele não vai ao ERP (decisão do protótipo V3). O servidor é mais
//   largo (qualquer pedido não cancelado da visita), então o app nunca deixa passar o que ele travaria.
// - Ciente e desfecho ficam na visita do aparelho e vão juntos no checkout (fila offline).

import { formatarMoeda } from './pedidoVenda';
import type { MotivoNaoCompra, PedidoVenda } from '../types/api';
import type { PedidoLocal } from './db/filaPedidosVenda';

export type TipoAlerta = 'RUPTURA' | 'VALIDADE' | 'ESTOQUE_GONDOLA' | 'ALERTA';
export type ModoCiente = 'DESLIGADO' | 'AVISA' | 'BLOQUEIA';

export interface AlertaAberto {
  id: string;
  tipo: TipoAlerta;
  tipo_registro: { id: string; descricao: string; icone: string | null } | null;
  produto: {
    id: string;
    descricao: string;
    codigo_barras: string | null;
    codigo_externo: string | null;
    preco_tabela: number | null;
    desconto_maximo_pct: number | null;
    ativo: boolean;
    vendavel: boolean;
  } | null;
  vinculo: { tipo: string; secao: string | null; departamento: string | null; marca: string | null } | null;
  observacao: string | null;
  foto_url: string | null;
  promotor: string | null;
  visita_id: string | null;
  aberto_em: string | null;
  visita_em: string | null;
  expira_em: string | null;
  validade: string | null;
  dias_para_vencer: number | null;
  quantidade_gondola: number | null;
  quantidade_risco: number | null;
  ciente_por_mim: boolean;
  ciente_em: string | null;
  /**
   * Aba Pendências do promotor (docs/186): pedido do ERP entregue na loja depois da ruptura. Só
   * vem com PENDENCIAS_NA_VISITA ligado; null = nenhuma entrega desde a ruptura.
   */
  entrega?: EntregaDoAlerta | null;
  /**
   * Ruptura aberta unificada (docs/190): só vem com RUPTURA_UNIFICAR_ABERTA ligado, e só na
   * ruptura (null nos outros tipos). Desde quando está aberta e a última confirmação.
   */
  ruptura_aberta?: RupturaAbertaDoAlerta | null;
}

export interface RupturaAbertaDoAlerta {
  aberta_desde: string;
  confirmacoes: number;
  ultima_confirmacao_em: string;
  ultima_confirmacao_por: string | null;
}

export interface EntregaDoAlerta {
  pedido: string;
  nota: string | null;
  entregue_em: string;
  quantidade: number;
}

/** Ciente dado nesta visita, no aparelho. `motivo` só na ruptura fora do pedido. */
export interface CienteLocal {
  uuid: string;
  registroId: string;
  motivo: string | null;
  cienteEm: string;
}

export type TipoDesfecho = 'PEDIDO' | 'NAO_VENDA' | 'COLETA';

export interface DesfechoLocal {
  tipo: TipoDesfecho;
  motivoNaoCompraId: string | null;
  /** Descrição do motivo/coleta, para o selo da tela final (o servidor não precisa). */
  detalhe: string | null;
  coleta: string | null;
  /** Motivo do catálogo da empresa na "Só coleta" (docs/195); ausente em visita guardada antes. */
  motivoColetaId?: string | null;
  observacao: string | null;
  em: string;
}

/** O que vai no checkout junto com a visita (lib/db/filaVisitas, coluna encerramento_json). */
export interface EncerramentoVisita {
  ciencias: CienteLocal[];
  desfecho: DesfechoLocal | null;
}

// Motivos da ruptura fora do pedido. O servidor guarda texto livre (alerta_ciencias.motivo, 120);
// catálogo por empresa fica para quando algum cliente pedir (docs/154 §7, docs/161).
export const MOTIVOS_RUPTURA = ['Sem estoque no CD', 'Cliente não quis', 'Comprou de outro fornecedor'] as const;

// Mesmas chaves de App\Support\DesfechoVisita::COLETAS.
export const COLETAS: { chave: string; rotulo: string }[] = [
  { chave: 'LEVANTAMENTO_PRECO', rotulo: 'Levantamento de preço' },
  { chave: 'COBRANCA', rotulo: 'Cobrança' },
  { chave: 'RELACIONAMENTO', rotulo: 'Relacionamento' },
  { chave: 'OUTRO', rotulo: 'Outro' },
];

export const ROTULO_DESFECHO: Record<TipoDesfecho, string> = {
  PEDIDO: 'Pedido emitido',
  NAO_VENDA: 'Não vendeu',
  COLETA: 'Só coleta',
};

const VERDADEIROS = ['1', 'true', 'sim', 'yes'];

export function parametroLigado(parametros: { chave: string; valor: string; ativo: boolean }[], chave: string): boolean {
  const p = parametros.find((x) => x.chave === chave);
  return !!p && p.ativo && VERDADEIROS.includes(p.valor.trim().toLowerCase());
}

export function modoCiente(parametros: { chave: string; valor: string; ativo: boolean }[]): ModoCiente {
  const p = parametros.find((x) => x.chave === 'VISITA_CIENTE_OBRIGATORIO');
  const v = p && p.ativo ? p.valor.trim().toUpperCase() : 'DESLIGADO';
  return v === 'AVISA' || v === 'BLOQUEIA' ? v : 'DESLIGADO';
}

// ——— Ocorrências ———

export function rotuloTipo(a: Pick<AlertaAberto, 'tipo' | 'tipo_registro'>): string {
  if (a.tipo === 'RUPTURA') return 'Ruptura';
  if (a.tipo === 'VALIDADE') return 'Validade';
  if (a.tipo === 'ESTOQUE_GONDOLA') return 'Estoque baixo na gôndola';
  return a.tipo_registro?.descricao ?? 'Alerta';
}

export function nomeAlerta(a: Pick<AlertaAberto, 'produto' | 'vinculo' | 'tipo_registro'>): string {
  if (a.produto) return a.produto.descricao;
  const v = a.vinculo;
  if (v) return v.marca ?? v.secao ?? v.departamento ?? 'Loja';
  return a.tipo_registro?.descricao ?? 'Ocorrência da loja';
}

function diaMes(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}`;
}

/** Linha de apoio: "18 un. vencem em 4 dias (11/12)", "3 na gôndola", ou a observação do promotor. */
export function infoAlerta(a: AlertaAberto): string {
  if (a.tipo === 'VALIDADE' && a.validade) {
    const qtd = a.quantidade_risco ? `${a.quantidade_risco} un. ` : '';
    const dias = a.dias_para_vencer;
    if (dias !== null && dias < 0) return `${qtd}${qtd ? 'venceram' : 'Venceu'} em ${diaMes(a.validade)}`;
    if (dias === 0) return `${qtd}${qtd ? 'vencem' : 'Vence'} hoje`;
    return `${qtd}${qtd ? 'vencem' : 'Vence'} em ${dias ?? '?'} ${dias === 1 ? 'dia' : 'dias'} (${diaMes(a.validade)})`;
  }
  if (a.tipo === 'ESTOQUE_GONDOLA' && a.quantidade_gondola !== null) {
    return `${a.quantidade_gondola} na gôndola${a.observacao ? ` · ${a.observacao}` : ''}`;
  }
  if (a.tipo === 'RUPTURA') return a.observacao ? `Gôndola vazia · ${a.observacao}` : 'Gôndola vazia';
  return a.observacao ?? '';
}

/** "Da promotora Ana na visita de 05/12" — a mais recente das ocorrências. */
export function origemDasOcorrencias(alertas: AlertaAberto[]): string | null {
  const recente = [...alertas].filter((a) => a.visita_em).sort((x, y) => (y.visita_em ?? '').localeCompare(x.visita_em ?? ''))[0];
  if (!recente?.visita_em) return null;
  return `${recente.promotor ? `De ${recente.promotor} na` : 'Da'} visita de ${diaMes(recente.visita_em)}`;
}

export function ehRupturaDeProduto(a: AlertaAberto): boolean {
  return a.tipo === 'RUPTURA' && !!a.produto;
}

/** Ruptura que dá para levar ao pedido (produto próprio, ativo e com preço ou código). */
export function rupturaVendavel(a: AlertaAberto): boolean {
  return ehRupturaDeProduto(a) && !!a.produto?.vendavel;
}

export function produtosEmRuptura(alertas: AlertaAberto[]): Set<string> {
  return new Set(alertas.filter(ehRupturaDeProduto).map((a) => a.produto!.id));
}

export type SituacaoOcorrencia = 'NO_PEDIDO' | 'CIENTE' | 'PENDENTE';

export function situacaoOcorrencia(a: AlertaAberto, noPedido: ReadonlySet<string>, ciencias: CienteLocal[]): SituacaoOcorrencia {
  if (ehRupturaDeProduto(a) && noPedido.has(a.produto!.id)) return 'NO_PEDIDO';
  if (a.ciente_por_mim || ciencias.some((c) => c.registroId === a.id)) return 'CIENTE';
  return 'PENDENTE';
}

export interface OcorrenciasSeparadas {
  /** Rupturas cujo produto já está num pedido enviado da visita ("Atendida no pedido ✓"). */
  atendidas: AlertaAberto[];
  /** Rupturas fora do pedido: pedem motivo (ou "Prefiro incluir no pedido"). */
  rupturasFora: AlertaAberto[];
  /** O resto ("Para você saber"): ciente simples. */
  outras: AlertaAberto[];
}

export function separarOcorrencias(alertas: AlertaAberto[], noPedido: ReadonlySet<string>): OcorrenciasSeparadas {
  const atendidas: AlertaAberto[] = [];
  const rupturasFora: AlertaAberto[] = [];
  const outras: AlertaAberto[] = [];
  for (const a of alertas) {
    if (a.tipo === 'RUPTURA') {
      if (a.produto && noPedido.has(a.produto.id)) atendidas.push(a);
      else rupturasFora.push(a);
    } else outras.push(a);
  }
  return { atendidas, rupturasFora, outras };
}

export interface ProgressoCiente {
  total: number;
  resolvidas: number;
  faltam: number;
}

export function progressoCiente(alertas: AlertaAberto[], noPedido: ReadonlySet<string>, ciencias: CienteLocal[]): ProgressoCiente {
  const total = alertas.length;
  const resolvidas = alertas.filter((a) => situacaoOcorrencia(a, noPedido, ciencias) !== 'PENDENTE').length;
  return { total, resolvidas, faltam: total - resolvidas };
}

/** BLOQUEIA só segue com tudo resolvido; AVISA segue e o servidor registra o que faltou. */
export function podeContinuarCiente(modo: ModoCiente, faltam: number): boolean {
  return modo !== 'BLOQUEIA' || faltam === 0;
}

/** A etapa 1 aparece com o parâmetro ligado e alguma ocorrência ainda sem ciente nem no pedido. */
export function precisaEtapaCiente(modo: ModoCiente, alertas: AlertaAberto[], noPedido: ReadonlySet<string>): boolean {
  if (modo === 'DESLIGADO') return false;
  return alertas.some((a) => situacaoOcorrencia(a, noPedido, []) === 'PENDENTE');
}

/** Marca (ou troca o motivo) de um ciente; mesmo registro não duplica. */
export function comCiente(ciencias: CienteLocal[], registroId: string, motivo: string | null, gerarUuid: () => string, agora = new Date()): CienteLocal[] {
  const atual = ciencias.find((c) => c.registroId === registroId);
  if (atual) return ciencias.map((c) => (c.registroId === registroId ? { ...c, motivo } : c));
  return [...ciencias, { uuid: gerarUuid(), registroId, motivo, cienteEm: agora.toISOString() }];
}

export function semCiente(ciencias: CienteLocal[], registroId: string): CienteLocal[] {
  return ciencias.filter((c) => c.registroId !== registroId);
}

/** Corpo de `ciencias[]` no PATCH /visitas/{uuid}/checkout (docs/154 §4). */
export function cienciasParaEnvio(ciencias: CienteLocal[]): { uuid: string; registro_id: string; motivo?: string; ciente_em: string; criado_offline: true }[] {
  return ciencias.map((c) => ({
    uuid: c.uuid,
    registro_id: c.registroId,
    ...(c.motivo ? { motivo: c.motivo.slice(0, 120) } : {}),
    ciente_em: c.cienteEm,
    criado_offline: true,
  }));
}

// ——— Pedido da visita ———

export type EstadoPedidoVisita = 'ENVIADO' | 'RASCUNHO' | 'NENHUM';

export interface PedidoDaVisita {
  estado: EstadoPedidoVisita;
  /** Pedido enviado (o mais recente) ou o rascunho aberto. */
  uuid: string | null;
  numero: number | null;
  itens: number;
  total: number;
  /** Na fila do aparelho, ainda sem número. */
  naFila: boolean;
  /** Id do pedido na fila (o uuid_aparelho dele): liga a etapa de plano de ação antes de subir (docs/172). */
  uuidAparelho?: string | null;
  enviadoEm: string | null;
  /** Rascunho aberto mesmo quando já há pedido enviado (aviso do desfecho). */
  rascunho: { uuid: string; itens: number; total: number } | null;
  /** Produtos dos pedidos enviados da visita: a ruptura deles conta como atendida. */
  produtosNoPedido: Set<string>;
  /**
   * Pedido da visita que o servidor recusou (status ERRO na fila do aparelho): não é pedido emitido,
   * a ruptura dele não conta como atendida e o vendedor corrige ou descarta em Pedidos.
   */
  recusado: { id: string; erro: string | null; itens: number; total: number } | null;
}

const ENVIADOS = new Set(['PENDENTE_AUTORIZACAO', 'APROVADO', 'CONCLUIDO']);

/**
 * Junta o que o servidor tem da visita com o que está na fila do aparelho. Orçamento não é pedido
 * da visita; rascunho fica à parte (não vai ao ERP, então não conta como pedido emitido).
 */
export function pedidoDaVisita(servidor: PedidoVenda[], fila: PedidoLocal[], visita: { localId: string; servidorId: string | null }): PedidoDaVisita {
  const daVisita = servidor.filter((p) => !p.orcamento && (!visita.servidorId || !p.visita_id || p.visita_id === visita.servidorId));
  const enviados = daVisita.filter((p) => ENVIADOS.has(p.status));
  const rascunhos = daVisita.filter((p) => p.status === 'RASCUNHO');
  const daVisitaNaFila = fila.filter(
    (p) => !p.orcamento && (p.visitaLocalId === visita.localId || (!!visita.servidorId && p.visitaServidorId === visita.servidorId)),
  );
  // Só o PENDENTE é pedido a caminho do servidor. ERRO é recusa de regra (4xx): não existe como
  // pedido enviado lá e o vendedor precisa corrigir ou descartar.
  const naFila = daVisitaNaFila.filter((p) => p.status === 'PENDENTE');
  const comErro = daVisitaNaFila.find((p) => p.status === 'ERRO');
  const recusado = comErro ? { id: comErro.id, erro: comErro.erro, itens: comErro.itens.length, total: comErro.total } : null;

  // Produtos dos pedidos que o servidor já tem ligados à visita ou que estão na fila para subir
  // ANTES do checkout desta visita (filaEnvio.ts envia os pedidos da visita antes do checkout).
  const produtos = new Set<string>();
  for (const p of enviados) for (const i of p.itens ?? []) if (i.produto) produtos.add(i.produto.id);
  for (const p of naFila) for (const i of p.itens) produtos.add(i.produto_uuid);

  const r = rascunhos[0] ?? null;
  const rascunho = r ? { uuid: r.id, itens: r.total_itens ?? r.itens?.length ?? 0, total: r.total ?? 0 } : null;

  const recente = [...enviados].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))[0];
  if (recente) {
    return {
      estado: 'ENVIADO', uuid: recente.id, numero: recente.numero ?? null, itens: recente.total_itens ?? recente.itens?.length ?? 0,
      total: recente.total ?? 0, naFila: false, enviadoEm: recente.created_at ?? null, rascunho, produtosNoPedido: produtos, recusado,
    };
  }
  const local = naFila[0];
  if (local) {
    return {
      estado: 'ENVIADO', uuid: local.servidorId, uuidAparelho: local.id, numero: null, itens: local.itens.length, total: local.total, naFila: true,
      enviadoEm: local.criadoEm, rascunho, produtosNoPedido: produtos, recusado,
    };
  }
  if (rascunho) {
    return { estado: 'RASCUNHO', uuid: rascunho.uuid, numero: null, itens: rascunho.itens, total: rascunho.total, naFila: false, enviadoEm: null, rascunho, produtosNoPedido: produtos, recusado };
  }
  return { estado: 'NENHUM', uuid: null, numero: null, itens: 0, total: 0, naFila: false, enviadoEm: null, rascunho: null, produtosNoPedido: produtos, recusado };
}

export function textoItens(itens: number, total: number): string {
  return `${itens} ${itens === 1 ? 'item' : 'itens'} · ${formatarMoeda(total)}`;
}

/** Botão do pedido dentro da visita: o pedido nunca sai da visita (protótipo V3). */
export function botaoPedidoDaVisita(p: PedidoDaVisita): string {
  if (p.estado === 'RASCUNHO') return `Continuar pedido · ${textoItens(p.itens, p.total)}`;
  if (p.estado === 'ENVIADO') return 'Ver pedido';
  return 'Iniciar pedido';
}

export function tituloPedidoDaVisita(p: PedidoDaVisita): string {
  if (p.estado === 'ENVIADO') {
    if (p.naFila) return 'Pedido desta visita · na fila do celular';
    const hora = p.enviadoEm ? new Date(p.enviadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : null;
    return `Pedido ${p.numero ? p.numero.toLocaleString('pt-BR') : ''}${p.numero ? ' · ' : ''}enviado${hora ? ` ${hora}` : ''}`;
  }
  if (p.estado === 'RASCUNHO') return 'Pedido desta visita · rascunho';
  return 'Nenhum pedido nesta visita';
}

/** Aviso do pedido da visita recusado pelo servidor (fila do celular com ERRO). null = nenhum. */
export function avisoPedidoRecusado(p: PedidoDaVisita): string | null {
  if (!p.recusado) return null;
  const motivo = p.recusado.erro ? `: ${p.recusado.erro}` : '.';
  return `O servidor recusou um pedido desta visita (${textoItens(p.recusado.itens, p.recusado.total)})${motivo} Corrija ou descarte em Pedidos.`;
}

// ——— Desfecho ———

export interface OpcaoDesfecho {
  tipo: TipoDesfecho;
  titulo: string;
  sub: string;
  /** Não dá para escolher: com pedido enviado só "Pedido emitido"; sem ele, "Pedido emitido" não. */
  travada: boolean;
}

export function opcoesDesfecho(p: PedidoDaVisita): OpcaoDesfecho[] {
  const enviado = p.estado === 'ENVIADO';
  return [
    {
      tipo: 'PEDIDO',
      titulo: ROTULO_DESFECHO.PEDIDO,
      sub: enviado
        ? `${p.numero ? `Pedido ${p.numero.toLocaleString('pt-BR')} · ` : ''}${textoItens(p.itens, p.total)}${p.naFila ? ' · na fila do celular' : ''}`
        : p.estado === 'RASCUNHO'
          ? `Rascunho · ${textoItens(p.itens, p.total)} · ainda não enviado`
          : 'Nenhum pedido emitido nesta visita',
      travada: !enviado,
    },
    { tipo: 'NAO_VENDA', titulo: ROTULO_DESFECHO.NAO_VENDA, sub: 'Passou, conversou e não teve pedido', travada: enviado },
    { tipo: 'COLETA', titulo: ROTULO_DESFECHO.COLETA, sub: 'A visita foi para levantar informação', travada: enviado },
  ];
}

/** Com pedido enviado, "Pedido emitido" já vem marcado. */
export function desfechoInicial(p: PedidoDaVisita): TipoDesfecho | null {
  return p.estado === 'ENVIADO' ? 'PEDIDO' : null;
}

export interface EscolhaDesfecho {
  tipo: TipoDesfecho | null;
  motivo: MotivoNaoCompra | null;
  coleta: string | null;
  /** Motivo do catálogo da "Só coleta" (docs/195): com catálogo, no lugar da lista fixa. */
  motivoColeta?: { id: string; descricao: string } | null;
  observacao: string;
}

export function desfechoPronto(e: EscolhaDesfecho): boolean {
  if (e.tipo === 'PEDIDO') return true;
  if (e.tipo === 'NAO_VENDA') return !!e.motivo;
  if (e.tipo === 'COLETA') return !!e.coleta || !!e.motivoColeta;
  return false;
}

export function textoFaltaDesfecho(e: EscolhaDesfecho): string | null {
  if (desfechoPronto(e)) return null;
  if (!e.tipo) return 'Escolha como terminou a visita';
  return e.tipo === 'NAO_VENDA' ? 'Escolha o motivo' : 'Escolha a coleta';
}

/** Rascunho aberto e o vendedor diz que não vendeu: o rascunho não é enviado (continua salvo). */
export function avisoRascunho(p: PedidoDaVisita, tipo: TipoDesfecho | null): string | null {
  if (!p.rascunho || tipo === null || tipo === 'PEDIDO') return null;
  return `O rascunho de ${textoItens(p.rascunho.itens, p.rascunho.total).replace(' · ', ' (')}) não será enviado. Ele continua salvo em Pedidos, como hoje, e não conta como pedido desta visita.`;
}

export function montarDesfecho(e: EscolhaDesfecho, agora = new Date()): DesfechoLocal | null {
  if (!desfechoPronto(e) || !e.tipo) return null;
  const obs = e.observacao.trim();
  return {
    tipo: e.tipo,
    motivoNaoCompraId: e.tipo === 'NAO_VENDA' ? (e.motivo?.id ?? null) : null,
    detalhe:
      e.tipo === 'NAO_VENDA'
        ? (e.motivo?.descricao ?? null)
        : e.tipo === 'COLETA'
          ? (e.motivoColeta?.descricao ?? COLETAS.find((c) => c.chave === e.coleta)?.rotulo ?? null)
          : null,
    // Com motivo do catálogo vai só ele; o servidor guarda OUTRO na coluna da lista fixa.
    coleta: e.tipo === 'COLETA' && !e.motivoColeta ? e.coleta : null,
    motivoColetaId: e.tipo === 'COLETA' ? (e.motivoColeta?.id ?? null) : null,
    observacao: obs ? obs.slice(0, 500) : null,
    em: agora.toISOString(),
  };
}

/** Corpo de `desfecho` no PATCH /visitas/{uuid}/checkout (App\Support\DesfechoVisita). */
export function desfechoParaEnvio(d: DesfechoLocal): Record<string, string> {
  return {
    tipo: d.tipo,
    ...(d.motivoNaoCompraId ? { motivo_nao_compra_id: d.motivoNaoCompraId } : {}),
    ...(d.coleta ? { coleta: d.coleta } : {}),
    ...(d.motivoColetaId ? { motivo_coleta_id: d.motivoColetaId } : {}),
    ...(d.observacao ? { observacao: d.observacao } : {}),
    em: d.em,
  };
}

/** Selo da tela "Visita encerrada": "Pedido emitido · 4.866 · R$ 3.060,90", "Não vendeu · Comprador ausente". */
export function seloDesfecho(d: Pick<DesfechoLocal, 'tipo' | 'detalhe'>, p?: PedidoDaVisita | null): string {
  if (d.tipo === 'PEDIDO' && p && p.estado === 'ENVIADO') {
    return [ROTULO_DESFECHO.PEDIDO, p.numero ? p.numero.toLocaleString('pt-BR') : null, formatarMoeda(p.total)].filter(Boolean).join(' · ');
  }
  return d.detalhe ? `${ROTULO_DESFECHO[d.tipo]} · ${d.detalhe}` : ROTULO_DESFECHO[d.tipo];
}

export function resumoCiente(p: ProgressoCiente): string {
  if (p.total === 0) return 'Nenhuma ocorrência aberta';
  const vistas = `${p.total} ${p.total === 1 ? 'vista' : 'vistas'}`;
  return p.faltam === 0 ? `${vistas} · todas com ciente ou motivo` : `${vistas} · ${p.faltam} sem ciente (fica registrado)`;
}

/**
 * Desfecho obrigatório e/ou ciente: quais etapas o "Encerrar visita" do vendedor mostra. Com
 * COLETA_MOTIVO_OBRIGATORIO (docs/195, `motivoSemPedido`), a etapa do desfecho também aparece em
 * toda visita sem pedido enviado: o vendedor diz se não vendeu ou se foi só coleta, com o motivo.
 */
export function etapasEncerramento(opc: {
  vendedor: boolean;
  desfechoObrigatorio: boolean;
  etapaCiente: boolean;
  motivoSemPedido?: boolean;
  pedidoEnviado?: boolean;
}): ('CIENTE' | 'DESFECHO')[] {
  if (!opc.vendedor) return [];
  const desfecho = opc.desfechoObrigatorio || (!!opc.motivoSemPedido && !opc.pedidoEnviado);
  return [...(opc.etapaCiente ? (['CIENTE'] as const) : []), ...(desfecho ? (['DESFECHO'] as const) : [])];
}
