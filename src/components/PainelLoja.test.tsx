const mockNavigate = jest.fn();
let mockVeCompras = true;
const mockMix = jest.fn();
const mockPagina = jest.fn();
const mockHistorico = jest.fn();

jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('../lib/api/parametros', () => ({ buscarPromotorVeComprasLoja: jest.fn(async () => mockVeCompras) }));
jest.mock('../lib/api/fichaCliente', () => ({ buscarMixCliente: (...a: unknown[]) => mockMix(...a) }));
jest.mock('../lib/api/historicoLoja', () => ({ buscarPedidosLojaPagina: (...a: unknown[]) => mockPagina(...a) }));
jest.mock('../lib/db/database', () => ({ ehErroDeRede: () => false }));
jest.mock('./DadosCadastraisLoja', () => ({ DadosCadastraisLoja: () => null }));
jest.mock('./HistoricoLojaPanel', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    HistoricoLojaPanel: (p: { comPedidos: boolean }) => {
      mockHistorico(p);
      return null;
    },
    PedidoLojaCartao: ({ pedido }: { pedido: { numero_pedido: string } }) => <Text>{`Pedido ${pedido.numero_pedido}`}</Text>,
  };
});
jest.mock('../screens/cliente/AbaMix', () => {
  const { Text } = jest.requireActual('react-native');
  return { AbaMix: ({ mix, onVerSugestao }: { mix?: { comprando: number }; onVerSugestao: unknown }) => <Text>{mix ? `mix ${mix.comprando} ${onVerSugestao === null ? 'consulta' : 'pedido'}` : 'sem mix'}</Text> };
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Text } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import type { PontoVenda } from '../types/api';
import { PainelLoja, type AbaPainelLoja } from './PainelLoja';

// A primeira renderização (import do painel e do react-query) passa dos 5 s padrão no CI local.
jest.setTimeout(30_000);

let tela: ReactTestRenderer;
let queryClient: QueryClient;

beforeEach(() => {
  mockVeCompras = true;
  mockNavigate.mockReset();
  mockHistorico.mockReset();
  mockMix.mockReset().mockResolvedValue({ comprando: 7 });
  mockPagina.mockReset().mockImplementation(async (_uuid: string, pagina: number) => ({
    pedidos: [{ id: `p${pagina}`, numero_pedido: String(100 + pagina), itens: [] }],
    pagina,
    ultimaPagina: 2,
    total: 2,
  }));
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});

afterEach(() => {
  act(() => tela?.unmount());
  queryClient.clear();
});

function Tela({ inicial = 'DADOS' as AbaPainelLoja }) {
  const [aba, setAba] = useState<AbaPainelLoja>(inicial);
  return <PainelLoja pontoVenda={{ id: 'pv1' } as PontoVenda} pontoVendaUuid="pv1" aba={aba} onAba={setAba} />;
}

async function esperar() {
  for (let i = 0; i < 10; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

async function montar(no: ReactNode) {
  await act(async () => {
    tela = create(<QueryClientProvider client={queryClient}>{no}</QueryClientProvider>);
  });
  await esperar();
}

const textos = () => tela.root.findAllByType(Text).map((t) => [t.props.children].flat().join(''));
const tocar = async (rotulo: string) => {
  const alvo = tela.root.findAll((n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => [t.props.children].flat().join('') === rotulo))[0];
  if (!alvo) throw new Error(`sem botão "${rotulo}"`);
  await act(async () => {
    await alvo.props.onPress();
  });
  await esperar();
};

test('mostra as abas Dados, Mix, Pedidos e Histórico com o parâmetro ligado', async () => {
  await montar(<Tela />);
  expect(textos()).toEqual(expect.arrayContaining(['Dados', 'Mix', 'Pedidos', 'Histórico']));

  await tocar('Mix');
  expect(textos()).toContain('mix 7 consulta');
  expect(mockMix).toHaveBeenCalledWith('pv1');

  await tocar('Histórico');
  expect(mockHistorico).toHaveBeenLastCalledWith(expect.objectContaining({ comPedidos: false }));
});

test('pedidos carregam de 10 em 10 e abrem o detalhe', async () => {
  await montar(<Tela inicial="PEDIDOS" />);
  expect(textos()).toContain('Pedido 101');
  expect(textos()).toContain('1 de 2 pedidos, do mais recente');

  await tocar('Carregar mais pedidos');
  expect(mockPagina).toHaveBeenLastCalledWith('pv1', 2);
  expect(textos()).toContain('Pedido 102');
  expect(textos()).not.toContain('Carregar mais pedidos');
});

test('parâmetro desligado esconde Mix e Pedidos e devolve os pedidos ao histórico', async () => {
  mockVeCompras = false;
  await montar(<Tela inicial="MIX" />);
  expect(textos()).not.toContain('Mix');
  expect(textos()).not.toContain('Pedidos');
  expect(mockMix).not.toHaveBeenCalled();
  // A aba pedida (Mix) sumiu: abre a primeira que existe.
  expect(mockHistorico).not.toHaveBeenCalled();
  await tocar('Histórico');
  expect(mockHistorico).toHaveBeenLastCalledWith(expect.objectContaining({ comPedidos: true }));
});
