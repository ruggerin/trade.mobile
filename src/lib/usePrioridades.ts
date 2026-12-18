import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { dataLocal } from './acompanhamentos';
import { atendimentosNaFila, buscarPrioridades, lerMarcas, marcarCliente } from './api/prioridades';
import { useAuth } from './auth/AuthContext';
import { listaDeHoje, montarLista, type MarcaLocal } from './prioridades';

/** Prioridades de hoje só com CARTEIRA_PRIORIZADA ligado na empresa (vem no /auth/me, cache sem internet). */
export function prioridadesLigadas(usuario: { empresa?: { carteira_priorizada?: boolean } | null } | null | undefined): boolean {
  return usuario?.empresa?.carteira_priorizada === true;
}

/**
 * A lista do dia para o Início e a tela "Prioridades de hoje" (mesmas chaves de cache): resposta da
 * API (ou a guardada), o que o vendedor marcou hoje e o que está na fila do aparelho.
 */
export function usePrioridades() {
  const { usuario } = useAuth();
  const queryClient = useQueryClient();
  const ligada = prioridadesLigadas(usuario);
  const usuarioId = usuario?.id;
  const hoje = dataLocal(new Date());

  const query = useQuery({
    queryKey: ['prioridades', usuarioId],
    queryFn: () => buscarPrioridades(usuarioId!),
    enabled: ligada && !!usuarioId,
    retry: false,
  });
  const marcasQuery = useQuery({ queryKey: ['prioridades-marcas', usuarioId, hoje], queryFn: () => lerMarcas(usuarioId!, hoje), enabled: ligada && !!usuarioId });
  const filaQuery = useQuery({ queryKey: ['prioridades-fila', usuarioId, hoje], queryFn: () => atendimentosNaFila(usuarioId!, hoje), enabled: ligada && !!usuarioId });

  const dados = listaDeHoje(query.data?.dados ?? null, hoje);
  const itens = useMemo(() => montarLista(dados, marcasQuery.data ?? {}, filaQuery.data ?? {}), [dados, marcasQuery.data, filaQuery.data]);

  async function marcar(clienteId: string, marca: MarcaLocal['tipo'] | null) {
    if (!usuarioId) return;
    const marcas = await marcarCliente(usuarioId, clienteId, marca);
    queryClient.setQueryData(['prioridades-marcas', usuarioId, hoje], marcas);
  }

  return {
    // Desligada na empresa ou pelo servidor: nada aparece.
    ligada: ligada && query.data?.ligada !== false,
    carregando: query.isLoading,
    erro: query.isError,
    dados,
    itens,
    marcar,
    recarregar: () => Promise.all([query.refetch(), marcasQuery.refetch(), filaQuery.refetch()]),
  };
}
