import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';
import { buscarParametros } from './parametros';

// Comissão prevista do vendedor (docs/163, Praxis #446). A conta é do servidor
// (GET /comissao-prevista?mes=AAAA-MM); sem rede, a tela e o cartão do Início abrem com a última
// resposta guardada do mesmo mês (docs/122 §2.3). O % vem do ERP: sem ele, `tem_dado` = false e a
// tela diz que ainda não há dado, sem número inventado.

export type SituacaoComissao =
  | 'AGUARDANDO_AUTORIZACAO'
  | 'AGUARDANDO_FATURAR'
  | 'BLOQUEADO'
  | 'FATURADO'
  | 'FATURADO_CORTE'
  | 'FATURADO_DEVOLUCAO'
  | 'CANCELADO';

export interface PedidoComissao {
  id: string;
  numero: number | null;
  numero_pedido_erp: string | null;
  cliente: string | null;
  data: string | null;
  situacao: SituacaoComissao;
  situacao_rotulo: string;
  valor: number;
  /** % médio do pedido (itens com % do ERP); null = nenhum item tem. */
  percentual: number | null;
  comissao: number | null;
  itens_sem_percentual: number;
  valor_faturado: number | null;
  valor_devolvido: number | null;
  comissao_faturada: number | null;
}

export interface ComissaoDoMes {
  habilitado: true;
  mes: string;
  fechado: boolean;
  atualizado_em: string;
  percentual_vendedor: number | null;
  tem_dado: boolean;
  transmitido: { valor: number; comissao: number | null; pedidos: number; pedidos_sem_percentual: number; valor_com_percentual?: number; percentual_medio: number | null };
  faturado: { valor: number; comissao: number | null; pedidos: number; valor_devolvido: number; valor_com_percentual?: number; percentual_medio: number | null };
  pedidos: PedidoComissao[];
  aviso: string;
}

export type RespostaComissao = ComissaoDoMes | { habilitado: false };

export function buscarComissaoPrevista(mes: string): Promise<RespostaComissao> {
  return consultaComCache(`comissao-prevista:${mes}`, async () => (await apiClient.get<RespostaComissao>('/comissao-prevista', { params: { mes } })).data);
}

const VERDADEIROS = ['1', 'true', 'sim', 'yes'];

/** PEDIDO_VENDA_COMISSAO (docs/163): ausente/inativo = sem cartão, sem tela e sem linha no Fechar. */
export async function buscarComissaoLigada(): Promise<boolean> {
  const p = (await buscarParametros()).find((x) => x.chave === 'PEDIDO_VENDA_COMISSAO');
  return !!p?.ativo && VERDADEIROS.includes(String(p.valor).toLowerCase());
}
