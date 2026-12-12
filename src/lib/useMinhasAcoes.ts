import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { dataLocal } from './acompanhamentos';
import { buscarMinhasAcoes } from './api/minhasAcoes';
import { useAuth } from './auth/AuthContext';
import { guardarMovimento, listarMovimentos } from './db/filaAcoesPlano';
import { descartarMovimento } from './filaAcoesPlano';
import { processarFilaEnvio } from './filaEnvio';
import { aplicarFila, type AcaoEtapa, type MovimentoLocal } from './minhasAcoes';
import { useAoAtualizarFilaEnvio, useAoServidorMudarPelaFila } from './useFilaEnvioAtualizada';
import { gerarUuidLocal } from './uuid';

/** "Minhas ações" só com PLANO_ACAO_NO_APP ligado na empresa (vem no /auth/me, cache sem internet). */
export function minhasAcoesLigadas(usuario: { empresa?: { plano_acao_no_app?: boolean } | null } | null | undefined): boolean {
  return usuario?.empresa?.plano_acao_no_app === true;
}

export interface NovoMovimento {
  etapaId: string;
  acao: AcaoEtapa;
  observacao?: string | null;
  motivo?: string | null;
  fotos?: string[];
  pedido?: MovimentoLocal['pedido'];
  visitaLocalId?: string | null;
}

/**
 * As ações do usuário para o Início, "Minhas ações", o detalhe e a visita (mesmas chaves de cache):
 * a resposta da API (ou a guardada) com a fila do aparelho por cima. Movimentar grava na fila
 * offline e dispara a passada de envio: sem internet, sai quando a conexão voltar.
 */
export function useMinhasAcoes() {
  const { usuario } = useAuth();
  const usuarioId = usuario?.id;
  const ligada = minhasAcoesLigadas(usuario);

  const query = useQuery({ queryKey: ['minhas-acoes', usuarioId], queryFn: () => buscarMinhasAcoes(usuarioId!), enabled: ligada && !!usuarioId, retry: false });
  const filaQuery = useQuery({ queryKey: ['minhas-acoes-fila', usuarioId], queryFn: () => listarMovimentos(usuarioId!), enabled: ligada && !!usuarioId });

  const queryClient = useQueryClient();
  // Junta com a leitura em curso em vez de cancelar: o Início, a lista e a visita usam este hook ao
  // mesmo tempo e todos releem na mesma passada.
  const relerServidor = () => query.refetch({ cancelRefetch: false });

  // Fim de uma passada da fila. Se um movimento pendente saiu do aparelho (enviado), o servidor é
  // relido ANTES de a tela trocar a fila: senão a etapa já enviada voltava a aparecer aberta, com a
  // resposta antiga do servidor por baixo, até a próxima leitura.
  useAoAtualizarFilaEnvio(() => {
    if (!ligada || !usuarioId) return;
    void (async () => {
      const chave = ['minhas-acoes-fila', usuarioId];
      const antes = queryClient.getQueryData<MovimentoLocal[]>(chave) ?? [];
      const depois = await listarMovimentos(usuarioId).catch(() => null);
      if (depois === null) return;
      const saiu = antes.some((m) => m.status === 'PENDENTE' && !depois.some((d) => d.id === m.id));
      if (saiu) await relerServidor();
      queryClient.setQueryData(chave, depois);
    })();
  });
  // A fila subiu alguma coisa: relê do servidor para a etapa aparecer como ele gravou.
  useAoServidorMudarPelaFila(() => void relerServidor());

  const fila = filaQuery.data ?? [];
  const dados = query.data ?? null;
  const { abertas, concluidas } = useMemo(() => aplicarFila(dados, fila), [dados, fila]);
  const recusadas = fila.filter((m) => m.status === 'ERRO');

  async function movimentar(m: NovoMovimento): Promise<MovimentoLocal | null> {
    if (!usuarioId) return null;
    const novo = {
      id: gerarUuidLocal(),
      etapaId: m.etapaId,
      acao: m.acao,
      observacao: m.observacao?.trim() || null,
      motivo: m.motivo?.trim() || null,
      fotos: m.fotos ?? [],
      pedido: m.pedido ?? null,
      visitaLocalId: m.visitaLocalId ?? null,
      em: new Date().toISOString(),
    };
    await guardarMovimento(usuarioId, novo);
    await filaQuery.refetch();
    void processarFilaEnvio(usuarioId);
    return { ...novo, status: 'PENDENTE', erro: null };
  }

  async function descartar(m: MovimentoLocal) {
    await descartarMovimento(m);
    await filaQuery.refetch();
  }

  return {
    ligada: ligada && dados?.habilitado !== false,
    carregando: query.isLoading,
    dados,
    // O dia do aparelho: a lista guardada continua certa sem internet na virada do dia.
    hoje: dataLocal(new Date()),
    abertas,
    concluidas,
    recusadas,
    movimentar,
    descartar,
    recarregar: () => Promise.all([query.refetch(), filaQuery.refetch()]),
  };
}
