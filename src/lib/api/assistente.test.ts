// docs/171 §6 (revisão): o app espera mais que o prazo do servidor; quando para de esperar, não diz
// "sem internet" (a rede pode estar boa) e avisa o servidor para não seguir gastando nem travando.
const mockPost = jest.fn();
jest.mock('./client', () => ({ apiClient: { post: (...a: unknown[]) => mockPost(...a), get: jest.fn() } }));
jest.mock('../db/consultasCache', () => ({ consultaComCache: jest.fn() }));

import { AxiosError } from 'axios';
import { erroDoAssistente, perguntarAssistente, PRAZO_RESPOSTA_MS } from './assistente';

const CORPO = { pergunta: 'Quanto falta?', pergunta_id: 'p-1', historico: [] };

beforeEach(() => mockPost.mockReset());

it('espera mais que os 50 s do servidor e os 60 s do nginx', async () => {
  mockPost.mockResolvedValueOnce({ data: { texto: 'ok' } });
  await perguntarAssistente(CORPO);
  expect(PRAZO_RESPOSTA_MS).toBeGreaterThan(60_000);
  expect(mockPost).toHaveBeenCalledWith('/assistente/perguntar', CORPO, expect.objectContaining({ timeout: PRAZO_RESPOSTA_MS }));
});

it('prazo estourado não é "sem internet" e cancela no servidor', async () => {
  mockPost.mockRejectedValueOnce(new AxiosError('timeout of 70000ms exceeded', 'ECONNABORTED')).mockResolvedValueOnce({ data: {} });
  await expect(perguntarAssistente(CORPO)).rejects.toMatchObject({ estado: 'tentar_de_novo' });
  expect(mockPost).toHaveBeenLastCalledWith('/assistente/cancelar', { pergunta_id: 'p-1' });
});

it('sem rede continua "sem internet" e não tenta cancelar', async () => {
  mockPost.mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK'));
  await expect(perguntarAssistente(CORPO)).rejects.toMatchObject({ estado: 'sem_internet' });
  expect(mockPost).toHaveBeenCalledTimes(1);
});

it('cancelar a pergunta avisa o servidor', async () => {
  const controle = new AbortController();
  mockPost.mockImplementationOnce(async () => {
    controle.abort();
    throw new AxiosError('canceled', 'ERR_CANCELED');
  }).mockResolvedValueOnce({ data: {} });
  await expect(perguntarAssistente(CORPO, controle.signal)).rejects.toMatchObject({ estado: 'ok' });
  expect(mockPost).toHaveBeenLastCalledWith('/assistente/cancelar', { pergunta_id: 'p-1' });
});

it('ETIMEDOUT também é prazo estourado', () => {
  expect(erroDoAssistente(new AxiosError('timeout', 'ETIMEDOUT')).estado).toBe('tentar_de_novo');
});
