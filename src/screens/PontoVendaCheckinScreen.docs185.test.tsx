// docs/185 — check-in recusado pela distância: com a correção pelo app ligada, a tela diz a distância
// e oferece "A loja é aqui? Corrigir localização" e "Ler o GPS de novo"; o selo da loja mostra se a
// coordenada é confirmada; a volta da correção aplicada faz o check-in no ponto novo; a precisão do
// GPS vai no check-in (para confirmar a loja).

const mockUsuario: { current: Record<string, unknown> } = { current: {} };
const mockModo: { current: 'VISITA_AVULSA' | 'RECUSAR' | 'FALHA' } = { current: 'RECUSAR' };
const mockConcluidas = new Map<string, { ordemServicoId: string; pontoVendaId: string | null; concluidaEm: string }[]>();
const mockParametros: { current: { chave: string; valor: string; ativo: boolean }[] } = { current: [] };
const mockEstado: { current: unknown } = { current: null };
const mockCoords: { current: unknown } = { current: null };
const mockAtualizar = jest.fn();

jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('react-native-maps', () => ({ __esModule: true, default: () => null, Circle: () => null, Marker: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../components/AcoesCompromisso', () => ({ AcoesCompromisso: () => null }));
jest.mock('../components/AutorizacaoGestorModal', () => ({ AutorizacaoGestorModal: () => null }));
jest.mock('../components/DadosCadastraisLoja', () => ({ DadosCadastraisLoja: () => null }));
jest.mock('../components/HistoricoLojaPanel', () => ({ HistoricoLojaPanel: () => null }));
jest.mock('../components/PainelLoja', () => ({ PainelLoja: () => null }));
jest.mock('../lib/useEspacoInferior', () => ({ useEspacoInferior: () => 0 }));
jest.mock('../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: mockUsuario.current }) }));
jest.mock('../lib/api/visitas', () => ({ buscarSaidaDetectada: jest.fn(), liberarVisita: jest.fn() }));
jest.mock('../lib/api/ordensServico', () => ({
  escolherOrdemDaLoja: (ordens: { id: string }[]) => ordens[0],
  listarOrdensServicoPendentes: jest.fn(),
  buscarStatusOrdemServicoNaRede: jest.fn(),
}));
jest.mock('../lib/api/parametros', () => ({
  buscarCheckinSemCoordenada: jest.fn(async () => 'LIBERAR'),
  buscarConfigCheckout: jest.fn(async () => ({ sugerirSaida: false })),
  buscarRaioCheckinMetros: jest.fn(async () => 200),
  buscarParametros: jest.fn(async () => mockParametros.current),
  buscarCheckinOsNaoPendente: jest.fn(async () => {
    if (mockModo.current === 'FALHA') throw new Error('sem cache');
    return mockModo.current;
  }),
}));
jest.mock('../lib/api/correcoesLocalizacao', () => ({ buscarCorrecoesDaLoja: jest.fn(async () => mockEstado.current) }));
jest.mock('../lib/api/pontosVenda', () => ({ buscarAgendaSemanal: jest.fn(async () => []) }));
jest.mock('../lib/location/useLocalizacaoAtual', () => ({
  LocalizacaoDemorouError: class extends Error {},
  obterLocalizacaoAtual: jest.fn(async () => ({ latitude: -3.1, longitude: -60.0, precisaoMetros: 7, aproximada: false, simulada: false })),
  useLocalizacaoAtual: () => ({ coords: mockCoords.current, atualizar: mockAtualizar }),
}));
// Lista do aparelho de verdade (osConcluida.ts usa estas funções), sobre um mapa em memória.
jest.mock('../lib/db/osConcluidasLocal', () => ({
  listarOsConcluidasLocal: async (u: string) => mockConcluidas.get(u) ?? [],
  osConcluidaLocalmente: async (u: string, os: string) => (mockConcluidas.get(u) ?? []).some((e) => e.ordemServicoId === os),
  esquecerOsConcluidasLocal: async () => {},
}));
jest.mock('../lib/network', () => ({ semRedeUtil: jest.fn(async () => true) }));
jest.mock('../lib/useFilaEnvioAtualizada', () => ({ useAoAtualizarFilaEnvio: () => {} }));
jest.mock('../lib/visitaLocal', () => ({
  buscarVisitaEmAndamento: jest.fn(async () => null),
  finalizarVisitaLocal: jest.fn(),
  iniciarVisitaLocal: jest.fn(async () => ({ id: 'visita-local-nova' })),
  ObrigatoriasPendentesError: class extends Error {},
  RascunhosPendentesError: class extends Error {},
  VisitaEmAndamentoError: class extends Error {},
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { buscarRaioCheckinMetros } from '../lib/api/parametros';
import { iniciarVisitaLocal } from '../lib/visitaLocal';
import type { PontoVenda } from '../types/api';
import { PontoVendaCheckinScreen } from './PontoVendaCheckinScreen';

const iniciar = iniciarVisitaLocal as jest.Mock;
const LOJA = { id: 'pdv-1', fantasia: 'Comercial Aleixo', latitude: -3.1, longitude: -60.0, coordenada_confirmada_em: null } as unknown as PontoVenda;
const LIGADA = [{ chave: 'LOJA_CORRECAO_LOCALIZACAO', valor: 'true', ativo: true }];

jest.setTimeout(30_000);

let tela: ReactTestRenderer;
let queryClient: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  mockConcluidas.clear();
  mockUsuario.current = { id: 'ana', user_type: 'PROMOTOR', perfil: { id: 'p', nome: 'Promotor', permissoes: [] } };
  mockParametros.current = LIGADA;
  mockEstado.current = { habilitado: true, precisao_maxima_metros: 30, motivos: [], pendente: null, historico: [], confianca: { confirmada: false, em: null, origem: null, origem_rotulo: null, por: null, capturada_no_checkin: false } };
  // Na porta de verdade, ~950 m do pino do cadastro.
  mockCoords.current = { latitude: -3.1032, longitude: -59.9921, precisaoMetros: 7 };
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
});

afterEach(() => {
  act(() => tela?.unmount());
  queryClient.clear();
});

async function abrir(params: Record<string, unknown> = {}) {
  const navigation = { replace: jest.fn(), navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn() };
  await act(async () => {
    tela = create(
      <QueryClientProvider client={queryClient}>
        <PontoVendaCheckinScreen route={{ key: 'k', name: 'PontoVendaCheckin', params: { pontoVenda: LOJA, ...params } } as never} navigation={navigation as never} />
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
  return navigation;
}

const textos = () => tela.root.findAllByType(Text).map((t) => [t.props.children].flat().filter((x) => typeof x === 'string' || typeof x === 'number').join(''));

function botao(texto: string): ReactTestInstance {
  const rotulo = tela.root.find((n) => n.type === Text && [n.props.children].flat().join('') === texto);
  let no: ReactTestInstance | null = rotulo;
  while (no && !no.props.onPress) no = no.parent;
  if (!no) throw new Error(`botão "${texto}" sem onPress`);
  return no;
}

it('fora do raio: mostra a distância e leva à correção a partir do check-in', async () => {
  const navigation = await abrir();
  expect(textos().some((t) => t.startsWith('Você está a 947 m da loja.'))).toBe(true);

  await act(async () => botao('A loja é aqui? Corrigir localização').props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('CorrigirLocalizacao', { cliente: LOJA, retorno: 'checkin' });

  await act(async () => botao('Ler o GPS de novo').props.onPress());
  expect(mockAtualizar).toHaveBeenCalled();
});

it('correção desligada: o aviso de sempre, sem o botão de corrigir', async () => {
  mockParametros.current = [];
  await abrir();
  expect(textos()).toContain('Você ainda está fora do raio. Dá pra iniciar, mas o servidor pode recusar o check-in.');
  expect(textos()).not.toContain('A loja é aqui? Corrigir localização');
  expect(textos()).not.toContain('Coordenada não confirmada');
});

it('selo da loja: não confirmada (âmbar) ou confirmada (verde)', async () => {
  await abrir();
  expect(textos()).toEqual(expect.arrayContaining(['Coordenada não confirmada', 'Veio do ERP. Confirma no primeiro check-in dentro do raio.']));
  act(() => tela.unmount());

  mockEstado.current = { ...(mockEstado.current as object), confianca: { confirmada: true, em: '2026-12-18T12:00:00Z', origem: 'CHECKIN', origem_rotulo: null, por: null, capturada_no_checkin: false } };
  queryClient.clear();
  await abrir();
  expect(textos()).toContain('Coordenada confirmada');
});

it('volta da correção aplicada: faz o check-in no ponto novo, com a precisão do GPS', async () => {
  const navigation = await abrir({ correcao: { id: 'r1', aplicada: true, latitude: -3.1032, longitude: -59.9921, iniciar: true } });
  for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));

  expect(iniciar).toHaveBeenCalledTimes(1);
  expect(iniciar).toHaveBeenCalledWith(
    expect.objectContaining({ pontoVenda: expect.objectContaining({ latitude: -3.1032, longitude: -59.9921 }), precisaoMetros: 7, simulada: false }),
  );
  expect(navigation.replace).toHaveBeenCalledWith('VisitaAndamento', { visitaLocalId: 'visita-local-nova' });
  // Dentro do raio do ponto novo: sem o aviso de fora do raio.
  expect(textos().some((t) => t.startsWith('Você está a'))).toBe(false);
});

it('selo da loja com o ponto capturado no check-in: não promete confirmar no próximo check-in', async () => {
  mockEstado.current = { ...(mockEstado.current as object), confianca: { confirmada: false, em: null, origem: null, origem_rotulo: null, por: null, capturada_no_checkin: true } };
  await abrir();
  expect(textos()).toContain('Veio do GPS de um check-in, ainda a conferir. O check-in não confirma: só a correção na porta da loja ou o admin.');
  expect(textos()).not.toContain('Veio do ERP. Confirma no primeiro check-in dentro do raio.');
});

it('raio sem limite em loja não confirmada: o selo não promete confirmar pelo check-in', async () => {
  (buscarRaioCheckinMetros as jest.Mock).mockResolvedValueOnce(Infinity);
  await abrir();
  expect(textos()).toContain('Veio do ERP. Sem raio de check-in na empresa, o check-in não confirma: só a correção na porta da loja ou o admin.');
  expect(textos()).toContain('Sem limite de distância');
});

it('cerca travada em loja confirmada: o "sem limite" vira o raio guardado e o app avisa a recusa', async () => {
  (buscarRaioCheckinMetros as jest.Mock).mockResolvedValueOnce(Infinity);
  mockParametros.current = [...LIGADA, { chave: 'CERCA_LOJA_CONFIRMADA', valor: 'true', ativo: true }, { chave: 'CHECKIN_RAIO_METROS', valor: '150', ativo: false }];
  mockEstado.current = { ...(mockEstado.current as object), confianca: { confirmada: true, em: '2026-12-18T12:00:00Z', origem: 'ADMIN', origem_rotulo: null, por: null, capturada_no_checkin: false } };
  await abrir();
  expect(textos()).not.toContain('Sem limite de distância');
  expect(textos()).toContain('Fora do raio');
  expect(textos()).toContain('Você está a 947 m da loja. A localização dela está confirmada: fora do raio de 150 m o check-in é recusado.');
});

it('cerca ligada em loja não confirmada: segue o "sem limite" de hoje', async () => {
  (buscarRaioCheckinMetros as jest.Mock).mockResolvedValueOnce(Infinity);
  mockParametros.current = [...LIGADA, { chave: 'CERCA_LOJA_CONFIRMADA', valor: 'true', ativo: true }];
  await abrir();
  expect(textos()).toContain('Sem limite de distância');
});
