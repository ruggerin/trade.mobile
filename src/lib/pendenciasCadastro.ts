import type { Tom } from './esteiraPedido';
import type { Pendencia } from './painelVendedor';

// Pendências de cadastro e financeiro no Início do vendedor (docs/194 §4). A API decide o que entra
// (cada grupo só com o próprio recurso ligado na empresa) e diz a tela de cada item; aqui só se
// junta com as pendências dos pedidos e se decide o título do bloco.

export type DestinoPendenciaCadastro =
  | { tela: 'ClienteNovoAcompanhar'; id: string }
  | { tela: 'Cliente'; cliente_id: string; aba?: 'financeiro' }
  | { tela: 'MapaClientes' };

export interface PendenciaCadastro {
  chave: string;
  tipo: 'CLIENTE_NOVO' | 'LIMITE' | 'LOCALIZACAO' | 'SEM_LOCALIZACAO';
  cliente: string;
  cliente_id: string | null;
  texto: string;
  selo: string;
  tom: Tom;
  destino: DestinoPendenciaCadastro;
  em: string | null;
}

export interface PendenciasCadastro {
  ligado: boolean;
  recursos: { cliente_novo: boolean; limite: boolean; localizacao: boolean };
  itens: PendenciaCadastro[];
}

export type LinhaPendencia = { origem: 'pedido'; item: Pendencia } | { origem: 'cadastro'; item: PendenciaCadastro };

/** Quantas linhas o bloco mostra: 5 como antes; com as pendências de cadastro, até 8. */
export const MAXIMO_PEDIDOS = 5;
export const MAXIMO_COM_CADASTRO = 8;

const ORDEM_TOM: Record<Tom, number> = { erro: 0, atencao: 1, info: 2, ok: 3, neutro: 4 };

/** O bloco junta o cadastro só com o parâmetro ligado e uma resposta válida. */
export function cadastroLigado(dados: PendenciasCadastro | null | undefined): boolean {
  return dados?.ligado === true && Array.isArray(dados.itens);
}

/**
 * Linhas do bloco de pendências. Desligado: só os pedidos, na ordem e no limite de antes. Ligado:
 * pedidos e cadastro juntos pelo tom (erro primeiro), com o pedido antes no empate e a ordem de
 * cada lista mantida.
 */
export function linhasDePendencias(pedidos: Pendencia[], cadastro: PendenciasCadastro | null | undefined): LinhaPendencia[] {
  const dosPedidos: LinhaPendencia[] = pedidos.map((item) => ({ origem: 'pedido', item }));
  if (!cadastroLigado(cadastro)) return dosPedidos.slice(0, MAXIMO_PEDIDOS);

  const todas = [...dosPedidos, ...cadastro!.itens.map((item): LinhaPendencia => ({ origem: 'cadastro', item }))];
  return todas
    .map((l, i) => ({ l, i }))
    .sort((a, b) => ORDEM_TOM[a.l.item.tom] - ORDEM_TOM[b.l.item.tom] || a.i - b.i)
    .map(({ l }) => l)
    .slice(0, MAXIMO_COM_CADASTRO);
}

/** Título e ação do bloco, como no protótipo V2 ("Pendências", "Ver pedidos") quando ligado. */
export function tituloDoBloco(ligado: boolean): { titulo: string; acao: string } {
  return ligado ? { titulo: 'Pendências', acao: 'Ver pedidos' } : { titulo: 'Pedidos com pendência', acao: 'Ver todos' };
}
