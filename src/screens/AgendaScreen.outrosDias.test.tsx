// Tarefa #600: PROMOTOR_VE_AGENDA_OUTROS_DIAS. Ligado (padrão), a Agenda tem a faixa da semana e o
// subtítulo do dia escolhido; desligado, mostra só hoje: sem faixa, sem semana e sem roteiro previsto.

const mockAgenda = jest.fn();
const mockPrevista = jest.fn();
const mockOutrosDias = jest.fn();
const mockOutrosDiasCache = jest.fn();

jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (efeito: () => void) => useEffect(efeito, [efeito]) };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../components/BotaoNotificacoes', () => ({ BotaoNotificacoes: () => null }));
jest.mock('../components/FaixaSaidaDetectada', () => ({ FaixaSaidaDetectada: () => null }));
jest.mock('../components/SeloEnvioVisita', () => ({ SeloEnvioVisita: () => null }));
jest.mock('../components/inicio/BlocoMinhasAcoes', () => ({ BlocoMinhasAcoes: () => null }));
jest.mock('../components/FaixaSemana', () => ({ FaixaSemana: () => null }));
jest.mock('../lib/db/database', () => ({ obterUltimaSincronizacao: jest.fn(async () => null) }));
jest.mock('../lib/api/ordensServico', () => ({ listarOrdensServicoAgenda: (...a: unknown[]) => mockAgenda(...a) }));
jest.mock('../lib/api/agendaPrevista', () => ({ buscarAgendaPrevista: (...a: unknown[]) => mockPrevista(...a) }));
jest.mock('../lib/api/parametros', () => ({
  buscarRoteiroPorSequencia: jest.fn(async () => false),
  buscarPromotorVeAgendaOutrosDias: () => mockOutrosDias(),
  promotorVeAgendaOutrosDiasConhecido: () => undefined,
  lerPromotorVeAgendaOutrosDiasDoCache: () => mockOutrosDiasCache(),
}));
jest.mock('../lib/api/xp', () => ({ buscarPontuacaoHoje: jest.fn(async () => ({ visitas: [] })) }));
jest.mock('../lib/api/pontosVenda', () => ({ buscarPontoVenda: jest.fn(), listarPontosVenda: jest.fn(async () => ({ pontos_venda: [] })) }));
jest.mock('../lib/auth/AuthContext', () => ({
  useAuth: () => ({ usuario: { id: 'ana', nome: 'Ana', user_type: 'PROMOTOR', perfil: { id: 'p', nome: 'Promotor', permissoes: [] } } }),
}));
jest.mock('../lib/network', () => ({ useEstaOnline: () => true }));
jest.mock('../lib/useFilaEnvioAtualizada', () => ({
  usePendenciasEnvio: () => ({ pendentes: 0, ultimaTentativaEm: null }),
  useAoAtualizarFilaEnvio: () => {},
}));
jest.mock('../lib/visitaLocal', () => ({ buscarVisitaEmAndamento: jest.fn(async () => null) }));
jest.mock('../lib/statusEnvioVisita', () => ({
  useSelosEnvio: () => ({ porOrdemServico: new Map(), porPontoVenda: new Map(), visitaPorPontoVenda: new Map(), visitaPorOrdemServico: new Map() }),
  visitaParaAbrirDoCompromisso: () => null,
}));
jest.mock('../lib/db/osConcluidasLocal', () => ({ listarOsConcluidasLocal: async () => [] }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { FaixaSemana } from '../components/FaixaSemana';
import { rotuloDoDia, somarDias } from '../lib/agendaDias';
import { janelaAgenda } from '../lib/prazoAgenda';
import { AgendaScreen } from './AgendaScreen';

jest.setTimeout(30_000);

const hoje = janelaAgenda('hoje').prazoDe;
let tela: ReactTestRenderer;
let queryClient: QueryClient;

beforeEach(() => {
  mockAgenda.mockReset().mockResolvedValue([]);
  mockPrevista.mockReset().mockResolvedValue([]);
  mockOutrosDias.mockReset();
  mockOutrosDiasCache.mockReset().mockResolvedValue(null);
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});

afterEach(() => {
  act(() => tela?.unmount());
  queryClient.clear();
});

async function abrir() {
  await act(async () => {
    tela = create(
      <QueryClientProvider client={queryClient}>
        <AgendaScreen navigation={{ navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) } as never} route={{ key: 'k', name: 'Agenda' } as never} />
      </QueryClientProvider>,
    );
  });
  await act(async () => {});
  await act(async () => {});
}

function textos(): string[] {
  const juntar = (filhos: unknown): string =>
    Array.isArray(filhos) ? filhos.map(juntar).join('') : typeof filhos === 'string' || typeof filhos === 'number' ? String(filhos) : '';
  return tela.root.findAll((n: ReactTestInstance) => (n.type as unknown) === 'Text').map((n) => juntar(n.props.children));
}

const faixas = () => tela.root.findAllByType(FaixaSemana);
const buscouSemana = () => mockAgenda.mock.calls.some(([j]) => j.prazoDe !== hoje || j.prazoAte !== janelaAgenda('hoje').prazoAte);

it('ligado: faixa da semana, título "Agenda" e subtítulo só fora de hoje', async () => {
  mockOutrosDias.mockResolvedValue(true);
  await abrir();

  expect(faixas()).toHaveLength(1);
  expect(textos()).toContain('Agenda');
  expect(textos()).not.toContain(rotuloDoDia(hoje, hoje));
  expect(buscouSemana()).toBe(true);

  const ontem = somarDias(hoje, -1);
  await act(async () => faixas()[0].props.onSelecionar(ontem));
  await act(async () => {});

  expect(textos()).toContain('Agenda');
  expect(textos()).toContain(rotuloDoDia(ontem, hoje));
  expect(textos()).toContain('Voltar para hoje');
});

it('desligado: só hoje, sem faixa, sem a semana e sem o roteiro previsto', async () => {
  mockOutrosDias.mockResolvedValue(false);
  await abrir();

  expect(faixas()).toHaveLength(0);
  expect(textos()).toContain('Agenda');
  expect(textos()).not.toContain('Voltar para hoje');
  expect(textos().some((t) => t.startsWith('Hoje ·') || t.startsWith('Ontem ·'))).toBe(false);
  expect(textos()).toContain('Nada mais agendado pra hoje.');
  expect(mockPrevista).not.toHaveBeenCalled();
  expect(buscouSemana()).toBe(false);
});

it('desligado no cache do aparelho: a faixa não aparece enquanto a rede responde', async () => {
  mockOutrosDias.mockReturnValue(new Promise(() => {}));
  mockOutrosDiasCache.mockResolvedValue(false);
  await abrir();

  expect(faixas()).toHaveLength(0);
  expect(mockPrevista).not.toHaveBeenCalled();
  expect(buscouSemana()).toBe(false);
});

it('parâmetro sem resposta (sem rede e sem cache): vale o padrão, faixa e semana aparecem', async () => {
  mockOutrosDias.mockRejectedValue(new Error('sem rede'));
  mockOutrosDiasCache.mockResolvedValue(null);
  await abrir();

  expect(faixas()).toHaveLength(1);
  expect(buscouSemana()).toBe(true);
});
