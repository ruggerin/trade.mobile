const mockFila: { id: string; pontoVendaId: string; status: 'PENDENTE' | 'ERRO'; payload: { uuid_aparelho: string } }[] = [];

jest.mock('./api/correcoesLocalizacao', () => ({ pedirCorrecaoLocalizacao: jest.fn() }));
jest.mock('./db/filaCorrecoesLocalizacao', () => ({
  listarCorrecoesLocais: jest.fn(async () => mockFila),
  excluirCorrecaoLocal: jest.fn(async (id: string) => {
    const i = mockFila.findIndex((c) => c.id === id);
    if (i >= 0) mockFila.splice(i, 1);
  }),
  marcarCorrecaoLocalComErro: jest.fn(async (id: string) => {
    const c = mockFila.find((x) => x.id === id);
    if (c) c.status = 'ERRO';
  }),
}));
jest.mock('./db/database', () => ({
  ehErroTransitorio: (err: { response?: { status: number } }) => !err.response || err.response.status >= 500,
}));
jest.mock('./pedidoVenda', () => ({ mensagemErroPedido: (_e: unknown, padrao: string) => padrao }));

import { pedirCorrecaoLocalizacao } from './api/correcoesLocalizacao';
import { enviarCorrecoesPendentes } from './filaCorrecoesLocalizacao';

// docs/151 — correção feita sem internet vai ao gestor na passada da fila de envio.

const pedir = pedirCorrecaoLocalizacao as jest.Mock;
const erroHttp = (status: number) => Object.assign(new Error('http'), { isAxiosError: true, response: { status, data: {} } });

beforeEach(() => {
  mockFila.length = 0;
  pedir.mockReset();
});

it('envia com o mesmo uuid e tira da fila', async () => {
  mockFila.push({ id: 'u1', pontoVendaId: 'pdv-1', status: 'PENDENTE', payload: { uuid_aparelho: 'u1' } });
  pedir.mockResolvedValue({ id: 'c1' });
  expect(await enviarCorrecoesPendentes('usr')).toEqual({ enviadas: 1, comErro: 0 });
  expect(pedir).toHaveBeenCalledWith('pdv-1', { uuid_aparelho: 'u1' });
  expect(mockFila).toHaveLength(0);
});

it('sem rede ou 5xx: fica para a próxima passada', async () => {
  mockFila.push({ id: 'u1', pontoVendaId: 'pdv-1', status: 'PENDENTE', payload: { uuid_aparelho: 'u1' } });
  pedir.mockRejectedValueOnce(Object.assign(new Error('rede'), { isAxiosError: true }));
  expect(await enviarCorrecoesPendentes('usr')).toEqual({ enviadas: 0, comErro: 0 });
  pedir.mockRejectedValueOnce(erroHttp(503));
  expect(await enviarCorrecoesPendentes('usr')).toEqual({ enviadas: 0, comErro: 0 });
  expect(mockFila[0].status).toBe('PENDENTE');
});

it('recusa (409 já pendente, 422 precisão): ERRO, não tenta de novo', async () => {
  mockFila.push({ id: 'u1', pontoVendaId: 'pdv-1', status: 'PENDENTE', payload: { uuid_aparelho: 'u1' } });
  pedir.mockRejectedValue(erroHttp(409));
  expect(await enviarCorrecoesPendentes('usr')).toEqual({ enviadas: 0, comErro: 1 });
  expect(mockFila[0].status).toBe('ERRO');
  expect(await enviarCorrecoesPendentes('usr')).toEqual({ enviadas: 0, comErro: 0 });
  expect(pedir).toHaveBeenCalledTimes(1);
});
