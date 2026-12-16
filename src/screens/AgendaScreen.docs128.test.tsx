// docs/128 P1 (revisão) — a Agenda monta lista, progresso e "Próxima visita" com as OS concluídas no
// aparelho já aplicadas (ordensAgenda), não direto da resposta/cache do servidor. Caso Mikaely: sem
// internet, cache com a OS 6580 ainda PENDENTE depois do checkout confirmado neste aparelho.

const mockConcluidas = new Map<string, { ordemServicoId: string; pontoVendaId: string | null; concluidaEm: string }[]>();
const mockAgenda = jest.fn();

jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (efeito: () => void) => useEffect(efeito, [efeito]) };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../components/BotaoNotificacoes', () => ({ BotaoNotificacoes: () => null }));
jest.mock('../components/FaixaSaidaDetectada', () => ({ FaixaSaidaDetectada: () => null }));
jest.mock('../components/SeloEnvioVisita', () => ({ SeloEnvioVisita: () => null }));
// docs/172: o bloco "Minhas ações" tem teste próprio (lib/minhasAcoes.test.ts).
jest.mock('../components/inicio/BlocoMinhasAcoes', () => ({ BlocoMinhasAcoes: () => null }));
jest.mock('../lib/db/database', () => ({ obterUltimaSincronizacao: jest.fn(async () => null) }));
jest.mock('../lib/api/ordensServico', () => ({ listarOrdensServicoAgenda: (...a: unknown[]) => mockAgenda(...a) }));
jest.mock('../lib/api/parametros', () => ({
  buscarRoteiroPorSequencia: jest.fn(async () => false),
  buscarPromotorVeAgendaOutrosDias: jest.fn(async () => true),
  promotorVeAgendaOutrosDiasConhecido: () => undefined,
  lerPromotorVeAgendaOutrosDiasDoCache: jest.fn(async () => null),
}));
jest.mock('../lib/api/xp', () => ({ buscarPontuacaoHoje: jest.fn(async () => ({ visitas: [] })) }));
jest.mock('../lib/api/pontosVenda', () => ({ buscarPontoVenda: jest.fn(), listarPontosVenda: jest.fn(async () => ({ pontos_venda: [] })) }));
jest.mock('../lib/auth/AuthContext', () => ({
  useAuth: () => ({ usuario: { id: 'mikaely', nome: 'Mikaely Souza', user_type: 'PROMOTOR', perfil: { id: 'p', nome: 'Promotor', permissoes: [] } } }),
}));
jest.mock('../lib/network', () => ({ useEstaOnline: () => false }));
jest.mock('../lib/useFilaEnvioAtualizada', () => ({
  usePendenciasEnvio: () => ({ pendentes: 0, ultimaTentativaEm: null }),
  useAoAtualizarFilaEnvio: () => {},
}));
jest.mock('../lib/visitaLocal', () => ({ buscarVisitaEmAndamento: jest.fn(async () => null) }));
jest.mock('../lib/statusEnvioVisita', () => ({
  useSelosEnvio: () => ({ porOrdemServico: new Map(), porPontoVenda: new Map(), visitaPorPontoVenda: new Map(), visitaPorOrdemServico: new Map() }),
  visitaParaAbrirDoCompromisso: () => null,
}));
jest.mock('../lib/db/osConcluidasLocal', () => ({ listarOsConcluidasLocal: async (u: string) => mockConcluidas.get(u) ?? [] }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { janelaAgenda } from '../lib/prazoAgenda';
import type { OrdemServico } from '../types/api';
import { AgendaScreen } from './AgendaScreen';

jest.setTimeout(30_000);

const hoje = janelaAgenda('hoje').prazoDe;
function os(id: string, fantasia: string, horario: string): OrdemServico {
  return {
    id,
    status: 'PENDENTE',
    horario_previsto: horario,
    prazo_inicio: `${hoje}T00:00:00-04:00`,
    prazo_fim: `${hoje}T23:59:59-04:00`,
    ponto_venda: { id: `pdv-${id}`, fantasia },
    tipo_visita: null,
    objetivo_visita: null,
  } as unknown as OrdemServico;
}
// Cache gravado antes do checkout: a 6580 (mais cedo) ainda PENDENTE.
const CACHE = [os('os-6580', 'SUPERATACADO COROADO', '08:00'), os('os-7352', 'ATACADÃO TORQUATO', '10:00')];

let tela: ReactTestRenderer;
let queryClient: QueryClient;

beforeEach(() => {
  mockConcluidas.clear();
  mockAgenda.mockResolvedValue(CACHE);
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

/** Texto de cada <Text> da tela, com os pedaços (`{n} realizadas`) juntados. */
function textos(): string[] {
  const juntar = (filhos: unknown): string =>
    Array.isArray(filhos) ? filhos.map(juntar).join('') : typeof filhos === 'string' || typeof filhos === 'number' ? String(filhos) : '';
  return tela.root.findAll((n: ReactTestInstance) => (n.type as unknown) === 'Text').map((n) => juntar(n.props.children));
}
const todoTexto = () => textos().join(' | ');

function proximaVisita(): string {
  const rotulo = tela.root.find((n) => n.props.children === 'Próxima visita');
  // Sobe até o card e pega o nome da loja (heroFantasia) dentro dele.
  let card: ReactTestInstance | null = rotulo;
  for (let i = 0; i < 3 && card; i++) card = card.parent;
  const nomes = card!.findAll((n) => typeof n.props.children === 'string' && /ATACAD/.test(n.props.children));
  return nomes[0].props.children;
}

it('sem marca no aparelho: segue o cache (a 6580 é a próxima)', async () => {
  await abrir();
  expect(proximaVisita()).toBe('SUPERATACADO COROADO');
  expect(todoTexto()).not.toContain('Realizada');
});

it('OS concluída neste aparelho: Realizada na lista, conta no progresso e sai da "Próxima visita"', async () => {
  mockConcluidas.set('mikaely', [{ ordemServicoId: 'os-6580', pontoVendaId: 'pdv-os-6580', concluidaEm: new Date().toISOString() }]);
  await abrir();
  expect(proximaVisita()).toBe('ATACADÃO TORQUATO');
  expect(todoTexto()).toContain('Realizada');
  expect(textos()).toContain('1 realizadas');
});
