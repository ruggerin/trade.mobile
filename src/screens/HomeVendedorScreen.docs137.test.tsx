// docs/137 §1–2 — Início do vendedor em painel: sem "Emitir pedido", atalhos Carteira/Pedidos/
// Desempenho/Produtos, Perfil e sino no topo, meta e pendências com os dados que existem.

const mockNavegarAbas = jest.fn();
let mockMetas: unknown = { metas: [] };

jest.mock('../lib/api/historicoLoja', () => ({ buscarAvisosPedido: jest.fn(async () => ({ total: 1 })) }));
jest.mock('../lib/api/comentarios', () => ({ buscarNaoLidos: jest.fn(async () => ({ total: 1 })) }));
jest.mock('../lib/api/metas', () => ({ buscarMinhasMetas: jest.fn(async () => mockMetas) }));
jest.mock('../lib/api/pontosVenda', () => ({ listarPontosVenda: jest.fn(async () => ({ pontos_venda: [] })) }));
jest.mock('../lib/api/pedidosVenda', () => ({
  listarTodosMeusPedidosVenda: jest.fn(async () => [
    {
      id: 'b1', numero: 4861, status: 'CONCLUIDO', total: 2136.9, total_itens: 3, itens: [],
      erp: { situacao: 'IMPORTADO', numero_pedido: '1', mensagem: 'limite de crédito', posicao: 'B', pedido: null },
      ponto_venda: { id: 'c1', fantasia: 'Comercial Aleixo', razao_social: null, cnpj: null },
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    },
  ]),
  listarMeusPedidosVenda: jest.fn(async () => ({ pedidos_venda: [] })),
}));
jest.mock('../components/PedidosNaFila', () => ({ usePedidosNaFila: () => ({ pedidos: [], recarregar: jest.fn() }) }));
jest.mock('../components/NaoVendasRecusadas', () => ({ NaoVendasRecusadas: () => null }));
jest.mock('../lib/filaEnvio', () => ({ processarFilaEnvio: jest.fn() }));
jest.mock('../lib/network', () => ({ useEstaOnline: () => true }));
jest.mock('../lib/useFilaEnvioAtualizada', () => ({ usePendenciasEnvio: () => ({ pendentes: 0, ultimaTentativaEm: null }) }));
jest.mock('../lib/useRecarregarAoFocar', () => ({ useRecarregarAoFocar: () => ({ atualizando: false, puxarParaAtualizar: jest.fn() }) }));
jest.mock('../lib/xp', () => ({ xpVisivel: () => false }));
// docs/147: atalho "Cliente novo" só com PEDIDO_VENDA_CADASTRO_CLIENTE ligado.
let mockCadastroLigado = false;
jest.mock('../lib/api/clientesNovos', () => ({ buscarCadastroClienteLigado: jest.fn(async () => mockCadastroLigado) }));
jest.mock('../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: { id: 'u1', nome: 'Carlos Menezes', empresa: { nome_fantasia: 'Boa Mesa' } } }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavegarAbas }) }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { HomeVendedorScreen } from './HomeVendedorScreen';

jest.setTimeout(30_000);

function textos(arvore: ReactTestRenderer): string[] {
  const junta = (c: unknown): string => (Array.isArray(c) ? c.map(junta).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '');
  return arvore.root.findAllByType(Text).map((t) => junta(t.props.children));
}

async function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const navigation = { navigate: jest.fn() };
  let arvore!: ReactTestRenderer;
  await act(async () => {
    arvore = create(
      <QueryClientProvider client={qc}>
        <HomeVendedorScreen navigation={navigation as never} route={{ key: 'k', name: 'Inicio' } as never} />
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 20; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
  return { arvore, navigation };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockMetas = { metas: [] };
  mockCadastroLigado = false;
});

it('atalho "Cliente novo" só com o cadastro de cliente ligado, e abre a lista de cadastros (docs/147)', async () => {
  const desligado = await montar();
  expect(textos(desligado.arvore)).not.toContain('Cliente novo');

  mockCadastroLigado = true;
  const { arvore, navigation } = await montar();
  const atalho = arvore.root.findAll((n) => n.props.accessibilityLabel === 'Cliente novo' && typeof n.props.onPress === 'function')[0];
  await act(async () => atalho.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('ClientesNovos');
});

it('não tem "Emitir pedido"; tem os atalhos, o perfil no topo e as pendências', async () => {
  const { arvore, navigation } = await montar();
  const t = textos(arvore);
  expect(t.some((x) => /Emitir pedido|Novo pedido/.test(x))).toBe(false);
  expect(t).toEqual(expect.arrayContaining(['Carteira', 'Pedidos', 'Desempenho', 'Produtos', 'Pedidos com pendência']));
  expect(t).toContain('Bloqueado');
  expect(t).toContain('ERP bloqueou: limite de crédito');
  // Sem meta cadastrada: aviso honesto, sem número inventado.
  expect(t.some((x) => x.startsWith('Sem meta de valor'))).toBe(true);

  const perfil = arvore.root.findAll((n) => n.props.accessibilityLabel === 'Perfil e sincronização' && typeof n.props.onPress === 'function')[0];
  await act(async () => perfil.props.onPress());
  expect(mockNavegarAbas).toHaveBeenCalledWith('Perfil');

  const pendencia = arvore.root.findAll((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Comercial Aleixo · 4.861') && typeof n.props.onPress === 'function')[0];
  await act(async () => pendencia.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('AcompanhamentoPedido', { pedidoId: 'b1' });
});

it('com meta: realizado, falta e quanto por dia útil', async () => {
  mockMetas = { metas: [{ tipo: 'GERAL', indicadores: [{ indicador: 'valor', previsto: 260000, realizado: 55190, percentual: 21.2 }] }] };
  const { arvore } = await montar();
  const t = textos(arvore);
  expect(t.some((x) => x.startsWith('Meta de '))).toBe(true);
  expect(t).toContain('21%');
  expect(t).toContain('Falta');
  expect(t.some((x) => x.startsWith('Por dia ('))).toBe(true);
  expect(t.some((x) => x.startsWith('meta semanal'))).toBe(true);
});
