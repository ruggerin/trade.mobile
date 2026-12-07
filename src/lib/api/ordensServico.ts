import type { OrdemServico, StatusOrdemServico } from '../../types/api';
import {
  lerOrdemServicoDetalheCache,
  lerOrdensServicoCache,
  salvarOrdemServicoDetalheCache,
  salvarOrdensServicoCache,
} from '../db/ordensServicoCache';
import { apiClient } from './client';
import { redeComPrazo } from '../redeComPrazo';
import { consultaComCache } from '../db/consultasCache';
import { esquecerReabertasNoServidor } from '../db/osConcluidasLocal';

// Cache local (SQLite): o promotor precisa ver as próprias pendências (+ fila aberta) mesmo sem
// sinal — mesmo padrão de lib/api/pontosVenda.ts. Só busca PENDENTE: EM_ANDAMENTO já vira uma
// visita aberta (visível pelo fluxo normal), CONCLUIDA/CANCELADA não são mais acionáveis. Usado
// só pro badge "Pendência" da lista de PDV — a aba Agenda usa listarOrdensServicoAgenda abaixo.
// `por_pagina` pega tudo de uma vez (capado em 200 no backend) — sem data de corte (diferente da
// Agenda), então um Direcionamento gerando muitas OS de uma vez facilmente passa dos 15 padrão;
// sem isso, PDV fora da 1ª página nunca ganhava o badge nem a OS anexada no check-in.
/** Data local do aparelho (YYYY-MM-DD) de um instante ISO. */
function diaLocal(data: Date): string {
  const d2 = (n: number) => String(n).padStart(2, '0');
  return `${data.getFullYear()}-${d2(data.getMonth() + 1)}-${d2(data.getDate())}`;
}

/**
 * Uma visita só se vincula a UMA ordem de serviço. Quando a loja tem mais de uma pendente, vale,
 * olhando o dia da visita (hoje):
 *   1. a vigente hoje (prazo cobre o dia) — entre elas, formulário por responder primeiro (senão a
 *      OS da Agenda, sem formulário, "roubava" a visita do Direcionamento), depois o prazo mais curto;
 *   2. sem nenhuma de hoje, a vencida mais recente (visita atrasada de verdade);
 *   3. por último, a futura mais próxima.
 * Antes valia "prazo mais curto" sem olhar o dia: uma OS vencida de dias atrás ganhava da de hoje,
 * virava concluída e a de hoje ficava pendente (produção, 13/10/2026). A API aplica a mesma regra
 * (App\Support\OrdemDoCheckin) e corrige versões antigas do app.
 */
export function escolherOrdemDaLoja(ordens: OrdemServico[], agora: Date = new Date()): OrdemServico | undefined {
  const hoje = diaLocal(agora);
  const grupo = (os: OrdemServico) => {
    if (diaLocal(new Date(os.prazo_fim)) < hoje) return 1; // vencida
    if (diaLocal(new Date(os.prazo_inicio)) > hoje) return 2; // futura
    return 0; // vigente hoje
  };
  const comFormularioPendente = (os: OrdemServico) => (os.formularios ?? []).some((f) => !f.respondido_em);

  return [...ordens].sort((a, b) => {
    const porGrupo = grupo(a) - grupo(b);
    if (porGrupo !== 0) return porGrupo;
    const porFormulario = Number(comFormularioPendente(b)) - Number(comFormularioPendente(a));
    if (porFormulario !== 0) return porFormulario;
    const porPrazo = new Date(a.prazo_fim).getTime() - new Date(b.prazo_fim).getTime();
    return grupo(a) === 1 ? -porPrazo : porPrazo;
  })[0];
}

export async function listarOrdensServicoPendentes(): Promise<OrdemServico[]> {
  return redeComPrazo({
    rede: () =>
      comConferenciaDasConcluidasLocal(async () =>
        (
          await apiClient.get<{ ordens_servico: OrdemServico[] }>('/ordens-servico', {
            params: { status: 'PENDENTE', por_pagina: 200 },
          })
        ).data.ordens_servico,
      ),
    salvar: salvarOrdensServicoCache,
    lerCache: lerOrdensServicoCache,
  });
}

const STATUS_AGENDA: StatusOrdemServico[] = [
  'PENDENTE',
  'EM_ANDAMENTO',
  'CONCLUIDA',
  'AGUARDANDO_APROVACAO',
  'REAGENDAMENTO_SOLICITADO',
  'CANCELAMENTO_SOLICITADO',
];

// Aba Agenda (docs/13-AGENDA-MOBILE-E-AUTONOMIA.md §5/§6.1) — janela de data (Hoje ou Semana),
// vários status de uma vez (inclusive Realizada e os três de solicitação). É a tela inicial do
// promotor: guarda a última resposta de cada janela no aparelho (docs/122) para abrir sem sinal.
export async function listarOrdensServicoAgenda(params: JanelaAgenda): Promise<OrdemServico[]> {
  return consultaComCache(chaveCacheAgenda(params), () => buscarAgendaNaRede(params));
}

export interface JanelaAgenda {
  prazoDe: string;
  prazoAte: string;
}

/** Chave da janela no cache de consultas — a sincronização grava na mesma. */
export function chaveCacheAgenda(janela: JanelaAgenda): string {
  return `agenda:${janela.prazoDe}:${janela.prazoAte}`;
}

export async function buscarAgendaNaRede(janela: JanelaAgenda): Promise<OrdemServico[]> {
  return comConferenciaDasConcluidasLocal(async () => {
    const { data } = await apiClient.get<{ ordens_servico: OrdemServico[] }>('/ordens-servico', {
      // Serialização padrão do axios já manda como status[]=A&status[]=B, formato que o Laravel
      // espera pra montar um array a partir da query string — confirmado, não mexer.
      params: { status: STATUS_AGENDA, prazo_de: janela.prazoDe, prazo_ate: janela.prazoAte },
    });
    return data.ordens_servico;
  });
}

/**
 * Resposta da rede com OS (docs/128 P1): a OS concluída neste aparelho que ela ainda traz aberta foi
 * reaberta no servidor (gestor anulou a visita) e deixa de ser marcada — senão a Agenda a mostrava
 * Realizada e a aba Lojas a pulava por até 7 dias. Termina antes de devolver as OS, pra a tela já
 * reler a lista do aparelho atualizada. Falhar aqui não derruba a consulta.
 */
export async function comConferenciaDasConcluidasLocal(buscar: () => Promise<OrdemServico[]>): Promise<OrdemServico[]> {
  const pedidaEm = new Date();
  const ordens = await buscar();
  await esquecerReabertasNoServidor(ordens, pedidaEm).catch(() => {});
  return ordens;
}

export interface NovoCompromissoPayload {
  ponto_venda_uuid: string;
  tipo_visita_uuid?: string | null;
  objetivo_visita_uuid?: string | null;
  prioridade?: string | null;
  horario_previsto?: string | null;
  prazo_inicio: string;
  prazo_fim: string;
  observacao?: string | null;
}

// "+ Compromisso" — o próprio promotor cria uma OS pra si. Nasce PENDENTE (modo autônomo) ou
// AGUARDANDO_APROVACAO (empresa exige aprovação) — a resposta já diz qual foi.
export async function criarCompromissoProprio(payload: NovoCompromissoPayload): Promise<OrdemServico> {
  const { data } = await apiClient.post<{ ordem_servico: OrdemServico }>('/ordens-servico/minhas', payload);
  return data.ordem_servico;
}

export async function reagendarOrdemServico(
  ordemServicoUuid: string,
  payload: { prazo_inicio: string; prazo_fim: string },
): Promise<OrdemServico> {
  const { data } = await apiClient.post<{ ordem_servico: OrdemServico }>(
    `/ordens-servico/${ordemServicoUuid}/reagendar`,
    payload,
  );
  return data.ordem_servico;
}

// `motivo_uuid` (motivo de não execução) é obrigatório pra quem segue a sequência do dia — é o
// "pular a vez" (docs/74 §7.1), e aparece em Visitas não realizadas e nos relatórios.
export async function cancelarOrdemServico(ordemServicoUuid: string, payload: { motivo_uuid?: string } = {}): Promise<OrdemServico> {
  const { data } = await apiClient.post<{ ordem_servico: OrdemServico }>(`/ordens-servico/${ordemServicoUuid}/cancelar`, payload);
  return data.ordem_servico;
}

export interface MotivoNaoExecucao {
  id: string;
  descricao: string;
}

export const CHAVE_CACHE_MOTIVOS_NAO_EXECUCAO = 'motivos_nao_execucao';

export async function listarMotivosNaoExecucao(): Promise<MotivoNaoExecucao[]> {
  return consultaComCache(CHAVE_CACHE_MOTIVOS_NAO_EXECUCAO, buscarMotivosNaoExecucaoNaRede);
}

export async function buscarMotivosNaoExecucaoNaRede(): Promise<MotivoNaoExecucao[]> {
  const { data } = await apiClient.get<{ motivos_nao_execucao: MotivoNaoExecucao[] }>('/motivos-nao-execucao', {
    params: { ativo: 1 },
  });
  return data.motivos_nao_execucao;
}

// Busca individual, com os formulários exigidos (obrigatorio/calcula_percentual_compliance/
// respondido_em) — a aba Ações da visita usa isso pra saber o que ainda falta responder. Sem
// fallback offline: só faz sentido pedir isso com sinal (é dado que pode ter mudado desde o
// check-in — outro promotor pode ter respondido o mesmo formulário nesse meio tempo, se a OS
// for de fila aberta), e a visita não fica bloqueada por essa consulta falhar.
// Rede primeiro, cache como fallback: a visita em andamento precisa dos formulários da OS mesmo
// sem sinal (lista do que falta e a trava de DIRECIONAMENTO_BLOQUEIA_CHECKOUT).
/**
 * Status da OS agora, direto do servidor e sem cache (docs/128 P1) — conferido antes de iniciar um
 * check-in ligado a ela. Prazo curto: com rede lenta quem chama segue como sempre (offline first).
 */
export async function buscarStatusOrdemServicoNaRede(ordemServicoUuid: string, prazoMs = 4000): Promise<StatusOrdemServico> {
  const { data } = await apiClient.get<{ ordem_servico: OrdemServico }>(`/ordens-servico/${ordemServicoUuid}`, { timeout: prazoMs });
  return data.ordem_servico.status;
}

export async function buscarOrdemServico(ordemServicoUuid: string): Promise<OrdemServico> {
  return redeComPrazo({
    rede: async () => (await apiClient.get<{ ordem_servico: OrdemServico }>(`/ordens-servico/${ordemServicoUuid}`)).data.ordem_servico,
    salvar: salvarOrdemServicoDetalheCache,
    lerCache: () => lerOrdemServicoDetalheCache(ordemServicoUuid),
  });
}
