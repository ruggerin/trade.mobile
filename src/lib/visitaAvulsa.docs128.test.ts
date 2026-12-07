// docs/128 P2 — check-in em OS que já não está pendente. O parâmetro CHECKIN_OS_NAO_PENDENTE (lido
// como os outros, com o cache do aparelho sem rede), o que o aviso oferece a cada perfil, a mensagem
// da visita avulsa e o que o SQLite guarda dela.

const mockGet = jest.fn();
const mockCache: { linhas: { chave: string; valor: string; ativo: boolean }[] } = { linhas: [] };
const mockEscrever = jest.fn(async (..._args: unknown[]) => {});
const mockGetFirst = jest.fn();

jest.mock('./api/client', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }));
jest.mock('./db/parametrosCache', () => ({
  salvarParametrosCache: jest.fn(async (linhas: typeof mockCache.linhas) => {
    mockCache.linhas = linhas;
  }),
  lerParametrosCache: jest.fn(async () => mockCache.linhas),
}));
// Rede primeiro e, se falhar, o cache — o contrato de redeComPrazo que os outros parâmetros usam.
jest.mock('./redeComPrazo', () => ({
  redeComPrazo: async ({ rede, salvar, lerCache }: { rede: () => Promise<unknown>; salvar: (d: unknown) => Promise<void>; lerCache: () => Promise<unknown> }) => {
    try {
      const dados = await rede();
      await salvar(dados);
      return dados;
    } catch {
      return lerCache();
    }
  },
}));
jest.mock('./db/database', () => ({
  getDatabase: jest.fn(async () => ({ getFirstAsync: mockGetFirst })),
  escrever: (...args: unknown[]) => mockEscrever(...args),
}));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('./diario', () => ({ avisarPerdaDeFoto: jest.fn(), registrarEvento: jest.fn() }));
jest.mock('./db/filaRegistros', () => ({ excluirRegistrosDaVisita: jest.fn(), listarRegistrosLocais: jest.fn() }));
jest.mock('./db/filaAcompanhamentos', () => ({ excluirRespostasDaVisita: jest.fn() }));
jest.mock('./db/rascunhosColeta', () => ({ apagarRascunhosDaVisita: jest.fn() }));
jest.mock('./db/rascunhosRegistro', () => ({ apagarRascunhosRegistroDaVisita: jest.fn() }));
jest.mock('./uuid', () => ({ gerarUuidLocal: () => 'visita-local-1' }));

import { buscarCheckinOsNaoPendente } from './api/parametros';
import { criarVisitaLocal, lerVisitaLocal, marcarVisitaAvulsa, vincularOsReaberta } from './db/filaVisitas';
import { mensagemVisitaAvulsa, saidaParaOsEncerrada } from './visitaAvulsa';
import type { PontoVenda } from '../types/api';

beforeEach(() => {
  jest.clearAllMocks();
  mockCache.linhas = [];
});

describe('parâmetro CHECKIN_OS_NAO_PENDENTE', () => {
  const resposta = (parametros: { chave: string; valor: string; ativo: boolean }[]) => ({ data: { parametros } });

  it('lê RECUSAR e VISITA_AVULSA da empresa', async () => {
    mockGet.mockResolvedValue(resposta([{ chave: 'CHECKIN_OS_NAO_PENDENTE', valor: 'RECUSAR', ativo: true }]));
    expect(await buscarCheckinOsNaoPendente()).toBe('RECUSAR');
    expect(mockGet).toHaveBeenCalledWith('/parametros');

    mockGet.mockResolvedValue(resposta([{ chave: 'CHECKIN_OS_NAO_PENDENTE', valor: ' visita_avulsa ', ativo: true }]));
    expect(await buscarCheckinOsNaoPendente()).toBe('VISITA_AVULSA');
  });

  // Revisão de 07/12: sem a linha, o app não sabe se o servidor já tem o P2. Servidor antigo recusa a
  // OS encerrada com 422, então vale o P1 (RECUSAR) até a chave aparecer no /parametros.
  it('chave ausente (servidor antigo ou sem a migration do P2): RECUSAR, inclusive no cache sem rede', async () => {
    mockGet.mockResolvedValueOnce(resposta([{ chave: 'CHECKIN_RAIO_METROS', valor: '200', ativo: true }]));
    expect(await buscarCheckinOsNaoPendente()).toBe('RECUSAR');

    mockGet.mockRejectedValue(new Error('Network Error'));
    expect(await buscarCheckinOsNaoPendente()).toBe('RECUSAR');
  });

  it('padrão VISITA_AVULSA com a chave presente: parâmetro inativo ou valor desconhecido', async () => {
    mockGet.mockResolvedValue(resposta([{ chave: 'CHECKIN_OS_NAO_PENDENTE', valor: 'RECUSAR', ativo: false }]));
    expect(await buscarCheckinOsNaoPendente()).toBe('VISITA_AVULSA');

    mockGet.mockResolvedValue(resposta([{ chave: 'CHECKIN_OS_NAO_PENDENTE', valor: 'OUTRA_COISA', ativo: true }]));
    expect(await buscarCheckinOsNaoPendente()).toBe('VISITA_AVULSA');
  });

  it('sem rede, vale o último valor guardado no aparelho', async () => {
    mockGet.mockResolvedValueOnce(resposta([{ chave: 'CHECKIN_OS_NAO_PENDENTE', valor: 'RECUSAR', ativo: true }]));
    await buscarCheckinOsNaoPendente();

    mockGet.mockRejectedValue(new Error('Network Error'));
    expect(await buscarCheckinOsNaoPendente()).toBe('RECUSAR');
  });
});

describe('o que o aviso oferece (saidaParaOsEncerrada)', () => {
  it('VISITA_AVULSA: todo perfil; quem só visita pela agenda leva a OS para a API converter', () => {
    expect(saidaParaOsEncerrada('VISITA_AVULSA', { exigeAgenda: true, liberado: false })).toEqual({ podeAvulsa: true, levarOs: true });
    expect(saidaParaOsEncerrada('VISITA_AVULSA', { exigeAgenda: true, liberado: true })).toEqual({ podeAvulsa: true, levarOs: false });
    expect(saidaParaOsEncerrada('VISITA_AVULSA', { exigeAgenda: false, liberado: false })).toEqual({ podeAvulsa: true, levarOs: false });
  });

  it('RECUSAR: o P1 — só quem pode visitar fora da agenda, sempre sem OS', () => {
    expect(saidaParaOsEncerrada('RECUSAR', { exigeAgenda: true, liberado: false })).toEqual({ podeAvulsa: false, levarOs: false });
    expect(saidaParaOsEncerrada('RECUSAR', { exigeAgenda: true, liberado: true })).toEqual({ podeAvulsa: true, levarOs: false });
    expect(saidaParaOsEncerrada('RECUSAR', { exigeAgenda: false, liberado: false })).toEqual({ podeAvulsa: true, levarOs: false });
  });
});

describe('mensagem da visita avulsa', () => {
  const aviso = (status: string | null) => ({
    motivo: 'OS_NAO_PENDENTE' as const,
    mensagem: 'Esta ordem de serviço já não estava pendente. A visita foi gravada como avulsa, sem a OS.',
    ordem_servico: status ? { id: 'os-1', status } : null,
  });

  it('pela situação da OS e, nos outros casos, a do servidor', () => {
    expect(mensagemVisitaAvulsa(aviso('CONCLUIDA'))).toBe('A OS desta visita já estava concluída; ela foi registrada como visita avulsa.');
    expect(mensagemVisitaAvulsa(aviso('CANCELADA'))).toBe('A OS desta visita foi cancelada; ela foi registrada como visita avulsa.');
    expect(mensagemVisitaAvulsa(aviso('EM_ANDAMENTO'))).toBe(aviso(null).mensagem);
    expect(mensagemVisitaAvulsa({ ...aviso(null), mensagem: '' })).toContain('visita avulsa');
  });
});

describe('fila_visitas (SQLite)', () => {
  const PDV = { id: 'pdv-1' } as unknown as PontoVenda;

  it('visita avulsa de quem só visita pela agenda: nasce sem OS, com a OS encerrada e a escolha do card para o check-in', async () => {
    const visita = await criarVisitaLocal({
      usuarioId: 'u-1',
      pontoVenda: PDV,
      ordemServicoId: null,
      osEncerradaId: 'os-6580',
      ordemServicoEscolhida: true,
      latitude: -3.1,
      longitude: -60.0,
    });

    expect(visita).toEqual(expect.objectContaining({ ordemServicoId: null, osEncerradaId: 'os-6580', ordemServicoEscolhida: true, avisoAvulsa: null }));
    const [sql, args] = mockEscrever.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('os_encerrada_id');
    expect(args.slice(4, 8)).toEqual([null, 1, null, 'os-6580']); // ordem_servico_id, escolhida, liberacao_id, os_encerrada_id
  });

  it('visita com OS normal não guarda OS encerrada', async () => {
    const visita = await criarVisitaLocal({ usuarioId: 'u-1', pontoVenda: PDV, ordemServicoId: 'os-1', osEncerradaId: 'os-x', latitude: 0, longitude: 0 });
    expect(visita.osEncerradaId).toBeNull();
  });

  it('marcarVisitaAvulsa tira a OS da visita, guarda a que saiu e o aviso', async () => {
    await marcarVisitaAvulsa('visita-1', 'A OS desta visita já estava concluída; ela foi registrada como visita avulsa.');

    const [sql, args] = mockEscrever.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/os_encerrada_id = COALESCE\(ordem_servico_id, os_encerrada_id\), ordem_servico_id = NULL/);
    expect(sql).toMatch(/aviso_avulsa = \?/);
    expect(sql).not.toMatch(/status/); // não mexe no status: nada de REJEITADA
    expect(args[0]).toBe('A OS desta visita já estava concluída; ela foi registrada como visita avulsa.');
    expect(args[2]).toBe('visita-1');
  });

  it('vincularOsReaberta só religa a visita avulsa à mesma OS que ela levou', async () => {
    await vincularOsReaberta('visita-1', 'os-6580');
    const [sql, args] = mockEscrever.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/WHERE id = \? AND ordem_servico_id IS NULL AND os_encerrada_id = \?/);
    expect(args).toEqual(['os-6580', expect.any(String), 'visita-1', 'os-6580']);
  });

  it('a linha do SQLite volta com a OS encerrada e o aviso', async () => {
    mockGetFirst.mockResolvedValue({
      id: 'visita-1',
      usuario_id: 'u-1',
      servidor_id: 'servidor-1',
      status: 'CHECKIN_ENVIADO',
      ponto_venda_id: 'pdv-1',
      ponto_venda_json: JSON.stringify(PDV),
      ordem_servico_id: null,
      ordem_servico_escolhida: 1,
      liberacao_id: null,
      ordem_servico_servidor_id: '',
      os_encerrada_id: 'os-6580',
      aviso_avulsa: 'aviso',
      latitude_inicio: 0,
      longitude_inicio: 0,
      inicio_em: '2026-12-07T10:00:00.000Z',
      latitude_fim: null,
      longitude_fim: null,
      fim_em: null,
      erro: null,
      criado_em: '2026-12-07T10:00:00.000Z',
      atualizado_em: '2026-12-07T10:00:00.000Z',
    });

    expect(await lerVisitaLocal('visita-1')).toEqual(
      expect.objectContaining({ ordemServicoId: null, osEncerradaId: 'os-6580', avisoAvulsa: 'aviso', ordemServicoServidorId: null }),
    );
  });
});
