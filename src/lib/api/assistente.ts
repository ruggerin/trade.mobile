import { isAxiosError } from 'axios';
import { consultaComCache } from '../db/consultasCache';
import type { UltimaCompra } from './pedidosVenda';
import { apiClient } from './client';

// Assistente de IA do vendedor (docs/171, Praxis #455). Só leitura: o servidor consulta os dados da
// carteira do vendedor por ferramentas e devolve o texto, os cartões e os botões. Sem internet não
// há pergunta (nada vai para fila): a tela mostra o estado "sem internet".
// docs/198: o mesmo assistente para o SUPERVISOR (escopo "equipe", só a equipe dele) e os passos
// reais da pergunta em andamento (GET /assistente/andamento), para a tela de carregamento.

/** "carteira" = vendedor (docs/171); "equipe" = supervisor (docs/198 §2). */
export type EscopoAssistente = 'carteira' | 'equipe';

export type EstadoAssistente =
  | 'ok'
  | 'desligado'
  | 'sem_acesso'
  | 'teto'
  | 'limite_dia'
  | 'tentar_de_novo'
  | 'avisar_gestor'
  | 'fora_da_carteira'
  | 'ocupado'
  | 'sem_internet';

export interface SituacaoAssistente {
  disponivel: boolean;
  escopo?: EscopoAssistente;
  /** Vendedores na equipe (escopo equipe). */
  equipe?: number | null;
  estado: EstadoAssistente;
  mensagem: string | null;
  dia?: string;
  carteira?: number;
  perguntas_hoje?: number;
  limite_dia?: number | null;
  restantes?: number | null;
  auditoria?: boolean;
  fonte_em?: string | null;
}

export type Tom = 'perigo' | 'aviso' | 'neutro';
export type Formato = 'moeda' | 'percentual';

export interface ItemRascunho {
  produto: UltimaCompra['itens'][number]['produto'];
  quantidade: number;
  detalhe: string | null;
}

export type CartaoAssistente =
  | {
      tipo: 'meta';
      mes: string | null;
      meta: number;
      realizado: number;
      percentual: number;
      esperado_percentual: number | null;
      falta: number;
      por_dia: number | null;
      dias_restantes: number;
      ritmo_por_dia: number | null;
      projecao: number | null;
      projecao_percentual: number | null;
    }
  | { tipo: 'numeros'; titulo: string; aviso?: string | null; itens: { rotulo: string; valor: number; formato: Formato }[] }
  | {
      tipo: 'clientes';
      titulo: string;
      destaque?: { rotulo: string; valor: number | null; formato: Formato; tom: Tom };
      itens: { ponto_venda_id: string | null; nome: string; linha: { valor?: number; formato?: Formato; texto?: string }; selo?: string | null; tom?: Tom }[];
      total: number;
    }
  | { tipo: 'produtos'; titulo: string; ponto_venda_id: string; cliente: string; itens: ItemRascunho[]; ficaram_fora: { produto_id: string; descricao?: string; motivo: string }[] }
  | { tipo: 'trade'; titulo: string; itens: { texto: string; tom: Tom; ponto_venda_id?: string | null }[] }
  | { tipo: 'recusa'; rotulo: string };

export type AcaoAssistente =
  | { tipo: 'abrir_cliente' | 'iniciar_visita' | 'pedir_limite'; rotulo: string; ponto_venda_id: string; cliente: string | null }
  | { tipo: 'abrir_tela'; rotulo: string; tela: string };

export interface RespostaAssistente {
  texto: string;
  situacao: 'respondida' | 'recusada';
  cartoes: CartaoAssistente[];
  acoes: AcaoAssistente[];
  fontes: string[];
  fonte_em: string | null;
  ponto_venda_id: string | null;
  cortada: boolean;
  restantes: number | null;
}

export interface FalaHistorico {
  papel: 'usuario' | 'assistente';
  texto: string;
}

/** Erro da pergunta já no estado que a tela mostra (docs/171 §6). */
export class ErroAssistente extends Error {
  constructor(
    readonly estado: EstadoAssistente,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

/**
 * Quanto o app espera a resposta: o servidor encerra a pergunta em até 50 s
 * (AssistenteVendedorController::PRAZO, dentro dos 60 s do nginx); a folga cobre a rede do celular.
 */
export const PRAZO_RESPOSTA_MS = 70_000;

const TEXTO_DEMOROU = 'A resposta demorou mais que o normal e o app parou de esperar. Tente de novo; se repetir, pergunte sobre um cliente ou um número de cada vez.';

/** O app parou de esperar (prazo do axios), diferente de não ter rede nenhuma. */
export function estourouPrazo(err: unknown): boolean {
  return isAxiosError(err) && (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT');
}

const TEXTO_SEM_INTERNET = 'Ele consulta os seus dados no servidor do Horus a cada pergunta. Sem conexão não dá para responder, e a pergunta não fica na fila para depois.';

/** Converte a falha do axios no estado do assistente; sem resposta = sem internet. */
export function erroDoAssistente(err: unknown): ErroAssistente {
  if (isAxiosError(err)) {
    if (err.code === 'ERR_CANCELED') return new ErroAssistente('ok', 'Pergunta cancelada.');
    // Estourou o prazo: a internet pode estar boa; o servidor é que demorou.
    if (estourouPrazo(err)) return new ErroAssistente('tentar_de_novo', TEXTO_DEMOROU);
    if (!err.response) return new ErroAssistente('sem_internet', TEXTO_SEM_INTERNET);
    const dados = (err.response.data ?? {}) as { estado?: EstadoAssistente; message?: string };
    if (dados.estado) return new ErroAssistente(dados.estado, dados.message ?? '');
    if (err.response.status === 422 && dados.message) return new ErroAssistente('tentar_de_novo', dados.message);
    return new ErroAssistente('tentar_de_novo', 'O serviço de IA demorou ou não respondeu. Não é a sua internet. Tente de novo em instantes.');
  }
  return new ErroAssistente('tentar_de_novo', 'Não consegui responder agora. Tente de novo em instantes.');
}

/** Situação para o cartão do Início e a aba da ficha; sem rede, a última guardada (o cartão não some). */
export function buscarSituacaoAssistente(escopo: EscopoAssistente = 'carteira'): Promise<SituacaoAssistente> {
  const chave = escopo === 'equipe' ? 'assistente:situacao:equipe' : 'assistente:situacao';
  return consultaComCache(chave, async () => (await apiClient.get<SituacaoAssistente>('/assistente/situacao', { params: paramsDoEscopo(escopo) })).data);
}

function paramsDoEscopo(escopo: EscopoAssistente): Record<string, string> {
  return escopo === 'equipe' ? { escopo: 'equipe' } : {};
}

/** A situação de agora, sem cache (a tela da conversa quer o estado real). */
export async function buscarSituacaoAgora(escopo: EscopoAssistente = 'carteira'): Promise<SituacaoAssistente> {
  return (await apiClient.get<SituacaoAssistente>('/assistente/situacao', { params: paramsDoEscopo(escopo) })).data;
}

export async function perguntarAssistente(
  corpo: { pergunta: string; pergunta_id: string; ponto_venda_uuid?: string | null; historico: FalaHistorico[]; escopo?: EscopoAssistente },
  sinal?: AbortSignal,
): Promise<RespostaAssistente> {
  try {
    // A resposta pode levar várias consultas: prazo maior que o padrão do app (8 s).
    return (await apiClient.post<RespostaAssistente>('/assistente/perguntar', corpo, { timeout: PRAZO_RESPOSTA_MS, signal: sinal })).data;
  } catch (err) {
    // Cancelou ou parou de esperar: avisa o servidor para não seguir gastando nem segurar a trava
    // ("Tentar de novo" daria "ainda respondendo").
    if (sinal?.aborted || estourouPrazo(err)) cancelarPerguntaAssistente(corpo.pergunta_id);
    throw erroDoAssistente(err);
  }
}

/** Avisa o servidor que o app desistiu da pergunta. Sem resposta a esperar: falha é ignorada. */
export function cancelarPerguntaAssistente(perguntaId: string): void {
  apiClient.post('/assistente/cancelar', { pergunta_id: perguntaId }).catch(() => undefined);
}

export async function avisarGestorAssistente(escopo: EscopoAssistente = 'carteira'): Promise<{ avisado: boolean; message: string }> {
  try {
    return (await apiClient.post<{ avisado: boolean; message: string }>('/assistente/avisar-gestor', paramsDoEscopo(escopo))).data;
  } catch (err) {
    throw erroDoAssistente(err);
  }
}

/** Uma etapa que o servidor de fato começou (chamada à IA ou leitura de dados), docs/198 §3. */
export interface EtapaAndamento {
  etapa: string;
  texto: string;
  em: string;
}

/**
 * Passos reais da pergunta em andamento. Falha (sem rede, servidor antigo sem a rota) = lista vazia:
 * a tela fica só no "Pergunta enviada", sem inventar passo.
 */
export async function buscarAndamentoAssistente(perguntaId: string): Promise<{ etapas: EtapaAndamento[]; terminou: boolean }> {
  try {
    const { data } = await apiClient.get<{ etapas?: EtapaAndamento[]; terminou?: boolean }>('/assistente/andamento', { params: { pergunta_id: perguntaId }, timeout: 5_000 });
    return { etapas: Array.isArray(data.etapas) ? data.etapas : [], terminou: data.terminou === true };
  } catch {
    return { etapas: [], terminou: false };
  }
}
