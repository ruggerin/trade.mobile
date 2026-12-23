import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { buscarAlertasAbertos } from './api/alertasAbertos';
import { listarMotivosColeta, type MotivoColeta } from './api/motivosColeta';
import { listarMotivosNaoCompra } from './api/naoVendas';
import { buscarParametros } from './api/parametros';
import { listarMeusPedidosVenda } from './api/pedidosVenda';
import { consultaComCache } from './db/consultasCache';
import { listarPedidosLocais } from './db/filaPedidosVenda';
import { modoCiente, parametroLigado, pedidoDaVisita, type AlertaAberto, type ModoCiente, type PedidoDaVisita } from './encerramentoVisita';
import { modoRupturaNaoIncluida, type ModoRupturaNaoIncluida } from './rupturasPedido';
import { useRecarregarAoFocar } from './useRecarregarAoFocar';
import type { MotivoNaoCompra } from '../types/api';

// Dados da visita do vendedor (docs/161): parâmetros, ocorrências do trade, pedido da visita e
// motivos de não venda — tudo com cache no aparelho (offline-first). `ativo` = modo vendas; fora
// dele nada é buscado e o fluxo do promotor não muda.

export interface ParametrosVisitaVendedor {
  alertasTrade: boolean;
  desfechoObrigatorio: boolean;
  modo: ModoCiente;
  // PEDIDO_RUPTURA_NAO_INCLUIDA (docs/168): ruptura fora do pedido sem motivo na conferência.
  rupturaNaoIncluida: ModoRupturaNaoIncluida;
  // Sinergia na visita (docs/187): aba Mix com "+" e cartão "Oportunidades desta visita".
  mix: boolean;
  oportunidades: boolean;
  // COLETA_MOTIVO_OBRIGATORIO (docs/195): visita sem pedido só encerra com o motivo.
  motivoSemPedido?: boolean;
}

export async function buscarParametrosVisitaVendedor(): Promise<ParametrosVisitaVendedor> {
  const parametros = await buscarParametros();
  return {
    alertasTrade: parametroLigado(parametros, 'PEDIDO_VENDA_ALERTAS_TRADE'),
    desfechoObrigatorio: parametroLigado(parametros, 'VISITA_DESFECHO_OBRIGATORIO'),
    modo: modoCiente(parametros),
    rupturaNaoIncluida: modoRupturaNaoIncluida(parametros),
    mix: parametroLigado(parametros, 'VISITA_VENDEDOR_MIX'),
    oportunidades: parametroLigado(parametros, 'VISITA_VENDEDOR_OPORTUNIDADES'),
    motivoSemPedido: parametroLigado(parametros, 'COLETA_MOTIVO_OBRIGATORIO'),
  };
}

export function useParametrosVisitaVendedor(ativo: boolean) {
  return useQuery({ queryKey: ['parametros', 'visita-vendedor'], queryFn: buscarParametrosVisitaVendedor, enabled: ativo });
}

export function useAlertasDaLoja(pontoVendaUuid: string | null | undefined, ativo: boolean) {
  return useQuery({
    queryKey: ['alertas-abertos', pontoVendaUuid],
    queryFn: () => buscarAlertasAbertos(pontoVendaUuid!),
    enabled: ativo && !!pontoVendaUuid,
    retry: false,
  });
}

export function useVisitaVendedor(opc: {
  ativo: boolean;
  usuarioId: string | null | undefined;
  pontoVendaUuid: string | null | undefined;
  visitaLocalId: string;
  visitaServidorId: string | null | undefined;
}): {
  parametros: ParametrosVisitaVendedor;
  alertas: AlertaAberto[];
  alertasCarregando: boolean;
  alertasErro: boolean;
  pedido: PedidoDaVisita;
  motivos: MotivoNaoCompra[];
  motivosColeta: MotivoColeta[];
  recarregarAlertas: () => Promise<unknown>;
} {
  const { ativo, usuarioId, pontoVendaUuid, visitaLocalId, visitaServidorId } = opc;
  const parametrosQuery = useParametrosVisitaVendedor(ativo);
  const parametros = parametrosQuery.data ?? { alertasTrade: false, desfechoObrigatorio: false, modo: 'DESLIGADO' as const, rupturaNaoIncluida: 'NADA' as const, mix: false, oportunidades: false };
  const precisaAlertas = parametros.alertasTrade || parametros.modo !== 'DESLIGADO';
  const alertasQuery = useAlertasDaLoja(pontoVendaUuid, ativo && precisaAlertas);

  const pedidosQuery = useQuery({
    queryKey: ['pedidos-visita', visitaServidorId],
    queryFn: () =>
      consultaComCache(`pedidos_visita:${visitaServidorId}`, () =>
        listarMeusPedidosVenda({ visita_uuid: visitaServidorId!, per_page: 50 }).then((r) => r.pedidos_venda),
      ),
    enabled: ativo && !!visitaServidorId,
    retry: false,
  });
  const filaQuery = useQuery({
    queryKey: ['pedidos-fila', usuarioId],
    queryFn: () => listarPedidosLocais(usuarioId!),
    enabled: ativo && !!usuarioId,
  });
  const comDesfecho = parametros.desfechoObrigatorio || !!parametros.motivoSemPedido;
  const motivosQuery = useQuery({ queryKey: ['motivos-nao-compra'], queryFn: listarMotivosNaoCompra, enabled: ativo && comDesfecho });
  const motivosColetaQuery = useQuery({ queryKey: ['motivos-coleta'], queryFn: listarMotivosColeta, enabled: ativo && comDesfecho, retry: false });

  // Volta do pedido (incluiu ruptura, salvou rascunho, enviou): relê o pedido da visita.
  useRecarregarAoFocar(
    () => (ativo && visitaServidorId ? pedidosQuery.refetch() : Promise.resolve()),
    () => (ativo && usuarioId ? filaQuery.refetch() : Promise.resolve()),
  );

  const pedido = useMemo(
    () => pedidoDaVisita(pedidosQuery.data ?? [], filaQuery.data ?? [], { localId: visitaLocalId, servidorId: visitaServidorId ?? null }),
    [pedidosQuery.data, filaQuery.data, visitaLocalId, visitaServidorId],
  );

  return {
    parametros,
    alertas: alertasQuery.data?.alertas ?? [],
    alertasCarregando: alertasQuery.isLoading,
    alertasErro: alertasQuery.isError,
    pedido,
    motivos: (motivosQuery.data ?? []).filter((m) => m.ativo !== false),
    motivosColeta: (motivosColetaQuery.data ?? []).filter((m) => m.ativo !== false),
    recarregarAlertas: () => alertasQuery.refetch(),
  };
}
