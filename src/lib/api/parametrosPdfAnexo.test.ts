// PEDIDO_VENDA_PDF_ANEXO (#585): ausente ou inativo = desligado (só o link, como antes do recurso).

const mockGet = jest.fn();
jest.mock('./client', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }));
jest.mock('../db/parametrosCache', () => ({ salvarParametrosCache: jest.fn(), lerParametrosCache: jest.fn() }));
jest.mock('../redeComPrazo', () => ({ redeComPrazo: ({ rede }: { rede: () => Promise<unknown> }) => rede() }));

import { buscarPedidoPdfAnexo } from './parametros';

function com(parametros: { chave: string; valor: string; ativo: boolean }[]) {
  mockGet.mockResolvedValueOnce({ data: { parametros } });
}

it('desligado quando a empresa não tem o parâmetro (padrão = só o link)', async () => {
  com([]);
  await expect(buscarPedidoPdfAnexo()).resolves.toBe(false);
});

it('desligado com o parâmetro inativo ou "false"', async () => {
  com([{ chave: 'PEDIDO_VENDA_PDF_ANEXO', valor: 'true', ativo: false }]);
  await expect(buscarPedidoPdfAnexo()).resolves.toBe(false);
  com([{ chave: 'PEDIDO_VENDA_PDF_ANEXO', valor: 'false', ativo: true }]);
  await expect(buscarPedidoPdfAnexo()).resolves.toBe(false);
});

it('ligado com "true" ativo', async () => {
  com([{ chave: 'PEDIDO_VENDA_PDF_ANEXO', valor: 'true', ativo: true }]);
  await expect(buscarPedidoPdfAnexo()).resolves.toBe(true);
});
