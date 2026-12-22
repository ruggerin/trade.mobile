import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { buscarMixCliente, type ErroDaAba } from './api/fichaCliente';
import { buscarPedidosLojaPagina } from './api/historicoLoja';
import { buscarProdutosVendaPorIds } from './db/produtosVendaCache';
import type { AlertaAberto, PedidoDaVisita } from './encerramentoVisita';
import { ehErroDeRede } from './db/database';
import { embalagemDoMix, linhasMixVisita, montarOportunidades, podeSeparar, type EmbalagemDoMix, type Oportunidade } from './sinergiaVisita';
import { useMinhasAcoes } from './useMinhasAcoes';
import { useSeparacaoVisita } from './useSeparacaoVisita';
import { dataLocal } from './acompanhamentos';

/**
 * Dados da aba Mix e do cartão de Oportunidades na visita do vendedor (docs/187). Nada de endpoint
 * novo: o mix vem do mesmo GET da ficha (com cache), as rupturas dos alertas que a visita já busca,
 * as etapas do "Minhas ações" (com a fila do aparelho) e a reposição da primeira página dos pedidos
 * da loja (guardada no aparelho). Cada fonte só é consultada com a função ligada.
 */
export function useSinergiaVisita(opc: {
  ativo: boolean;
  mixLigado: boolean;
  oportunidadesLigado: boolean;
  /** PEDIDO_VENDA_ALERTAS_TRADE: sem ele as rupturas não entram nem no Mix nem no cartão. */
  alertasTrade: boolean;
  comTrade: boolean;
  pontoVendaUuid: string | null | undefined;
  visitaLocalId: string;
  alertas: AlertaAberto[];
  pedido: PedidoDaVisita;
}) {
  const { ativo, mixLigado, oportunidadesLigado, alertasTrade, comTrade, pontoVendaUuid, visitaLocalId, alertas, pedido } = opc;
  const algum = ativo && (mixLigado || oportunidadesLigado) && !!pontoVendaUuid;

  const mixQuery = useQuery({ queryKey: ['mix-compras', pontoVendaUuid], queryFn: () => buscarMixCliente(pontoVendaUuid!), enabled: algum, retry: false });
  const { separacao, mudar } = useSeparacaoVisita(visitaLocalId, algum);
  const minhas = useMinhasAcoes();
  const pedidosLojaQuery = useQuery({
    queryKey: ['pedidos-loja-pagina1', pontoVendaUuid],
    queryFn: () => buscarPedidosLojaPagina(pontoVendaUuid!, 1),
    enabled: ativo && oportunidadesLigado && comTrade && !!pontoVendaUuid,
    retry: false,
  });

  const rupturas = useMemo(() => (alertasTrade && comTrade ? alertas : []), [alertasTrade, comTrade, alertas]);
  const linhas = useMemo(() => (mixLigado ? linhasMixVisita(mixQuery.data, rupturas) : []), [mixLigado, mixQuery.data, rupturas]);

  const ids = useMemo(() => linhas.map((l) => l.produtoId).sort(), [linhas]);
  const catalogoQuery = useQuery({ queryKey: ['produtos-venda-ids', ids], queryFn: () => buscarProdutosVendaPorIds(ids), enabled: algum && ids.length > 0 });
  const embalagens = useMemo(() => {
    const porId = new Map((catalogoQuery.data ?? []).map((p) => [p.id, p]));
    const mapa = new Map<string, EmbalagemDoMix>();
    for (const l of linhas) mapa.set(l.produtoId, embalagemDoMix(porId.get(l.produtoId), l.precoTabela));
    return mapa;
  }, [catalogoQuery.data, linhas]);

  const oportunidades: Oportunidade[] = useMemo(() => {
    if (!oportunidadesLigado || !pontoVendaUuid) return [];
    return montarOportunidades({
      rupturas: alertasTrade && comTrade ? alertas : null,
      mix: mixQuery.data,
      acoes: minhas.ligada ? [...minhas.abertas] : null,
      pedidosLoja: comTrade ? pedidosLojaQuery.data?.pedidos ?? null : null,
      pontoVendaId: pontoVendaUuid,
      noPedido: pedido.produtosNoPedido,
      separados: separacao,
      mixNaVisita: mixLigado,
      pedidoEmitido: !podeSeparar(pedido),
      hoje: dataLocal(new Date()),
    });
  }, [oportunidadesLigado, pontoVendaUuid, alertasTrade, comTrade, alertas, mixQuery.data, minhas.ligada, minhas.abertas, pedidosLojaQuery.data, pedido, separacao, mixLigado]);

  const erroMix: ErroDaAba = !mixQuery.isError ? null : ehErroDeRede(mixQuery.error) ? 'rede' : 'servidor';

  return {
    linhas,
    embalagens,
    separacao,
    mudarSeparacao: mudar,
    oportunidades,
    mix: { carregando: mixQuery.isLoading, erro: erroMix, semSortimento: mixQuery.data?.sortimento_total === 0, recarregar: () => void mixQuery.refetch() },
  };
}
