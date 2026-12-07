// docs/139 — lógica da tela "Sugestão de pedido": itens da sugestão e da última compra, total ao
// vivo, marcar/desmarcar, quantidade e o que volta para o pedido.

import type { UltimaCompra } from './api/pedidosVenda';
import type { SugestaoPedido } from './api/sugestaoPedido';
import {
  itensDaSugestao,
  itensDaUltimaCompra,
  marcarTodos,
  paraIncluir,
  resumo,
  SELO_MOTIVO,
  somarUm,
  todosMarcados,
  ultimaCompraEscolhida,
  unidadesDoItem,
} from './sugestaoPedido';

const sugestao: SugestaoPedido = {
  ponto_venda_id: 'pdv',
  gerada_em: '2026-12-07T12:00:00Z',
  base: { compras_consideradas: 3, janela_dias: 365, visita_trade: null, limite: 30 },
  ficaram_fora: [],
  itens: [
    {
      produto: { id: 'arroz', descricao: 'Arroz 5 kg', codigo_externo: '10', codigo_barras: null, preco_tabela: 24.9, desconto_maximo_pct: null },
      quantidade: 24,
      embalagem: { codigo_barras: '789FD', unidade: 'FD', fator: 6 },
      quantidade_embalagem: 4,
      preco: 24.9,
      subtotal: 597.6,
      motivo: { tipo: 'RECOMPRA', texto: 'Compra a cada 14 dias e a última foi há 16 dias. Costuma levar 4 FD.' },
      motivos: [],
      forca: 86,
      historico: null,
    },
    {
      produto: { id: 'molho', descricao: 'Molho', codigo_externo: null, codigo_barras: '789', preco_tabela: 2.5, desconto_maximo_pct: 5 },
      quantidade: 3,
      embalagem: null,
      quantidade_embalagem: 3,
      preco: 2.5,
      subtotal: 7.5,
      motivo: { tipo: 'QUEM_COMPRA_TAMBEM_LEVA', texto: 'Ele compra Macarrão.' },
      motivos: [],
      forca: 47,
      historico: null,
    },
  ],
};

const ultima: UltimaCompra = {
  origem: 'ERP',
  data: '2026-12-04',
  numero_pedido: '4835',
  itens_fora: 1,
  itens: [
    { produto: { id: 'a', descricao: 'Arroz', codigo_barras: null, codigo_externo: '1', preco_tabela: 10, desconto_maximo_pct: null }, quantidade: 4 },
    { produto: { id: 'b', descricao: 'Sem código', codigo_barras: null, codigo_externo: null, preco_tabela: 5, desconto_maximo_pct: null }, quantidade: 2 },
  ],
};

it('a sugestão vira itens marcados, na embalagem sugerida, com o selo do motivo', () => {
  const itens = itensDaSugestao(sugestao);
  expect(itens[0]).toMatchObject({ produtoId: 'arroz', quantidade: '4', unidade: 'FD', fator: 6, codigoBarrasEmbalagem: '789FD', selo: 'RECOMPRA', marcado: true });
  expect(itens[1]).toMatchObject({ quantidade: '3', unidade: 'un', fator: 1, codigo: '789' });
  expect(SELO_MOTIVO[itens[1].selo].rotulo).toBe('Quem compra também leva');
  expect(unidadesDoItem(itens[0])).toBe(24);
});

it('total ao vivo soma só os marcados com quantidade', () => {
  let itens = itensDaSugestao(sugestao);
  expect(resumo(itens)).toEqual({ n: 2, total: 605.1, marcados: 2 });
  itens = [{ ...itens[0], marcado: false }, itens[1]];
  expect(resumo(itens)).toEqual({ n: 1, total: 7.5, marcados: 1 });
  itens = [itens[0], { ...itens[1], quantidade: '' }];
  expect(resumo(itens).n).toBe(0);
});

it('+ e − andam uma embalagem e nunca ficam abaixo de 1; quantidade com vírgula vale', () => {
  const [arroz] = itensDaSugestao(sugestao);
  expect(somarUm(arroz, 1).quantidade).toBe('5');
  expect(somarUm({ ...arroz, quantidade: '1' }, -1).quantidade).toBe('1');
  expect(unidadesDoItem({ quantidade: '2,5', fator: 6 })).toBe(15);
});

it('marcar e desmarcar todos', () => {
  const itens = itensDaSugestao(sugestao);
  expect(todosMarcados(itens)).toBe(true);
  const nenhum = marcarTodos(itens, false);
  expect(todosMarcados(nenhum)).toBe(false);
  expect(resumo(nenhum).n).toBe(0);
});

it('volta para o pedido em unidade, com a embalagem, só os marcados', () => {
  const itens = itensDaSugestao(sugestao);
  const escolhidos = paraIncluir([{ ...itens[0], quantidade: '5' }, { ...itens[1], marcado: false }]);
  expect(escolhidos).toEqual([{ produto_uuid: 'arroz', descricao: 'Arroz 5 kg', codigo: '10', quantidade: 30, codigo_barras_embalagem: '789FD' }]);
});

it('a última compra respeita a trava do código do ERP e volta com a quantidade editada', () => {
  const todos = itensDaUltimaCompra(ultima, false);
  expect(todos).toHaveLength(2);
  expect(todos[0]).toMatchObject({ selo: 'ULTIMA_COMPRA', motivo: 'Pedido 4835 de 04/12: 4 un.', quantidade: '4' });
  const comErp = itensDaUltimaCompra(ultima, true);
  expect(comErp.map((i) => i.produtoId)).toEqual(['a']);

  const escolhida = ultimaCompraEscolhida(ultima, [{ ...comErp[0], quantidade: '6' }]);
  expect(escolhida).toEqual([{ ...ultima.itens[0], quantidade: 6 }]);
});
