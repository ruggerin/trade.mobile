import { apiClient } from './client';
import { buscarParametros } from './parametros';

// Sugestão de pedido do vendedor (docs/139, Praxis #451 e #460). O servidor monta a lista pelo
// histórico de compras, giro, ruptura do trade, mix e "quem compra também leva" — sem modelo de
// linguagem: cada item vem com o motivo em texto. Só online (sem cache): sem internet a tela mostra
// "sem conexão" e a aba "Repetir última compra" segue com o cache da última compra.

export type TipoMotivoSugestao =
  | 'FALTOU_NA_GONDOLA'
  | 'RECOMPRA'
  | 'GIRO_SUBIU'
  | 'PAROU_DE_COMPRAR'
  | 'QUEM_COMPRA_TAMBEM_LEVA'
  | 'SORTIMENTO_NUNCA_COMPROU';

export interface MotivoSugestao {
  tipo: TipoMotivoSugestao;
  texto: string;
}

export interface ItemSugestao {
  produto: {
    id: string;
    descricao: string;
    codigo_externo: string | null;
    codigo_barras: string | null;
    preco_tabela: number;
    desconto_maximo_pct: number | null;
  };
  // Em unidade, como o pedido grava.
  quantidade: number;
  embalagem: { codigo_barras: string; unidade: string | null; fator: number } | null;
  quantidade_embalagem: number;
  preco: number;
  subtotal: number;
  motivo: MotivoSugestao;
  motivos: MotivoSugestao[];
  forca: number;
  historico: { compras: number; ultima_compra: string; ultima_quantidade: number } | null;
}

export interface ItemForaSugestao {
  produto: { id: string; descricao: string };
  motivo: MotivoSugestao;
  fora: string;
}

export interface SugestaoPedido {
  ponto_venda_id: string;
  gerada_em: string;
  itens: ItemSugestao[];
  ficaram_fora: ItemForaSugestao[];
  base: { compras_consideradas: number; janela_dias: number; visita_trade: string | null; limite: number };
}

export async function buscarSugestaoPedido(pontoVendaUuid: string): Promise<SugestaoPedido> {
  const { data } = await apiClient.get<{ sugestao: SugestaoPedido }>(`/pontos-venda/${pontoVendaUuid}/sugestao-pedido`, { timeout: 15000 });
  return data.sugestao;
}

const VALORES_VERDADEIROS = ['1', 'true', 'sim', 'yes'];

// PEDIDO_VENDA_SUGESTAO (App\Support\PedidoVendaSugestao): ausente ou inativo = desligado, como
// antes do recurso (sem o caminho no pedido vazio). O servidor recusa (403) de qualquer jeito.
export async function buscarSugestaoPedidoLigada(): Promise<boolean> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'PEDIDO_VENDA_SUGESTAO');
  if (!parametro || !parametro.ativo) return false;
  return VALORES_VERDADEIROS.includes(parametro.valor.toLowerCase());
}
