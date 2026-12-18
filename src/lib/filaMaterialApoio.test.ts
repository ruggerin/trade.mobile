// Tarefa #604 — Material de apoio offline: a leitura feita sem internet fica na fila do aparelho,
// aparece na hora por cima da lista guardada e vai quando o sinal volta. Recusa de vez (404/403) sai
// da fila.

import type { AcaoMaterial, AcaoMaterialLocal, MaterialApoio, RespostaMaterialApoio } from './materialApoio';

const mockCache = new Map<string, unknown>();
let mockAcoes: AcaoMaterialLocal[] = [];
const mockConfirmar = jest.fn();
const mockLido = jest.fn();
const mockBuscar = jest.fn();

jest.mock('./db/consultasCache', () => ({
  lerConsultaCache: jest.fn(async (chave: string) => (mockCache.has(chave) ? JSON.parse(JSON.stringify(mockCache.get(chave))) : null)),
  salvarConsultaCache: jest.fn(async (chave: string, dados: unknown) => {
    mockCache.set(chave, dados);
  }),
}));
jest.mock('./db/filaMaterialApoio', () => ({
  guardarAcaoMaterial: jest.fn(async (_u: string, a: AcaoMaterialLocal) => {
    if (!mockAcoes.some((x) => x.materialId === a.materialId && x.acao === a.acao && x.versao === a.versao)) mockAcoes = [...mockAcoes, a];
  }),
  listarAcoesMaterial: jest.fn(async () => mockAcoes),
  excluirAcaoMaterial: jest.fn(async (_u: string, a: { materialId: string; acao: AcaoMaterial; versao: number }) => {
    mockAcoes = mockAcoes.filter((x) => !(x.materialId === a.materialId && x.acao === a.acao && x.versao === a.versao));
  }),
}));
jest.mock('./api/materialApoio', () => ({
  chaveListaMaterial: (u: string) => `material-apoio:${u}`,
  buscarListaMaterial: (...a: unknown[]) => mockBuscar(...a),
  confirmarMaterial: (...a: unknown[]) => mockConfirmar(...a),
  marcarMaterialLido: (...a: unknown[]) => mockLido(...a),
}));

import {
  contarAcoesMaterialPendentes,
  enviarAcoesMaterialPendentes,
  listaComAcoesLocais,
  listaGuardada,
  registrarAcaoMaterial,
} from './filaMaterialApoio';

function material(extra: Partial<MaterialApoio> = {}): MaterialApoio {
  return {
    id: 'm1',
    titulo: 'Regras da campanha',
    descricao: null,
    pasta_id: null,
    versao: 1,
    exige_leitura: true,
    validade_fim: null,
    vencido: false,
    publicado_em: '2026-12-15T10:00:00Z',
    atualizado_em: '2026-12-15T10:00:00Z',
    arquivo: { nome: 'regras.pdf', mime: 'application/pdf', tamanho: 1000, url: 'https://api/x?v=1' },
    lido_em: null,
    confirmado_em: null,
    novo: true,
    ...extra,
  };
}

const semRede = Object.assign(new Error('Network Error'), { isAxiosError: true, response: undefined });
const recusa = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status } });
const esperar = () => new Promise((r) => setImmediate(r));

beforeEach(() => {
  mockCache.clear();
  mockAcoes = [];
  mockConfirmar.mockReset();
  mockLido.mockReset();
  mockBuscar.mockReset();
  mockCache.set('material-apoio:u1', { habilitado: true, pastas: [], materiais: [material(), material({ id: 'm2', exige_leitura: false })] } satisfies RespostaMaterialApoio);
});

describe('fila do material de apoio (offline)', () => {
  it('marcou como lido sem internet: fica na fila, aparece na lista guardada e conta no "falta enviar"', async () => {
    mockLido.mockRejectedValue(semRede);
    const { enviada } = await registrarAcaoMaterial('u1', material({ id: 'm2', exige_leitura: false }), 'LIDO', '2026-12-16T08:00:00Z');
    expect(await enviada).toBe(false);

    expect(await contarAcoesMaterialPendentes('u1')).toBe(1);
    const lista = await listaGuardada('u1');
    expect(lista?.materiais.find((m) => m.id === 'm2')).toMatchObject({ lido_em: '2026-12-16T08:00:00Z', novo: false });
    expect(lista?.naFila).toEqual(['m2']);
    expect(mockLido).toHaveBeenCalledWith('m2', '2026-12-16T08:00:00Z', 1);
  });

  it('a internet voltou: a fila manda com a hora do aparelho, grava na lista guardada e sai da fila', async () => {
    mockConfirmar.mockRejectedValueOnce(semRede);
    await registrarAcaoMaterial('u1', material(), 'CONFIRMAR', '2026-12-16T08:05:00Z');
    await esperar();
    expect(await contarAcoesMaterialPendentes('u1')).toBe(1);

    mockConfirmar.mockResolvedValueOnce(material({ lido_em: '2026-12-16T08:05:00Z', confirmado_em: '2026-12-16T08:05:00Z', novo: false }));
    expect(await enviarAcoesMaterialPendentes('u1')).toEqual({ enviadas: 1 });
    expect(mockConfirmar).toHaveBeenLastCalledWith('m1', '2026-12-16T08:05:00Z', 1);
    expect(await contarAcoesMaterialPendentes('u1')).toBe(0);

    const guardada = await listaGuardada('u1');
    expect(guardada?.materiais[0].confirmado_em).toBe('2026-12-16T08:05:00Z');
    expect(guardada?.naFila).toEqual([]);
  });

  it.each([404, 403, 422])('recusa de vez (%i: saiu do público, módulo desligado) sai da fila', async (status) => {
    mockLido.mockRejectedValue(recusa(status));
    const { enviada } = await registrarAcaoMaterial('u1', material(), 'LIDO', '2026-12-16T08:00:00Z');
    expect(await enviada).toBe(true);
    expect(await contarAcoesMaterialPendentes('u1')).toBe(0);
  });

  it('erro do servidor (5xx) fica na fila para tentar de novo', async () => {
    mockLido.mockRejectedValue(recusa(503));
    await registrarAcaoMaterial('u1', material(), 'LIDO');
    await esperar();
    expect(await enviarAcoesMaterialPendentes('u1')).toEqual({ enviadas: 0 });
    expect(await contarAcoesMaterialPendentes('u1')).toBe(1);
  });

  it('arquivo trocado no admin (versão nova): a leitura da versão velha não vale na lista e sai da fila ao enviar', async () => {
    mockLido.mockRejectedValueOnce(semRede);
    await registrarAcaoMaterial('u1', material({ versao: 1 }), 'LIDO', '2026-12-16T08:00:00Z');
    await esperar();
    mockBuscar.mockResolvedValue({ habilitado: true, pastas: [], materiais: [material({ versao: 2 })] });

    const lista = await listaComAcoesLocais('u1');
    expect(lista.materiais[0].lido_em).toBeNull();
    expect(lista.naFila).toEqual([]);

    // O servidor responde 200 sem gravar (versão diferente) com o material de agora.
    mockLido.mockResolvedValueOnce(material({ versao: 2 }));
    expect(await enviarAcoesMaterialPendentes('u1')).toEqual({ enviadas: 1 });
    expect(await contarAcoesMaterialPendentes('u1')).toBe(0);
  });

  it('sem nada guardado no aparelho, a lista guardada é null', async () => {
    mockCache.clear();
    expect(await listaGuardada('u1')).toBeNull();
  });
});
