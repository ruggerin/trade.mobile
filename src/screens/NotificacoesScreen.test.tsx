import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { Notificacao, PaginaNotificacoes } from '../lib/api/notificacoes';

// Central de notificações (Praxis #602): abas, lida continua em "Todas", marcar todas + desfazer,
// carregar mais, toque longo e o feed antigo quando a API não tem a central.

let mockPaginas: Record<string, PaginaNotificacoes> = {};
let mockContador: number | null = 2;
let mockErro: unknown = null;
const mockBuscar = jest.fn(async (_u: string, filtro: string, cursor: string | null) => {
  if (mockErro) throw mockErro;
  return mockPaginas[`${filtro}:${cursor ?? ''}`];
});
jest.mock('../lib/api/notificacoes', () => ({
  buscarNotificacoes: (...a: [string, string, string | null]) => mockBuscar(...a),
  buscarContadorNotificacoes: jest.fn(async () => mockContador),
  guardarContador: jest.fn(async () => undefined),
  ehApiSemCentral: (e: { response?: { status?: number } }) => e?.response?.status === 404,
}));
const mockRegistrarLeitura = jest.fn(async () => undefined);
const mockRegistrarLerTodas = jest.fn(async () => undefined);
const mockDesfazer = jest.fn(async () => undefined);
jest.mock('../lib/filaNotificacoes', () => ({
  enviarNotificacoesPendentes: jest.fn(async () => ({ enviadas: 0 })),
  listarAcoesLocais: jest.fn(async () => []),
  registrarLeitura: (...a: unknown[]) => mockRegistrarLeitura(...(a as [])),
  registrarLerTodas: (...a: unknown[]) => mockRegistrarLerTodas(...(a as [])),
  desfazerLerTodas: (...a: unknown[]) => mockDesfazer(...(a as [])),
}));
const mockAbrir = jest.fn(async () => true);
jest.mock('../lib/push', () => ({ abrirNotificacao: (...a: unknown[]) => mockAbrir(...(a as [])) }));
jest.mock('../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: { id: 'u1', nome: 'Paula' } }) }));
jest.mock('../lib/useRecarregarAoFocar', () => ({ useRecarregarAoFocar: () => ({ atualizando: false, puxarParaAtualizar: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
jest.mock('./notificacoes/FeedNotificacoesAntigo', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { FeedNotificacoesAntigo: () => <T>FEED ANTIGO</T> };
});

import { NotificacoesScreen } from './NotificacoesScreen';

jest.setTimeout(90_000);

function n(id: string, horasAtras: number, extra: Partial<Notificacao> = {}): Notificacao {
  const em = new Date(Date.now() - horasAtras * 3_600_000).toISOString();
  return { id, tipo: 'comentario', titulo: `Título ${id}`, corpo: `Corpo ${id}`, dados: { tipo: 'comentario', visita_id: 'v', registro_id: id }, lida: false, lida_em: null, em, falta_confirmar: false, ...extra };
}

function pagina(notificacoes: Notificacao[], proximo: string | null = null, naoLidas = 2): PaginaNotificacoes {
  return { notificacoes, proximo_cursor: proximo, nao_lidas: naoLidas, retencao_dias: 90 };
}

function textos(arvore: ReactTestRenderer): string[] {
  const junta = (c: unknown): string => (Array.isArray(c) ? c.map(junta).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '');
  return arvore.root.findAllByType(Text).map((t) => junta(t.props.children));
}

function botao(arvore: ReactTestRenderer, texto: string) {
  const alvo = arvore.root.findAll((x) => typeof x.props.onPress === 'function' && x.findAllByType(Text).some((t) => t.props.children === texto));
  if (!alvo.length) throw new Error(`Sem botão "${texto}"`);
  return alvo[0];
}

async function esperar() {
  for (let i = 0; i < 10; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  }
}

async function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let arvore!: ReactTestRenderer;
  await act(async () => {
    arvore = create(
      <QueryClientProvider client={qc}>
        <NotificacoesScreen navigation={{ navigate: jest.fn() } as never} route={{ key: 'k', name: 'Notificacoes' } as never} />
      </QueryClientProvider>,
    );
  });
  await esperar();
  return arvore;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockErro = null;
  mockContador = 2;
  const lida = n('c', 30, { lida: true, lida_em: new Date().toISOString(), tipo: 'comunicado', titulo: 'Comunicado: Natal', falta_confirmar: true, dados: { tipo: 'comunicado', comunicado_id: 'k1' } });
  mockPaginas = {
    'nao_lidas:': pagina([n('a', 1), n('b', 2)]),
    'todas:': pagina([n('a', 1), n('b', 2), lida], 'cur-2'),
    'todas:cur-2': pagina([n('d', 200, { lida: true, lida_em: 'x', titulo: 'Título antigo' })]),
  };
});

it('abas: "Não lidas (n)" só com as novas; em "Todas" a lida continua, com a etiqueta do comunicado', async () => {
  const arvore = await montar();
  let t = textos(arvore);
  expect(t).toContain('Não lidas (2)');
  expect(t).toContain('Título a');
  expect(t).not.toContain('Comunicado: Natal');

  await act(async () => botao(arvore, 'Todas').props.onPress());
  await esperar();
  t = textos(arvore);
  expect(t).toContain('Comunicado: Natal');
  expect(t).toContain('Falta confirmar a leitura');
  expect(t).toContain('Carregar mais');
  expect(t).not.toContain('Você viu tudo dos últimos 90 dias');
});

it('"Carregar mais" traz a próxima página pelo cursor e mostra o fim', async () => {
  const arvore = await montar();
  await act(async () => botao(arvore, 'Todas').props.onPress());
  await esperar();
  await act(async () => botao(arvore, 'Carregar mais').props.onPress());
  await esperar();
  expect(mockBuscar).toHaveBeenCalledWith('u1', 'todas', 'cur-2');
  const t = textos(arvore);
  expect(t).toContain('Título antigo');
  expect(t).toContain('Você viu tudo dos últimos 90 dias');
  expect(t).not.toContain('Carregar mais');
});

it('"Marcar todas como lidas" esvazia as não lidas e "Desfazer" volta', async () => {
  const arvore = await montar();
  await act(async () => botao(arvore, 'Marcar todas como lidas').props.onPress());
  await esperar();
  let t = textos(arvore);
  expect(mockRegistrarLerTodas).toHaveBeenCalledWith('u1', mockPaginas['nao_lidas:'].notificacoes[0].em, expect.any(String));
  expect(t).toContain('Tudo em dia');
  expect(t).toContain('2 notificações marcadas como lidas');
  expect(t).toContain('Não lidas (0)');

  await act(async () => botao(arvore, 'Desfazer').props.onPress());
  await esperar();
  t = textos(arvore);
  expect(mockDesfazer).toHaveBeenCalledWith('u1', mockPaginas['nao_lidas:'].notificacoes[0].em, ['a', 'b']);
  expect(t).toContain('Título a');
  expect(t).toContain('Não lidas (2)');
});

it('tocar abre o destino e marca como lida; toque longo marca como não lida', async () => {
  const arvore = await montar();
  const item = arvore.root.findAll((x) => x.props.accessibilityLabel === 'Não lida. Título a' && typeof x.props.onPress === 'function')[0];
  await act(async () => item.props.onPress());
  await esperar();
  expect(mockRegistrarLeitura).toHaveBeenCalledWith('u1', 'a', true, expect.any(String));
  expect(mockAbrir).toHaveBeenCalledWith({ tipo: 'comentario', visita_id: 'v', registro_id: 'a' });
  expect(textos(arvore)).toContain('Não lidas (1)');

  await act(async () => botao(arvore, 'Todas').props.onPress());
  await esperar();
  const lido = arvore.root.findAll((x) => x.props.accessibilityLabel === 'Título a' && typeof x.props.onLongPress === 'function')[0];
  await act(async () => lido.props.onLongPress());
  await act(async () => botao(arvore, 'Marcar como não lida').props.onPress());
  await esperar();
  expect(mockRegistrarLeitura).toHaveBeenLastCalledWith('u1', 'a', false, expect.any(String));
  expect(textos(arvore)).toContain('Marcada como não lida');
});

it('API sem a central (404): mostra o feed de antes', async () => {
  mockErro = { isAxiosError: true, response: { status: 404 } };
  const arvore = await montar();
  expect(textos(arvore)).toContain('FEED ANTIGO');
});

it('depois do "Desfazer", "Carregar mais" na aba "Não lidas" mostra as mais antigas como não lidas', async () => {
  mockPaginas['nao_lidas:'] = pagina([n('a', 1), n('b', 2)], 'cur-nl', 3);
  mockPaginas['nao_lidas:cur-nl'] = pagina([n('velha', 50, { titulo: 'Título velha' })], null, 3);
  mockContador = 3;
  const arvore = await montar();
  await act(async () => botao(arvore, 'Marcar todas como lidas').props.onPress());
  await esperar();
  await act(async () => botao(arvore, 'Desfazer').props.onPress());
  await esperar();
  await act(async () => botao(arvore, 'Carregar mais').props.onPress());
  await esperar();
  expect(mockBuscar).toHaveBeenCalledWith('u1', 'nao_lidas', 'cur-nl');
  expect(textos(arvore)).toContain('Título velha');
});
