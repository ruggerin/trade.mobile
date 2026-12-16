// Tarefa #603 — PLANOGRAMA_HABILITADO desligado tira o atalho "Planogramas" da Agenda; os outros dois
// (Compromisso e Lojas) dividem a linha. Ausente (API antiga) = ligado.

let mockUsuario: Record<string, unknown> = {};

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
jest.mock('../lib/api/ordensServico', () => ({ listarOrdensServicoAgenda: jest.fn(async () => []) }));
jest.mock('../lib/api/parametros', () => ({
  buscarRoteiroPorSequencia: jest.fn(async () => false),
  buscarPromotorVeAgendaOutrosDias: jest.fn(async () => true),
  promotorVeAgendaOutrosDiasConhecido: () => undefined,
  lerPromotorVeAgendaOutrosDiasDoCache: jest.fn(async () => null),
}));
jest.mock('../lib/api/xp', () => ({ buscarPontuacaoHoje: jest.fn(async () => ({ visitas: [] })) }));
jest.mock('../lib/api/pontosVenda', () => ({ buscarPontoVenda: jest.fn(), listarPontosVenda: jest.fn(async () => ({ pontos_venda: [] })) }));
jest.mock('../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: mockUsuario }) }));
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
jest.mock('../lib/db/osConcluidasLocal', () => ({ listarOsConcluidasLocal: async () => [] }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { AgendaScreen } from './AgendaScreen';

jest.setTimeout(30_000);

let tela: ReactTestRenderer;
let queryClient: QueryClient;
const navegarAba = jest.fn();

function usuario(empresa?: Record<string, unknown>) {
  return { id: 'u1', nome: 'Ana Lima', user_type: 'PROMOTOR', perfil: { id: 'p', nome: 'Promotor', permissoes: [] }, empresa };
}

beforeEach(() => {
  navegarAba.mockClear();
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
        <AgendaScreen navigation={{ navigate: jest.fn(), getParent: () => ({ navigate: navegarAba }) } as never} route={{ key: 'k', name: 'Agenda' } as never} />
      </QueryClientProvider>,
    );
  });
  await act(async () => {});
  await act(async () => {});
}

/** Os botões de atalho da linha do topo, pelo texto. */
function atalhos(): string[] {
  const linha = tela.root.findAll((n: ReactTestInstance) => n.props.label === 'Lojas' && typeof n.type === 'function')[0].parent!;
  return linha.findAll((n: ReactTestInstance) => typeof n.props.label === 'string' && typeof n.type === 'function').map((n) => n.props.label);
}

it('ligado ou ausente: três atalhos e "Planogramas" abre a aba', async () => {
  mockUsuario = usuario({ planograma_habilitado: true });
  await abrir();
  expect(atalhos()).toEqual(['Compromisso', 'Lojas', 'Planogramas']);
  const botao = tela.root.find((n: ReactTestInstance) => n.props.label === 'Planogramas' && typeof n.type === 'function');
  act(() => botao.props.onPress());
  expect(navegarAba).toHaveBeenCalledWith('Planogramas');
  act(() => tela.unmount());

  mockUsuario = usuario({});
  await abrir();
  expect(atalhos()).toEqual(['Compromisso', 'Lojas', 'Planogramas']);
});

it('desligado: sem o atalho, ficam Compromisso e Lojas', async () => {
  mockUsuario = usuario({ planograma_habilitado: false });
  await abrir();
  expect(atalhos()).toEqual(['Compromisso', 'Lojas']);
});
