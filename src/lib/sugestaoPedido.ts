import type { ComponentProps } from 'react';
import type { MaterialCommunityIcons } from '@expo/vector-icons';
import { cores } from '../theme';
import type { UltimaCompra } from './api/pedidosVenda';
import type { SugestaoPedido, TipoMotivoSugestao } from './api/sugestaoPedido';
import { itensParaRepetir, numeroDigitado, paraCampo } from './pedidoVenda';

// Lógica da tela "Sugestão de pedido" (docs/139): os itens que o vendedor marca/desmarca, a
// quantidade editável (na embalagem sugerida), o total ao vivo e o que volta para o pedido.

export type TipoSelo = TipoMotivoSugestao | 'ULTIMA_COMPRA';

type Icone = ComponentProps<typeof MaterialCommunityIcons>['name'];

// Selo do motivo: rótulo curto + ícone + cores dos tokens (docs/139 §App).
export const SELO_MOTIVO: Record<TipoSelo, { rotulo: string; icone: Icone; cor: string; fundo: string }> = {
  FALTOU_NA_GONDOLA: { rotulo: 'Faltou na gôndola', icone: 'alert-circle-outline', cor: cores.erro, fundo: cores.erroFundo },
  RECOMPRA: { rotulo: 'Recompra', icone: 'refresh', cor: cores.primariaEscura, fundo: cores.primariaMedia },
  GIRO_SUBIU: { rotulo: 'Giro subiu', icone: 'trending-up', cor: cores.sucesso, fundo: cores.sucessoFundo },
  PAROU_DE_COMPRAR: { rotulo: 'Parou de comprar', icone: 'history', cor: cores.acentoTexto, fundo: cores.acentoClaro },
  QUEM_COMPRA_TAMBEM_LEVA: { rotulo: 'Quem compra também leva', icone: 'plus-circle-outline', cor: cores.acentoTexto, fundo: cores.acentoMedio },
  SORTIMENTO_NUNCA_COMPROU: { rotulo: 'No mix, nunca comprou', icone: 'shape-outline', cor: cores.textoSecundario, fundo: cores.divisor },
  ULTIMA_COMPRA: { rotulo: 'Última compra', icone: 'repeat', cor: cores.primariaEscura, fundo: cores.primariaMedia },
};

export interface ItemEscolha {
  produtoId: string;
  descricao: string;
  codigo: string | null;
  selo: TipoSelo;
  motivo: string;
  // Na embalagem (texto digitado, como no pedido); `fator` unidades por embalagem.
  quantidade: string;
  unidade: string;
  fator: number;
  codigoBarrasEmbalagem: string | null;
  // Por unidade.
  preco: number;
  marcado: boolean;
}

const DATA = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split('-');
  return a && m && d ? `${d}/${m}` : iso;
};

export function itensDaSugestao(s: SugestaoPedido): ItemEscolha[] {
  return s.itens.map((i) => ({
    produtoId: i.produto.id,
    descricao: i.produto.descricao,
    codigo: i.produto.codigo_externo ?? i.produto.codigo_barras ?? null,
    selo: i.motivo.tipo,
    motivo: i.motivo.texto,
    quantidade: paraCampo(i.embalagem ? i.quantidade_embalagem : i.quantidade),
    unidade: i.embalagem?.unidade || 'un',
    fator: i.embalagem && i.embalagem.fator > 0 ? i.embalagem.fator : 1,
    codigoBarrasEmbalagem: i.embalagem?.codigo_barras ?? null,
    preco: i.preco,
    marcado: true,
  }));
}

// A última compra (o "Repetir este pedido" de antes), com o preço de hoje. Com a fila do ERP
// ligada, produto sem código do ERP fica de fora (itensParaRepetir).
export function itensDaUltimaCompra(u: UltimaCompra, exigeCodigoErp: boolean): ItemEscolha[] {
  const origem = u.numero_pedido ? `Pedido ${u.numero_pedido} de ${DATA(u.data)}` : `Compra de ${DATA(u.data)}`;
  return itensParaRepetir(u, exigeCodigoErp).map((i) => ({
    produtoId: i.produto.id,
    descricao: i.produto.descricao,
    codigo: i.produto.codigo_externo ?? i.produto.codigo_barras ?? null,
    selo: 'ULTIMA_COMPRA' as const,
    motivo: `${origem}: ${paraCampo(i.quantidade)} un.`,
    quantidade: paraCampo(i.quantidade),
    unidade: 'un',
    fator: 1,
    codigoBarrasEmbalagem: null,
    preco: i.produto.preco_tabela,
    marcado: true,
  }));
}

/** Quantidade em unidades (0 quando o campo está vazio ou inválido). */
export function unidadesDoItem(i: Pick<ItemEscolha, 'quantidade' | 'fator'>): number {
  const q = numeroDigitado(i.quantidade);
  return Number.isFinite(q) && q > 0 ? Math.round(q * i.fator * 1000) / 1000 : 0;
}

export function subtotalDoItem(i: ItemEscolha): number {
  return Math.round(unidadesDoItem(i) * i.preco * 100) / 100;
}

/** Marcados com quantidade > 0 e a soma deles. */
export function resumo(itens: ItemEscolha[]): { n: number; total: number; marcados: number } {
  const validos = itens.filter((i) => i.marcado && unidadesDoItem(i) > 0);
  const total = validos.reduce((t, i) => t + unidadesDoItem(i) * i.preco, 0);
  return { n: validos.length, total: Math.round(total * 100) / 100, marcados: itens.filter((i) => i.marcado).length };
}

/** + / − de uma embalagem; nunca abaixo de 1. */
export function somarUm(i: ItemEscolha, sinal: 1 | -1): ItemEscolha {
  const atual = numeroDigitado(i.quantidade);
  const base = Number.isFinite(atual) ? atual : 0;
  return { ...i, quantidade: paraCampo(Math.max(1, Math.round((base + sinal) * 1000) / 1000)) };
}

export function todosMarcados(itens: ItemEscolha[]): boolean {
  return itens.length > 0 && itens.every((i) => i.marcado);
}

export function marcarTodos(itens: ItemEscolha[], marcado: boolean): ItemEscolha[] {
  return itens.map((i) => ({ ...i, marcado }));
}

// O que volta para o pedido em edição. Sugestão: o pedido monta a linha pelo catálogo (novaLinha,
// com o preço do plano e da filial do pedido) e soma ao que já está. Última compra: o mesmo
// formato de antes (linhasDaUltimaCompra), que funciona sem o catálogo no aparelho.
export interface ItemParaIncluir {
  produto_uuid: string;
  descricao: string;
  codigo: string | null;
  // Em unidade.
  quantidade: number;
  codigo_barras_embalagem: string | null;
}

export type IncluirNoPedido =
  | { chave: string; origem: 'SUGESTAO'; itens: ItemParaIncluir[] }
  // Separação da visita do vendedor (docs/187): o "+" da aba Mix e o "Incluir no pedido" das
  // Oportunidades. Entra como a sugestão (linha do catálogo com o preço do plano e da filial).
  | { chave: string; origem: 'VISITA'; itens: ItemParaIncluir[] }
  | { chave: string; origem: 'ULTIMA_COMPRA'; itens: UltimaCompra['itens'] };

export function paraIncluir(itens: ItemEscolha[]): ItemParaIncluir[] {
  return itens
    .filter((i) => i.marcado && unidadesDoItem(i) > 0)
    .map((i) => ({
      produto_uuid: i.produtoId,
      descricao: i.descricao,
      codigo: i.codigo,
      quantidade: unidadesDoItem(i),
      codigo_barras_embalagem: i.codigoBarrasEmbalagem,
    }));
}

/** Itens da última compra escolhidos, com a quantidade editada (em unidade). */
export function ultimaCompraEscolhida(u: UltimaCompra, itens: ItemEscolha[]): UltimaCompra['itens'] {
  const porId = new Map(itens.filter((i) => i.marcado && unidadesDoItem(i) > 0).map((i) => [i.produtoId, unidadesDoItem(i)]));
  return u.itens.filter((i) => porId.has(i.produto.id)).map((i) => ({ ...i, quantidade: porId.get(i.produto.id)! }));
}
