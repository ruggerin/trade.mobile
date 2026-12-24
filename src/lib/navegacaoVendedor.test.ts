import { avisoPedidoInicial, paramsPedidoDaVisita, pedidoInicialDe, type PedidoInicialRota } from './navegacaoVendedor';

// docs/171 §5 (revisão): o rascunho do assistente atravessa a visita obrigatória e entra no pedido
// novo aberto dentro dela; o pedido da visita que já existe não recebe os itens.

const produto = (id: string) => ({ id, descricao: id, codigo_barras: null, codigo_externo: id, preco_tabela: 10, desconto_maximo_pct: null });
const INICIAL: PedidoInicialRota = { repetirItens: [{ produto: produto('arroz'), quantidade: 22 }, { produto: produto('feijao'), quantidade: 24 }], doAssistente: true };
const BASE = { pontoVenda: { id: 'pv-1', fantasia: 'Mercado Silva' }, visitaServidorId: null, visitaLocalId: 'v-1' };

it('lista vazia não vira pedido inicial', () => {
  expect(pedidoInicialDe(undefined)).toBeUndefined();
  expect(pedidoInicialDe({ repetirItens: [] })).toBeUndefined();
  expect(pedidoInicialDe({ repetirItens: INICIAL.repetirItens, doAssistente: false })).toEqual({ repetirItens: INICIAL.repetirItens });
});

it('pedido novo da visita nasce com os itens e o aviso do assistente', () => {
  expect(paramsPedidoDaVisita({ ...BASE, pedidoUuid: null, estado: 'NENHUM', pedidoInicial: INICIAL })).toEqual({
    ...BASE,
    repetirItens: INICIAL.repetirItens,
    doAssistente: true,
  });
});

it('pedido da visita já começado abre ele mesmo, sem os itens', () => {
  const p = paramsPedidoDaVisita({ ...BASE, pedidoUuid: 'ped-1', estado: 'RASCUNHO', pedidoInicial: INICIAL, abrirAba: 'trade' });
  expect(p).toEqual({ ...BASE, pedidoId: 'ped-1', abrirAba: 'trade' });
  expect(paramsPedidoDaVisita({ ...BASE, pedidoUuid: null, estado: 'NENHUM' })).toEqual(BASE);
});

it('"Montar pedido sugerido" do resumo abre o pedido da visita já na sugestão', () => {
  expect(paramsPedidoDaVisita({ ...BASE, pedidoUuid: null, estado: 'NENHUM', abrirSugestao: true })).toEqual({ ...BASE, abrirSugestao: true });
  expect(paramsPedidoDaVisita({ ...BASE, pedidoUuid: 'ped-1', estado: 'RASCUNHO', abrirSugestao: true })).toEqual({ ...BASE, pedidoId: 'ped-1', abrirSugestao: true });
  expect(paramsPedidoDaVisita({ ...BASE, pedidoUuid: null, estado: 'NENHUM', abrirSugestao: false })).toEqual(BASE);
});

it('cartão do pedido na visita avisa que os itens entram', () => {
  expect(avisoPedidoInicial(INICIAL, 'NENHUM')).toBe('Os 2 itens sugeridos pelo assistente entram no pedido.');
  expect(avisoPedidoInicial({ repetirItens: INICIAL.repetirItens.slice(0, 1) }, 'NENHUM')).toBe('O item do último pedido entra no pedido.');
  expect(avisoPedidoInicial(INICIAL, 'RASCUNHO')).toBeNull();
  expect(avisoPedidoInicial(undefined, 'NENHUM')).toBeNull();
});
