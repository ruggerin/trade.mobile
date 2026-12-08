import type { QueryClient } from '@tanstack/react-query';

/**
 * Consultas que mostram dado do servidor e precisam ser relidas quando a fila confirma algo lá
 * (check-in, registro, checkout). A Agenda (`ordens-servico-agenda`) é a que importa no checkout: sem
 * reler, a OS concluída seguia PENDENTE no card e o promotor iniciava outra visita nela (docs/128).
 * Chaves por prefixo: pega todas as janelas (Hoje, Semana) de uma vez.
 */
export const CONSULTAS_DO_SERVIDOR = [
  'ordens-servico-agenda',
  'ordens-servico',
  'visitas',
  'historico-loja',
  'pedidos-loja',
  'comentarios-nao-lidos',
  'pedidos-venda-hoje',
  'nao-vendas',
  // Saldo flex (docs/160): o envio da fila lança no servidor; relê para o Início e o extrato.
  'saldo-flex',
] as const;

export function recarregarConsultasDoServidor(queryClient: QueryClient): void {
  for (const chave of CONSULTAS_DO_SERVIDOR) {
    void queryClient.invalidateQueries({ queryKey: [chave] });
  }
}
