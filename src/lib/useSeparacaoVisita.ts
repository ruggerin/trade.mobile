import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import { lerSeparacaoVisita, salvarSeparacaoVisita } from './db/separacaoVisita';
import type { Separacao } from './sinergiaVisita';

export const chaveSeparacao = (visitaLocalId: string) => ['separacao-visita', visitaLocalId] as const;

/**
 * Separação da visita (docs/187) com o SQLite por trás: a tela atualiza na hora e grava em seguida.
 * As mudanças passam uma a uma pela mesma fila, então dois "+" rápidos não se perdem.
 */
export function useSeparacaoVisita(visitaLocalId: string, ativo: boolean) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: chaveSeparacao(visitaLocalId), queryFn: () => lerSeparacaoVisita(visitaLocalId), enabled: ativo });
  const fila = useRef<Promise<unknown>>(Promise.resolve());

  const mudar = useCallback(
    (atualizar: (atual: Separacao) => Separacao) => {
      const chave = chaveSeparacao(visitaLocalId);
      const nova = atualizar(queryClient.getQueryData<Separacao>(chave) ?? {});
      queryClient.setQueryData(chave, nova);
      fila.current = fila.current.then(() => salvarSeparacaoVisita(visitaLocalId, nova)).catch(() => {});
      return fila.current;
    },
    [queryClient, visitaLocalId],
  );

  return { separacao: query.data ?? {}, mudar };
}
