import type { AcaoNotificacao } from './notificacoes';

// Fila offline da central de notificações (Praxis #602): uma fila em memória no lugar do SQLite.
let mockFila: (AcaoNotificacao & { id: string })[] = [];
const idDe = (u: string, a: AcaoNotificacao) => (a.acao === 'LER_TODAS' ? `${u}:ler-todas:${a.alvo}` : `${u}:${a.alvo}`);

jest.mock('./db/filaNotificacoes', () => ({
  guardarAcaoNotificacao: jest.fn(async (u: string, a: AcaoNotificacao) => {
    const id = idDe(u, a);
    mockFila = mockFila.filter((x) => x.id !== id);
    mockFila.push({ ...a, id });
  }),
  listarAcoesNotificacoes: jest.fn(async () => mockFila.map(({ acao, alvo, em }) => ({ acao, alvo, em }))),
  excluirAcaoNotificacao: jest.fn(async (u: string, a: AcaoNotificacao) => {
    mockFila = mockFila.filter((x) => !(x.id === idDe(u, a) && x.acao === a.acao && x.em === a.em));
  }),
  cancelarLerTodas: jest.fn(async (u: string, ate: string) => {
    const antes = mockFila.length;
    mockFila = mockFila.filter((x) => x.id !== `${u}:ler-todas:${ate}`);
    return mockFila.length < antes;
  }),
}));

const mockMarcar = jest.fn();
const mockLerTodas = jest.fn();
jest.mock('./api/notificacoes', () => ({
  marcarNotificacoes: (...a: unknown[]) => mockMarcar(...a),
  lerTodasNotificacoes: (...a: unknown[]) => mockLerTodas(...a),
}));

import { agruparAcoes, contarNotificacoesPendentes, desfazerLerTodas, enviarNotificacoesPendentes, registrarLeitura, registrarLerTodas } from './filaNotificacoes';

const semRede = Object.assign(new Error('Network Error'), { isAxiosError: true, response: undefined });
const erro422 = Object.assign(new Error('422'), { isAxiosError: true, response: { status: 422 } });

beforeEach(() => {
  mockFila = [];
  mockMarcar.mockReset();
  mockLerTodas.mockReset();
});

async function esperar() {
  await enviarNotificacoesPendentes('u1');
}

it('sem internet fica na fila; com internet manda em lote e sai da fila', async () => {
  mockMarcar.mockRejectedValue(semRede);
  await registrarLeitura('u1', 'n1', true, '2026-12-16T10:00:00Z');
  await registrarLeitura('u1', 'n2', true, '2026-12-16T10:01:00Z');
  await esperar();
  expect(await contarNotificacoesPendentes('u1')).toBe(2);

  mockMarcar.mockResolvedValue({ marcadas: 2, nao_lidas: 0 });
  expect((await enviarNotificacoesPendentes('u1')).enviadas).toBe(2);
  expect(mockMarcar).toHaveBeenLastCalledWith(['n1', 'n2'], true, '2026-12-16T10:00:00Z');
  expect(await contarNotificacoesPendentes('u1')).toBe(0);
});

it('a última escolha da mesma notificação vale (lida e depois não lida = só não lida)', async () => {
  mockMarcar.mockRejectedValue(semRede);
  await registrarLeitura('u1', 'n1', true);
  await registrarLeitura('u1', 'n1', false);
  await esperar();
  expect(mockFila.map((a) => a.acao)).toEqual(['NAO_LIDA']);
});

it('recusa de vez (4xx) sai da fila; erro de rede para e mantém a ordem', async () => {
  mockMarcar.mockRejectedValue(erro422);
  await registrarLeitura('u1', 'n1', true);
  await esperar();
  expect(await contarNotificacoesPendentes('u1')).toBe(0);
});

it('"marcar todas" offline e "Desfazer" antes de enviar: sai da fila e as da tela voltam a não lidas', async () => {
  mockLerTodas.mockRejectedValue(semRede);
  mockMarcar.mockRejectedValue(semRede);
  await registrarLerTodas('u1', '2026-12-16T09:00:00Z');
  await esperar();
  await desfazerLerTodas('u1', '2026-12-16T09:00:00Z', ['n1', 'n2']);
  await esperar();
  expect(mockFila.map((a) => [a.acao, a.alvo])).toEqual([['NAO_LIDA', 'n1'], ['NAO_LIDA', 'n2']]);
});

it('"Desfazer" depois do envio volta também as que só o servidor marcou', async () => {
  mockLerTodas.mockResolvedValue({ ids: ['n1', 'n9'], marcadas: 2, nao_lidas: 0 });
  mockMarcar.mockResolvedValue({ marcadas: 3, nao_lidas: 3 });
  await registrarLerTodas('u1', '2026-12-16T09:00:00Z', '2026-12-16T10:00:00Z');
  await esperar();
  expect(mockLerTodas).toHaveBeenCalledWith('2026-12-16T09:00:00Z', '2026-12-16T10:00:00Z');

  await desfazerLerTodas('u1', '2026-12-16T09:00:00Z', ['n1', 'n2']);
  await esperar();
  expect(mockMarcar).toHaveBeenCalledWith(expect.arrayContaining(['n1', 'n2', 'n9']), false, expect.any(String));
  expect(await contarNotificacoesPendentes('u1')).toBe(0);
});

it('"Desfazer" com o "marcar todas" ainda a caminho do servidor volta também as que só ele marcou', async () => {
  let responder: (r: unknown) => void = () => {};
  mockLerTodas.mockReturnValue(new Promise((r) => (responder = r)));
  mockMarcar.mockResolvedValue({ marcadas: 3, nao_lidas: 3 });
  // Não espera: o envio fica pendurado, como numa rede lenta.
  await registrarLerTodas('u1', '2026-12-16T09:00:00Z', '2026-12-16T10:00:00Z');
  for (let i = 0; i < 20 && !mockLerTodas.mock.calls.length; i++) await Promise.resolve();
  expect(mockLerTodas).toHaveBeenCalled();
  const desfazendo = desfazerLerTodas('u1', '2026-12-16T09:00:00Z', ['n1']);
  // O servidor responde só depois que o "Desfazer" começou.
  setTimeout(() => responder({ ids: ['n1', 'n9'], marcadas: 2, nao_lidas: 0 }), 20);
  await desfazendo;
  await esperar();
  expect(mockMarcar).toHaveBeenCalledWith(expect.arrayContaining(['n1', 'n9']), false, expect.any(String));
  expect(await contarNotificacoesPendentes('u1')).toBe(0);
});

it('agrupa ações seguidas do mesmo tipo; "marcar todas" vai sozinho', () => {
  const a = (acao: AcaoNotificacao['acao'], alvo: string): AcaoNotificacao => ({ acao, alvo, em: 'x' });
  expect(agruparAcoes([a('LIDA', '1'), a('LIDA', '2'), a('LER_TODAS', 't'), a('NAO_LIDA', '3'), a('LIDA', '4')]).map((g) => g.length)).toEqual([2, 1, 1, 1]);
});
