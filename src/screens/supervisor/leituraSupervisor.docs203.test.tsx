// docs/203 — leitura comercial do cliente para o supervisor: nas Autorizações, "Ver leitura do
// cliente" só com o parâmetro ligado, e abre a ficha do cliente do pedido.

const mockNavegar = jest.fn();
let mockAutorizacoes: unknown[] = [];
let mockLigada = false;
const mockLojaParaFicha = jest.fn();

jest.mock('../../lib/api/equipeVendas', () => ({
  buscarAutorizacoes: jest.fn(async () => mockAutorizacoes),
  aprovarPedidoVenda: jest.fn(async () => ({})),
  recusarPedidoVenda: jest.fn(async () => ({})),
}));
jest.mock('../../lib/api/leituraCliente', () => ({
  CHAVE_LEITURA_SUPERVISOR: 'CLIENTE_LEITURA_COMERCIAL_SUPERVISOR',
  buscarLeituraSupervisorHabilitada: jest.fn(async () => mockLigada),
}));
jest.mock('../../components/inicio/BlocoDoTrade', () => ({ lojaParaFicha: (id: string) => mockLojaParaFicha(id) }));
jest.mock('../../lib/network', () => ({ useEstaOnline: () => true }));
jest.mock('../../lib/useRecarregarAoFocar', () => ({ useRecarregarAoFocar: () => ({ atualizando: false, puxarParaAtualizar: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavegar, goBack: jest.fn(), setOptions: jest.fn() }),
  useRoute: () => ({ params: undefined }),
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Alert, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AutorizacoesScreen } from './AutorizacoesScreen';

jest.setTimeout(30_000);

function junta(c: unknown): string {
  return Array.isArray(c) ? c.map(junta).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '';
}

async function esperar(n = 10) {
  for (let i = 0; i < n; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  }
}

let arvore: ReactTestRenderer;

async function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    arvore = create(
      <QueryClientProvider client={qc}>
        <AutorizacoesScreen />
      </QueryClientProvider>,
    );
  });
  await esperar();
}

const textos = () => arvore.root.findAllByType(Text).map((t) => junta(t.props.children));
const link = () => arvore.root.findAll((n) => typeof n.props.onPress === 'function' && n.props.accessibilityRole === 'button' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Ver leitura do cliente'));

function autorizacao(id: string, clienteId: string | null) {
  return {
    id, numero: 4858, total: 6212, itens: 14, solicitado_em: new Date(Date.now() - 12 * 60_000).toISOString(),
    cliente: { id: clienteId, fantasia: 'Mercado Silva' }, vendedor: { id: 'v1', nome: 'Ana Souza', telefone: null },
    justificativa: null,
    motivos: [{ tipo: 'PRECO_ABAIXO_MINIMO', descricao: 'Abaixo do preço mínimo', itens: [] }],
  };
}

beforeEach(() => {
  mockNavegar.mockClear();
  mockLojaParaFicha.mockReset();
  mockLigada = false;
  mockAutorizacoes = [autorizacao('p1', 'pdv-1')];
});

afterEach(() => act(() => arvore?.unmount()));

describe('Ver leitura do cliente nas Autorizações (docs/203)', () => {
  it('desligado: o cartão fica como antes', async () => {
    await montar();
    expect(textos()).toContain('Mercado Silva');
    expect(link()).toHaveLength(0);
  });

  it('ligado: abre a ficha do cliente do pedido', async () => {
    mockLigada = true;
    const loja = { id: 'pdv-1', fantasia: 'Mercado Silva' };
    mockLojaParaFicha.mockResolvedValue(loja);
    await montar();
    expect(textos()).toContain('Ver leitura do cliente ›');
    await act(async () => {
      link()[0].props.onPress();
    });
    await esperar();
    expect(mockLojaParaFicha).toHaveBeenCalledWith('pdv-1');
    expect(mockNavegar).toHaveBeenCalledWith('Cliente', { cliente: loja });
  });

  it('sem o cliente no celular nem na rede: avisa e não navega', async () => {
    mockLigada = true;
    mockLojaParaFicha.mockResolvedValue(null);
    const alerta = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await montar();
    await act(async () => {
      link()[0].props.onPress();
    });
    await esperar();
    expect(alerta).toHaveBeenCalledWith('Cliente fora do celular', expect.any(String));
    expect(mockNavegar).not.toHaveBeenCalledWith('Cliente', expect.anything());
    alerta.mockRestore();
  });

  it('pedido sem o id do cliente: sem o link', async () => {
    mockLigada = true;
    mockAutorizacoes = [autorizacao('p2', null)];
    await montar();
    expect(link()).toHaveLength(0);
  });
});
