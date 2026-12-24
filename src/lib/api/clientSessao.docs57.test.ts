import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import { apiClient, authEvents, SessaoEncerradaEvent, UNAUTHORIZED_EVENT } from './client';
import { tokenStorage } from '../auth/tokenStorage';

// docs/57 #11 — token que vence (ou cai) no meio do uso: o apiClient apaga o token e avisa o
// AuthContext, que volta para o Login com o motivo da API. O que estava na fila não é apagado
// (filaEnvio.test.ts, "sessão encerrada (401)").

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('../auth/tokenStorage', () => ({ tokenStorage: { get: jest.fn(() => Promise.resolve('token-velho')), clear: jest.fn(() => Promise.resolve()) } }));
jest.mock('../seguranca/chaveAparelho', () => ({
  assinarRequisicao: jest.fn(() => Promise.resolve({})),
  caminhoDaRequisicao: jest.fn(() => '/'),
  registrarHorarioServidor: jest.fn(),
}));
jest.mock('../atualizacao', () => ({ identificacaoDoUpdate: () => 'a1b2c3d4', runtimeDoApp: () => 'runtime-abc' }));
jest.mock('../versao', () => ({ VERSAO_APP: '1.4.9', BUILD_APP: '30', registrarVersaoApi: jest.fn() }));

const mockClear = tokenStorage.clear as jest.Mock;

function responder(status: number, data: unknown = {}) {
  apiClient.defaults.adapter = (config: InternalAxiosRequestConfig) => {
    const resposta = { status, statusText: '', headers: new AxiosHeaders({}), config, data };
    return Promise.reject(new AxiosError('erro', 'ERR_BAD_REQUEST', config, undefined, resposta));
  };
}

const eventos: (string | null)[] = [];
const ouvinte = (e: Event) => {
  eventos.push(e instanceof SessaoEncerradaEvent ? e.mensagem : 'sem-detalhe');
};

beforeAll(() => authEvents.addEventListener(UNAUTHORIZED_EVENT, ouvinte));
afterAll(() => authEvents.removeEventListener(UNAUTHORIZED_EVENT, ouvinte));
beforeEach(() => {
  eventos.length = 0;
  mockClear.mockClear();
});

it('#11 401 com motivo: apaga o token e avisa com o texto da API para a tela de login', async () => {
  responder(401, { motivo: 'USUARIO_INATIVO', message: 'Seu acesso foi desativado.' });
  await expect(apiClient.get('/auth/me')).rejects.toBeInstanceOf(AxiosError);
  expect(mockClear).toHaveBeenCalledTimes(1);
  expect(eventos).toEqual(['Seu acesso foi desativado.']);
});

it('#11 401 sem motivo (token vencido): apaga o token e volta para o login sem texto', async () => {
  responder(401, { message: 'Unauthenticated.' });
  await expect(apiClient.post('/visitas', {})).rejects.toBeInstanceOf(AxiosError);
  expect(mockClear).toHaveBeenCalledTimes(1);
  expect(eventos).toEqual([null]);
});

it('#11 403 e 422 não derrubam a sessão', async () => {
  for (const status of [403, 422]) {
    responder(status, { message: 'x' });
    await expect(apiClient.get('/qualquer')).rejects.toBeInstanceOf(AxiosError);
  }
  expect(mockClear).not.toHaveBeenCalled();
  expect(eventos).toEqual([]);
});
