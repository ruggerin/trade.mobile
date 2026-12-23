import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';
import type { PedidoVendaDetailResponse } from './pedidosVenda';

// Modo supervisor (docs/149, Praxis #444): leitura da equipe de quem tem pedidos_venda.aprovar, na
// carteira do gestor (docs/127). Ver App\Http\Controllers\EquipeVendasController. As leituras
// guardam a última resposta no aparelho (docs/122): sem internet a tela abre com ela. Aprovar e
// recusar são as rotas de sempre do pedido e precisam de conexão: quem decide é o servidor.

export interface PessoaEquipe {
  id: string | null;
  nome: string | null;
}

export interface ItemAbaixoDoMinimo {
  id: string;
  produto: string | null;
  quantidade: number;
  preco: number;
  preco_minimo: number;
  preco_tabela: number;
}

export interface MotivoAutorizacao {
  tipo: 'PRECO_ABAIXO_MINIMO' | 'TIPO_VENDA';
  descricao: string;
  itens: ItemAbaixoDoMinimo[];
}

export interface AutorizacaoPendente {
  id: string;
  numero: string | number | null;
  cliente: { id: string | null; fantasia: string | null };
  // docs/192 §5: telefone para "Falar com o vendedor" (null = o botão some).
  vendedor: PessoaEquipe & { telefone?: string | null };
  total: number;
  itens: number;
  solicitado_em: string | null;
  justificativa: string | null;
  motivos: MotivoAutorizacao[];
}

export interface InicioSupervisor {
  periodo: string;
  hoje: string;
  /** Feriados do mês para o ritmo (docs/177 §B); ausente em API antiga. */
  feriados?: { data: string; nome: string }[];
  equipe: { vendedores: number; com_carteira: boolean };
  mes: {
    vendido: number;
    meta_valor: number | null;
    percentual_meta: number | null;
    pedidos: number;
    ticket_medio: number | null;
    positivacao_pct: number | null;
  };
  vendido_hoje: number;
  contadores: { autorizacoes: number; cortes: number };
  esperando: AutorizacaoPendente[];
}

export type PeriodoEquipe = 'hoje' | 'semana' | 'mes';

export interface LinhaRanking {
  vendedor: { id: string | null; nome: string | null; tipo: 'USUARIO' | 'VENDEDOR_ERP' };
  vendido: number;
  pedidos: number;
  meta_mes: number | null;
  positivados: number;
  carteira: number;
  ultimo_pedido_em: string | null;
  cortes_bloqueios: number;
}

export interface RankingEquipe {
  periodo: PeriodoEquipe;
  mes: string;
  inicio: string;
  fim: string;
  hoje: string;
  /** Feriados do mês para o ritmo (docs/177 §B); ausente em API antiga. */
  feriados?: { data: string; nome: string }[];
  meta_mes: number | null;
  vendido: number;
  vendedores: LinhaRanking[];
}

export interface CorteDoItem {
  produto: string | null;
  quantidade_pedida: number;
  quantidade_atendida: number | null;
  quantidade_cortada: number;
  motivo: string | null;
}

export interface OcorrenciaCorte {
  pedido_id: string;
  numero: string | number | null;
  numero_pedido_erp: string | null;
  cliente: { id: string | null; fantasia: string | null };
  vendedor: PessoaEquipe;
  criado_em: string | null;
  tipo: 'BLOQUEADO' | 'CORTE';
  quando: string | null;
  valor: number;
  texto: string | null;
  cortes: CorteDoItem[];
}

export interface CortesEquipe {
  dias: number;
  desde: string;
  perdido_em_cortes: number;
  parado_em_bloqueio: number;
  itens: OcorrenciaCorte[];
}

export const DIAS_CORTES = [7, 15, 30] as const;

export function buscarInicioSupervisor(): Promise<InicioSupervisor> {
  return consultaComCache('equipe-vendas:inicio', async () => (await apiClient.get<InicioSupervisor>('/equipe-vendas/inicio')).data);
}

export function buscarAutorizacoes(): Promise<AutorizacaoPendente[]> {
  return consultaComCache(
    'equipe-vendas:autorizacoes',
    async () => (await apiClient.get<{ autorizacoes: AutorizacaoPendente[] }>('/equipe-vendas/autorizacoes')).data.autorizacoes,
  );
}

export function buscarRankingEquipe(periodo: PeriodoEquipe): Promise<RankingEquipe> {
  return consultaComCache(
    `equipe-vendas:ranking:${periodo}`,
    async () => (await apiClient.get<RankingEquipe>('/equipe-vendas/ranking', { params: { periodo } })).data,
  );
}

export function buscarCortesEquipe(dias: number): Promise<CortesEquipe> {
  return consultaComCache(
    `equipe-vendas:cortes:${dias}`,
    async () => (await apiClient.get<CortesEquipe>('/equipe-vendas/cortes', { params: { dias } })).data,
  );
}

export async function aprovarPedidoVenda(uuid: string): Promise<PedidoVendaDetailResponse> {
  return (await apiClient.post<PedidoVendaDetailResponse>(`/pedidos-venda/${uuid}/aprovar`, {})).data;
}

/** Recusar = o "rejeitar" de sempre: o pedido volta a rascunho para o vendedor, com o motivo. */
export async function recusarPedidoVenda(uuid: string, motivo: string): Promise<PedidoVendaDetailResponse> {
  return (await apiClient.post<PedidoVendaDetailResponse>(`/pedidos-venda/${uuid}/rejeitar`, { motivo })).data;
}
