import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { idsNoCelular } from './arquivoMaterial';
import { useAuth } from './auth/AuthContext';
import { listaComAcoesLocais, registrarAcaoMaterial } from './filaMaterialApoio';
import { modoSupervisor } from './modoSupervisor';
import { modoVendas } from './pedidoVenda';
import {
  aplicarAcoesLocais,
  contagemSelo,
  materialApoioLigado,
  pendentesObrigatorios,
  type AcaoMaterial,
  type ListaMaterialApoio,
  type MaterialApoio,
} from './materialApoio';

// Lista do Material de apoio compartilhada (aba, atalho da Agenda, linha nos Planogramas, lista e
// detalhe): uma consulta só por usuário, guardada no aparelho (abre sem internet).

export function chaveQueryMaterial(usuarioId: string | undefined): readonly unknown[] {
  return ['material-apoio', usuarioId ?? ''];
}

export function useMaterialApoio() {
  const { usuario } = useAuth();
  const usuarioId = usuario?.id;
  // Modo vendas/supervisor (sem barra de abas) fica fora: nem busca a lista.
  const ligado = materialApoioLigado(usuario) && !modoVendas(usuario) && !modoSupervisor(usuario);
  const queryClient = useQueryClient();
  const chave = chaveQueryMaterial(usuarioId);

  const query = useQuery({
    queryKey: chave,
    queryFn: () => listaComAcoesLocais(usuarioId as string),
    enabled: ligado && Boolean(usuarioId),
    staleTime: 60_000,
  });
  const materiais = useMemo(() => query.data?.materiais ?? [], [query.data]);

  // "No celular": quais têm o arquivo da versão atual no aparelho.
  const assinatura = materiais.map((m) => `${m.id}:${m.versao}`).join('|');
  const celularQuery = useQuery({
    queryKey: ['material-apoio-celular', usuarioId ?? '', assinatura],
    queryFn: async () => idsNoCelular(materiais),
    enabled: ligado && materiais.length > 0,
  });
  const noCelular = useMemo(() => new Set(celularQuery.data ?? []), [celularQuery.data]);

  const atualizarNoCelular = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['material-apoio-celular'] }),
    [queryClient],
  );

  /** Grava a leitura no aparelho, mostra na hora e tenta mandar (sem rede, a fila manda depois). */
  const registrar = useCallback(
    async (material: MaterialApoio, acao: AcaoMaterial) => {
      if (!usuarioId) return;
      const chave = chaveQueryMaterial(usuarioId);
      const em = new Date().toISOString();
      const { enviada } = await registrarAcaoMaterial(usuarioId, material, acao, em);
      queryClient.setQueryData<ListaMaterialApoio>(chave, (antes) =>
        antes
          ? {
              ...antes,
              materiais: aplicarAcoesLocais(antes.materiais, [{ materialId: material.id, acao, em, versao: material.versao }]),
              naFila: [...new Set([...antes.naFila, material.id])],
            }
          : antes,
      );
      void enviada.then((ok) => {
        if (!ok) return;
        queryClient.setQueryData<ListaMaterialApoio>(chave, (antes) =>
          antes ? { ...antes, naFila: antes.naFila.filter((id) => id !== material.id) } : antes,
        );
      });
    },
    [queryClient, usuarioId],
  );

  return {
    ligado,
    query,
    pastas: query.data?.pastas ?? [],
    materiais,
    naFila: useMemo(() => new Set(query.data?.naFila ?? []), [query.data]),
    noCelular,
    atualizarNoCelular,
    registrar,
    selo: contagemSelo(materiais),
    pendentes: pendentesObrigatorios(materiais),
  };
}
