// docs/134 — produtos da leitura: catálogo do aparelho, depois a rede (códigos numa chamada só e o
// nome para o resto). Achado da revisão: o limite de 20 buscas deixava itens de fora.

const mockGet = jest.fn();
const mockCache = jest.fn();
const mockBusca = jest.fn();
jest.mock('./client', () => ({ apiClient: { get: (...a: unknown[]) => mockGet(...a) } }));
jest.mock('../db/produtosVendaCache', () => ({ buscarProdutosVendaPorIds: (...a: unknown[]) => mockCache(...a) }));
jest.mock('./produtosAuditoria', () => ({ listarProdutosCatalogo: (...a: unknown[]) => mockBusca(...a) }));
jest.mock('../timeoutEnvio', () => ({ tamanhoDoArquivo: jest.fn(), timeoutDeEnvio: jest.fn() }));

import type { ProdutoCatalogo } from '../../types/api';
import { produtosDaLeitura } from './leiturasPedido';

const produto = (n: number) => ({ id: `p${n}`, descricao: `Produto ${n}`, codigo_externo: `C${n}`, preco_tabela: 1 }) as ProdutoCatalogo;

beforeEach(() => {
  mockGet.mockReset();
  mockCache.mockReset().mockResolvedValue([]);
  mockBusca.mockReset();
});

it('25 produtos fora do aparelho: todos vêm numa busca por códigos (sem o corte de 20)', async () => {
  const todos = Array.from({ length: 25 }, (_, k) => produto(k));
  mockGet.mockResolvedValue({ data: { produtos: todos } });
  const mapa = await produtosDaLeitura(todos.map((p) => ({ uuid: p.id, codigo: p.codigo_externo ?? null, descricao: p.descricao })));
  expect(mapa.size).toBe(25);
  expect(mockGet).toHaveBeenCalledTimes(1);
  expect(mockGet.mock.calls[0][1].params).toMatchObject({ para_pedido: 1, codigos: todos.map((p) => p.codigo_externo).join(',') });
  expect(mockBusca).not.toHaveBeenCalled();
});

it('falha na busca por códigos não lança: tenta pelo nome o que tem nome', async () => {
  mockGet.mockRejectedValue(new Error('rede'));
  mockBusca.mockResolvedValue({ produtos: [produto(1)] });
  const mapa = await produtosDaLeitura([{ uuid: 'p1', codigo: 'C1', descricao: 'Produto 1' }]);
  expect(mapa.has('p1')).toBe(true);
});

it('o que o aparelho já conhece não vai à rede', async () => {
  const mapa = await produtosDaLeitura([{ uuid: 'p1', codigo: 'C1', descricao: 'Produto 1' }], new Map([['p1', produto(1)]]));
  expect(mapa.get('p1')).toEqual(produto(1));
  expect(mockCache).not.toHaveBeenCalled();
  expect(mockGet).not.toHaveBeenCalled();
});
