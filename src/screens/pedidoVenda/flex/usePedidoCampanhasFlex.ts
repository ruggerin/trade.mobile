import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { buscarCampanhasVenda } from '../../../lib/api/campanhasVenda';
import { buscarCampanhasVendaLigadas, buscarPoliticaSaldoFlex } from '../../../lib/api/parametros';
import { buscarMeuSaldoFlex } from '../../../lib/api/saldoFlex';
import { campanhasVigentes, hojeLocal } from '../../../lib/campanhasVenda';
import { resolverPreco } from '../../../lib/condicoesVenda';
import { buscarProdutosVendaPorIds } from '../../../lib/db/produtosVendaCache';
import type { PedidoLocal } from '../../../lib/db/filaPedidosVenda';
import {
  campanhasDoServidor,
  infoCampanhaDoProduto,
  resumirPedido,
  simularItem,
  type ContextoResumo,
  type InfoCampanhaCard,
  type ResumoPedido,
  type SimulacaoItem,
} from '../../../lib/pedidoCampanhaFlex';
import { filaParaFlex, POLITICA_DESLIGADA, saldoParaOPedido } from '../../../lib/saldoFlex';
import type { PedidoVenda } from '../../../types/api';
import { paraResumo, unidadesDaLinha, type CondicoesDoItem, type LinhaItem } from '../linhas';

/** "fd" / "cx" / "un" — a unidade da embalagem da linha, para "com mais 2 fd". */
export function unidadeDaLinha(l: Pick<LinhaItem, 'embalagens' | 'embalagem' | 'fator'>): { fator: number; unidade: string } {
  const e = l.embalagens.find((x) => x.codigo_barras === l.embalagem);
  const fator = l.fator > 0 ? l.fator : 1;
  return { fator, unidade: fator > 1 ? (e?.unidade ?? 'emb.').toLowerCase() : 'un.' };
}

/**
 * Campanhas e saldo flex do pedido em edição (docs/160). Tudo sai do cache do aparelho (parâmetros,
 * campanhas, saldo e fila) e é calculado aqui; o servidor confere ao receber. Com os dois parâmetros
 * desligados devolve `resumo = null` e a tela fica como antes.
 */
export function usePedidoCampanhasFlex(opcoes: {
  linhas: LinhaItem[];
  pontoVendaId: string | null;
  pedido: PedidoVenda | null;
  alterado: boolean;
  condicoes: CondicoesDoItem;
  bonificacao: boolean;
  orcamento: boolean;
  fila: PedidoLocal[];
  uuidAparelho: string | null;
}) {
  const { linhas, pontoVendaId, pedido, alterado, condicoes, bonificacao, orcamento, fila, uuidAparelho } = opcoes;
  const politicaQuery = useQuery({ queryKey: ['politica-saldo-flex'], queryFn: buscarPoliticaSaldoFlex });
  const ligadasQuery = useQuery({ queryKey: ['campanhas-venda-ligadas'], queryFn: buscarCampanhasVendaLigadas });
  const politica = politicaQuery.data ?? POLITICA_DESLIGADA;
  const campanhasLigadas = ligadasQuery.data ?? false;
  const campanhasQuery = useQuery({ queryKey: ['campanhas-venda'], queryFn: buscarCampanhasVenda, enabled: campanhasLigadas, retry: false });
  const saldoQuery = useQuery({ queryKey: ['saldo-flex'], queryFn: buscarMeuSaldoFlex, enabled: politica.habilitado, retry: false });

  const vigentes = useMemo(
    () => (campanhasLigadas && campanhasQuery.data?.habilitado !== false ? campanhasVigentes(campanhasQuery.data?.campanhas ?? [], pontoVendaId, hojeLocal()) : []),
    [campanhasLigadas, campanhasQuery.data, pontoVendaId],
  );
  const idsBrinde = useMemo(() => [...new Set(vigentes.map((c) => c.brinde_produto?.id).filter((x): x is string => !!x))].sort(), [vigentes]);
  const brindesQuery = useQuery({ queryKey: ['produtos-brinde', idsBrinde.join(',')], queryFn: () => buscarProdutosVendaPorIds(idsBrinde), enabled: idsBrinde.length > 0 });
  const precoBrinde = useCallback(
    (id: string) => {
      const p = brindesQuery.data?.find((x) => x.id === id);
      return p ? resolverPreco(p, condicoes.regiaoId, condicoes.coluna).precoTabela : null;
    },
    [brindesQuery.data, condicoes.regiaoId, condicoes.coluna],
  );

  const ligado = politica.habilitado || campanhasLigadas;
  const participaFlex = politica.habilitado && !bonificacao && !orcamento;
  // Sem o saldo no aparelho (carregando, erro ou sem internet e nunca guardado) não conta com R$ 0:
  // `saldoBase = null` deixa o flex "a conferir no envio" (não trava o item nem o envio).
  const saldoServidor = typeof saldoQuery.data?.saldo === 'number' ? saldoQuery.data.saldo : null;
  const saldoBase = useMemo(
    () => saldoParaOPedido(saldoServidor, filaParaFlex(fila), uuidAparelho, pedido?.flex_valor ?? null),
    [saldoServidor, fila, uuidAparelho, pedido?.flex_valor],
  );

  const ctx: ContextoResumo = useMemo(
    () => ({
      campanhasLigadas,
      campanhas: vigentes,
      precoBrinde,
      politica,
      participaFlex,
      saldoBase,
      // Pedido salvo sem mudança na tela: mostra o que o servidor aplicou (a campanha pode ter mudado
      // desde o cache, e o brinde com ERP ligado não é aplicado por ele, docs/157 §5).
      doServidor: pedido && !alterado && pedido.itens ? campanhasDoServidor(pedido.itens) : null,
    }),
    [campanhasLigadas, vigentes, precoBrinde, politica, participaFlex, saldoBase, pedido, alterado],
  );

  const resumo: ResumoPedido | null = useMemo(() => {
    if (!ligado) return null;
    return resumirPedido(linhas.map(paraResumo), ctx, (id) => {
      const l = linhas.find((x) => x.produtoId === id);
      return l ? unidadeDaLinha(l) : { fator: 1, unidade: 'un.' };
    });
  }, [ligado, linhas, ctx]);

  const simular = useCallback(
    (l: LinhaItem): SimulacaoItem | null => {
      if (!ligado) return null;
      const { fator, unidade } = unidadeDaLinha(l);
      return simularItem(paraResumo(l), linhas.map(paraResumo), ctx, fator, unidade);
    },
    [ligado, linhas, ctx],
  );

  const infoCard = useCallback(
    (produtoId: string, fator: number, unidade: string): InfoCampanhaCard | null =>
      campanhasLigadas && vigentes.length ? infoCampanhaDoProduto(produtoId, vigentes, linhas.map(paraResumo), resumo, fator, unidade) : null,
    [campanhasLigadas, vigentes, linhas, resumo],
  );

  return {
    politica,
    campanhasLigadas,
    flexLigado: politica.habilitado,
    participaFlex,
    saldoBase,
    resumo,
    simular,
    infoCard,
    // Soma em unidade, para "Completar 10 fardos" (a tela soma o que falta).
    unidadesDe: (produtoId: string) => {
      const l = linhas.find((x) => x.produtoId === produtoId);
      return l ? unidadesDaLinha(l) : 0;
    },
  };
}
