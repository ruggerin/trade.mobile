import type { AcompanhamentoErpPedido, PaginatedMeta, PedidoVenda, StatusPedidoVenda } from '../../types/api';
import { consultaComCache } from '../db/consultasCache';
import type { PoliticaFlex } from '../saldoFlex';
import type { RupturaDoServidor, RupturaPedidoPayload } from '../rupturasPedido';
import { apiClient } from './client';

// Pedido de Venda ("modo Vendedor") — ação online na v1, sem fila offline: preço mínimo e
// autorização são decididos no servidor na hora (docs/38-PEDIDO-VENDEDOR.md §8). Ver
// App\Http\Controllers\PedidoVendaController.

export interface PedidosVendaListResponse {
  pedidos_venda: PedidoVenda[];
  meta: PaginatedMeta;
}

export async function listarMeusPedidosVenda(
  filtros: {
    status?: StatusPedidoVenda[];
    visita_uuid?: string;
    ponto_venda_uuid?: string;
    // AAAA-MM-DD, pela data de criação (carteira do dia, docs/120).
    data_inicio?: string;
    data_fim?: string;
    page?: number;
    per_page?: number;
  } = {},
): Promise<PedidosVendaListResponse> {
  // Última resposta guardada por filtro (docs/122): home, carteira e ficha abrem sem internet.
  return consultaComCache(`pedidos-venda:${JSON.stringify(filtros)}`, async () => {
    const { data } = await apiClient.get<PedidosVendaListResponse>('/pedidos-venda', { params: filtros });
    return data;
  });
}

/**
 * Todas as páginas do período (home e desempenho do vendedor): de 500 em 500 até a última. Um
 * vendedor raramente passa de uma página no mês, mas o total não pode sair cortado quando passa.
 */
export async function listarTodosMeusPedidosVenda(filtros: { data_inicio: string; data_fim: string }): Promise<PedidoVenda[]> {
  const pedidos: PedidoVenda[] = [];
  for (let pagina = 1; ; pagina++) {
    const { pedidos_venda, meta } = await listarMeusPedidosVenda({ ...filtros, per_page: 500, page: pagina });
    pedidos.push(...pedidos_venda);
    if (pagina >= (meta?.last_page ?? 1)) return pedidos;
  }
}

// O que o usuário pode fazer AGORA com o pedido — calculado no backend.
export interface PermissoesPedidoVenda {
  editar: boolean;
  enviar: boolean;
  aprovar: boolean;
  concluir: boolean;
  cancelar: boolean;
  reenviar_erp?: boolean;
  // docs/136: ausentes na API anterior.
  duplicar?: boolean;
  transformar_em_pedido?: boolean;
  e_autor: boolean;
}

export interface PedidoVendaDetailResponse {
  pedido_venda: PedidoVenda;
  permissoes: PermissoesPedidoVenda;
  // Prévia do saldo flex (docs/153 §2.6): null com o flex desligado, em orçamento e bonificação.
  saldo_flex?: SaldoFlexDoPedido | null;
  // Rupturas do trade vistas no pedido (docs/168). Ausente = servidor anterior.
  rupturas?: RupturaDoServidor[];
}

export interface SaldoFlexDoPedido extends PoliticaFlex {
  saldo: number;
  disponivel: number;
  pedido: {
    creditos: number;
    debitos: number;
    liquido: number;
    saldo_apos: number;
    coberto: boolean;
    lancado: number | null;
    requer_autorizacao: boolean;
    impede_envio: boolean;
    itens: Record<string, number>;
  };
}

export async function buscarPedidoVenda(uuid: string): Promise<PedidoVendaDetailResponse> {
  // Sem cache de propósito: a tela de edição decide pelas `permissoes` — versão antiga deixaria
  // editar pedido que já foi enviado.
  const { data } = await apiClient.get<PedidoVendaDetailResponse>(`/pedidos-venda/${uuid}`);
  return data;
}

/**
 * Faltas, cortes e críticas do ERP do pedido (docs/141 §5, docs/152). Só leitura e online, como o
 * detalhe: sem extrator ligado, volta tudo SEM_RETORNO e críticas só das mensagens do retorno.
 */
export async function buscarAcompanhamentoErp(uuid: string): Promise<AcompanhamentoErpPedido> {
  const { data } = await apiClient.get<{ acompanhamento: AcompanhamentoErpPedido }>(`/pedidos-venda/${uuid}/acompanhamento`);
  return data.acompanhamento;
}

export interface ItemPedidoVendaPayload {
  produto_uuid: string;
  // Sempre em unidade, mesmo com embalagem (docs/120).
  quantidade: number;
  preco: number;
  codigo_barras_embalagem?: string | null;
}

// Plano e cobrança (docs/120): ausente na criação = o padrão do cliente; na edição, ausente = não mexe.
export interface PagamentoPedidoPayload {
  plano_pagamento_uuid?: string | null;
  cobranca_uuid?: string | null;
  // Cabeçalho (docs/121): null = o padrão (filial do cliente, tipo de venda padrão).
  filial_uuid?: string | null;
  tipo_venda_uuid?: string | null;
  numero_pedido_cliente?: string | null;
  previsao_entrega?: string | null;
  observacao_entrega?: string | null;
  // Rupturas do trade vistas no pedido (docs/168): a lista inteira; ausente = o servidor não mexe.
  rupturas?: RupturaPedidoPayload[];
}

export async function criarPedidoVenda(payload: PagamentoPedidoPayload & {
  ponto_venda_uuid: string;
  visita_uuid?: string | null;
  observacao?: string | null;
  itens: ItemPedidoVendaPayload[];
  // Pedido sem internet (docs/120): repetir o mesmo uuid devolve o pedido que já existe.
  uuid_aparelho?: string;
  criado_offline_em?: string;
  // Orçamento (docs/136): só com PEDIDO_VENDA_ORCAMENTO ligado; a validade é AAAA-MM-DD.
  orcamento?: boolean;
  orcamento_validade?: string;
}): Promise<PedidoVendaDetailResponse> {
  const { data } = await apiClient.post<PedidoVendaDetailResponse>('/pedidos-venda', payload);
  return data;
}

// Lista de itens sempre inteira — substitui a anterior.
export async function atualizarPedidoVenda(
  uuid: string,
  // orcamento_validade: muda a validade de um orçamento (docs/136 §2.2); num pedido comum é ignorado.
  payload: PagamentoPedidoPayload & { observacao?: string | null; itens: ItemPedidoVendaPayload[]; orcamento_validade?: string },
): Promise<PedidoVendaDetailResponse> {
  const { data } = await apiClient.put<PedidoVendaDetailResponse>(`/pedidos-venda/${uuid}`, payload);
  return data;
}

export async function acaoPedidoVenda(
  uuid: string,
  acao: 'enviar' | 'concluir' | 'cancelar',
  motivo?: string,
): Promise<PedidoVendaDetailResponse> {
  const { data } = await apiClient.post<PedidoVendaDetailResponse>(
    `/pedidos-venda/${uuid}/${acao}`,
    motivo ? { motivo } : {},
  );
  return data;
}

/**
 * Enviar (ou solicitar autorização). A justificativa (opcional, até 500 letras) só vale quando o pedido
 * vai para autorização: quem decide lê no app do supervisor e no admin (docs/149, docs/192 §4).
 */
export async function enviarPedidoVenda(uuid: string, justificativa?: string | null): Promise<PedidoVendaDetailResponse> {
  const texto = justificativa?.trim();
  const { data } = await apiClient.post<PedidoVendaDetailResponse>(`/pedidos-venda/${uuid}/enviar`, texto ? { justificativa: texto.slice(0, 500) } : {});
  return data;
}

// "Repetir a última compra" (docs/120): a compra mais recente do cliente (ERP ou Horus), só com o
// que ainda dá para vender e o preço de hoje. `itens_fora` = itens daquela compra que não entram.
export interface UltimaCompra {
  origem: 'ERP' | 'HORUS';
  data: string;
  numero_pedido: string | null;
  itens: {
    produto: {
      id: string;
      descricao: string;
      codigo_barras: string | null;
      codigo_externo: string | null;
      preco_tabela: number;
      desconto_maximo_pct: number | null;
    };
    quantidade: number;
  }[];
  itens_fora: number;
}

export async function buscarUltimaCompra(pontoVendaUuid: string): Promise<UltimaCompra | null> {
  // Guarda a resposta inteira: `null` (cliente sem compra) também é resposta, não "sem cache".
  const data = await consultaComCache(`ultima-compra:${pontoVendaUuid}`, async () =>
    (await apiClient.get<{ ultima_compra: UltimaCompra | null }>(`/pontos-venda/${pontoVendaUuid}/ultima-compra`)).data,
  );
  return data.ultima_compra;
}

// Espelho do pedido em PDF (docs/135): link assinado e público, para abrir sem login.
// finalidade 'compartilhar' (link para o cliente): vale os dias da empresa e fica no histórico do
// pedido (ESPELHO_COMPARTILHADO). 'ver' (o vendedor só confere no celular): vale minutos e não vai ao
// histórico. API anterior a este campo ignora o corpo e trata tudo como 'compartilhar'.
export type FinalidadeEspelho = 'compartilhar' | 'ver';

export interface LinkEspelhoPedido {
  url: string;
  expira_em: string;
  validade_dias?: number | null;
  validade_minutos?: number;
  finalidade?: FinalidadeEspelho;
  nome_arquivo?: string;
}

export async function gerarLinkEspelho(pedidoUuid: string, finalidade: FinalidadeEspelho): Promise<LinkEspelhoPedido> {
  const { data } = await apiClient.post<LinkEspelhoPedido>(`/pedidos-venda/${pedidoUuid}/espelho/link`, { finalidade });
  return data;
}

// ---- Enviar por e-mail ao cliente, com o PDF anexo (docs/176) ----

export type SituacaoEmailPedido = 'PENDENTE' | 'ENVIADO' | 'FALHOU';

export interface EnvioEmailPedido {
  id: string;
  tipo: 'PEDIDO' | 'ORCAMENTO';
  para: string;
  copia_para: string | null;
  situacao: SituacaoEmailPedido;
  tentativas: number;
  erro: string | null;
  solicitado_por: { id: string; nome: string } | null;
  created_at: string | null;
  enviado_em: string | null;
}

export interface TelaEmailPedido {
  habilitado: boolean;
  motivo: string | null;
  tipo: 'PEDIDO' | 'ORCAMENTO';
  /** E-mail do cadastro do cliente (contato; sem ele, o da NF-e). */
  para_sugerido: string | null;
  /** Cópia para o vendedor do pedido; null = vai sem cópia. */
  copia_para: string | null;
  limite_dia: number;
  /** null = sem limite. */
  restantes_hoje: number | null;
  envios: EnvioEmailPedido[];
}

export async function buscarEmailPedido(pedidoUuid: string): Promise<TelaEmailPedido> {
  const { data } = await apiClient.get<TelaEmailPedido>(`/pedidos-venda/${pedidoUuid}/email`);
  return data;
}

/** Põe o envio na fila do servidor (202). O mesmo `uuidAparelho` não manda duas vezes (toque duplo). */
export async function enviarEmailPedido(pedidoUuid: string, para: string, uuidAparelho: string): Promise<EnvioEmailPedido> {
  const { data } = await apiClient.post<{ envio: EnvioEmailPedido }>(`/pedidos-venda/${pedidoUuid}/email`, {
    para,
    uuid_aparelho: uuidAparelho,
  });
  return data.envio;
}
