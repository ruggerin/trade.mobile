import { criarRegistro, enviarImagemRegistro, finalizarVisita, iniciarVisita, responderAcompanhamento } from './api/visitas';
import { listarRespostasDaVisita, marcarRespostaEnviada } from './db/filaAcompanhamentos';
import { ehErroDeRede, ehErroTransitorio } from './db/database';
import {
  descartarRegistrosDaVisita,
  listarRegistrosLocais,
  marcarImagemEnviada,
  marcarRegistroComErro,
  marcarRegistroCriadoNoServidor,
  type RegistroLocal,
} from './db/filaRegistros';
import {
  atualizarErroVisita,
  excluirVisitaLocalCompleta,
  lerVisitaLocal,
  listarVisitasLocaisPendentesOuRejeitadas,
  marcarCheckinEnviado,
  marcarVisitaRejeitada,
  reabrirVisitaLocal,
  type VisitaLocal,
} from './db/filaVisitas';
import { enviarAcoesPlanoPendentes } from './filaAcoesPlano';
import {
  contarPendenciasEnvio,
  desligarRetentativaAutomatica,
  ESPERAS_RETENTATIVA_MS,
  FILA_ENVIO_ATUALIZADA_EVENT,
  FILA_ENVIO_SERVIDOR_MUDOU_EVENT,
  filaEnvioEvents,
  ligarRetentativaAutomatica,
  processarFilaEnvio,
} from './filaEnvio';
import { estaOnline } from './network';
import { listarPedidosLocais, type PedidoLocal } from './db/filaPedidosVenda';
import { enviarPedidosVendaPendentes } from './filaPedidosVenda';
import type { PontoVenda } from '../types/api';

// Motor da fila offline de envio (docs/04-APP-MOBILE.md) — sem SQLite/rede real, cada dependência
// é mockada; o que se testa é a orquestração (ordem, quando parar, quando seguir) descrita nos
// comentários de filaEnvio.ts, que já funcionam como especificação.

// Mocks com factory explícita (em vez de jest.mock(path) simples): o automock do Jest carrega o
// módulo real pra descobrir seu formato, e a cadeia real passa por expo-sqlite → expo-asset, que
// não está instalado neste projeto (dependência transitiva ausente) — sem a factory, a suíte
// inteira falha em "Cannot find module 'expo-asset'" antes mesmo de rodar um teste.
jest.mock('./api/visitas', () => ({
  iniciarVisita: jest.fn(),
  finalizarVisita: jest.fn(),
  criarRegistro: jest.fn(),
  enviarImagemRegistro: jest.fn(),
  responderAcompanhamento: jest.fn(),
}));
jest.mock('./db/filaAcompanhamentos', () => ({
  listarRespostasDaVisita: jest.fn(),
  marcarRespostaComErro: jest.fn(),
  marcarRespostaEnviada: jest.fn(),
}));
jest.mock('./db/filaConferencias', () => ({
  listarConferenciasDaVisita: jest.fn(),
  marcarConferenciaEnviada: jest.fn(),
}));
jest.mock('./api/alertasAbertos', () => ({
  enviarConferencias: jest.fn(),
}));
jest.mock('./db/database', () => ({
  ehErroDeRede: jest.fn(),
  ehErroTransitorio: jest.fn(),
}));
jest.mock('./db/filaRegistros', () => ({
  descartarRegistrosDaVisita: jest.fn(),
  listarRegistrosLocais: jest.fn(),
  marcarImagemEnviada: jest.fn(),
  marcarRegistroComErro: jest.fn(),
  marcarRegistroCriadoNoServidor: jest.fn(),
}));
jest.mock('./db/filaVisitas', () => ({
  atualizarErroVisita: jest.fn(),
  excluirVisitaLocalCompleta: jest.fn(),
  lerVisitaLocal: jest.fn(),
  listarVisitasLocaisPendentesOuRejeitadas: jest.fn(),
  marcarCheckinEnviado: jest.fn(),
  marcarVisitaAvulsa: jest.fn(),
  marcarVisitaRejeitada: jest.fn(),
  reabrirVisitaLocal: jest.fn(),
  vincularOsReaberta: jest.fn(),
}));
jest.mock('./network', () => ({
  estaOnline: jest.fn(),
}));
jest.mock('./db/osConcluidasLocal', () => ({
  marcarOsConcluidaLocal: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('./db/filaPedidosVenda', () => ({
  contarPedidosLocaisPendentes: jest.fn().mockResolvedValue(0),
  listarPedidosLocais: jest.fn().mockResolvedValue([]),
}));
jest.mock('./filaPedidosVenda', () => ({
  enviarPedidosVendaPendentes: jest.fn().mockResolvedValue({ enviados: 0, comErro: 0 }),
  pedidoEhDaVisita: jest.requireActual('./filaPedidosVenda').pedidoEhDaVisita,
}));
jest.mock('./db/filaNaoVendas', () => ({
  contarNaoVendasLocaisPendentes: jest.fn().mockResolvedValue(0),
}));
jest.mock('./filaNaoVendas', () => ({
  enviarNaoVendasPendentes: jest.fn().mockResolvedValue({ enviadas: 0, comErro: 0 }),
}));
jest.mock('./db/filaClientesNovos', () => ({
  contarClientesNovosLocaisPendentes: jest.fn().mockResolvedValue(0),
}));
jest.mock('./filaClientesNovos', () => ({
  enviarClientesNovosPendentes: jest.fn().mockResolvedValue({ enviados: 0, comErro: 0 }),
}));
jest.mock('./db/filaCorrecoesLocalizacao', () => ({
  contarCorrecoesLocaisPendentes: jest.fn().mockResolvedValue(0),
}));
jest.mock('./filaCorrecoesLocalizacao', () => ({
  enviarCorrecoesPendentes: jest.fn().mockResolvedValue({ enviadas: 0, comErro: 0 }),
}));
jest.mock('./filaComunicados', () => ({
  enviarAcoesComunicadosPendentes: jest.fn().mockResolvedValue({ enviadas: 0 }),
  contarAcoesComunicadosPendentes: jest.fn().mockResolvedValue(0),
}));
jest.mock('./filaNotificacoes', () => ({
  enviarNotificacoesPendentes: jest.fn().mockResolvedValue({ enviadas: 0 }),
  contarNotificacoesPendentes: jest.fn().mockResolvedValue(0),
}));
// Material de apoio (tarefa #604): mesma regra dos comunicados.
jest.mock('./filaMaterialApoio', () => ({
  enviarAcoesMaterialPendentes: jest.fn().mockResolvedValue({ enviadas: 0 }),
  contarAcoesMaterialPendentes: jest.fn().mockResolvedValue(0),
}));
jest.mock('./filaAcoesPlano', () => ({
  enviarAcoesPlanoPendentes: jest.fn().mockResolvedValue({ enviadas: 0, comErro: 0 }),
}));
jest.mock('./db/filaAcoesPlano', () => ({
  contarMovimentosPendentes: jest.fn().mockResolvedValue(0),
}));

const mockIniciarVisita = iniciarVisita as jest.MockedFunction<typeof iniciarVisita>;
const mockCriarRegistro = criarRegistro as jest.MockedFunction<typeof criarRegistro>;
const mockFinalizarVisita = finalizarVisita as jest.MockedFunction<typeof finalizarVisita>;
const mockEhErroDeRede = ehErroDeRede as jest.MockedFunction<typeof ehErroDeRede>;
const mockEhErroTransitorio = ehErroTransitorio as jest.MockedFunction<typeof ehErroTransitorio>;
const mockDescartarRegistrosDaVisita = descartarRegistrosDaVisita as jest.MockedFunction<typeof descartarRegistrosDaVisita>;
const mockListarRegistrosLocais = listarRegistrosLocais as jest.MockedFunction<typeof listarRegistrosLocais>;
const mockMarcarRegistroComErro = marcarRegistroComErro as jest.MockedFunction<typeof marcarRegistroComErro>;
const mockMarcarRegistroCriado = marcarRegistroCriadoNoServidor as jest.MockedFunction<typeof marcarRegistroCriadoNoServidor>;
const mockMarcarImagemEnviada = marcarImagemEnviada as jest.MockedFunction<typeof marcarImagemEnviada>;
const mockEnviarImagemRegistro = enviarImagemRegistro as jest.MockedFunction<typeof enviarImagemRegistro>;
const mockAtualizarErroVisita = atualizarErroVisita as jest.MockedFunction<typeof atualizarErroVisita>;
const mockExcluirVisitaLocalCompleta = excluirVisitaLocalCompleta as jest.MockedFunction<typeof excluirVisitaLocalCompleta>;
const mockLerVisitaLocal = lerVisitaLocal as jest.MockedFunction<typeof lerVisitaLocal>;
const mockListarVisitasLocaisPendentesOuRejeitadas = listarVisitasLocaisPendentesOuRejeitadas as jest.MockedFunction<
  typeof listarVisitasLocaisPendentesOuRejeitadas
>;
const mockMarcarCheckinEnviado = marcarCheckinEnviado as jest.MockedFunction<typeof marcarCheckinEnviado>;
const mockMarcarVisitaRejeitada = marcarVisitaRejeitada as jest.MockedFunction<typeof marcarVisitaRejeitada>;
const mockReabrirVisitaLocal = reabrirVisitaLocal as jest.MockedFunction<typeof reabrirVisitaLocal>;
const mockEstaOnline = estaOnline as jest.MockedFunction<typeof estaOnline>;
const mockListarRespostasDaVisita = listarRespostasDaVisita as jest.MockedFunction<typeof listarRespostasDaVisita>;
const { listarConferenciasDaVisita, marcarConferenciaEnviada } = jest.requireMock('./db/filaConferencias') as {
  listarConferenciasDaVisita: jest.Mock;
  marcarConferenciaEnviada: jest.Mock;
};
const { enviarConferencias } = jest.requireMock('./api/alertasAbertos') as { enviarConferencias: jest.Mock };
const mockListarConferenciasDaVisita = listarConferenciasDaVisita;
const mockResponderAcompanhamento = responderAcompanhamento as jest.MockedFunction<typeof responderAcompanhamento>;
const mockMarcarRespostaEnviada = marcarRespostaEnviada as jest.MockedFunction<typeof marcarRespostaEnviada>;
const mockListarPedidosLocais = listarPedidosLocais as jest.MockedFunction<typeof listarPedidosLocais>;
const mockEnviarPedidosVendaPendentes = enviarPedidosVendaPendentes as jest.MockedFunction<typeof enviarPedidosVendaPendentes>;

const PDV = { id: 'pdv-1' } as unknown as PontoVenda;

function visitaLocal(overrides: Partial<VisitaLocal> = {}): VisitaLocal {
  return {
    id: 'visita-1',
    usuarioId: 'usuario-1',
    servidorId: null,
    status: 'RASCUNHO',
    pontoVenda: PDV,
    ordemServicoId: null,
    ordemServicoEscolhida: false,
    liberacaoId: null,
    latitudeInicio: -3.1,
    longitudeInicio: -60.0,
    inicioEm: '2026-09-24T10:00:00.000Z',
    latitudeFim: null,
    longitudeFim: null,
    fimEm: null,
    obrigatoriasFeitas: null,
    obrigatoriasTotal: null,
    usarSaidaDetectada: false,
    erro: null,
    criadoEm: '2026-09-24T10:00:00.000Z',
    atualizadoEm: '2026-09-24T10:00:00.000Z',
    ...overrides,
  };
}

function registroLocal(overrides: Partial<RegistroLocal> = {}): RegistroLocal {
  return {
    id: 'registro-1',
    visitaLocalId: 'visita-1',
    servidorId: null,
    status: 'PENDENTE',
    tipoRegistroUuid: 'tipo-1',
    produtoAuditoriaUuid: null,
    produtoDescricao: null,
    tipoVinculo: null,
    secaoUuid: null,
    departamentoUuid: null,
    marcaUuid: null,
    vinculoDescricao: null,
    valoresCampos: null,
    ruptura: null,
    observacao: null,
    imagensLocais: [],
    imagensEnviadas: [],
    erro: null,
    criadoEm: '2026-09-24T10:00:00.000Z',
    atualizadoEm: '2026-09-24T10:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockEstaOnline.mockResolvedValue(true);
  mockListarRegistrosLocais.mockResolvedValue([]);
  mockListarRespostasDaVisita.mockResolvedValue([]);
  mockListarConferenciasDaVisita.mockResolvedValue([]);
  mockEhErroTransitorio.mockReturnValue(false);
  mockEhErroDeRede.mockReturnValue(false);
  mockListarPedidosLocais.mockResolvedValue([]);
  mockEnviarPedidosVendaPendentes.mockResolvedValue({ enviados: 0, comErro: 0 });
});

describe('processarFilaEnvio', () => {
  it('não faz nada quando está offline', async () => {
    mockEstaOnline.mockResolvedValue(false);

    const resultado = await processarFilaEnvio('usuario-1');

    expect(resultado).toEqual({
      visitasEnviadas: 0,
      visitasRejeitadas: 0,
      registrosEnviados: 0,
      registrosComErro: 0,
      checkoutsConfirmados: 0,
      pedidosEnviados: 0,
      pedidosComErro: 0,
      naoVendasEnviadas: 0,
      naoVendasComErro: 0,
      acoesPlanoEnviadas: 0,
      acoesPlanoComErro: 0,
    });
    expect(mockListarVisitasLocaisPendentesOuRejeitadas).not.toHaveBeenCalled();
  });

  it('processa as visitas da mais antiga pra mais nova, não na ordem que vieram', async () => {
    const ordemProcessada: string[] = [];
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([
      visitaLocal({ id: 'nova', criadoEm: '2026-09-24T12:00:00.000Z' }),
      visitaLocal({ id: 'antiga', criadoEm: '2026-09-24T09:00:00.000Z' }),
      visitaLocal({ id: 'meio', criadoEm: '2026-09-24T10:30:00.000Z' }),
    ]);
    mockIniciarVisita.mockImplementation(async (payload) => {
      ordemProcessada.push(payload.idempotency_key!);
      throw { response: undefined }; // falha transitória (ehErroTransitorio mockado true abaixo)
    });
    mockEhErroTransitorio.mockReturnValue(true);

    await processarFilaEnvio('usuario-1');

    expect(ordemProcessada).toEqual(['antiga', 'meio', 'nova']);
  });

  it('pula visita REJEITADA sem tentar check-in/registro/checkout', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ status: 'REJEITADA' })]);

    await processarFilaEnvio('usuario-1');

    expect(mockIniciarVisita).not.toHaveBeenCalled();
    expect(mockListarRegistrosLocais).not.toHaveBeenCalled();
  });

  describe('check-in', () => {
    it('sucesso: marca enviado, conta e segue pros registros com a visita atualizada', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ servidorId: null })]);
      mockIniciarVisita.mockResolvedValue({ id: 'servidor-123' } as any);
      mockLerVisitaLocal.mockResolvedValue(visitaLocal({ servidorId: 'servidor-123' }));

      const resultado = await processarFilaEnvio('usuario-1');

      expect(mockMarcarCheckinEnviado).toHaveBeenCalledWith('visita-1', 'servidor-123', undefined);
      expect(resultado.visitasEnviadas).toBe(1);
      // Buscou a visita de novo do banco local (agora com servidorId) antes de olhar os registros.
      expect(mockLerVisitaLocal).toHaveBeenCalledWith('visita-1');
      expect(mockListarRegistrosLocais).toHaveBeenCalledWith('visita-1');
    });

    it('já vem com servidorId: não tenta check-in de novo', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ servidorId: 'servidor-ja-existe' })]);

      await processarFilaEnvio('usuario-1');

      expect(mockIniciarVisita).not.toHaveBeenCalled();
      expect(mockListarRegistrosLocais).toHaveBeenCalledWith('visita-1');
    });

    it('falha transitória: registra o erro, NÃO rejeita a visita, não tenta os registros', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal()]);
      mockIniciarVisita.mockRejectedValue(new Error('network'));
      mockEhErroTransitorio.mockReturnValue(true);
      mockEhErroDeRede.mockReturnValue(true);

      const resultado = await processarFilaEnvio('usuario-1');

      expect(mockAtualizarErroVisita).toHaveBeenCalledWith('visita-1', expect.stringContaining('Sem conexão'));
      expect(mockMarcarVisitaRejeitada).not.toHaveBeenCalled();
      expect(resultado.visitasRejeitadas).toBe(0);
      expect(mockListarRegistrosLocais).not.toHaveBeenCalled();
    });

    it('falha permanente (4xx): rejeita a visita e descarta os registros dela', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal()]);
      mockIniciarVisita.mockRejectedValue({
        isAxiosError: true,
        response: { data: { message: 'Fora do raio permitido.' } },
      });
      mockEhErroTransitorio.mockReturnValue(false);

      const resultado = await processarFilaEnvio('usuario-1');

      expect(mockMarcarVisitaRejeitada).toHaveBeenCalledWith('visita-1', 'Fora do raio permitido.');
      expect(mockDescartarRegistrosDaVisita).toHaveBeenCalledWith('visita-1');
      expect(resultado.visitasRejeitadas).toBe(1);
      expect(mockListarRegistrosLocais).not.toHaveBeenCalled();
    });
  });

  describe('registros', () => {
    it('sucesso: marca enviado e continua pro próximo', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ servidorId: 'servidor-1' })]);
      mockListarRegistrosLocais.mockResolvedValue([
        registroLocal({ id: 'r1' }),
        registroLocal({ id: 'r2' }),
      ]);
      mockCriarRegistro.mockResolvedValue({ id: 'registro-servidor' } as any);

      const resultado = await processarFilaEnvio('usuario-1');

      expect(mockMarcarRegistroCriado).toHaveBeenCalledWith('r1', 'registro-servidor', false);
      expect(mockMarcarRegistroCriado).toHaveBeenCalledWith('r2', 'registro-servidor', false);
      expect(resultado.registrosEnviados).toBe(2);
    });

    it('falha transitória: PARA nos registros seguintes desta visita (não marca erro)', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ servidorId: 'servidor-1' })]);
      mockListarRegistrosLocais.mockResolvedValue([
        registroLocal({ id: 'r1' }),
        registroLocal({ id: 'r2' }),
      ]);
      mockCriarRegistro.mockRejectedValue(new Error('network'));
      mockEhErroTransitorio.mockReturnValue(true);

      const resultado = await processarFilaEnvio('usuario-1');

      expect(mockCriarRegistro).toHaveBeenCalledTimes(1); // não tentou r2
      expect(mockMarcarRegistroComErro).not.toHaveBeenCalled();
      expect(resultado.registrosEnviados).toBe(0);
      expect(resultado.registrosComErro).toBe(0);
    });

    it('falha permanente: marca ERRO nesse registro mas segue pros outros e pro checkout', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([
        visitaLocal({ servidorId: 'servidor-1', status: 'FINALIZADA_LOCAL', latitudeFim: -3.1, longitudeFim: -60.0 }),
      ]);
      mockListarRegistrosLocais.mockResolvedValue([registroLocal({ id: 'r1' }), registroLocal({ id: 'r2' })]);
      mockCriarRegistro
        .mockRejectedValueOnce({ isAxiosError: true, response: { data: { message: 'Produto inválido.' } } })
        .mockResolvedValueOnce({ id: 'registro-servidor-2' } as any);
      mockEhErroTransitorio.mockReturnValue(false);
      mockFinalizarVisita.mockResolvedValue({} as any);

      const resultado = await processarFilaEnvio('usuario-1');

      expect(mockMarcarRegistroComErro).toHaveBeenCalledWith('r1', 'Produto inválido.');
      expect(mockMarcarRegistroCriado).toHaveBeenCalledWith('r2', 'registro-servidor-2', false);
      expect(resultado.registrosComErro).toBe(1);
      expect(resultado.registrosEnviados).toBe(1);
      // não travou o checkout por causa do erro de UM registro
      expect(mockFinalizarVisita).toHaveBeenCalled();
    });

    it('só envia os registros PENDENTE — ignora ENVIADO/ERRO/DESCARTADO', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ servidorId: 'servidor-1' })]);
      mockListarRegistrosLocais.mockResolvedValue([
        registroLocal({ id: 'r1', status: 'ENVIADO' }),
        registroLocal({ id: 'r2', status: 'ERRO' }),
        registroLocal({ id: 'r3', status: 'PENDENTE' }),
      ]);
      mockCriarRegistro.mockResolvedValue({ id: 'x' } as any);

      await processarFilaEnvio('usuario-1');

      expect(mockCriarRegistro).toHaveBeenCalledTimes(1);
      expect(mockMarcarRegistroCriado).toHaveBeenCalledWith('r3', 'x', false);
    });
  });

  describe('régua de XP (docs/88)', () => {
    it('o check-out leva as obrigatórias que o promotor viu ao finalizar', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([
        visitaLocal({ servidorId: 'servidor-1', status: 'FINALIZADA_LOCAL', latitudeFim: -3.1, longitudeFim: -60.0, obrigatoriasFeitas: 2, obrigatoriasTotal: 3 }),
      ]);
      mockListarRegistrosLocais.mockResolvedValue([]);
      mockFinalizarVisita.mockResolvedValue({} as any);

      await processarFilaEnvio('usuario-1');

      expect(mockFinalizarVisita).toHaveBeenCalledWith('servidor-1', -3.1, -60.0, null, { feitas: 2, total: 3 }, false);
    });
  });

  describe('fotos separadas do registro (rede lenta)', () => {
    it('dados de TODOS os registros sobem antes da primeira foto', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ servidorId: 'servidor-1' })]);
      const r1 = registroLocal({ id: 'r1', imagensLocais: ['a.jpg', 'b.jpg'] });
      const r2 = registroLocal({ id: 'r2' });
      mockListarRegistrosLocais
        .mockResolvedValueOnce([r1, r2])
        .mockResolvedValue([{ ...r1, servidorId: 'srv-r1' }, { ...r2, servidorId: 'srv-r2', status: 'ENVIADO' }]);
      const ordem: string[] = [];
      mockCriarRegistro.mockImplementation(async (p) => {
        ordem.push(`registro:${p.idempotencyKey}`);
        return { id: `srv-${p.idempotencyKey}` } as any;
      });
      mockEnviarImagemRegistro.mockImplementation(async (_v, _r, uri) => {
        ordem.push(`foto:${uri}`);
        return { bytes: 1000 };
      });

      await processarFilaEnvio('usuario-1');

      expect(ordem).toEqual(['registro:r1', 'registro:r2', 'foto:a.jpg', 'foto:b.jpg']);
      // O registro avisa quantas fotos vêm depois (contam pra foto obrigatória no servidor).
      expect(mockCriarRegistro.mock.calls[0][0]).toMatchObject({ imagensAEnviar: 2 });
      expect(mockCriarRegistro.mock.calls[0][0]).not.toHaveProperty('imagensUri');
      expect(mockMarcarRegistroCriado).toHaveBeenCalledWith('r1', 'srv-r1', true);
      // Chave estável por foto: id local do registro + posição.
      expect(mockEnviarImagemRegistro).toHaveBeenCalledWith('servidor-1', 'srv-r1', 'b.jpg', 'r1:1', undefined);
    });

    it('não reenvia foto já confirmada e para na falha passageira, sem check-out', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([
        visitaLocal({ servidorId: 'servidor-1', status: 'FINALIZADA_LOCAL', latitudeFim: -3.1, longitudeFim: -60.0 }),
      ]);
      mockListarRegistrosLocais.mockResolvedValue([
        registroLocal({ id: 'r1', servidorId: 'srv-r1', imagensLocais: ['a.jpg', 'b.jpg', 'c.jpg'], imagensEnviadas: ['a.jpg'] }),
      ]);
      mockEnviarImagemRegistro.mockRejectedValue(new Error('timeout'));
      mockEhErroTransitorio.mockReturnValue(true);

      await processarFilaEnvio('usuario-1');

      expect(mockCriarRegistro).not.toHaveBeenCalled();
      expect(mockEnviarImagemRegistro).toHaveBeenCalledTimes(1);
      expect(mockEnviarImagemRegistro).toHaveBeenCalledWith('servidor-1', 'srv-r1', 'b.jpg', 'r1:1', undefined);
      expect(mockMarcarImagemEnviada).not.toHaveBeenCalled();
      expect(mockFinalizarVisita).not.toHaveBeenCalled();
    });

    it('foto nomeada (docs/98): conta por pergunta, leva a pergunta e a captura, e a reaproveitada usa a chave da original', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ servidorId: 'servidor-1' })]);
      const fotosMeta = {
        'antes.jpg': { campoChave: 'antes', origem: 'VISITA' as const, chave: 'r0:0', capturadaEm: '2026-10-28T12:00:00Z' },
        'depois.jpg': { campoChave: 'depois', origem: 'CAMERA' as const, latitude: -3.1, longitude: -60 },
      };
      const r1 = registroLocal({
        id: 'r1',
        imagensLocais: ['antes.jpg', 'depois.jpg'],
        fotosMeta,
        imagensPorCampo: { antes: 1, depois: 1 },
        imagensHistorico: [{ uuid: 'img-antiga', campoChave: 'antes', url: 'u' }],
      });
      mockListarRegistrosLocais.mockResolvedValueOnce([r1]).mockResolvedValue([{ ...r1, servidorId: 'srv-r1' }]);
      mockCriarRegistro.mockResolvedValue({ id: 'srv-r1' } as any);
      mockEnviarImagemRegistro.mockResolvedValue({ bytes: 10 });

      await processarFilaEnvio('usuario-1');

      expect(mockCriarRegistro.mock.calls[0][0]).toMatchObject({
        imagensAEnviar: 2,
        imagensPorCampo: { antes: 1, depois: 1 },
        imagensHistorico: [{ uuid: 'img-antiga', campoChave: 'antes' }],
      });
      expect(mockEnviarImagemRegistro).toHaveBeenCalledWith('servidor-1', 'srv-r1', 'antes.jpg', 'r0:0', fotosMeta['antes.jpg']);
      expect(mockEnviarImagemRegistro).toHaveBeenCalledWith('servidor-1', 'srv-r1', 'depois.jpg', 'r1:1', fotosMeta['depois.jpg']);
    });

    it('foto recusada de vez não trava as outras nem o check-out', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([
        visitaLocal({ servidorId: 'servidor-1', status: 'FINALIZADA_LOCAL', latitudeFim: -3.1, longitudeFim: -60.0 }),
      ]);
      mockListarRegistrosLocais.mockResolvedValue([
        registroLocal({ id: 'r1', servidorId: 'srv-r1', imagensLocais: ['a.jpg', 'b.jpg'] }),
      ]);
      mockEnviarImagemRegistro
        .mockRejectedValueOnce({ isAxiosError: true, response: { status: 422, data: { message: 'Arquivo inválido.' } } })
        .mockResolvedValueOnce({ bytes: 1000 });
      mockEhErroTransitorio.mockReturnValue(false);
      mockFinalizarVisita.mockResolvedValue({} as any);

      await processarFilaEnvio('usuario-1');

      expect(mockMarcarImagemEnviada).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }), 'a.jpg', 'Arquivo inválido.');
      expect(mockMarcarImagemEnviada).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }), 'b.jpg');
      expect(mockFinalizarVisita).toHaveBeenCalled();
    });
  });

  describe('checkout', () => {
    it('só tenta quando a visita local está FINALIZADA_LOCAL', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([
        visitaLocal({ servidorId: 'servidor-1', status: 'CHECKIN_ENVIADO' }),
      ]);

      await processarFilaEnvio('usuario-1');

      expect(mockFinalizarVisita).not.toHaveBeenCalled();
    });

    it('sucesso: exclui a cópia local e conta', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([
        visitaLocal({ servidorId: 'servidor-1', status: 'FINALIZADA_LOCAL', latitudeFim: -3.2, longitudeFim: -60.1 }),
      ]);
      mockFinalizarVisita.mockResolvedValue({} as any);

      const resultado = await processarFilaEnvio('usuario-1');

      // 4º argumento = hora do campo (docs/51); visita sem fimEm local manda null e o servidor usa a chegada.
      expect(mockFinalizarVisita).toHaveBeenCalledWith('servidor-1', -3.2, -60.1, null, null, false);
      expect(mockExcluirVisitaLocalCompleta).toHaveBeenCalledWith('visita-1', 'checkout-confirmado');
      expect(resultado.checkoutsConfirmados).toBe(1);
    });

    it('falha: registra o erro e NÃO exclui a cópia local (tenta de novo depois)', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([
        visitaLocal({ servidorId: 'servidor-1', status: 'FINALIZADA_LOCAL', latitudeFim: -3.2, longitudeFim: -60.1 }),
      ]);
      mockFinalizarVisita.mockRejectedValue(new Error('offline'));
      mockEhErroDeRede.mockReturnValue(true);

      const resultado = await processarFilaEnvio('usuario-1');

      expect(mockAtualizarErroVisita).toHaveBeenCalledWith('visita-1', expect.stringContaining('Sem conexão'));
      expect(mockExcluirVisitaLocalCompleta).not.toHaveBeenCalled();
      expect(resultado.checkoutsConfirmados).toBe(0);
    });
  });

  describe('proteção contra passada concorrente (docs/51 §3.1)', () => {
    it('uma segunda chamada no meio não roda junto, mas também não se perde: vira outra passada na sequência', async () => {
      let liberarPrimeira!: () => void;
      const travaPrimeira = new Promise<boolean>((resolve) => {
        liberarPrimeira = () => resolve(true);
      });
      mockEstaOnline.mockReturnValueOnce(travaPrimeira);
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([]);

      const primeira = processarFilaEnvio('usuario-1');
      const segunda = await processarFilaEnvio('usuario-1'); // não roda junto: nem checa a rede

      expect(segunda.checkoutsConfirmados).toBe(0);
      expect(mockEstaOnline).toHaveBeenCalledTimes(1);

      liberarPrimeira();
      await primeira;
      // A primeira, ao terminar, rodou a passada que tinha sido pedida no meio.
      expect(mockEstaOnline).toHaveBeenCalledTimes(2);
    });

    it('checkout tocado enquanto o check-in ainda sobe é enviado na mesma chamada, sem esperar outro gatilho', async () => {
      let liberarCheckin!: () => void;
      mockIniciarVisita.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            liberarCheckin = () => resolve({ id: 'servidor-1' } as any);
          }),
      );
      const aberta = visitaLocal();
      const finalizada = visitaLocal({ servidorId: 'servidor-1', status: 'FINALIZADA_LOCAL', latitudeFim: -3.1, longitudeFim: -60.0, fimEm: '2026-09-24T11:00:00.000Z' });
      // 1ª passada lê a visita ainda aberta; a passada extra já a lê finalizada.
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValueOnce([aberta]).mockResolvedValue([finalizada]);
      mockLerVisitaLocal.mockResolvedValue(visitaLocal({ servidorId: 'servidor-1', status: 'CHECKIN_ENVIADO' }));
      mockFinalizarVisita.mockResolvedValue({} as any);

      const primeira = processarFilaEnvio('usuario-1');
      await Promise.resolve();
      await processarFilaEnvio('usuario-1'); // o "Finalizar" do promotor, no meio do envio do check-in
      liberarCheckin();
      const resultado = await primeira;

      expect(mockFinalizarVisita).toHaveBeenCalledWith('servidor-1', -3.1, -60.0, '2026-09-24T11:00:00.000Z', null, false);
      expect(resultado.visitasEnviadas).toBe(1);
      expect(resultado.checkoutsConfirmados).toBe(1);
    });
  });

  describe('hora do campo (docs/51 Fase 2)', () => {
    it('check-in, registro e checkout levam a hora em que o promotor fez, não a do envio', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ inicioEm: '2026-09-24T10:00:00.000Z' })]);
      mockIniciarVisita.mockResolvedValue({ id: 'servidor-1' } as any);
      mockLerVisitaLocal.mockResolvedValue(
        visitaLocal({ servidorId: 'servidor-1', status: 'FINALIZADA_LOCAL', latitudeFim: -3.1, longitudeFim: -60.0, fimEm: '2026-09-24T10:45:00.000Z' }),
      );
      mockListarRegistrosLocais.mockResolvedValue([registroLocal({ criadoEm: '2026-09-24T10:20:00.000Z' })]);
      mockCriarRegistro.mockResolvedValue({ id: 'r' } as any);
      mockFinalizarVisita.mockResolvedValue({} as any);

      await processarFilaEnvio('usuario-1');

      expect(mockIniciarVisita).toHaveBeenCalledWith(expect.objectContaining({ inicio_em: '2026-09-24T10:00:00.000Z' }));
      expect(mockCriarRegistro).toHaveBeenCalledWith(expect.objectContaining({ criadoEm: '2026-09-24T10:20:00.000Z' }));
      expect(mockFinalizarVisita).toHaveBeenCalledWith('servidor-1', -3.1, -60.0, '2026-09-24T10:45:00.000Z', null, false);
    });
  });

  describe('checkout pela saída detectada (docs/92)', () => {
    const finalizada = (overrides: Partial<VisitaLocal> = {}) =>
      visitaLocal({ servidorId: 'servidor-1', status: 'FINALIZADA_LOCAL', latitudeFim: -3.1, longitudeFim: -60.0, fimEm: '2026-09-24T11:19:00.000Z', ...overrides });

    it('manda o pedido de usar a saída detectada que o promotor escolheu', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([finalizada({ usarSaidaDetectada: true })]);
      mockLerVisitaLocal.mockResolvedValue(finalizada({ usarSaidaDetectada: true }));
      mockListarRegistrosLocais.mockResolvedValue([]);
      mockFinalizarVisita.mockResolvedValue({} as any);

      await processarFilaEnvio('usuario-1');

      expect(mockFinalizarVisita).toHaveBeenCalledWith('servidor-1', -3.1, -60.0, '2026-09-24T11:19:00.000Z', null, true);
      expect(mockExcluirVisitaLocalCompleta).toHaveBeenCalledWith('visita-1', 'checkout-confirmado');
    });

    it('recusado fora do raio: reabre a visita com o motivo em vez de tentar pra sempre', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([finalizada()]);
      mockLerVisitaLocal.mockResolvedValue(finalizada());
      mockListarRegistrosLocais.mockResolvedValue([]);
      mockFinalizarVisita.mockRejectedValue({
        isAxiosError: true,
        response: { status: 422, data: { message: 'Você está a 7,2 km da loja.', fora_do_raio: true } },
      });

      await processarFilaEnvio('usuario-1');

      expect(mockReabrirVisitaLocal).toHaveBeenCalledWith('visita-1');
      expect(mockAtualizarErroVisita).toHaveBeenCalledWith('visita-1', 'Você está a 7,2 km da loja.');
      expect(mockExcluirVisitaLocalCompleta).not.toHaveBeenCalled();
    });

    it('visita do vendedor (docs/161): o check-out leva os cientes e o desfecho guardados na visita', async () => {
      const comEncerramento = finalizada({
        encerramento: {
          ciencias: [{ uuid: 'c-1', registroId: 'r-1', motivo: 'Cliente não quis', cienteEm: '2026-12-08T12:00:00.000Z' }],
          desfecho: { tipo: 'NAO_VENDA', motivoNaoCompraId: 'm-1', detalhe: 'Comprador ausente', coleta: null, observacao: null, em: '2026-12-08T12:01:00.000Z' },
        },
      });
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([comEncerramento]);
      mockLerVisitaLocal.mockResolvedValue(comEncerramento);
      mockListarRegistrosLocais.mockResolvedValue([]);
      mockFinalizarVisita.mockResolvedValue({} as any);

      await processarFilaEnvio('usuario-1');

      const args = mockFinalizarVisita.mock.calls[0];
      expect(args[6]).toEqual({
        ciencias: [{ uuid: 'c-1', registro_id: 'r-1', motivo: 'Cliente não quis', ciente_em: '2026-12-08T12:00:00.000Z', criado_offline: true }],
        desfecho: { tipo: 'NAO_VENDA', motivo_nao_compra_id: 'm-1', em: '2026-12-08T12:01:00.000Z' },
      });
      expect(mockExcluirVisitaLocalCompleta).toHaveBeenCalledWith('visita-1', 'checkout-confirmado');
    });

    it('BLOQUEIA com ocorrência nova no servidor (docs/154 §5): reabre a visita para dar ciente', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([finalizada()]);
      mockLerVisitaLocal.mockResolvedValue(finalizada());
      mockListarRegistrosLocais.mockResolvedValue([]);
      mockFinalizarVisita.mockRejectedValue({
        isAxiosError: true,
        response: { status: 422, data: { message: 'Dê ciente na ocorrência da loja antes de encerrar a visita.', ciencias_pendentes: { total: 1 } } },
      });

      await processarFilaEnvio('usuario-1');

      expect(mockReabrirVisitaLocal).toHaveBeenCalledWith('visita-1');
      expect(mockAtualizarErroVisita).toHaveBeenCalledWith('visita-1', 'Dê ciente na ocorrência da loja antes de encerrar a visita.');
      expect(mockExcluirVisitaLocalCompleta).not.toHaveBeenCalled();
    });

    const pedidoNaFila = (overrides: Partial<PedidoLocal> = {}) =>
      ({ id: 'ped-1', status: 'PENDENTE', visitaLocalId: 'visita-1', visitaServidorId: null, itens: [], total: 0, orcamento: null, ...overrides }) as unknown as PedidoLocal;

    it('pedido da visita na fila (docs/161): sobe ANTES do checkout, para o servidor achar a ruptura no pedido', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([finalizada()]);
      mockLerVisitaLocal.mockResolvedValue(finalizada());
      mockEnviarPedidosVendaPendentes.mockImplementation(async (_u, daVisita) => {
        if (daVisita) mockListarPedidosLocais.mockResolvedValue([]); // enviado: saiu da fila
        return { enviados: daVisita ? 1 : 0, comErro: 0 };
      });
      mockListarPedidosLocais.mockResolvedValue([pedidoNaFila()]);
      mockFinalizarVisita.mockResolvedValue({} as any);

      const resultado = await processarFilaEnvio('usuario-1');

      expect(mockEnviarPedidosVendaPendentes).toHaveBeenNthCalledWith(1, 'usuario-1', { id: 'visita-1', servidorId: 'servidor-1' });
      expect(mockEnviarPedidosVendaPendentes.mock.invocationCallOrder[0]).toBeLessThan(mockFinalizarVisita.mock.invocationCallOrder[0]);
      expect(resultado.pedidosEnviados).toBe(1);
      expect(resultado.checkoutsConfirmados).toBe(1);
    });

    it('pedido da visita que não subiu (rede caiu): o checkout espera a próxima passada em vez de voltar 422', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([finalizada()]);
      mockLerVisitaLocal.mockResolvedValue(finalizada());
      mockListarPedidosLocais.mockResolvedValue([pedidoNaFila({ visitaLocalId: null, visitaServidorId: 'servidor-1' } as Partial<PedidoLocal>)]);

      await processarFilaEnvio('usuario-1');

      expect(mockFinalizarVisita).not.toHaveBeenCalled();
      expect(mockReabrirVisitaLocal).not.toHaveBeenCalled();
      expect(mockExcluirVisitaLocalCompleta).not.toHaveBeenCalled();
    });

    it('pedido recusado (ERRO) ou de outra visita não segura o checkout', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([finalizada()]);
      mockLerVisitaLocal.mockResolvedValue(finalizada());
      mockListarPedidosLocais.mockResolvedValue([pedidoNaFila({ status: 'ERRO' }), pedidoNaFila({ id: 'ped-2', visitaLocalId: 'outra' })]);
      mockFinalizarVisita.mockResolvedValue({} as any);

      await processarFilaEnvio('usuario-1');

      expect(mockFinalizarVisita).toHaveBeenCalledTimes(1);
    });
  });

  describe('o que ainda falta enviar', () => {
    it('conta check-in não aceito, registro pendente e checkout não confirmado; ignora aberta já enviada e rejeitada', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([
        visitaLocal({ id: 'a' }), // check-in não aceito
        visitaLocal({ id: 'b', servidorId: 's-b', status: 'FINALIZADA_LOCAL' }), // checkout pendente
        visitaLocal({ id: 'c', servidorId: 's-c', status: 'CHECKIN_ENVIADO' }), // registro pendente
        visitaLocal({ id: 'd', servidorId: 's-d', status: 'CHECKIN_ENVIADO' }), // aberta, tudo enviado
        visitaLocal({ id: 'e', status: 'REJEITADA' }),
      ]);
      mockListarRegistrosLocais.mockImplementation(async (id) =>
        id === 'c' ? [registroLocal({ visitaLocalId: 'c' })] : [registroLocal({ visitaLocalId: String(id), status: 'ENVIADO' } as any)],
      );

      expect(await contarPendenciasEnvio('usuario-1')).toBe(3);
    });

    it('conta lido/confirmado de comunicado ainda na fila (docs/159): a retentativa reagenda', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([]);
      (jest.requireMock('./filaComunicados').contarAcoesComunicadosPendentes as jest.Mock).mockResolvedValueOnce(2);
      expect(await contarPendenciasEnvio('usuario-1')).toBe(2);
    });

    it('conta lida/não lida da central de notificações ainda na fila (Praxis #602)', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([]);
      (jest.requireMock('./filaNotificacoes').contarNotificacoesPendentes as jest.Mock).mockResolvedValueOnce(3);
      expect(await contarPendenciasEnvio('usuario-1')).toBe(3);
    });

    it('conta o material de apoio lido sem internet (tarefa #604)', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([]);
      (jest.requireMock('./filaMaterialApoio').contarAcoesMaterialPendentes as jest.Mock).mockResolvedValueOnce(3);
      expect(await contarPendenciasEnvio('usuario-1')).toBe(3);
    });
  });

  describe('retentativa automática (docs/51 §3.2)', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
      desligarRetentativaAutomatica();
      jest.useRealTimers();
    });

    async function esperarPassada() {
      // Deixa as promises da passada (mocks resolvidos) e o agendamento rodarem.
      for (let i = 0; i < 40; i++) await Promise.resolve();
    }

    it('com pendência, tenta de novo sozinha com espera crescente (15 s, 30 s...)', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal()]);
      mockIniciarVisita.mockRejectedValue(new Error('rede'));
      mockEhErroTransitorio.mockReturnValue(true);
      mockEhErroDeRede.mockReturnValue(true);

      ligarRetentativaAutomatica('usuario-1');
      await esperarPassada();
      expect(mockIniciarVisita).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(ESPERAS_RETENTATIVA_MS[0] - 1);
      await esperarPassada();
      expect(mockIniciarVisita).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(1);
      await esperarPassada();
      expect(mockIniciarVisita).toHaveBeenCalledTimes(2);

      // Sem progresso: a próxima espera é a seguinte da escada.
      jest.advanceTimersByTime(ESPERAS_RETENTATIVA_MS[0]);
      await esperarPassada();
      expect(mockIniciarVisita).toHaveBeenCalledTimes(2);
      jest.advanceTimersByTime(ESPERAS_RETENTATIVA_MS[1] - ESPERAS_RETENTATIVA_MS[0]);
      await esperarPassada();
      expect(mockIniciarVisita).toHaveBeenCalledTimes(3);
    });

    it('fila vazia não agenda nada', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([]);

      ligarRetentativaAutomatica('usuario-1');
      await esperarPassada();
      expect(jest.getTimerCount()).toBe(0);
    });

    it('desligada (app em segundo plano), nenhum timer fica vivo', async () => {
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal()]);
      mockIniciarVisita.mockRejectedValue(new Error('rede'));
      mockEhErroTransitorio.mockReturnValue(true);

      ligarRetentativaAutomatica('usuario-1');
      await esperarPassada();
      expect(jest.getTimerCount()).toBe(1);

      desligarRetentativaAutomatica();
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  describe('eventos', () => {
    it('sempre dispara ATUALIZADA; só dispara SERVIDOR_MUDOU quando algo foi confirmado', async () => {
      const atualizada = jest.fn();
      const servidorMudou = jest.fn();
      filaEnvioEvents.addEventListener(FILA_ENVIO_ATUALIZADA_EVENT, atualizada);
      filaEnvioEvents.addEventListener(FILA_ENVIO_SERVIDOR_MUDOU_EVENT, servidorMudou);

      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([]);
      await processarFilaEnvio('usuario-1');

      expect(atualizada).toHaveBeenCalledTimes(1);
      expect(servidorMudou).not.toHaveBeenCalled();

      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ servidorId: 'servidor-1' })]);
      mockListarRegistrosLocais.mockResolvedValue([registroLocal()]);
      mockCriarRegistro.mockResolvedValue({ id: 'x' } as any);
      await processarFilaEnvio('usuario-1');

      expect(servidorMudou).toHaveBeenCalledTimes(1);

      filaEnvioEvents.removeEventListener(FILA_ENVIO_ATUALIZADA_EVENT, atualizada);
      filaEnvioEvents.removeEventListener(FILA_ENVIO_SERVIDOR_MUDOU_EVENT, servidorMudou);
    });

    it('passada que só mandou etapa de plano de ação dispara SERVIDOR_MUDOU (Minhas ações relê o servidor)', async () => {
      const servidorMudou = jest.fn();
      filaEnvioEvents.addEventListener(FILA_ENVIO_SERVIDOR_MUDOU_EVENT, servidorMudou);
      mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([]);
      (enviarAcoesPlanoPendentes as jest.Mock).mockResolvedValueOnce({ enviadas: 1, comErro: 0 });

      const resultado = await processarFilaEnvio('usuario-1');

      expect(resultado.acoesPlanoEnviadas).toBe(1);
      expect(servidorMudou).toHaveBeenCalledTimes(1);
      filaEnvioEvents.removeEventListener(FILA_ENVIO_SERVIDOR_MUDOU_EVENT, servidorMudou);
    });
  });
});

// docs/83 — resposta ao "ainda está lá?" sai depois do registro do formulário e antes do checkout.
describe('respostas de acompanhamento', () => {
  const resposta = (registroLocalId: string | null) => ({
    id: 'resp-1',
    visitaLocalId: 'visita-1',
    acompanhamentoUuid: 'acomp-1',
    resposta: 'CONTINUA' as const,
    registroLocalId,
    status: 'PENDENTE' as const,
    erro: null,
    criadoEm: '2026-09-24T10:05:00.000Z',
  });

  it('espera o registro do formulário e não faz checkout antes', async () => {
    const visita = visitaLocal({ servidorId: 'srv-1', status: 'FINALIZADA_LOCAL' });
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visita]);
    // Registro de "continua" falhou por rede: continua PENDENTE.
    mockListarRegistrosLocais.mockResolvedValue([registroLocal({ id: 'reg-1', status: 'PENDENTE' })]);
    mockCriarRegistro.mockRejectedValue(new Error('rede'));
    mockEhErroTransitorio.mockReturnValue(true);
    mockListarRespostasDaVisita.mockResolvedValue([resposta('reg-1')]);

    await processarFilaEnvio('usuario-1');

    expect(mockResponderAcompanhamento).not.toHaveBeenCalled();
    expect(mockFinalizarVisita).not.toHaveBeenCalled();
  });

  it('manda a resposta com o registro do servidor e depois o checkout', async () => {
    const visita = visitaLocal({ servidorId: 'srv-1', status: 'FINALIZADA_LOCAL' });
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visita]);
    mockListarRegistrosLocais.mockResolvedValue([registroLocal({ id: 'reg-1', status: 'ENVIADO', servidorId: 'reg-srv' })]);
    mockListarRespostasDaVisita.mockResolvedValue([resposta('reg-1')]);
    mockResponderAcompanhamento.mockResolvedValue();
    mockFinalizarVisita.mockResolvedValue({} as never);

    await processarFilaEnvio('usuario-1');

    expect(mockResponderAcompanhamento).toHaveBeenCalledWith('srv-1', 'acomp-1', expect.objectContaining({ registro_uuid: 'reg-srv', idempotency_key: 'resp-1' }));
    expect(mockMarcarRespostaEnviada).toHaveBeenCalledWith('resp-1');
    expect(mockFinalizarVisita).toHaveBeenCalled();
  });
});


// docs/186 — respostas da aba Pendências: num lote, antes do checkout; recusa não trava a visita.
describe('respostas da aba Pendências', () => {
  const conferencia = (id: string) => ({
    id,
    visitaLocalId: 'visita-1',
    registroUuid: `alerta-${id}`,
    resposta: 'RESOLVIDO' as const,
    pedido: '48213',
    status: 'PENDENTE' as const,
    erro: null,
    criadoEm: '2026-12-21T10:05:00.000Z',
  });

  it('manda o lote com a visita do servidor e depois o checkout; recusada vai com o motivo', async () => {
    const visita = visitaLocal({ servidorId: 'srv-1', status: 'FINALIZADA_LOCAL' });
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visita]);
    mockListarConferenciasDaVisita.mockResolvedValue([conferencia('c1'), conferencia('c2')]);
    enviarConferencias.mockResolvedValue([
      { uuid: 'c1', registro_id: 'alerta-c1', situacao: 'REGISTRADO' },
      { uuid: 'c2', registro_id: 'alerta-c2', situacao: 'IGNORADO', motivo: 'Alerta não encontrado.' },
    ]);
    mockFinalizarVisita.mockResolvedValue({} as never);

    await processarFilaEnvio('usuario-1');

    expect(enviarConferencias).toHaveBeenCalledWith([
      expect.objectContaining({ uuid: 'c1', registro_id: 'alerta-c1', visita_id: 'srv-1', resposta: 'RESOLVIDO', pedido: '48213' }),
      expect.objectContaining({ uuid: 'c2' }),
    ]);
    expect(marcarConferenciaEnviada).toHaveBeenCalledWith('c1', null);
    expect(marcarConferenciaEnviada).toHaveBeenCalledWith('c2', 'Alerta não encontrado.');
    expect(mockFinalizarVisita).toHaveBeenCalled();
  });

  it('falha de rede: para antes do checkout e tenta na próxima passada', async () => {
    const visita = visitaLocal({ servidorId: 'srv-1', status: 'FINALIZADA_LOCAL' });
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visita]);
    mockListarConferenciasDaVisita.mockResolvedValue([conferencia('c1')]);
    enviarConferencias.mockRejectedValue(new Error('rede'));
    mockEhErroTransitorio.mockReturnValue(true);

    await processarFilaEnvio('usuario-1');

    expect(marcarConferenciaEnviada).not.toHaveBeenCalled();
    expect(mockFinalizarVisita).not.toHaveBeenCalled();
  });
});

// docs/128 P1 — checkout confirmado: a OS fica guardada no aparelho e a Agenda é relida (o card não
// pode voltar a oferecer check-in numa OS que já acabou).
describe('checkout confirmado (docs/128 P1)', () => {
  const { marcarOsConcluidaLocal } = jest.requireMock('./db/osConcluidasLocal') as { marcarOsConcluidaLocal: jest.Mock };
  const { QueryClient } = jest.requireActual('@tanstack/react-query') as typeof import('@tanstack/react-query');
  const { recarregarConsultasDoServidor } = jest.requireActual('./consultasDoServidor') as typeof import('./consultasDoServidor');

  const finalizada = (ordemServicoId: string | null) =>
    visitaLocal({ servidorId: 'servidor-1', status: 'FINALIZADA_LOCAL', latitudeFim: -3.2, longitudeFim: -60.1, ordemServicoId });

  it('guarda a OS da visita como concluída no aparelho', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([finalizada('os-6580')]);
    mockFinalizarVisita.mockResolvedValue({} as any);

    await processarFilaEnvio('usuario-1');

    expect(marcarOsConcluidaLocal).toHaveBeenCalledWith('usuario-1', 'os-6580', 'pdv-1');
  });

  it('vale a OS que o servidor devolveu no checkout, quando vem (reenvio de visita já encerrada)', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([finalizada('os-local')]);
    mockFinalizarVisita.mockResolvedValue({ status: 'FINALIZADA', ordem_servico: { id: 'os-servidor' } } as any);

    await processarFilaEnvio('usuario-1');

    expect(marcarOsConcluidaLocal).toHaveBeenCalledWith('usuario-1', 'os-servidor', 'pdv-1');
  });

  // Revisão: a resposta normal do checkout (VisitaResource sem `ordemServico` carregado) não traz a
  // OS; o servidor pode ter ligado a visita a outra OS no check-in (OrdemDoCheckin).
  it('resposta sem OS: vale a que o servidor ligou no check-in, não a que o app mandou', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([{ ...finalizada('os-X-vencida'), ordemServicoServidorId: 'os-Y-do-dia' }]);
    mockFinalizarVisita.mockResolvedValue({ id: 'servidor-1', status: 'FINALIZADA' } as any);

    await processarFilaEnvio('usuario-1');

    expect(marcarOsConcluidaLocal).toHaveBeenCalledTimes(1);
    expect(marcarOsConcluidaLocal).toHaveBeenCalledWith('usuario-1', 'os-Y-do-dia', 'pdv-1');
  });

  it('servidor não ligou OS nenhuma no check-in: não marca a OS que o app tinha mandado', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([{ ...finalizada('os-X'), ordemServicoServidorId: null }]);
    mockFinalizarVisita.mockResolvedValue({ id: 'servidor-1', status: 'FINALIZADA' } as any);

    await processarFilaEnvio('usuario-1');

    expect(marcarOsConcluidaLocal).not.toHaveBeenCalled();
  });

  it('visita cancelada pelo gestor antes do checkout chegar: a OS volta a ficar pendente, não marca', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([{ ...finalizada('os-X'), ordemServicoServidorId: 'os-X' }]);
    mockFinalizarVisita.mockResolvedValue({ id: 'servidor-1', status: 'CANCELADA', ordem_servico: { id: 'os-X' } } as any);

    expect((await processarFilaEnvio('usuario-1')).checkoutsConfirmados).toBe(1);
    expect(marcarOsConcluidaLocal).not.toHaveBeenCalled();
  });

  it('o check-in confirmado guarda a OS que o servidor ligou (ou que ligou nenhuma)', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ ordemServicoId: 'os-X' })]);
    mockIniciarVisita.mockResolvedValue({ id: 'servidor-9', ordem_servico: { id: 'os-Y' } } as any);
    await processarFilaEnvio('usuario-1');
    expect(mockMarcarCheckinEnviado).toHaveBeenCalledWith('visita-1', 'servidor-9', 'os-Y');

    mockMarcarCheckinEnviado.mockClear();
    mockIniciarVisita.mockResolvedValue({ id: 'servidor-9', ordem_servico: null } as any);
    await processarFilaEnvio('usuario-1');
    expect(mockMarcarCheckinEnviado).toHaveBeenCalledWith('visita-1', 'servidor-9', null);
  });

  it('visita sem OS não marca nada; falha ao guardar não desfaz o checkout', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([finalizada(null)]);
    mockFinalizarVisita.mockResolvedValue({} as any);
    expect((await processarFilaEnvio('usuario-1')).checkoutsConfirmados).toBe(1);
    expect(marcarOsConcluidaLocal).not.toHaveBeenCalled();

    marcarOsConcluidaLocal.mockRejectedValueOnce(new Error('disco cheio'));
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([finalizada('os-1')]);
    expect((await processarFilaEnvio('usuario-1')).checkoutsConfirmados).toBe(1);
    expect(mockExcluirVisitaLocalCompleta).toHaveBeenCalledWith('visita-1', 'checkout-confirmado');
  });

  it('o checkout confirmado invalida a Agenda (todas as janelas)', async () => {
    const queryClient = new QueryClient();
    const hoje = ['ordens-servico-agenda', { prazoDe: '2026-11-25', prazoAte: '2026-11-25' }];
    const semana = ['ordens-servico-agenda', { prazoDe: '2026-11-23', prazoAte: '2026-11-29' }];
    queryClient.setQueryData(hoje, [{ id: 'os-6580', status: 'PENDENTE' }]);
    queryClient.setQueryData(semana, [{ id: 'os-6580', status: 'PENDENTE' }]);
    // Mesmo assinante do MainTabs (useAoServidorMudarPelaFila).
    const aoMudar = () => recarregarConsultasDoServidor(queryClient);
    filaEnvioEvents.addEventListener(FILA_ENVIO_SERVIDOR_MUDOU_EVENT, aoMudar);

    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([finalizada('os-6580')]);
    mockFinalizarVisita.mockResolvedValue({} as any);
    await processarFilaEnvio('usuario-1');
    filaEnvioEvents.removeEventListener(FILA_ENVIO_SERVIDOR_MUDOU_EVENT, aoMudar);

    expect(queryClient.getQueryState(hoje)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(semana)?.isInvalidated).toBe(true);
    queryClient.clear();
  });

  it('checkout que falhou não invalida a Agenda', async () => {
    const queryClient = new QueryClient();
    const chave = ['ordens-servico-agenda', { prazoDe: '2026-11-25', prazoAte: '2026-11-25' }];
    queryClient.setQueryData(chave, []);
    const aoMudar = () => recarregarConsultasDoServidor(queryClient);
    filaEnvioEvents.addEventListener(FILA_ENVIO_SERVIDOR_MUDOU_EVENT, aoMudar);

    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([finalizada('os-6580')]);
    mockFinalizarVisita.mockRejectedValue(new Error('offline'));
    mockEhErroDeRede.mockReturnValue(true);
    await processarFilaEnvio('usuario-1');
    filaEnvioEvents.removeEventListener(FILA_ENVIO_SERVIDOR_MUDOU_EVENT, aoMudar);

    expect(queryClient.getQueryState(chave)?.isInvalidated).toBe(false);
    expect(marcarOsConcluidaLocal).not.toHaveBeenCalled();
    queryClient.clear();
  });
});

// docs/128 P2 — check-in em OS que já não estava pendente, com CHECKIN_OS_NAO_PENDENTE = VISITA_AVULSA:
// o servidor grava a visita avulsa (201 com `visita_avulsa`) e o aparelho segue com ela, sem a OS.
describe('visita gravada avulsa pelo servidor (docs/128 P2)', () => {
  const { marcarVisitaAvulsa, vincularOsReaberta } = jest.requireMock('./db/filaVisitas') as {
    marcarVisitaAvulsa: jest.Mock;
    vincularOsReaberta: jest.Mock;
  };
  const { marcarOsConcluidaLocal } = jest.requireMock('./db/osConcluidasLocal') as { marcarOsConcluidaLocal: jest.Mock };
  const avulsa = (status: string) => ({
    motivo: 'OS_NAO_PENDENTE' as const,
    mensagem: 'Esta ordem de serviço já não estava pendente. A visita foi gravada como avulsa, sem a OS.',
    ordem_servico: { id: 'os-6580', status },
  });

  it('caso Mikaely: check-in que saiu offline com a OS concluída vira avulsa; registros e checkout seguem, nada recusado', async () => {
    // Visita finalizada sem sinal, ligada à OS 6580 (Agenda em cache), com um registro na fila.
    const naFila = visitaLocal({ ordemServicoId: 'os-6580', ordemServicoEscolhida: true, status: 'FINALIZADA_LOCAL', latitudeFim: -3.2, longitudeFim: -60.1 });
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([naFila]);
    mockIniciarVisita.mockResolvedValue({ id: 'servidor-1', ordem_servico: null, visita_avulsa: avulsa('CONCLUIDA') } as any);
    // Como o SQLite fica depois de marcarVisitaAvulsa + marcarCheckinEnviado.
    mockLerVisitaLocal.mockResolvedValue({
      ...naFila,
      servidorId: 'servidor-1',
      ordemServicoId: null,
      osEncerradaId: 'os-6580',
      ordemServicoServidorId: null,
      avisoAvulsa: 'A OS desta visita já estava concluída; ela foi registrada como visita avulsa.',
    });
    mockListarRegistrosLocais.mockResolvedValue([registroLocal()]);
    mockCriarRegistro.mockResolvedValue({ id: 'registro-servidor-1' } as any);
    mockFinalizarVisita.mockResolvedValue({ id: 'servidor-1', status: 'FINALIZADA' } as any);

    const resultado = await processarFilaEnvio('usuario-1');

    expect(mockIniciarVisita).toHaveBeenCalledWith(expect.objectContaining({ ordem_servico_uuid: 'os-6580', ordem_servico_escolhida: true, idempotency_key: 'visita-1' }));
    expect(marcarVisitaAvulsa).toHaveBeenCalledWith('visita-1', 'A OS desta visita já estava concluída; ela foi registrada como visita avulsa.');
    // A conversão é gravada antes do check-in: se o app morrer no meio, o reenvio (mesma chave) refaz.
    expect(marcarVisitaAvulsa.mock.invocationCallOrder[0]).toBeLessThan(mockMarcarCheckinEnviado.mock.invocationCallOrder[0]);
    expect(mockMarcarCheckinEnviado).toHaveBeenCalledWith('visita-1', 'servidor-1', null);
    expect(resultado.visitasRejeitadas).toBe(0);
    expect(mockMarcarVisitaRejeitada).not.toHaveBeenCalled();
    expect(mockDescartarRegistrosDaVisita).not.toHaveBeenCalled();
    expect(mockMarcarRegistroCriado).toHaveBeenCalledWith('registro-1', 'registro-servidor-1', false);
    expect(mockFinalizarVisita).toHaveBeenCalledWith('servidor-1', -3.2, -60.1, null, null, false);
    expect(resultado.checkoutsConfirmados).toBe(1);
    // A OS 6580 não foi concluída por esta visita: nada a marcar no aparelho.
    expect(marcarOsConcluidaLocal).not.toHaveBeenCalled();
  });

  it('o aviso segue a situação da OS (cancelada) e, sem situação conhecida, a mensagem do servidor', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ ordemServicoId: 'os-6580' })]);
    mockLerVisitaLocal.mockResolvedValue(null);
    mockIniciarVisita.mockResolvedValue({ id: 'servidor-1', ordem_servico: null, visita_avulsa: avulsa('CANCELADA') } as any);
    await processarFilaEnvio('usuario-1');
    expect(marcarVisitaAvulsa).toHaveBeenLastCalledWith('visita-1', 'A OS desta visita foi cancelada; ela foi registrada como visita avulsa.');

    mockIniciarVisita.mockResolvedValue({ id: 'servidor-1', ordem_servico: null, visita_avulsa: avulsa('EM_ANDAMENTO') } as any);
    await processarFilaEnvio('usuario-1');
    expect(marcarVisitaAvulsa).toHaveBeenLastCalledWith('visita-1', avulsa('EM_ANDAMENTO').mensagem);
  });

  it('visita avulsa de quem só visita pela agenda: leva a OS encerrada no check-in, com a escolha do card', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ ordemServicoId: null, osEncerradaId: 'os-6580', ordemServicoEscolhida: true })]);
    mockLerVisitaLocal.mockResolvedValue(null);
    mockIniciarVisita.mockResolvedValue({ id: 'servidor-1', ordem_servico: null, visita_avulsa: avulsa('CONCLUIDA') } as any);

    await processarFilaEnvio('usuario-1');

    expect(mockIniciarVisita).toHaveBeenCalledWith(expect.objectContaining({ ordem_servico_uuid: 'os-6580', ordem_servico_escolhida: true }));
    expect(marcarVisitaAvulsa).toHaveBeenCalledWith('visita-1', expect.stringContaining('visita avulsa'));
    expect(vincularOsReaberta).not.toHaveBeenCalled();
  });

  it('o gestor reabriu a OS antes do envio: o servidor liga a visita a ela e o aparelho também', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ ordemServicoId: null, osEncerradaId: 'os-6580', ordemServicoEscolhida: true })]);
    mockLerVisitaLocal.mockResolvedValue(null);
    mockIniciarVisita.mockResolvedValue({ id: 'servidor-1', ordem_servico: { id: 'os-6580' } } as any);

    await processarFilaEnvio('usuario-1');

    expect(vincularOsReaberta).toHaveBeenCalledWith('visita-1', 'os-6580');
    expect(marcarVisitaAvulsa).not.toHaveBeenCalled();
    expect(mockMarcarCheckinEnviado).toHaveBeenCalledWith('visita-1', 'servidor-1', 'os-6580');
  });

  it('com RECUSAR o servidor devolve 422 e a visita fica REJEITADA, como antes', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal({ ordemServicoId: 'os-6580' })]);
    mockIniciarVisita.mockRejectedValue({ isAxiosError: true, response: { status: 422, data: { message: 'Esta ordem de serviço não está mais pendente.' } } });

    const resultado = await processarFilaEnvio('usuario-1');

    expect(resultado.visitasRejeitadas).toBe(1);
    expect(mockMarcarVisitaRejeitada).toHaveBeenCalledWith('visita-1', expect.any(String));
    expect(marcarVisitaAvulsa).not.toHaveBeenCalled();
  });
});

describe('docs/57 #11: sessão encerrada (401) no meio do envio não perde o que foi feito', () => {
  const sessaoEncerrada = { isAxiosError: true, response: { status: 401, data: { message: 'Unauthenticated.' } } };

  it('check-in com o token vencido: a visita NÃO vira REJEITADA e os registros NÃO são descartados', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal()]);
    mockIniciarVisita.mockRejectedValue(sessaoEncerrada);
    mockEhErroTransitorio.mockReturnValue(false);

    const resultado = await processarFilaEnvio('usuario-1');

    expect(mockMarcarVisitaRejeitada).not.toHaveBeenCalled();
    expect(mockDescartarRegistrosDaVisita).not.toHaveBeenCalled();
    expect(resultado.visitasRejeitadas).toBe(0);
    expect(mockAtualizarErroVisita).toHaveBeenCalledWith('visita-1', expect.stringContaining('entre de novo'));
  });

  it('registro com o token vencido: fica PENDENTE (não vira ERRO) e o checkout espera', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([
      visitaLocal({ servidorId: 'servidor-1', status: 'FINALIZADA_LOCAL', latitudeFim: -3.1, longitudeFim: -60.0 }),
    ]);
    mockListarRegistrosLocais.mockResolvedValue([registroLocal({ id: 'r1' }), registroLocal({ id: 'r2' })]);
    mockCriarRegistro.mockRejectedValue(sessaoEncerrada);
    mockEhErroTransitorio.mockReturnValue(false);

    const resultado = await processarFilaEnvio('usuario-1');

    expect(mockCriarRegistro).toHaveBeenCalledTimes(1);
    expect(mockMarcarRegistroComErro).not.toHaveBeenCalled();
    expect(resultado.registrosComErro).toBe(0);
    expect(mockFinalizarVisita).not.toHaveBeenCalled();
  });

  it('outra recusa 4xx continua sendo recusa (o 401 é a única exceção nova)', async () => {
    mockListarVisitasLocaisPendentesOuRejeitadas.mockResolvedValue([visitaLocal()]);
    mockIniciarVisita.mockRejectedValue({ isAxiosError: true, response: { status: 403, data: { message: 'Sem permissão.' } } });
    mockEhErroTransitorio.mockReturnValue(false);

    await processarFilaEnvio('usuario-1');

    expect(mockMarcarVisitaRejeitada).toHaveBeenCalledWith('visita-1', 'Sem permissão.');
  });
});
