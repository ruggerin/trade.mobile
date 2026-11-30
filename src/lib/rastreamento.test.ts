import { sincronizarRastreamento } from './rastreamento';

// Simula o registro de tarefas do Android (expo-task-manager): "está rodando?" e "parar" leem o
// mesmo registro, e cada chamada nativa leva um tempo. Dois "parar" em paralelo: o segundo não
// acha a tarefa e lança TaskNotFoundException (docs/126).
const mockNativo = { rodando: true, paradasRecusadas: 0, falhasAoLigar: 0, ligacoes: 0 };
const mockCofre = new Map<string, string>();
const mockEventos: { tipo: string; dados: Record<string, unknown> }[] = [];
const tick = () => new Promise((r) => setImmediate(r));

jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('expo-battery', () => ({}));
jest.mock('expo-constants', () => ({ __esModule: true, default: { executionEnvironment: 'standalone' }, ExecutionEnvironment: { StoreClient: 'storeClient' } }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockCofre.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => void mockCofre.set(k, v)),
  deleteItemAsync: jest.fn(async (k: string) => void mockCofre.delete(k)),
}));
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getBackgroundPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  hasServicesEnabledAsync: jest.fn(async () => true),
  getCurrentPositionAsync: jest.fn(() => new Promise(() => {})),
  hasStartedLocationUpdatesAsync: jest.fn(async () => {
    await tick();
    return mockNativo.rodando;
  }),
  stopLocationUpdatesAsync: jest.fn(async () => {
    await tick();
    if (!mockNativo.rodando) {
      mockNativo.paradasRecusadas++;
      throw new Error("Call to function 'ExpoLocation.stopLocationUpdatesAsync' has been rejected. → Caused by: expo.modules.taskManager.exceptions.TaskNotFoundException");
    }
    mockNativo.rodando = false;
  }),
  startLocationUpdatesAsync: jest.fn(async () => {
    await tick();
    if (mockNativo.falhasAoLigar > 0) {
      mockNativo.falhasAoLigar--;
      throw new Error('Falha simulada ao ligar');
    }
    mockNativo.rodando = true;
    mockNativo.ligacoes++;
  }),
}));
jest.mock('./api/parametros', () => ({
  buscarConfigRastreamento: jest.fn(async () => ({
    intervaloSegundos: 60, exigencia: 'OBRIGATORIO', jornada: null, folga: false, intervalo: null, coletarBateria: false, envioMinutos: 0,
  })),
}));
jest.mock('./filaLocalizacao', () => ({
  contarPosicoesPendentes: jest.fn(async () => 0),
  descarregarPosicoes: jest.fn(async () => 'OK'),
  encerrarFilaPosicoes: jest.fn(),
  guardarPosicoes: jest.fn(),
  guardarSituacao: jest.fn(),
}));
jest.mock('./cadenciaEnvio', () => ({ deveDescarregar: jest.fn(() => true) }));
jest.mock('./sentry', () => ({ reportarErro: jest.fn() }));
jest.mock('./diario', () => ({ registrarEvento: jest.fn((tipo: string, dados: Record<string, unknown>) => mockEventos.push({ tipo, dados })) }));

beforeEach(() => {
  Object.assign(mockNativo, { rodando: true, paradasRecusadas: 0, falhasAoLigar: 0, ligacoes: 0 });
  mockCofre.clear();
  mockEventos.length = 0;
  // A espera antes da nova tentativa não precisa passar de verdade no teste.
  jest.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void) => {
    fn();
    return 0;
  }) as unknown as typeof setTimeout);
});

afterEach(() => jest.restoreAllMocks());

describe('sincronizarRastreamento', () => {
  it('duas reavaliações ao mesmo tempo religam em fila, sem TaskNotFoundException', async () => {
    // Tarefa rodando com intervalo desconhecido: as duas decidem religar ao mesmo tempo.
    const [a, b] = await Promise.all([sincronizarRastreamento(), sincronizarRastreamento()]);

    expect([a.situacao, b.situacao]).toEqual(['ATIVO', 'ATIVO']);
    expect(mockNativo.paradasRecusadas).toBe(0);
    expect(mockNativo.rodando).toBe(true);
  });

  it('falha passageira ao ligar: tenta de novo, fica ativo e registra no diário', async () => {
    mockNativo.falhasAoLigar = 1;

    const estado = await sincronizarRastreamento();

    expect(estado.situacao).toBe('ATIVO');
    expect(mockEventos.map((e) => e.dados.recuperou)).toEqual([false, true]);
  });

  it('falha duas vezes: bloqueia com o erro e deixa as duas falhas registradas', async () => {
    mockNativo.falhasAoLigar = 2;

    const estado = await sincronizarRastreamento();

    expect(estado.situacao).toBe('FALHA_AO_INICIAR');
    expect(estado.detalhe).toBe('Falha simulada ao ligar');
    expect(mockEventos.filter((e) => e.tipo === 'rastreamento_falhou')).toHaveLength(2);
  });
});
