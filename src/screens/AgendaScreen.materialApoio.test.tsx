// Tarefa #604 — Material de apoio na Agenda: com o planograma desligado o terceiro atalho vira
// "Material" (com o selo de novos e obrigatórios); com os dois ligados continua "Planogramas" e o
// material mora dentro da aba. Leitura obrigatória pendente mostra o aviso "Ver agora".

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
const mockLista = jest.fn();
jest.mock('../lib/filaMaterialApoio', () => ({
  listaComAcoesLocais: (...a: unknown[]) => mockLista(...a),
  registrarAcaoMaterial: jest.fn(),
}));
jest.mock('../lib/arquivoMaterial', () => ({ idsNoCelular: jest.fn(async () => []) }));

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

function materialFake(id: string, extra: Record<string, unknown> = {}) {
  return {
    id, titulo: id, descricao: null, pasta_id: null, versao: 1, exige_leitura: false, validade_fim: null, vencido: false,
    publicado_em: null, atualizado_em: null, arquivo: { nome: 'a.pdf', mime: 'application/pdf', tamanho: 1, url: 'u' },
    lido_em: null, confirmado_em: null, novo: false, ...extra,
  };
}

/** Textos na tela (para achar o aviso). */
function textos(): string {
  return tela.root
    .findAll((n: ReactTestInstance) => (n.type as unknown) === 'Text' || (n.type as unknown) === 'RCTText')
    .map((n) => (n.props.children ?? []))
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string' || typeof c === 'number')
    .join(' ');
}

beforeEach(() => {
  mockLista.mockReset();
  mockLista.mockResolvedValue({
    habilitado: true,
    pastas: [],
    naFila: [],
    materiais: [materialFake('m1', { novo: true }), materialFake('m2', { exige_leitura: true }), materialFake('m3', { exige_leitura: true, confirmado_em: 'x' })],
  });
});

it('planograma desligado e material ligado: o atalho vira "Material", com selo, e abre a aba do material', async () => {
  mockUsuario = usuario({ planograma_habilitado: false, material_apoio_habilitado: true });
  await abrir();
  expect(atalhos()).toEqual(['Compromisso', 'Lojas', 'Material']);
  const atalho = tela.root.findAll((n: ReactTestInstance) => n.props.label === 'Material' && typeof n.type === 'function')[0];
  expect(atalho.props.selo).toBe(2);
  act(() => atalho.props.onPress());
  expect(navegarAba).toHaveBeenCalledWith('MaterialApoio', { screen: 'MaterialApoioLista' });
});

it('os dois ligados: o atalho continua "Planogramas" e o aviso leva ao material dentro da aba', async () => {
  mockUsuario = usuario({ planograma_habilitado: true, material_apoio_habilitado: true });
  await abrir();
  expect(atalhos()).toEqual(['Compromisso', 'Lojas', 'Planogramas']);
  expect(textos()).toContain('leitura obrigatória');
  const link = tela.root.findAll((n: ReactTestInstance) => n.props.accessibilityRole === 'link' && typeof n.props.onPress === 'function')[0];
  act(() => link.props.onPress());
  expect(navegarAba).toHaveBeenCalledWith('Planogramas', { screen: 'MaterialApoioLista' });
});

it('material desligado: nada muda e a lista nem é buscada', async () => {
  mockUsuario = usuario({ planograma_habilitado: false });
  await abrir();
  expect(atalhos()).toEqual(['Compromisso', 'Lojas']);
  expect(mockLista).not.toHaveBeenCalled();
  expect(textos()).not.toContain('leitura obrigatória');
});
