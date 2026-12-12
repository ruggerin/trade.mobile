import type { AssinaturaPayload, EnderecoEntrega } from '../types/api';

// Fechamento na visita (docs/170, Praxis #456): assinatura do comprador e endereço de entrega.
//
// A assinatura não vira imagem no aparelho (isso pediria módulo nativo): o app guarda o traço,
// pontos de 0 a 1 no quadro, e manda no corpo do pedido (mesma fila sem internet, idempotente pelo
// uuid_aparelho). O servidor desenha o SVG para o espelho em PDF e o admin. Limites iguais aos do
// servidor (App\Support\AssinaturaPedido).

export const MAX_TRACOS = 60;
export const MAX_PONTOS = 4000;
// Distância mínima entre dois pontos do mesmo risco (fração do quadro): menos pontos, mesmo desenho.
const PASSO_MINIMO = 0.004;
// Uma assinatura de verdade tem mais que um toque.
const PONTOS_MINIMOS = 6;

export type Ponto = [number, number];

const limitar = (v: number) => Math.min(1, Math.max(0, v));
const arred = (v: number) => Math.round(v * 10000) / 10000;

/** Ponto do toque (px no quadro) → fração do quadro, já arredondada. */
export function pontoNormalizado(x: number, y: number, largura: number, altura: number): Ponto {
  if (!(largura > 0) || !(altura > 0)) return [0, 0];
  return [arred(limitar(x / largura)), arred(limitar(y / altura))];
}

export function totalDePontos(tracos: Ponto[][]): number {
  return tracos.reduce((t, r) => t + r.length, 0);
}

/**
 * Soma o ponto ao último risco se ele andou o bastante; respeita o limite de pontos. Devolve o
 * mesmo array quando não mudou (o quadro não redesenha à toa).
 */
export function somarPonto(tracos: Ponto[][], ponto: Ponto): Ponto[][] {
  if (!tracos.length || totalDePontos(tracos) >= MAX_PONTOS) return tracos;
  const ultimo = tracos[tracos.length - 1];
  const anterior = ultimo[ultimo.length - 1];
  if (anterior && Math.hypot(ponto[0] - anterior[0], ponto[1] - anterior[1]) < PASSO_MINIMO) return tracos;
  return [...tracos.slice(0, -1), [...ultimo, ponto]];
}

/** Novo risco começando no ponto; passou do limite de riscos, ignora. */
export function novoTraco(tracos: Ponto[][], ponto: Ponto): Ponto[][] {
  if (tracos.length >= MAX_TRACOS || totalDePontos(tracos) >= MAX_PONTOS) return tracos;
  return [...tracos, [ponto]];
}

/** Segmentos para desenhar com Views (sem SVG): centro, comprimento e ângulo de cada trecho. */
export function segmentos(tracos: Ponto[][], largura: number, altura: number): { x: number; y: number; comprimento: number; angulo: number }[] {
  const out: { x: number; y: number; comprimento: number; angulo: number }[] = [];
  for (const traco of tracos) {
    if (traco.length === 1) {
      out.push({ x: traco[0][0] * largura, y: traco[0][1] * altura, comprimento: 0, angulo: 0 });
      continue;
    }
    for (let i = 1; i < traco.length; i++) {
      const [x1, y1] = [traco[i - 1][0] * largura, traco[i - 1][1] * altura];
      const [x2, y2] = [traco[i][0] * largura, traco[i][1] * altura];
      out.push({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, comprimento: Math.hypot(x2 - x1, y2 - y1), angulo: Math.atan2(y2 - y1, x2 - x1) });
    }
  }
  return out;
}

/** O que falta para a assinatura valer (null = pronta). */
export function faltaNaAssinatura(nome: string, tracos: Ponto[][]): string | null {
  if (totalDePontos(tracos) < PONTOS_MINIMOS) return 'Peça para o comprador assinar no quadro.';
  if (nome.trim().length < 2) return 'Escreva o nome de quem assinou.';
  return null;
}

export function montarAssinatura(nome: string, tracos: Ponto[][], proporcao: number, agora: Date): AssinaturaPayload {
  return {
    nome: nome.trim().slice(0, 120),
    proporcao: Math.round(Math.min(8, Math.max(0.5, proporcao || 3)) * 10000) / 10000,
    tracos: tracos.filter((t) => t.length > 0),
    assinado_em: agora.toISOString(),
  };
}

/**
 * O app exige a assinatura antes de enviar? Só com OBRIGATORIA, no pedido (orçamento não) e sem
 * assinatura na tela nem no servidor. O servidor confere de novo no envio.
 */
export function assinaturaPendente(modo: 'DESLIGADA' | 'OPCIONAL' | 'OBRIGATORIA' | undefined, temAssinatura: boolean, orcamento: boolean): boolean {
  return modo === 'OBRIGATORIA' && !temAssinatura && !orcamento;
}

/** Rótulo do endereço na lista: o nome que o cliente dá, senão o código do ERP. */
export function rotuloEndereco(e: Pick<EnderecoEntrega, 'descricao' | 'codigo_externo'>): string {
  return e.descricao?.trim() || `Endereço ${e.codigo_externo}`;
}

/** Endereço da tela: o escolhido agora; senão o que o pedido já tinha; null = o do cadastro. */
export function enderecoEscolhido(
  enderecos: EnderecoEntrega[],
  escolhidoId: string | null | undefined,
): EnderecoEntrega | null {
  if (!escolhidoId) return null;
  return enderecos.find((e) => e.id === escolhidoId) ?? null;
}

/**
 * O que a assinatura cobre: produto, unidades e preço de cada item (docs/170). Os itens mudaram
 * depois de assinar = a assinatura não vale mais: o app pede de novo e o servidor apaga a antiga.
 */
export function itensDaAssinatura(itens: { produto_uuid: string; quantidade: number; preco: number }[]): string {
  const n = (v: number) => (Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : '0');
  return itens
    .filter((i) => Number.isFinite(i.quantidade) && i.quantidade > 0)
    .map((i) => `${i.produto_uuid}|${n(i.quantidade)}|${Number.isFinite(i.preco) ? (Math.round(i.preco * 100) / 100).toFixed(2) : '0'}`)
    .sort()
    .join(';');
}
