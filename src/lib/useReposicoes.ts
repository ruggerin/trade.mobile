import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { listarReposicoes, MOTIVOS_PADRAO, type MotivoReposicao, type Reposicao } from './api/reposicoes';
import { criarReposicaoLocal, listarReposicoesLocais } from './db/filaReposicoes';
import { processarFilaEnvio } from './filaEnvio';
import { aplicarConclusoesLocais, usaReposicoes, type ConclusaoLocal, type MarcaItem, type ReposicaoNaTela } from './reposicao';
import { useAoAtualizarFilaEnvio } from './useFilaEnvioAtualizada';
import { gerarUuidLocal } from './uuid';
import type { Usuario } from '../types/api';

// Reposições do promotor (docs/173 §2): a lista do servidor (com cache para abrir sem internet) mais
// as conclusões que ainda estão na fila do celular. Só para o promotor de empresa com trade (o
// vendedor, mesmo PROMOTOR no banco, não: ver usaReposicoes).

export const CHAVE_REPOSICOES = ['reposicoes'] as const;

export interface EstadoReposicoes {
  lista: ReposicaoNaTela[];
  motivos: MotivoReposicao[];
  ligada: boolean;
  carregando: boolean;
  concluir: (r: Reposicao, marcas: Record<string, MarcaItem | undefined>, fotoUri: string | null, visitaLocalId: string | null) => Promise<void>;
}

export function useReposicoes(usuario: Usuario | null | undefined): EstadoReposicoes {
  const usuarioId = usuario?.id;
  const ativo = usaReposicoes(usuario);
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: CHAVE_REPOSICOES, queryFn: listarReposicoes, enabled: ativo, retry: false, staleTime: 60_000 });
  const [locais, setLocais] = useState<ConclusaoLocal[]>([]);
  const quantasNaFila = useRef(0);

  const reler = useCallback(() => {
    if (!usuarioId || !ativo) return;
    void listarReposicoesLocais(usuarioId)
      .then((linhas) => {
        // Alguma saiu da fila (o servidor aceitou): a lista do servidor já mudou.
        if (linhas.length < quantasNaFila.current) void queryClient.invalidateQueries({ queryKey: CHAVE_REPOSICOES });
        quantasNaFila.current = linhas.length;
        setLocais(
          linhas.map((l) => ({ reposicaoId: l.reposicaoId, itens: l.payload.itens, concluidaEm: l.payload.concluida_em, status: l.status, erro: l.erro })),
        );
      })
      .catch(() => {});
  }, [usuarioId, ativo, queryClient]);

  useEffect(() => {
    reler();
  }, [reler]);
  useAoAtualizarFilaEnvio(reler);

  const concluir = useCallback(
    async (r: Reposicao, marcas: Record<string, MarcaItem | undefined>, fotoUri: string | null, visitaLocalId: string | null) => {
      if (!usuarioId) return;
      await criarReposicaoLocal({
        usuarioId,
        reposicaoId: r.id,
        fotoUri,
        visitaLocalId,
        payload: {
          uuid_aparelho: gerarUuidLocal(),
          visita_id: null,
          concluida_em: new Date().toISOString(),
          itens: r.itens.map((i) => ({ id: i.id, situacao: marcas[i.id]?.situacao ?? 'REPOSTO', motivo: marcas[i.id]?.motivo ?? null })),
        },
      });
      reler();
      void processarFilaEnvio(usuarioId).catch(() => {});
    },
    [usuarioId, reler],
  );

  // Desligado: nada, nem o que ficou no cache de antes (a query desligada ainda devolve o cache).
  const lista = useMemo(
    () => (ativo ? aplicarConclusoesLocais(query.data?.reposicoes ?? [], locais, usuario?.nome) : []),
    [ativo, query.data, locais, usuario?.nome],
  );
  const motivos = query.data?.motivos?.length ? query.data.motivos : MOTIVOS_PADRAO;

  return { lista, motivos, ligada: ativo && (query.data?.ligada ?? false), carregando: ativo && query.isLoading, concluir };
}
