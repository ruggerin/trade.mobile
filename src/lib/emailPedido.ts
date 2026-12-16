import axios from 'axios';
import type { PedidoVenda } from '../types/api';
import { mensagemErroPedido } from './pedidoVenda';

// Enviar por e-mail ao cliente (docs/176). O e-mail sai do servidor, pela fila dele, com o PDF do
// pedido (ou do orçamento) anexo e cópia para o vendedor. Decisão: SÓ COM INTERNET, como o espelho em
// PDF. Não entra na fila offline do app: o e-mail do cliente é conferido na hora (outro cliente,
// limite do dia) e o vendedor precisa ver o resultado; sem rede o botão avisa e não guarda nada.

export interface ConfigEmailCliente {
  pedido: boolean;
  orcamento: boolean;
}

/**
 * A opção aparece? Orçamento (rascunho marcado) com ORCAMENTO_EMAIL_CLIENTE; pedido emitido (fora de
 * rascunho e não cancelado) com PEDIDO_EMAIL_CLIENTE. O servidor confere de novo.
 */
export function podeEnviarPorEmail(pedido: Pick<PedidoVenda, 'status' | 'orcamento'>, config: ConfigEmailCliente | null): boolean {
  if (!config) return false;
  if (pedido.orcamento) return config.orcamento && pedido.status === 'RASCUNHO';
  return config.pedido && pedido.status !== 'RASCUNHO' && pedido.status !== 'CANCELADO';
}

/** Um e-mail só, sem espaço nem vírgula. Quem valida de verdade é o servidor. */
export function emailParece(valor: string): boolean {
  return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(valor.trim());
}

export const SEM_INTERNET_EMAIL = 'Sem internet agora: o e-mail sai do servidor e precisa de conexão. Tente de novo com rede.';

/** Erro do envio: sem rede, a primeira mensagem de validação (para, status) ou a do servidor. */
export function mensagemErroEmail(err: unknown): string {
  if (axios.isAxiosError(err) && !err.response) return SEM_INTERNET_EMAIL;
  if (axios.isAxiosError<{ message?: string; errors?: Record<string, string[]> }>(err)) {
    const primeiro = err.response?.data?.errors ? Object.values(err.response.data.errors)[0]?.[0] : undefined;
    if (primeiro) return primeiro;
  }
  return mensagemErroPedido(err, 'Não foi possível enviar o e-mail.');
}

export const ROTULO_SITUACAO_EMAIL: Record<'PENDENTE' | 'ENVIADO' | 'FALHOU', string> = {
  PENDENTE: 'Na fila',
  ENVIADO: 'Enviado',
  FALHOU: 'Falhou',
};
