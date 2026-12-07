// docs/128 P1 — OS concluídas no aparelho: sobrevivem a reiniciar o app e não crescem sem fim.

// SQLite falso: só a tabela os_concluidas_local, guardada FORA do módulo (como o arquivo do banco no
// aparelho) — recarregar o módulo simula o app reiniciando.
const mockTabela = new Map<string, string>();
jest.mock('./database', () => ({
  getDatabase: async () => ({
    getFirstAsync: async (_sql: string, [usuarioId]: [string]) => (mockTabela.has(usuarioId) ? { dados: mockTabela.get(usuarioId) } : null),
    getAllAsync: async () => [...mockTabela.keys()].map((usuario_id) => ({ usuario_id })),
  }),
  escrever: async (sql: string, params: string[]) => {
    if (sql.startsWith('DELETE')) mockTabela.delete(params[0]);
    else mockTabela.set(params[0], params[1]);
    return { changes: 1, lastInsertRowId: 0 };
  },
}));

import {
  DIAS_OS_CONCLUIDA_LOCAL,
  esquecerOsConcluidasLocal,
  esquecerReabertasNoServidor,
  listarOsConcluidasLocal,
  marcarOsConcluidaLocal,
  osConcluidaLocalmente,
} from './osConcluidasLocal';

const DIA = 86_400_000;
const CHECKOUT_2511 = new Date('2026-11-25T15:04:00.000Z');

beforeEach(() => mockTabela.clear());

it('guarda a OS com o checkout confirmado e ela continua lá depois de reiniciar o app', async () => {
  await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', CHECKOUT_2511);

  let depoisDeReiniciar!: typeof import('./osConcluidasLocal');
  jest.isolateModules(() => {
    depoisDeReiniciar = require('./osConcluidasLocal');
  });
  const tarde = new Date('2026-11-25T19:24:00.000Z');
  expect(await depoisDeReiniciar.osConcluidaLocalmente('mikaely', 'os-6580', tarde)).toBe(true);
  expect(await depoisDeReiniciar.listarOsConcluidasLocal('mikaely', tarde)).toEqual([
    { ordemServicoId: 'os-6580', pontoVendaId: 'pdv-327147', concluidaEm: CHECKOUT_2511.toISOString() },
  ]);
});

it('é por usuário: outro login no mesmo aparelho não herda a lista', async () => {
  await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', CHECKOUT_2511);
  expect(await osConcluidaLocalmente('outra', 'os-6580', CHECKOUT_2511)).toBe(false);
});

it('marcar de novo a mesma OS não duplica', async () => {
  await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', CHECKOUT_2511);
  await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', new Date(CHECKOUT_2511.getTime() + 60_000));
  expect(await listarOsConcluidasLocal('mikaely', CHECKOUT_2511)).toHaveLength(1);
});

it(`expira depois de ${DIAS_OS_CONCLUIDA_LOCAL} dias e a entrada vencida sai do aparelho`, async () => {
  await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', CHECKOUT_2511);
  const quaseVencida = new Date(CHECKOUT_2511.getTime() + DIAS_OS_CONCLUIDA_LOCAL * DIA - 1);
  expect(await osConcluidaLocalmente('mikaely', 'os-6580', quaseVencida)).toBe(true);

  const vencida = new Date(CHECKOUT_2511.getTime() + DIAS_OS_CONCLUIDA_LOCAL * DIA + 1);
  expect(await osConcluidaLocalmente('mikaely', 'os-6580', vencida)).toBe(false);
  expect(mockTabela.has('mikaely')).toBe(false); // nada sobra no SQLite
});

it('marcar uma nova já descarta as vencidas', async () => {
  await marcarOsConcluidaLocal('mikaely', 'os-antiga', 'pdv-1', CHECKOUT_2511);
  const dezDiasDepois = new Date(CHECKOUT_2511.getTime() + 10 * DIA);
  await marcarOsConcluidaLocal('mikaely', 'os-7352', 'pdv-327147', dezDiasDepois);
  expect(JSON.parse(mockTabela.get('mikaely')!).map((e: { ordemServicoId: string }) => e.ordemServicoId)).toEqual(['os-7352']);
});

it('esquecer tira só as OS pedidas', async () => {
  await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', CHECKOUT_2511);
  await marcarOsConcluidaLocal('mikaely', 'os-7352', 'pdv-327147', CHECKOUT_2511);
  await esquecerOsConcluidasLocal('mikaely', ['os-6580']);
  expect((await listarOsConcluidasLocal('mikaely', CHECKOUT_2511)).map((e) => e.ordemServicoId)).toEqual(['os-7352']);
  await esquecerOsConcluidasLocal('mikaely', ['os-7352']);
  expect(mockTabela.has('mikaely')).toBe(false);
});

it('conteúdo corrompido no SQLite vira lista vazia, sem derrubar o check-in', async () => {
  mockTabela.set('mikaely', '{nao é json');
  expect(await listarOsConcluidasLocal('mikaely')).toEqual([]);
});

describe('resposta da rede com a OS (docs/128 P1, revisão)', () => {
  const os = (id: string, status: string) => ({ id, status });

  it('OS reaberta pelo gestor (aberta numa resposta pedida depois do checkout) sai da lista', async () => {
    await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', CHECKOUT_2511);
    await marcarOsConcluidaLocal('mikaely', 'os-7352', 'pdv-327147', CHECKOUT_2511);
    await esquecerReabertasNoServidor([os('os-6580', 'PENDENTE'), os('os-7352', 'CONCLUIDA')], new Date(CHECKOUT_2511.getTime() + 60_000));
    expect((await listarOsConcluidasLocal('mikaely', CHECKOUT_2511)).map((e) => e.ordemServicoId)).toEqual(['os-7352']);
  });

  it('EM_ANDAMENTO (nova visita nela) também tira; o mesmo vale para quem estiver em outra linha do aparelho', async () => {
    await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', CHECKOUT_2511);
    await marcarOsConcluidaLocal('outra', 'os-9000', 'pdv-1', CHECKOUT_2511);
    await esquecerReabertasNoServidor([os('os-6580', 'EM_ANDAMENTO'), os('os-9000', 'PENDENTE')], new Date(CHECKOUT_2511.getTime() + 1));
    expect(mockTabela.size).toBe(0);
  });

  it('resposta pedida antes do checkout (foto de antes dele) não tira a marca', async () => {
    await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', CHECKOUT_2511);
    await esquecerReabertasNoServidor([os('os-6580', 'PENDENTE')], new Date(CHECKOUT_2511.getTime() - 1));
    expect(await osConcluidaLocalmente('mikaely', 'os-6580', CHECKOUT_2511)).toBe(true);
  });

  it('OS encerrada no servidor NÃO tira a marca: o cache de outra janela ainda pode trazê-la PENDENTE', async () => {
    await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', CHECKOUT_2511);
    await esquecerReabertasNoServidor([os('os-6580', 'CONCLUIDA'), os('os-x', 'CANCELADA')], new Date(CHECKOUT_2511.getTime() + DIA));
    expect(await osConcluidaLocalmente('mikaely', 'os-6580', CHECKOUT_2511)).toBe(true);
  });
});
