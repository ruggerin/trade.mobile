import { AxiosError, AxiosHeaders } from 'axios';
import { criarClienteNovo, enviarCartaoCnpjClienteNovo, enviarFachadaClienteNovo, type ClienteNovo } from './api/clientesNovos';
import { excluirClienteNovoLocal, listarClientesNovosLocais, marcarClienteNovoComErro, marcarClienteNovoCriado, type ClienteNovoLocal } from './db/filaClientesNovos';
import { enviarClientesNovosPendentes } from './filaClientesNovos';

// docs/147 — fila do cadastro de cliente novo feito sem internet.

jest.mock('expo-file-system/legacy', () => ({ deleteAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('./api/clientesNovos', () => ({ criarClienteNovo: jest.fn(), enviarFachadaClienteNovo: jest.fn(), enviarCartaoCnpjClienteNovo: jest.fn() }));
jest.mock('./db/filaClientesNovos', () => ({
  listarClientesNovosLocais: jest.fn(),
  excluirClienteNovoLocal: jest.fn(),
  marcarClienteNovoComErro: jest.fn(),
  marcarClienteNovoCriado: jest.fn(),
}));
jest.mock('./db/database', () => ({
  ehErroTransitorio: (err: { response?: { status: number } }) => !err.response || err.response.status >= 500,
}));

const mockCriar = criarClienteNovo as jest.MockedFunction<typeof criarClienteNovo>;
const mockFoto = enviarFachadaClienteNovo as jest.MockedFunction<typeof enviarFachadaClienteNovo>;
const mockListar = listarClientesNovosLocais as jest.MockedFunction<typeof listarClientesNovosLocais>;

function local(extra: Partial<ClienteNovoLocal> = {}): ClienteNovoLocal {
  return { id: 'uuid-1', usuarioId: 'u', payload: { uuid_aparelho: 'uuid-1', cnpj: '11222333000181' }, nome: 'Bom Preço', cnpjFormatado: '11.222.333/0001-81', fotoUri: 'file:///f.jpg', servidorId: null, status: 'PENDENTE', erro: null, criadoEm: '2026-12-07T13:00:00Z', ...extra };
}

function erroHttp(status: number, message: string): AxiosError {
  return new AxiosError(message, 'ERR', undefined, undefined, { status, statusText: '', headers: {}, config: { headers: new AxiosHeaders() }, data: { message } });
}

const criado = (extra: Partial<ClienteNovo> = {}) => ({ id: 'srv-1', fachada_url: null, ...extra }) as ClienteNovo;

beforeEach(() => jest.clearAllMocks());

it('cria e manda a foto: sai da fila', async () => {
  mockListar.mockResolvedValue([local()]);
  mockCriar.mockResolvedValue(criado());
  mockFoto.mockResolvedValue(criado({ fachada_url: 'x' }));
  await expect(enviarClientesNovosPendentes('u')).resolves.toEqual({ enviados: 1, comErro: 0 });
  expect(mockCriar).toHaveBeenCalledWith({ uuid_aparelho: 'uuid-1', cnpj: '11222333000181' });
  expect(marcarClienteNovoCriado).toHaveBeenCalledWith('uuid-1', 'srv-1');
  expect(mockFoto).toHaveBeenCalledWith('srv-1', 'file:///f.jpg');
  expect(excluirClienteNovoLocal).toHaveBeenCalledWith('uuid-1');
});

it('repetido que já tem a foto no servidor não manda de novo', async () => {
  mockListar.mockResolvedValue([local()]);
  mockCriar.mockResolvedValue(criado({ fachada_url: 'x' }));
  await enviarClientesNovosPendentes('u');
  expect(mockFoto).not.toHaveBeenCalled();
  expect(excluirClienteNovoLocal).toHaveBeenCalledWith('uuid-1');
});

it('sem rede fica para a próxima; recusa de regra vira ERRO com o motivo', async () => {
  mockListar.mockResolvedValue([local(), local({ id: 'uuid-2' })]);
  mockCriar.mockRejectedValueOnce(new AxiosError('Network Error')).mockRejectedValueOnce(erroHttp(422, 'Este CNPJ já é cliente: loja Bom Preço.'));
  await expect(enviarClientesNovosPendentes('u')).resolves.toEqual({ enviados: 0, comErro: 1 });
  expect(marcarClienteNovoComErro).toHaveBeenCalledWith('uuid-2', 'Este CNPJ já é cliente: loja Bom Preço.');
  expect(excluirClienteNovoLocal).not.toHaveBeenCalled();
});

it('cadastro já criado: só a foto; foto recusada (cadastro encerrado) sai da fila', async () => {
  mockListar.mockResolvedValue([local({ status: 'FOTO', servidorId: 'srv-1' })]);
  mockFoto.mockRejectedValue(erroHttp(422, 'Este cadastro já foi encerrado.'));
  await enviarClientesNovosPendentes('u');
  expect(mockCriar).not.toHaveBeenCalled();
  expect(excluirClienteNovoLocal).toHaveBeenCalledWith('uuid-1');
});

it('itens em ERRO não são reenviados', async () => {
  mockListar.mockResolvedValue([local({ status: 'ERRO', erro: 'x' })]);
  await enviarClientesNovosPendentes('u');
  expect(mockCriar).not.toHaveBeenCalled();
});

describe('cartão CNPJ na fila (docs/195)', () => {
  const mockCartao = enviarCartaoCnpjClienteNovo as jest.MockedFunction<typeof enviarCartaoCnpjClienteNovo>;
  const leitura = { lida: true, motivo: null, mensagem: null, cnpj: '11222333000181', cnpj_formatado: null, razao_social: 'X', fantasia: null, provedor: null, modelo: null };

  it('cria, manda fachada e cartão com a leitura: sai da fila', async () => {
    mockListar.mockResolvedValue([local({ cartaoUri: 'file:///c.jpg', cartaoLeitura: leitura })]);
    mockCriar.mockResolvedValue(criado());
    mockFoto.mockResolvedValue(criado({ fachada_url: 'x' }));
    mockCartao.mockResolvedValue(criado({ cartao_cnpj_url: 'y' }));
    await expect(enviarClientesNovosPendentes('u')).resolves.toEqual({ enviados: 1, comErro: 0 });
    expect(mockCartao).toHaveBeenCalledWith('srv-1', 'file:///c.jpg', leitura);
    expect(excluirClienteNovoLocal).toHaveBeenCalledWith('uuid-1');
  });

  it('cadastro guardado antes (sem cartão) não chama o envio do cartão', async () => {
    mockListar.mockResolvedValue([local()]);
    mockCriar.mockResolvedValue(criado());
    mockFoto.mockResolvedValue(criado({ fachada_url: 'x' }));
    await enviarClientesNovosPendentes('u');
    expect(mockCartao).not.toHaveBeenCalled();
  });
});
