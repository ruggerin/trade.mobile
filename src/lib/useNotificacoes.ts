import { useQuery, type QueryClient } from '@tanstack/react-query';
import { buscarContadorNotificacoes, guardarContador } from './api/notificacoes';
import { useAuth } from './auth/AuthContext';

// Central de notificações (Praxis #602): chaves das consultas e o contador do sino.

/** Prefixo de tudo da central (lista e contador): relido pela fila (consultasDoServidor.ts). */
export const CHAVE_NOTIFICACOES = 'notificacoes';

export function chaveConsultaContador(usuarioId: string | undefined) {
  return [CHAVE_NOTIFICACOES, 'contador', usuarioId] as const;
}

/** Não lidas da central; `data === null` = API sem a central (404): o sino usa as consultas antigas. */
export function useContadorNotificacoes() {
  const { usuario } = useAuth();
  return useQuery({
    queryKey: chaveConsultaContador(usuario?.id),
    queryFn: () => buscarContadorNotificacoes(usuario!.id),
    enabled: !!usuario?.id,
    retry: false,
  });
}

/**
 * Muda o número do sino na hora (lida, não lida, marcar todas) e guarda no aparelho: sem internet,
 * a próxima leitura do cache já vem certa.
 */
export function ajustarContador(queryClient: QueryClient, usuarioId: string, delta: number): void {
  if (delta === 0) return;
  const atual = queryClient.getQueryData<number | null>(chaveConsultaContador(usuarioId));
  if (typeof atual !== 'number') return;
  const novo = Math.max(0, atual + delta);
  queryClient.setQueryData(chaveConsultaContador(usuarioId), novo);
  void guardarContador(usuarioId, novo).catch(() => {});
}
