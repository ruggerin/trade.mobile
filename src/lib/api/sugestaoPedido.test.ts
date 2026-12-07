// PEDIDO_VENDA_SUGESTAO (docs/139): ausente ou inativo = desligado, como antes do recurso.

const mockGet = jest.fn();
jest.mock('./client', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }));
jest.mock('../db/parametrosCache', () => ({ salvarParametrosCache: jest.fn(), lerParametrosCache: jest.fn() }));
jest.mock('../redeComPrazo', () => ({ redeComPrazo: ({ rede }: { rede: () => Promise<unknown> }) => rede() }));

import { buscarSugestaoPedido, buscarSugestaoPedidoLigada } from './sugestaoPedido';

function com(parametros: { chave: string; valor: string; ativo: boolean }[]) {
  mockGet.mockResolvedValue({ data: { parametros, jornada_semana: null } });
}

beforeEach(() => mockGet.mockReset());

it('desligada sem o parâmetro, inativo ou "false"', async () => {
  com([]);
  expect(await buscarSugestaoPedidoLigada()).toBe(false);
  com([{ chave: 'PEDIDO_VENDA_SUGESTAO', valor: 'true', ativo: false }]);
  expect(await buscarSugestaoPedidoLigada()).toBe(false);
  com([{ chave: 'PEDIDO_VENDA_SUGESTAO', valor: 'false', ativo: true }]);
  expect(await buscarSugestaoPedidoLigada()).toBe(false);
});

it('ligada com "true" ativo', async () => {
  com([{ chave: 'PEDIDO_VENDA_SUGESTAO', valor: 'true', ativo: true }]);
  expect(await buscarSugestaoPedidoLigada()).toBe(true);
});

it('busca a sugestão do cliente na rota do servidor', async () => {
  mockGet.mockResolvedValue({ data: { sugestao: { itens: [], ficaram_fora: [] } } });
  expect(await buscarSugestaoPedido('pdv-1')).toEqual({ itens: [], ficaram_fora: [] });
  expect(mockGet).toHaveBeenCalledWith('/pontos-venda/pdv-1/sugestao-pedido', expect.anything());
});
