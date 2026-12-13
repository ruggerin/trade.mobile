// docs/171 §5 (revisão): com a visita obrigatória (PEDIDO_VENDA_SEM_VISITA_PERMITIDO desligado, o
// padrão), "Emitir pedido com N itens" do assistente abre o check-in levando os itens; antes eles se
// perdiam e o pedido abria vazio depois da visita.
const mockNavigate = jest.fn();
let mockSemVisita = false;
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate, getState: () => ({ routeNames: [] }) }) }));
jest.mock('../../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: { id: 'u-1' } }) }));
jest.mock('../../lib/pedidoVenda', () => ({ podeTirarPedido: () => true }));
jest.mock('../../lib/api/parametros', () => ({
  buscarPedidoSemVisitaPermitido: jest.fn(async () => mockSemVisita),
  buscarPedidoPorFoto: jest.fn(async () => false),
}));
jest.mock('../../lib/api/sugestaoPedido', () => ({ buscarSugestaoPedidoLigada: jest.fn(async () => false) }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create } from 'react-test-renderer';
import type { PontoVenda } from '../../types/api';
import { useAcoesCliente } from './useAcoesCliente';

const CLIENTE = { id: 'pv-1', fantasia: 'Mercado Silva' } as PontoVenda;
const ITENS = [{ produto: { id: 'arroz', descricao: 'Arroz', codigo_barras: null, codigo_externo: '1', preco_tabela: 24.9, desconto_maximo_pct: null }, quantidade: 22 }];

async function acoes() {
  let atual!: ReturnType<typeof useAcoesCliente>;
  function Sonda() {
    atual = useAcoesCliente(CLIENTE);
    return null;
  }
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => {
    create(
      <QueryClientProvider client={queryClient}>
        <Sonda />
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return atual;
}

beforeEach(() => mockNavigate.mockReset());

it('visita obrigatória: o check-in leva os itens do assistente', async () => {
  mockSemVisita = false;
  const a = await acoes();
  a.incluirDoAssistente(ITENS);
  expect(mockNavigate).toHaveBeenCalledWith('PontoVendaCheckin', { pontoVenda: CLIENTE, ordemServico: undefined, pedidoInicial: { repetirItens: ITENS, doAssistente: true } });
  expect(a.dicaIncluir).toMatch(/os itens seguem para o pedido da visita/);
});

it('visita obrigatória: "Iniciar pedido" sem itens abre o check-in como antes', async () => {
  mockSemVisita = false;
  (await acoes()).iniciarPedido();
  expect(mockNavigate).toHaveBeenCalledWith('PontoVendaCheckin', { pontoVenda: CLIENTE, ordemServico: undefined });
});

it('pedido sem visita: abre o pedido direto com os itens', async () => {
  mockSemVisita = true;
  const a = await acoes();
  a.incluirDoAssistente(ITENS);
  expect(mockNavigate).toHaveBeenCalledWith('PedidoVenda', { pontoVenda: { id: 'pv-1', fantasia: 'Mercado Silva' }, repetirItens: ITENS, doAssistente: true });
  expect(a.dicaIncluir).toBeNull();
});
