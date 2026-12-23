import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';

// Relatórios do próprio vendedor (docs/148, Praxis #457). As contas são feitas na API
// (GET /relatorios/vendedor/*), não no aparelho. Sem rede, cada tela abre com a última resposta
// guardada para o mesmo período (docs/122 §2.3); "Escolher datas" só funciona com rede.

export type PeriodoRelatorio = 'hoje' | 'semana' | 'mes' | 'mes_anterior' | 'tres_meses' | 'datas';

export interface FiltroPeriodo {
  periodo: PeriodoRelatorio;
  /** AAAA-MM-DD, só em "datas". */
  de?: string;
  ate?: string;
}

export interface ResumoRelatorios {
  atualizado_em: string;
  periodo: { de: string; ate: string };
  venda: { valor: number; anterior: number; variacao_pct: number | null };
  positivacao: { carteira: number; positivados: number };
  cortes: { disponivel: boolean; valor: number | null; pedidos: number | null };
  /** docs/194: null (ou ausente, API antiga) = VENDEDOR_RELATORIO_CURVA_ABC desligado: sem a linha. */
  curva_abc?: { fonte: FonteCurvaAbc; produtos: number; produtos_a: number } | null;
  /** docs/194: null (ou ausente) = VENDEDOR_RELATORIO_CONVERSAO desligado: sem a linha. */
  conversao?: { visitas: number; com_pedido: number; conversao_pct: number | null } | null;
  /** docs/197: null (ou ausente) = VENDEDOR_RELATORIO_NAO_VENDA desligado: sem a linha. */
  nao_venda?: { nao_vendas: number; motivos: number; principal: string | null } | null;
}

/** De onde sai a curva ABC (docs/194 §2): faturado do ERP ou pedidos enviados pelo app. */
export type FonteCurvaAbc = 'pedidos' | 'faturado';
export type ClasseAbc = 'A' | 'B' | 'C';
/** Por onde a curva ABC agrupa (docs/197 §1): a mesma conta por produto, marca ou seção. */
export type AgrupamentoCurva = 'produto' | 'marca' | 'secao';

export interface ProdutoCurvaAbc {
  /** uuid do produto no Horus; null para item do ERP só com o código. */
  id: string | null;
  codigo: string | null;
  descricao: string;
  classe: ClasseAbc;
  valor: number;
  quantidade: number;
  pct: number | null;
  pct_acumulado: number | null;
  clientes: number;
  /** docs/197: por marca ou seção, quantos produtos diferentes entraram na linha. */
  produtos?: number;
}

export interface CurvaAbcDoVendedor {
  /** docs/197: ausente na API antiga (= produto). */
  agrupamento?: AgrupamentoCurva;
  periodo: PeriodoDaResposta;
  fonte: FonteCurvaAbc;
  fontes: { pedidos: boolean; faturado: boolean };
  /** `produtos` = produtos diferentes; `linhas` = linhas da lista (produtos, marcas ou seções). */
  total: { valor: number; quantidade: number; produtos: number; clientes: number; linhas?: number };
  /** `itens` = linhas da classe (docs/197); `produtos` = produtos da classe. */
  classes: Record<ClasseAbc, { itens?: number; produtos: number; valor: number; pct: number | null }>;
  /** As linhas da curva: produtos, ou marcas/seções com `agrupamento` marca/secao. */
  produtos: ProdutoCurvaAbc[];
  produtos_total: number;
}

export interface ClienteNaoVenda {
  /** uuid da loja. */
  id: string;
  fantasia: string;
  bairro: string | null;
  nao_vendas: number;
  /** AAAA-MM-DD da última não venda do motivo no período. */
  ultima: string;
}

export interface MotivoNaoVenda {
  id: string;
  descricao: string;
  nao_vendas: number;
  pct: number | null;
  clientes_total: number;
  clientes: ClienteNaoVenda[];
}

export interface NaoVendasDoVendedor {
  periodo: PeriodoDaResposta;
  total: { nao_vendas: number; clientes: number; motivos: number };
  motivos: MotivoNaoVenda[];
}

export interface NumerosVisitas {
  visitas: number;
  com_pedido: number;
  nao_venda: number;
  coleta: number;
  sem_desfecho: number;
  pedidos: number;
  valor: number;
  /** null sem visitas no período. */
  conversao_pct: number | null;
  /** valor ÷ visitas com pedido ligado; null sem nenhuma. */
  valor_medio: number | null;
}

export interface VisitasDoVendedor {
  periodo: PeriodoDaResposta;
  total: NumerosVisitas;
  dias: (NumerosVisitas & { data: string })[];
  fora_de_visita: { pedidos: number; valor: number };
}

export interface PeriodoDaResposta {
  id: PeriodoRelatorio;
  de: string;
  ate: string;
  rotulo: string;
}

export interface VendaPorPeriodo {
  periodo: PeriodoDaResposta & { em_andamento: boolean; agrupamento: 'hora' | 'dia' | 'semana' | 'mes' };
  anterior: { de: string; ate: string; rotulo: string; valor: number };
  total: { valor: number; pedidos: number; clientes: number; ticket_medio: number | null };
  /** null quando o período anterior é zero (não há como dar %). */
  variacao_pct: number | null;
  serie: { rotulo: string; valor: number; valor_anterior: number | null }[];
  clientes: { id: string; fantasia: string; bairro: string | null; pedidos: number; valor: number; participacao_pct: number | null }[];
}

export interface PositivacaoDoVendedor {
  periodo: PeriodoDaResposta;
  carteira: number;
  positivados: number;
  positivacao_pct: number | null;
  com_pedido: { id: string; fantasia: string; bairro: string | null; valor: number }[];
  sem_pedido: { id: string; fantasia: string; bairro: string | null }[];
}

export interface CortesDoVendedor {
  periodo: PeriodoDaResposta;
  /** false = o ERP ainda não manda o acompanhamento dos pedidos (docs/141). */
  disponivel: boolean;
  total: { valor_cortado: number; pedidos: number; itens: number };
  motivos: { motivo: string; itens: number; valor: number }[];
  pedidos: { id: string; numero: number | null; cliente: string; data: string; itens_cortados: number; valor_cortado: number }[];
}

const chave = (nome: string, f: FiltroPeriodo, hoje: string) => `relatorio:${nome}:${f.periodo}:${f.de ?? ''}:${f.ate ?? ''}:${hoje}`;
const params = (f: FiltroPeriodo) => (f.periodo === 'datas' ? { periodo: f.periodo, de: f.de, ate: f.ate } : { periodo: f.periodo });

// O dia entra na chave do cache: "hoje" de ontem não pode abrir como hoje sem rede.
export function buscarResumoRelatorios(hoje: string): Promise<ResumoRelatorios> {
  return consultaComCache(`relatorio:resumo:${hoje}`, async () => (await apiClient.get<ResumoRelatorios>('/relatorios/vendedor/resumo')).data);
}

export function buscarVendaPorPeriodo(f: FiltroPeriodo, hoje: string): Promise<VendaPorPeriodo> {
  return consultaComCache(chave('vendas', f, hoje), async () => (await apiClient.get<VendaPorPeriodo>('/relatorios/vendedor/vendas', { params: params(f) })).data);
}

export function buscarPositivacao(f: FiltroPeriodo, hoje: string): Promise<PositivacaoDoVendedor> {
  return consultaComCache(chave('positivacao', f, hoje), async () => (await apiClient.get<PositivacaoDoVendedor>('/relatorios/vendedor/positivacao', { params: params(f) })).data);
}

export function buscarCurvaAbc(f: FiltroPeriodo, fonte: FonteCurvaAbc | null, hoje: string, agrupamento: AgrupamentoCurva = 'produto'): Promise<CurvaAbcDoVendedor> {
  // Por produto, a mesma chave de cache e os mesmos parâmetros de antes (docs/194).
  const porGrupo = agrupamento !== 'produto';
  return consultaComCache(`${chave('curva-abc', f, hoje)}:${fonte ?? ''}${porGrupo ? `:${agrupamento}` : ''}`, async () =>
    (
      await apiClient.get<CurvaAbcDoVendedor>('/relatorios/vendedor/curva-abc', {
        params: { ...params(f), ...(fonte ? { fonte } : {}), ...(porGrupo ? { agrupamento } : {}) },
      })
    ).data,
  );
}

export function buscarNaoVendas(f: FiltroPeriodo, hoje: string): Promise<NaoVendasDoVendedor> {
  return consultaComCache(chave('nao-vendas', f, hoje), async () => (await apiClient.get<NaoVendasDoVendedor>('/relatorios/vendedor/nao-vendas', { params: params(f) })).data);
}

export function buscarVisitasPedidos(f: FiltroPeriodo, hoje: string): Promise<VisitasDoVendedor> {
  return consultaComCache(chave('visitas', f, hoje), async () => (await apiClient.get<VisitasDoVendedor>('/relatorios/vendedor/visitas', { params: params(f) })).data);
}

export function buscarCortes(f: FiltroPeriodo, hoje: string): Promise<CortesDoVendedor> {
  return consultaComCache(chave('cortes', f, hoje), async () => (await apiClient.get<CortesDoVendedor>('/relatorios/vendedor/cortes', { params: params(f) })).data);
}
