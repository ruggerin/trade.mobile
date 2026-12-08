import { useQuery } from '@tanstack/react-query';
import { buscarComissaoLigada, buscarComissaoPrevista } from '../../../lib/api/comissaoPrevista';
import { linhaFechar, mesesDaTela, percentualDoItem, precoParaComissao, previstaDoPedido } from '../../../lib/comissaoPrevista';
import { buscarProdutosVendaPorIds } from '../../../lib/db/produtosVendaCache';
import { numeroDigitado } from '../../../lib/pedidoVenda';
import { unidadesDaLinha, type LinhaItem } from '../linhas';

// Linha "Comissão prevista" do Fechar do vendedor (docs/163, protótipo V3 "PedidoFechar"). Conta no
// aparelho, para funcionar sem internet: % do produto do catálogo baixado (o item adicionado agora
// já traz o produto; o de um pedido aberto de novo é buscado no catálogo do aparelho), senão o % do
// vendedor da última resposta da comissão guardada. null = parâmetro desligado (a linha some).
// O preço é o que o pedido cobra (com a campanha, `precoAplicado`), o mesmo do total do Fechar e o que
// o servidor grava. Bonificação e orçamento não têm comissão (`fora`): a linha some, como no detalhe.
export function useComissaoDoPedido(
  linhas: LinhaItem[],
  opcoes: { precoAplicado?: (produtoId: string) => number | null | undefined; fora?: boolean } = {},
): { valor: string; sub: string } | null {
  const ligada = useQuery({ queryKey: ['comissao-ligada'], queryFn: buscarComissaoLigada, retry: false });
  const mes = mesesDaTela(new Date())[0].mes;
  const doMes = useQuery({ queryKey: ['comissao-prevista', mes], queryFn: () => buscarComissaoPrevista(mes), enabled: ligada.data === true, retry: false });
  const semProduto = linhas.filter((l) => !l.produto).map((l) => l.produtoId).sort();
  const doCatalogo = useQuery({
    queryKey: ['comissao-produtos', semProduto],
    queryFn: () => buscarProdutosVendaPorIds(semProduto),
    enabled: ligada.data === true && semProduto.length > 0,
    retry: false,
  });

  if (ligada.data !== true || opcoes.fora) return null;
  const vendedor = doMes.data && doMes.data.habilitado ? doMes.data.percentual_vendedor : null;
  const catalogo = new Map((doCatalogo.data ?? []).map((p) => [p.id, p.percentual_comissao ?? null]));
  const previsao = previstaDoPedido(
    linhas.map((l) => ({
      unidades: unidadesDaLinha(l),
      preco: precoParaComissao(numeroDigitado(l.preco), opcoes.precoAplicado?.(l.produtoId)),
      percentual: percentualDoItem(l.produto ? (l.produto.percentual_comissao ?? null) : (catalogo.get(l.produtoId) ?? null), vendedor),
    })),
  );
  return linhaFechar(previsao);
}
