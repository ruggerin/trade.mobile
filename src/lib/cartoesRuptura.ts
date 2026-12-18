// Cartão "Rupturas nas suas lojas" no Início do vendedor (docs/177 §D, Praxis #428): o aviso de
// ruptura em forma de cartão, com RUPTURA_AVISO_VENDEDOR_MODO = CARTAO ou AMBOS. A lista vem de
// GET /rupturas/avisos-vendedor e fica guardada no aparelho; aqui só as regras puras.
//
// O servidor já tira a ruptura resolvida e a que entrou num pedido de venda. Sem internet, o aparelho
// tira também: a que passou da validade (`expira_em`) e a que o vendedor acabou de pôr num pedido
// que ainda está na fila do aparelho.

export interface CartaoRuptura {
  /** uuid do registro de ruptura */
  id: string;
  cliente: { id: string; fantasia: string | null; codigo_externo: string | null };
  produto: { id: string; descricao: string };
  registrado_em: string;
  expira_em: string;
}

export interface RespostaCartoesRuptura {
  habilitado: boolean;
  modo?: 'PUSH' | 'CARTAO' | 'AMBOS';
  validade_horas?: number;
  cartoes: CartaoRuptura[];
  gerado_em?: string;
}

export const CARTOES_RUPTURA_VAZIO: RespostaCartoesRuptura = { habilitado: false, cartoes: [] };

/** O mínimo de um pedido da fila do aparelho que importa aqui. */
export interface PedidoDaFila {
  pontoVenda: { id: string };
  itens: { produto_uuid: string }[];
  criadoEm: string;
}

/** Cartões que ainda valem agora, sem os produtos que já estão num pedido da fila do aparelho. */
export function cartoesVisiveis(resposta: RespostaCartoesRuptura | null | undefined, fila: PedidoDaFila[], agora = new Date()): CartaoRuptura[] {
  if (!resposta?.habilitado) return [];
  return resposta.cartoes.filter((c) => {
    const expira = Date.parse(c.expira_em);
    if (!Number.isNaN(expira) && expira <= agora.getTime()) return false;
    const feito = Date.parse(c.registrado_em);
    return !fila.some(
      (p) =>
        p.pontoVenda.id === c.cliente.id &&
        p.itens.some((i) => i.produto_uuid === c.produto.id) &&
        (Number.isNaN(feito) || Number.isNaN(Date.parse(p.criadoEm)) || Date.parse(p.criadoEm) >= feito),
    );
  });
}

export function rotuloRupturas(n: number): string {
  return n === 1 ? '1 ruptura' : `${n} rupturas`;
}

export function textoDoCartao(c: CartaoRuptura): string {
  return `${c.produto.descricao} em falta na gôndola`;
}
