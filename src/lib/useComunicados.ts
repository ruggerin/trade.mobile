import { type NavigationProp, useNavigation } from '@react-navigation/native';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { buscarNaoLidos } from './api/comentarios';
import { buscarAvisosPedido } from './api/historicoLoja';
import { baixarAnexo } from './anexoComunicado';
import { useAuth } from './auth/AuthContext';
import { aplicarAcoesLocais, contarNaoLidos, type AcaoComunicado, type CaixaComunicados } from './comunicados';
import { caixaComAcoesLocais, registrarAcaoComunicado } from './filaComunicados';
import { useContadorNotificacoes } from './useNotificacoes';
import type { MainTabsParamList } from '../navigation/MainTabs';

// Caixa de comunicados e sino (docs/159). Tudo só com COMUNICADOS ligado na empresa (vem no usuário,
// guardado no aparelho): desligado, nenhuma chamada nova e o sino fica como era (docs/29).

export const CHAVE_CAIXA = ['comunicados', 'caixa'] as const;

export function comunicadosLigados(usuario: { empresa?: { comunicados_habilitado?: boolean } | null } | null | undefined): boolean {
  return usuario?.empresa?.comunicados_habilitado === true;
}

export function useCaixaComunicados() {
  const { usuario } = useAuth();
  const ligado = comunicadosLigados(usuario);
  const query = useQuery({
    queryKey: [...CHAVE_CAIXA, usuario?.id],
    queryFn: () => caixaComAcoesLocais(usuario!.id),
    enabled: ligado && !!usuario?.id,
    retry: false,
  });

  // Anexo dos que ainda pedem ação já fica no aparelho: abre na rua sem internet.
  const pendentesComAnexo = (query.data?.comunicados ?? []).filter((c) => c.vigente && c.pendente && c.anexo);
  const assinatura = pendentesComAnexo.map((c) => c.id).join(',');
  useEffect(() => {
    for (const c of pendentesComAnexo) void baixarAnexo(c.id, c.anexo!).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assinatura]);

  return { ligado, ...query };
}

/** Marca no aparelho (a tela muda na hora) e manda; sem internet, a fila manda depois. */
export async function agirNoComunicado(queryClient: QueryClient, usuarioId: string, comunicadoId: string, acao: AcaoComunicado): Promise<void> {
  const em = new Date().toISOString();
  queryClient.setQueriesData<CaixaComunicados>({ queryKey: CHAVE_CAIXA }, (caixa) =>
    caixa ? { ...caixa, comunicados: aplicarAcoesLocais(caixa.comunicados, [{ comunicadoId, acao, em }]) } : caixa,
  );
  await registrarAcaoComunicado(usuarioId, comunicadoId, acao, em);
}

export function useAgirNoComunicado() {
  const queryClient = useQueryClient();
  const { usuario } = useAuth();
  return (comunicadoId: string, acao: AcaoComunicado) => (usuario ? agirNoComunicado(queryClient, usuario.id, comunicadoId, acao) : Promise.resolve());
}

/**
 * Sino do topo. Com a central de notificações na API (Praxis #602): o número é o das não lidas da
 * central (comentários, pedidos, comunicados e alertas juntos) e o toque abre sempre a central.
 *
 * API ainda sem a central (404) ou sem resposta: o sino de antes — comentários + avisos de pedido
 * (docs/29) e, com COMUNICADOS ligado, os comunicados não lidos; com comunicados, o toque abre a
 * caixa (que tem o atalho para os avisos); sem, abre as notificações.
 */
export function useSino() {
  const navigation = useNavigation<NavigationProp<MainTabsParamList>>();
  const contador = useContadorNotificacoes();
  const central = typeof contador.data === 'number';
  const legado = !central && (contador.isError || contador.data === null);
  const naoLidosQuery = useQuery({ queryKey: ['comentarios-nao-lidos'], queryFn: buscarNaoLidos, retry: false, enabled: legado });
  const avisosQuery = useQuery({ queryKey: ['avisos-pedido'], queryFn: buscarAvisosPedido, retry: false, enabled: legado });
  const caixa = useCaixaComunicados();

  if (!legado) {
    const total = central ? (contador.data as number) : 0;
    return {
      central: true,
      total,
      avisos: total,
      comunicados: 0,
      abrir: () => navigation.navigate('Historico', { screen: 'Notificacoes' }),
    };
  }

  const avisos = (naoLidosQuery.data?.total ?? 0) + (avisosQuery.data?.total ?? 0);
  const comunicados = caixa.ligado ? contarNaoLidos(caixa.data?.comunicados ?? []) : 0;

  return {
    central: false,
    total: avisos + comunicados,
    avisos,
    comunicados,
    abrir: () =>
      caixa.ligado
        ? navigation.navigate('Historico', { screen: 'Comunicados' })
        : navigation.navigate('Historico', { screen: 'Notificacoes' }),
  };
}
