// docs/128 P1 — check-in em OS que já acabou: conferência antes do check-in (servidor quando há rede,
// lista do aparelho sempre) e a Agenda mostrando a OS concluída no aparelho como Realizada.

const mockTabela = new Map<string, string>();
jest.mock('./db/database', () => ({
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
jest.mock('./api/ordensServico', () => ({ buscarStatusOrdemServicoNaRede: jest.fn() }));
jest.mock('./network', () => ({ semRedeUtil: jest.fn() }));
jest.mock('./useFilaEnvioAtualizada', () => ({ useAoAtualizarFilaEnvio: () => {} }));

import { buscarStatusOrdemServicoNaRede } from './api/ordensServico';
import { esquecerReabertasNoServidor, listarOsConcluidasLocal, marcarOsConcluidaLocal, osConcluidaLocalmente } from './db/osConcluidasLocal';
import { semRedeUtil } from './network';
import { aplicarConclusoesLocais, conferirOsAntesDoCheckin, OsJaRealizadaError } from './osConcluida';
import type { OrdemServico } from '../types/api';

const statusNaRede = buscarStatusOrdemServicoNaRede as jest.Mock;
const semRede = semRedeUtil as jest.Mock;

const erroDeRede = Object.assign(new Error('Network Error'), { isAxiosError: true });

beforeEach(() => {
  mockTabela.clear();
  statusNaRede.mockReset();
  semRede.mockResolvedValue(false);
});

describe('conferirOsAntesDoCheckin — com internet, o servidor decide', () => {
  it.each(['CONCLUIDA', 'CANCELADA'] as const)('OS %s no servidor: não inicia', async (status) => {
    statusNaRede.mockResolvedValue(status);
    expect(await conferirOsAntesDoCheckin('mikaely', 'os-6580', 'PENDENTE')).toBe(status);
    expect(statusNaRede).toHaveBeenCalledWith('os-6580');
  });

  it('OS pendente no servidor e nada no aparelho: inicia', async () => {
    statusNaRede.mockResolvedValue('PENDENTE');
    expect(await conferirOsAntesDoCheckin('mikaely', 'os-7352', 'PENDENTE')).toBeNull();
  });

  it('OS ainda aberta no servidor vence a marca do aparelho, que sai da lista', async () => {
    await marcarOsConcluidaLocal('mikaely', 'os-7352', 'pdv-327147');
    statusNaRede.mockResolvedValue('PENDENTE');
    expect(await conferirOsAntesDoCheckin('mikaely', 'os-7352', 'PENDENTE')).toBeNull();
    expect(await osConcluidaLocalmente('mikaely', 'os-7352')).toBe(false);
  });

  it('consulta falhou (rede lenta, 5xx): vale a lista do aparelho', async () => {
    statusNaRede.mockRejectedValue(erroDeRede);
    expect(await conferirOsAntesDoCheckin('mikaely', 'os-7352', 'PENDENTE')).toBeNull();

    await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147');
    expect(await conferirOsAntesDoCheckin('mikaely', 'os-6580', 'PENDENTE')).toBe('CONCLUIDA_NO_APARELHO');
  });
});

describe('conferirOsAntesDoCheckin — sem internet, segue como hoje', () => {
  beforeEach(() => semRede.mockResolvedValue(true));

  it('OS sem marca no aparelho: inicia sem perguntar ao servidor (offline first)', async () => {
    expect(await conferirOsAntesDoCheckin('mikaely', 'os-7352', 'PENDENTE')).toBeNull();
    expect(statusNaRede).not.toHaveBeenCalled();
  });

  it('caso Mikaely: checkout da OS 6580 feito no aparelho, app reiniciado, Agenda em cache PENDENTE — não inicia', async () => {
    await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', new Date(Date.now() - 4 * 3600_000));
    expect(await conferirOsAntesDoCheckin('mikaely', 'os-6580', 'PENDENTE')).toBe('CONCLUIDA_NO_APARELHO');
    expect(statusNaRede).not.toHaveBeenCalled();
  });

  it('o card já mostrava a OS encerrada (cache da Agenda): não inicia', async () => {
    expect(await conferirOsAntesDoCheckin('mikaely', 'os-6580', 'CONCLUIDA')).toBe('CONCLUIDA');
    expect(await conferirOsAntesDoCheckin('mikaely', 'os-6580', 'CANCELADA')).toBe('CANCELADA');
  });

  it('marca vencida no aparelho não bloqueia mais', async () => {
    await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', new Date(Date.now() - 8 * 86_400_000));
    expect(await conferirOsAntesDoCheckin('mikaely', 'os-6580', 'PENDENTE')).toBeNull();
  });
});

describe('aviso na tela', () => {
  it('"Esta visita já foi realizada." para concluída (no servidor ou no aparelho)', () => {
    expect(new OsJaRealizadaError('CONCLUIDA').message).toBe('Esta visita já foi realizada.');
    expect(new OsJaRealizadaError('CONCLUIDA_NO_APARELHO').message).toBe('Esta visita já foi realizada.');
    expect(new OsJaRealizadaError('CANCELADA').message).toBe('Esta visita foi cancelada.');
  });
});

describe('Agenda com as conclusões do aparelho', () => {
  const os = (id: string, status: OrdemServico['status']) => ({ id, status }) as OrdemServico;

  it('OS concluída no aparelho aparece como Realizada enquanto o servidor diz PENDENTE', () => {
    const agenda = [os('os-6580', 'PENDENTE'), os('os-7352', 'PENDENTE'), os('os-9', 'CANCELADA')];
    const vista = aplicarConclusoesLocais(agenda, new Set(['os-6580', 'os-9']));
    expect(vista.map((o) => o.status)).toEqual(['CONCLUIDA', 'PENDENTE', 'CANCELADA']);
    expect(agenda[0].status).toBe('PENDENTE'); // não mexe na resposta do servidor
  });

  // Revisão: a marca saía quando a janela aberta (Hoje) já trazia a OS CONCLUIDA, mas o cache da
  // Semana (outra chave no aparelho) seguia com ela PENDENTE — sem internet, o check-in passava.
  it('janela Hoje relida com a OS CONCLUIDA não apaga a marca: sem internet, o cache da Semana ainda PENDENTE não deixa iniciar', async () => {
    const checkout = new Date();
    await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', new Date(checkout.getTime() - 60_000));
    // Hoje, com rede, depois do checkout: a OS já vem CONCLUIDA.
    await esquecerReabertasNoServidor([os('os-6580', 'CONCLUIDA')], checkout);

    // À tarde, sem internet, aba Semana pelo cache gravado antes do checkout.
    const cacheSemana = [os('os-6580', 'PENDENTE'), os('os-7352', 'PENDENTE')];
    const ids = new Set((await listarOsConcluidasLocal('mikaely')).map((e) => e.ordemServicoId));
    expect(aplicarConclusoesLocais(cacheSemana, ids).map((o) => o.status)).toEqual(['CONCLUIDA', 'PENDENTE']);
    semRede.mockResolvedValue(true);
    expect(await conferirOsAntesDoCheckin('mikaely', 'os-6580', 'PENDENTE')).toBe('CONCLUIDA_NO_APARELHO');
    expect(statusNaRede).not.toHaveBeenCalled();
  });

  it('OS reaberta no servidor (rede, depois do checkout) deixa de ser Realizada na Agenda', async () => {
    const checkout = new Date(Date.now() - 60_000);
    await marcarOsConcluidaLocal('mikaely', 'os-6580', 'pdv-327147', checkout);
    await esquecerReabertasNoServidor([os('os-6580', 'PENDENTE')], new Date());
    const ids = new Set((await listarOsConcluidasLocal('mikaely')).map((e) => e.ordemServicoId));
    expect(aplicarConclusoesLocais([os('os-6580', 'PENDENTE')], ids)[0].status).toBe('PENDENTE');
  });
});
