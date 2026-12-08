// docs/159 (revisão) — a fila de lido/confirmar grava o que o servidor devolveu na caixa guardada no
// aparelho antes de apagar a ação: a próxima entrada sem internet não pede a confirmação de novo.

import type { AcaoComunicado, AcaoLocal, CaixaComunicados, Comunicado } from './comunicados';

const mockCache = new Map<string, unknown>();
let mockAcoes: AcaoLocal[] = [];
const mockConfirmar = jest.fn();
const mockLido = jest.fn();

jest.mock('./db/consultasCache', () => ({
  lerConsultaCache: jest.fn(async (chave: string) => (mockCache.has(chave) ? JSON.parse(JSON.stringify(mockCache.get(chave))) : null)),
  salvarConsultaCache: jest.fn(async (chave: string, dados: unknown) => {
    mockCache.set(chave, dados);
  }),
}));
jest.mock('./db/filaComunicados', () => ({
  guardarAcaoComunicado: jest.fn(async (_u: string, comunicadoId: string, acao: AcaoComunicado, em: string) => {
    mockAcoes = [...mockAcoes.filter((a) => !(a.comunicadoId === comunicadoId && a.acao === acao)), { comunicadoId, acao, em }];
  }),
  listarAcoesComunicados: jest.fn(async () => mockAcoes),
  excluirAcaoComunicado: jest.fn(async (_u: string, comunicadoId: string, acao: AcaoComunicado) => {
    mockAcoes = mockAcoes.filter((a) => !(a.comunicadoId === comunicadoId && a.acao === acao));
  }),
}));
jest.mock('./api/comunicados', () => ({
  chaveCaixa: (u: string) => `comunicados-caixa:${u}`,
  buscarCaixaComunicados: jest.fn(),
  confirmarComunicado: (...a: unknown[]) => mockConfirmar(...a),
  marcarComunicadoLido: (...a: unknown[]) => mockLido(...a),
}));

import { aConfirmarAoAbrir, contarNaoLidos } from './comunicados';
import { caixaGuardada, contarAcoesComunicadosPendentes, enviarAcoesComunicadosPendentes, registrarAcaoComunicado } from './filaComunicados';

function comunicado(extra: Partial<Comunicado> = {}): Comunicado {
  return {
    id: 'c1', titulo: 'Tabela nova', texto: 'Texto', prioridade: 'IMPORTANTE', exige_confirmacao: true, vigente: true,
    vigencia_inicio: null, vigencia_fim: null, publicado_em: '2026-12-07T10:00:00Z', autor: { nome: 'Paulo' }, anexo: null,
    lido_em: null, confirmado_em: null, pendente: true, ...extra,
  };
}

const semRede = Object.assign(new Error('Network Error'), { isAxiosError: true, response: undefined });

beforeEach(() => {
  mockCache.clear();
  mockAcoes = [];
  mockConfirmar.mockReset();
  mockLido.mockReset();
  mockCache.set('comunicados-caixa:u1', { habilitado: true, comunicados: [comunicado(), comunicado({ id: 'c2', exige_confirmacao: false, prioridade: 'NORMAL' })] } satisfies CaixaComunicados);
});

describe('fila de comunicados e caixa guardada', () => {
  it('confirmou sem internet, a fila mandou depois: a caixa guardada já vem confirmada (não tranca a próxima entrada offline)', async () => {
    mockConfirmar.mockRejectedValueOnce(semRede);
    await registrarAcaoComunicado('u1', 'c1', 'CONFIRMAR', '2026-12-08T08:00:00Z');
    await new Promise((r) => setImmediate(r));
    expect(await contarAcoesComunicadosPendentes('u1')).toBe(1);

    mockConfirmar.mockResolvedValueOnce(comunicado({ lido_em: '2026-12-08T08:00:00Z', confirmado_em: '2026-12-08T08:00:00Z', pendente: false }));
    expect(await enviarAcoesComunicadosPendentes('u1')).toEqual({ enviadas: 1 });
    expect(await contarAcoesComunicadosPendentes('u1')).toBe(0);

    const guardada = await caixaGuardada('u1');
    expect(guardada?.comunicados.find((c) => c.id === 'c1')?.confirmado_em).toBe('2026-12-08T08:00:00Z');
    expect(aConfirmarAoAbrir(guardada!.comunicados)).toHaveLength(0);
    expect(contarNaoLidos(guardada!.comunicados)).toBe(1); // só o c2, que ninguém leu
  });

  it('lido mandado na hora também fica gravado na caixa guardada', async () => {
    mockLido.mockResolvedValueOnce(comunicado({ id: 'c2', exige_confirmacao: false, prioridade: 'NORMAL', lido_em: '2026-12-08T09:00:00Z', pendente: false }));
    await registrarAcaoComunicado('u1', 'c2', 'LIDO', '2026-12-08T09:00:00Z');
    await new Promise((r) => setImmediate(r));
    expect(mockAcoes).toHaveLength(0);
    const guardada = mockCache.get('comunicados-caixa:u1') as CaixaComunicados;
    expect(guardada.comunicados.find((c) => c.id === 'c2')?.lido_em).toBe('2026-12-08T09:00:00Z');
  });

  it('servidor fora (5xx): a ação continua na fila e conta no que falta enviar', async () => {
    mockConfirmar.mockRejectedValue(Object.assign(new Error('500'), { isAxiosError: true, response: { status: 500 } }));
    await registrarAcaoComunicado('u1', 'c1', 'CONFIRMAR', '2026-12-08T08:00:00Z');
    await new Promise((r) => setImmediate(r));
    expect(await enviarAcoesComunicadosPendentes('u1')).toEqual({ enviadas: 0 });
    expect(await contarAcoesComunicadosPendentes('u1')).toBe(1);
    // A caixa guardada não muda; a ação na fila continua valendo por cima dela.
    expect(aConfirmarAoAbrir((await caixaGuardada('u1'))!.comunicados)).toHaveLength(0);
  });
});
