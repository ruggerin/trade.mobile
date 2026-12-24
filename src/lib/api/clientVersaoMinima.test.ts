import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import { apiClient, APP_DESATUALIZADO_EVENT, authEvents } from './client';
import { __reiniciarVersaoMinimaParaTestes, obterEstadoVersaoMinima } from '../versaoMinima';

// docs/201 — o apiClient lê a mínima de toda resposta (cabeçalho e corpo do 426) e dispara o
// "Atualize o Horus" só quando o servidor disse que esta versão ficou abaixo. Sem resposta (sem
// internet) não bloqueia.

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('../auth/tokenStorage', () => ({ tokenStorage: { get: jest.fn(() => Promise.resolve(null)), clear: jest.fn(() => Promise.resolve()) } }));
jest.mock('../seguranca/chaveAparelho', () => ({
  assinarRequisicao: jest.fn(() => Promise.resolve({})),
  caminhoDaRequisicao: jest.fn(() => '/'),
  registrarHorarioServidor: jest.fn(),
}));
jest.mock('../atualizacao', () => ({ identificacaoDoUpdate: () => 'a1b2c3d4', runtimeDoApp: () => 'runtime-abc' }));
jest.mock('../versao', () => ({ VERSAO_APP: '1.4.9', BUILD_APP: '30', registrarVersaoApi: jest.fn() }));

type Resposta = { status: number; headers?: Record<string, string>; data?: unknown };

function responder(r: Resposta | 'sem-rede') {
  apiClient.defaults.adapter = (config: InternalAxiosRequestConfig) => {
    if (r === 'sem-rede') return Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK', config));
    const resposta = { status: r.status, statusText: '', headers: new AxiosHeaders(r.headers ?? {}), config, data: r.data ?? {} };
    if (r.status >= 400) return Promise.reject(new AxiosError('erro', 'ERR_BAD_RESPONSE', config, undefined, resposta));
    return Promise.resolve(resposta);
  };
}

let disparos = 0;
const ouvinte = () => {
  disparos++;
};

beforeAll(() => authEvents.addEventListener(APP_DESATUALIZADO_EVENT, ouvinte));
afterAll(() => authEvents.removeEventListener(APP_DESATUALIZADO_EVENT, ouvinte));
beforeEach(() => {
  disparos = 0;
  __reiniciarVersaoMinimaParaTestes();
});

it('manda versão, build, update e runtime em toda chamada', () => {
  expect(apiClient.defaults.headers['X-App-Version']).toBe('1.4.9');
  expect(apiClient.defaults.headers['X-App-Runtime']).toBe('runtime-abc');
});

it('sem mínima ("0.0.0"): nada muda', async () => {
  responder({ status: 200, headers: { 'x-app-versao-minima': '0.0.0' } });
  await apiClient.get('/auth/me');
  expect(disparos).toBe(0);
  expect(obterEstadoVersaoMinima()).toMatchObject({ minima: null, confirmadaOnline: true });
});

it('mínima igual ou menor que a do app: libera', async () => {
  responder({ status: 200, headers: { 'x-app-versao-minima': '1.4.9' } });
  await apiClient.get('/app/versao-minima');
  expect(disparos).toBe(0);
});

it('cabeçalho acima da versão do app (rota que não dá 426): bloqueia', async () => {
  responder({ status: 200, headers: { 'x-app-versao-minima': '1.5.0' } });
  await apiClient.get('/app/versao-minima');
  expect(disparos).toBe(1);
  expect(obterEstadoVersaoMinima().minima).toBe('1.5.0');
});

it('426: bloqueia com a mínima e o motivo do servidor', async () => {
  responder({ status: 426, data: { codigo: 'APP_DESATUALIZADO', versao_minima: '2.0.0', message: 'Esta versão do app não é mais aceita.' } });
  await expect(apiClient.post('/visitas/checkin', {})).rejects.toBeInstanceOf(AxiosError);
  expect(disparos).toBe(1);
  expect(obterEstadoVersaoMinima()).toEqual({ minima: '2.0.0', confirmadaOnline: true, motivo: 'Esta versão do app não é mais aceita.' });
});

it('sem internet: não bloqueia e não inventa mínima', async () => {
  responder('sem-rede');
  await expect(apiClient.get('/auth/me')).rejects.toBeInstanceOf(AxiosError);
  expect(disparos).toBe(0);
  expect(obterEstadoVersaoMinima().confirmadaOnline).toBe(false);
});

it('422 com o cabeçalho: guarda a mínima, não bloqueia se a versão vale', async () => {
  responder({ status: 422, headers: { 'x-app-versao-minima': '1.0.0' }, data: { message: 'x' } });
  await expect(apiClient.post('/registros', {})).rejects.toBeInstanceOf(AxiosError);
  expect(disparos).toBe(0);
  expect(obterEstadoVersaoMinima().minima).toBe('1.0.0');
});
