import { AxiosError, AxiosHeaders } from 'axios';
import { registrarNaoVenda } from './api/naoVendas';
import { excluirNaoVendaLocal, listarNaoVendasLocais, marcarNaoVendaLocalComErro, type NaoVendaLocal } from './db/filaNaoVendas';
import { enviarNaoVendasPendentes } from './filaNaoVendas';
import type { NaoVenda } from '../types/api';

jest.mock('./api/naoVendas', () => ({ registrarNaoVenda: jest.fn() }));
jest.mock('./db/filaNaoVendas', () => ({
  listarNaoVendasLocais: jest.fn(),
  excluirNaoVendaLocal: jest.fn(),
  marcarNaoVendaLocalComErro: jest.fn(),
}));
// Mesma regra do app (sem rede ou 5xx = tentar de novo) sem carregar o SQLite.
jest.mock('./db/database', () => ({
  ehErroTransitorio: (err: { response?: { status: number } }) => !err.response || err.response.status >= 500,
}));

const mockRegistrar = registrarNaoVenda as jest.MockedFunction<typeof registrarNaoVenda>;
const mockListar = listarNaoVendasLocais as jest.MockedFunction<typeof listarNaoVendasLocais>;

function local(id: string, status: NaoVendaLocal['status'] = 'PENDENTE'): NaoVendaLocal {
  return {
    id,
    usuarioId: 'u',
    payload: { ponto_venda_uuid: 'pdv-1', motivo_nao_compra_uuid: 'm1', uuid_aparelho: id, registrado_em: '2026-11-26T14:00:00.000Z' },
    cliente: { id: 'pdv-1', fantasia: 'Bazar' },
    motivo: { id: 'm1', descricao: 'Comprou do concorrente' },
    status,
    erro: null,
  };
}

function erroHttp(status: number, message: string): AxiosError {
  return new AxiosError(message, 'ERR', undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { message },
  });
}

beforeEach(() => jest.clearAllMocks());

describe('enviarNaoVendasPendentes (docs/120)', () => {
  it('manda com o uuid do aparelho e tira da fila; ignora as que já deram erro', async () => {
    mockListar.mockResolvedValue([local('a'), local('b', 'ERRO')]);
    mockRegistrar.mockResolvedValue({ id: 'srv' } as NaoVenda);

    expect(await enviarNaoVendasPendentes('u')).toEqual({ enviadas: 1, comErro: 0 });
    expect(mockRegistrar).toHaveBeenCalledTimes(1);
    expect(mockRegistrar).toHaveBeenCalledWith(expect.objectContaining({ uuid_aparelho: 'a' }));
    expect(excluirNaoVendaLocal).toHaveBeenCalledWith('a');
  });

  it('rede caída ou sessão expirada: fica na fila; recusa de regra vira erro com o motivo', async () => {
    mockListar.mockResolvedValue([local('a'), local('b'), local('c')]);
    mockRegistrar
      .mockRejectedValueOnce(new AxiosError('Network Error'))
      .mockRejectedValueOnce(erroHttp(401, 'Unauthenticated.'))
      .mockRejectedValueOnce(erroHttp(422, 'O motivo está inativo.'));

    expect(await enviarNaoVendasPendentes('u')).toEqual({ enviadas: 0, comErro: 1 });
    expect(excluirNaoVendaLocal).not.toHaveBeenCalled();
    expect(marcarNaoVendaLocalComErro).toHaveBeenCalledTimes(1);
    expect(marcarNaoVendaLocalComErro).toHaveBeenCalledWith('c', 'O motivo está inativo.');
  });
});
