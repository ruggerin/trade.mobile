// Chamado #91 (docs/180): o "Obrigatório para" trava o fim da visita por qualquer caminho — inclusive
// o atalho do check-in em outra loja que finaliza a visita aberta pela saída detectada (docs/92),
// que chamava finalizarVisitaLocal direto e passava sem o formulário.
import type { TipoRegistro } from '../types/api';

const mockTipos = jest.fn();
const mockVisita = jest.fn();
const mockRegistros = jest.fn();
const mockFinalizarDb = jest.fn(async () => {});
jest.mock('./api/tiposRegistro', () => ({ listarTiposRegistro: () => mockTipos() }));
jest.mock('./api/campanhas', () => ({ buscarProdutosDisponiveis: jest.fn(async () => []) }));
jest.mock('./api/sortimentoPontoVenda', () => ({ buscarSortimento: jest.fn(async () => []) }));
jest.mock('./db/ultimosRegistrosCache', () => ({
  lerUltimosRegistrosCache: jest.fn(async () => ({})),
  lerUltimosRegistrosNaFila: jest.fn(async () => ({})),
}));
jest.mock('./db/filaRegistros', () => ({ listarRegistrosLocais: (...a: unknown[]) => mockRegistros(...a) }));
jest.mock('./db/filaVisitas', () => ({
  lerVisitaLocal: (...a: unknown[]) => mockVisita(...a),
  finalizarVisitaLocal: (...a: unknown[]) => mockFinalizarDb(...(a as [])),
}));
jest.mock('./db/rascunhosRegistro', () => ({ listarRascunhosRegistro: jest.fn(async () => []) }));
jest.mock('./diario', () => ({ registrarEvento: jest.fn() }));
jest.mock('./db/filaAcompanhamentos', () => ({ criarRespostaLocal: jest.fn() }));
jest.mock('./api/visitas', () => ({ cancelarRegistro: jest.fn(), cancelarVisita: jest.fn() }));
jest.mock('./filaEnvio', () => ({ processarFilaEnvio: jest.fn(async () => ({})) }));

import { obrigatoriasPendentesDaVisita, obrigatoriasQueTravamNaVisita } from './obrigatoriasDaVisita';
import { finalizarVisitaLocal, ObrigatoriasPendentesError } from './visitaLocal';

const formulario = (over: Partial<TipoRegistro>) =>
  ({ id: 'f1', descricao: 'Pesquisa de preço', ativo: true, icone: null, acao_obrigatoria: false, ...over }) as TipoRegistro;
const pdv = { id: 'loja-a', fantasia: 'Loja A', rede_loja: null, tem_contrato_ativo: false };
const params = { usuarioId: 'u1', visitaLocalId: 'v1', latitude: 1, longitude: 2, usarSaidaDetectada: true };

beforeEach(() => {
  mockTipos.mockReset();
  mockVisita.mockReset().mockResolvedValue({ id: 'v1', pontoVenda: pdv, inicioEm: '2026-12-16T12:00:00Z' });
  mockRegistros.mockReset().mockResolvedValue([]);
  mockFinalizarDb.mockClear();
});

describe('obrigatoriasQueTravamNaVisita', () => {
  const base = { pontoVenda: pdv as never, campanhasDaVisita: new Set<string>(), registros: [] };

  it('formulário obrigatório para a pessoa, sem registro: trava (mesmo sem ícone)', () => {
    expect(obrigatoriasQueTravamNaVisita({ ...base, tipos: [formulario({ obrigatorio_para_mim: true })] }).map((t) => t.id)).toEqual(['f1']);
  });

  it('com registro na visita não trava; registro descartado não conta', () => {
    const tipos = [formulario({ obrigatorio_para_mim: true })];
    const feito = { tipoRegistroUuid: 'f1', produtoAuditoriaUuid: null, status: 'PENDENTE' };
    expect(obrigatoriasQueTravamNaVisita({ ...base, tipos, registros: [feito] })).toEqual([]);
    expect(obrigatoriasQueTravamNaVisita({ ...base, tipos, registros: [{ ...feito, status: 'DESCARTADO' }] })).toHaveLength(1);
  });

  it('inativo, de outra pessoa ou com Ação fora do escopo: não trava', () => {
    const tipos = [
      formulario({ id: 'inativo', ativo: false, obrigatorio_para_mim: true }),
      formulario({ id: 'outro', obrigatorio_para_mim: false }),
      formulario({ id: 'escopo', acao_obrigatoria: true, escopo_acao: 'LOJA_REDE', pontos_venda_uuids: ['loja-b'], obrigatorio_para_mim: true }),
    ];
    expect(obrigatoriasQueTravamNaVisita({ ...base, tipos })).toEqual([]);
  });
});

describe('finalizarVisitaLocal com "Obrigatório para"', () => {
  it('formulário faltando: recusa e não finaliza (atalho da saída detectada passava direto)', async () => {
    mockTipos.mockResolvedValue([formulario({ obrigatorio_para_mim: true })]);
    const erro = await finalizarVisitaLocal(params).catch((e) => e);
    expect(erro).toBeInstanceOf(ObrigatoriasPendentesError);
    expect(erro.formularios).toEqual(['Pesquisa de preço']);
    expect(mockFinalizarDb).not.toHaveBeenCalled();
  });

  it('formulário preenchido: finaliza', async () => {
    mockTipos.mockResolvedValue([formulario({ obrigatorio_para_mim: true })]);
    mockRegistros.mockResolvedValue([{ tipoRegistroUuid: 'f1', produtoAuditoriaUuid: null, status: 'ENVIADO' }]);
    await finalizarVisitaLocal(params);
    expect(mockFinalizarDb).toHaveBeenCalledWith('v1', 1, 2, undefined, true);
  });

  it('empresa sem "obrigatório para" (padrão): finaliza sem ler a visita', async () => {
    mockTipos.mockResolvedValue([formulario({})]);
    await finalizarVisitaLocal(params);
    expect(mockVisita).not.toHaveBeenCalled();
    expect(mockFinalizarDb).toHaveBeenCalled();
  });

  it('sem catálogo (sem rede e sem cache): não trava, como antes', async () => {
    mockTipos.mockRejectedValue(new Error('sem rede'));
    await expect(obrigatoriasPendentesDaVisita('v1')).resolves.toEqual([]);
    await finalizarVisitaLocal(params);
    expect(mockFinalizarDb).toHaveBeenCalled();
  });

  it('a tela da visita já conferiu (FinalizarVisitaModal): não confere de novo', async () => {
    mockTipos.mockResolvedValue([formulario({ obrigatorio_para_mim: true })]);
    await finalizarVisitaLocal({ ...params, obrigatoriasConferidas: true });
    expect(mockTipos).not.toHaveBeenCalled();
    expect(mockFinalizarDb).toHaveBeenCalled();
  });
});
