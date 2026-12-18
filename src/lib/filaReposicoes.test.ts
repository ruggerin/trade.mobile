import { AxiosError, AxiosHeaders } from 'axios';
import { concluirReposicao } from './api/reposicoes';
import { apagarImagemPersistente } from './db/filaRegistros';
import { excluirReposicaoLocal, listarReposicoesLocais, marcarReposicaoLocalComErro, type ReposicaoLocal } from './db/filaReposicoes';
import { lerVisitaLocal } from './db/filaVisitas';
import { enviarReposicoesPendentes } from './filaReposicoes';

jest.mock('./api/reposicoes', () => ({ concluirReposicao: jest.fn() }));
jest.mock('./db/filaReposicoes', () => ({
  listarReposicoesLocais: jest.fn(),
  excluirReposicaoLocal: jest.fn(),
  marcarReposicaoLocalComErro: jest.fn(),
}));
jest.mock('./db/filaVisitas', () => ({ lerVisitaLocal: jest.fn() }));
jest.mock('./db/filaRegistros', () => ({ apagarImagemPersistente: jest.fn() }));
jest.mock('./pedidoVenda', () => ({
  mensagemErroPedido: (err: { response?: { data?: { message?: string } } }, padrao: string) => err.response?.data?.message ?? padrao,
}));
// Mesma regra do app (sem rede ou 5xx = tentar de novo) sem carregar o SQLite.
jest.mock('./db/database', () => ({
  ehErroTransitorio: (err: { response?: { status: number } }) => !err.response || err.response.status >= 500,
}));

const mockConcluir = concluirReposicao as jest.MockedFunction<typeof concluirReposicao>;
const mockListar = listarReposicoesLocais as jest.MockedFunction<typeof listarReposicoesLocais>;
const mockVisita = lerVisitaLocal as jest.MockedFunction<typeof lerVisitaLocal>;

function local(id: string, over: Partial<ReposicaoLocal> = {}): ReposicaoLocal {
  return {
    id,
    usuarioId: 'u',
    reposicaoId: `rep-${id}`,
    payload: { uuid_aparelho: id, visita_id: null, concluida_em: '2026-12-15T13:02:00.000Z', itens: [{ id: 'i1', situacao: 'REPOSTO', motivo: null }] },
    fotoUri: `file:///fotos/${id}.jpg`,
    visitaLocalId: 'v1',
    status: 'PENDENTE',
    erro: null,
    ...over,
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

describe('enviarReposicoesPendentes (docs/173 §2)', () => {
  it('espera a visita subir; depois manda com a visita do servidor, tira da fila e apaga a foto', async () => {
    mockListar.mockResolvedValue([local('a')]);
    mockVisita.mockResolvedValueOnce({ servidorId: null, status: 'PENDENTE' } as never);
    expect(await enviarReposicoesPendentes('u')).toEqual({ enviadas: 0, comErro: 0 });
    expect(mockConcluir).not.toHaveBeenCalled();

    mockVisita.mockResolvedValueOnce({ servidorId: 'vis-srv', status: 'ENVIADA' } as never);
    mockConcluir.mockResolvedValue({ reposicao: {} as never, concluida_agora: true });
    expect(await enviarReposicoesPendentes('u')).toEqual({ enviadas: 1, comErro: 0 });
    expect(mockConcluir).toHaveBeenCalledWith('rep-a', expect.objectContaining({ uuid_aparelho: 'a', visita_id: 'vis-srv' }), 'file:///fotos/a.jpg');
    expect(excluirReposicaoLocal).toHaveBeenCalledWith('a');
    expect(apagarImagemPersistente).toHaveBeenCalledWith('file:///fotos/a.jpg', 'enviada_ao_servidor');
  });

  it('rede caída fica; 404 sai da fila; recusa de regra vira erro com o motivo; ERRO não reenvia', async () => {
    mockListar.mockResolvedValue([
      local('a', { visitaLocalId: null }),
      local('b', { visitaLocalId: null }),
      local('c', { visitaLocalId: null }),
      local('d', { status: 'ERRO' }),
    ]);
    mockConcluir
      .mockRejectedValueOnce(new AxiosError('Network Error'))
      .mockRejectedValueOnce(erroHttp(404, 'No query results for model [App\\Models\\Reposicao] rep-b'))
      .mockRejectedValueOnce(erroHttp(422, 'Falta a foto da gôndola depois de repor.'));

    expect(await enviarReposicoesPendentes('u')).toEqual({ enviadas: 0, comErro: 1 });
    expect(mockConcluir).toHaveBeenCalledTimes(3);
    expect(excluirReposicaoLocal).toHaveBeenCalledTimes(1);
    expect(excluirReposicaoLocal).toHaveBeenCalledWith('b');
    expect(marcarReposicaoLocalComErro).toHaveBeenCalledWith('c', 'Falta a foto da gôndola depois de repor.');
  });

  it('404 de rota que a API ainda não tem (ou HTML de proxy) não apaga a reposição nem a foto: fica pendente', async () => {
    mockListar.mockResolvedValue([local('a', { visitaLocalId: null }), local('b', { visitaLocalId: null })]);
    const semJson = erroHttp(404, '');
    (semJson.response as { data: unknown }).data = '<html>404 Not Found</html>';
    mockConcluir
      .mockRejectedValueOnce(erroHttp(404, 'The route api/reposicoes/rep-a/concluir could not be found.'))
      .mockRejectedValueOnce(semJson);

    expect(await enviarReposicoesPendentes('u')).toEqual({ enviadas: 0, comErro: 0 });
    expect(excluirReposicaoLocal).not.toHaveBeenCalled();
    expect(apagarImagemPersistente).not.toHaveBeenCalled();
    expect(marcarReposicaoLocalComErro).not.toHaveBeenCalled();
  });

  it('uuid inválido no servidor ("Recurso não encontrado.") conta como reposição que sumiu', async () => {
    mockListar.mockResolvedValue([local('a', { visitaLocalId: null })]);
    mockConcluir.mockRejectedValueOnce(erroHttp(404, 'Recurso não encontrado.'));
    await enviarReposicoesPendentes('u');
    expect(excluirReposicaoLocal).toHaveBeenCalledWith('a');
  });
});
