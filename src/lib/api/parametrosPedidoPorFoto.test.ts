// PEDIDO_VENDA_POR_FOTO (docs/134): ausente ou inativo = desligado, como antes do recurso.

const mockGet = jest.fn();
jest.mock('./client', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }));
jest.mock('../db/parametrosCache', () => ({ salvarParametrosCache: jest.fn(), lerParametrosCache: jest.fn() }));
jest.mock('../redeComPrazo', () => ({ redeComPrazo: ({ rede }: { rede: () => Promise<unknown> }) => rede() }));

import { buscarPedidoPorFoto } from './parametros';

function com(parametros: { chave: string; valor: string; ativo: boolean }[]) {
  mockGet.mockResolvedValue({ data: { parametros, jornada_semana: null } });
}

it('desligado quando a empresa não tem o parâmetro (padrão = comportamento atual)', async () => {
  com([]);
  expect(await buscarPedidoPorFoto()).toBe(false);
});

it('desligado com o parâmetro inativo ou "false"', async () => {
  com([{ chave: 'PEDIDO_VENDA_POR_FOTO', valor: 'true', ativo: false }]);
  expect(await buscarPedidoPorFoto()).toBe(false);
  com([{ chave: 'PEDIDO_VENDA_POR_FOTO', valor: 'false', ativo: true }]);
  expect(await buscarPedidoPorFoto()).toBe(false);
});

it('ligado com "true" ativo', async () => {
  com([{ chave: 'PEDIDO_VENDA_POR_FOTO', valor: 'true', ativo: true }]);
  expect(await buscarPedidoPorFoto()).toBe(true);
});
