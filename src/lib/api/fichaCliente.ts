import type { PedidoVenda } from '../../types/api';
import { DIAS_SEM_COMPRA_PADRAO } from '../carteiraVendedor';
import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';
import { buscarParametros } from './parametros';

// Carteira e ficha do cliente do vendedor (docs/138). Mix e Trade são consultas do servidor com a
// última resposta guardada no aparelho (docs/122 §2.3): sem internet, a aba mostra o que veio da
// última vez; sem nada guardado, a tela avisa que precisa de conexão.

/** Produto no formato do "Repetir a última compra" — abre o pedido com ele. */
export interface ProdutoFicha {
  id: string;
  descricao: string;
  codigo_barras: string | null;
  codigo_externo: string | null;
  preco_tabela: number | null;
  desconto_maximo_pct: number | null;
  ativo: boolean;
}

export interface LinhaMixComprado {
  produto: ProdutoFicha;
  ultima_compra: string;
  dias_desde_ultima: number;
  compras: number;
  frequencia_dias: number | null;
}

export interface MixCliente {
  sortimento_total: number;
  comprando: number;
  percentual: number;
  dias_parou: number;
  janela_dias: number;
  compra_sempre: LinhaMixComprado[];
  parou_de_comprar: LinhaMixComprado[];
  nunca_comprou: { produto: ProdutoFicha }[];
}

export async function buscarMixCliente(pontoVendaUuid: string): Promise<MixCliente> {
  return consultaComCache(`mix-compras:${pontoVendaUuid}`, async () =>
    (await apiClient.get<{ mix: MixCliente }>(`/pontos-venda/${pontoVendaUuid}/mix-compras`)).data.mix,
  );
}

export interface OcorrenciaTrade {
  id: string;
  tipo: 'RUPTURA' | 'ALERTA';
  tipo_registro: string | null;
  icone: string | null;
  produto: ProdutoFicha | null;
  observacao: string | null;
  promotor: string | null;
  visita_em: string | null;
  ocorrido_em: string | null;
}

export interface OcorrenciasTrade {
  ocorrencias: OcorrenciaTrade[];
  dias: number;
  ciente_disponivel: boolean;
}

export async function buscarOcorrenciasTrade(pontoVendaUuid: string): Promise<OcorrenciasTrade> {
  return consultaComCache(`ocorrencias-trade:${pontoVendaUuid}`, async () =>
    (await apiClient.get<OcorrenciasTrade>(`/pontos-venda/${pontoVendaUuid}/ocorrencias-trade`)).data,
  );
}

export interface MudancaDuplicar {
  produto: { id: string; descricao: string } | null;
  tipo: string;
  de: number | string | null;
  para: number | string | null;
  mensagem: string;
}

/** POST /pedidos-venda/{uuid}/duplicar (docs/136 §2.1): rascunho novo para o mesmo cliente. Só online. */
export async function duplicarPedidoVenda(pedidoUuid: string, uuidAparelho?: string): Promise<{ pedido_venda: PedidoVenda; mudancas: MudancaDuplicar[] }> {
  const { data } = await apiClient.post<{ pedido_venda: PedidoVenda; mudancas: MudancaDuplicar[] }>(`/pedidos-venda/${pedidoUuid}/duplicar`, {
    ...(uuidAparelho ? { uuid_aparelho: uuidAparelho } : {}),
  });
  return data;
}

// CARTEIRA_DIAS_SEM_COMPRA (App\Support\CarteiraVendedor): chip e filtro "Sem compra +N dias".
// Ausente, inativo ou inválido = 30. Vem do cache de parâmetros sem internet.
export async function buscarCarteiraDiasSemCompra(): Promise<number> {
  const parametro = (await buscarParametros()).find((p) => p.chave === 'CARTEIRA_DIAS_SEM_COMPRA');
  const valor = parametro?.ativo ? Number.parseInt(parametro.valor, 10) : NaN;
  if (!Number.isFinite(valor)) return DIAS_SEM_COMPRA_PADRAO;
  return Math.max(1, Math.min(365, valor));
}
