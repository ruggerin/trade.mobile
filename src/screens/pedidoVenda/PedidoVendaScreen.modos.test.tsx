// A tela do pedido junta as frentes do vendedor (docs/139 e 140) com a do promotor: este teste
// renderiza a TELA (não só os componentes) e garante a troca por modo, a volta da sugestão
// (`incluirNoPedido`) e o "Pedido por foto" vindo da carteira. As abas viram stubs que só dizem quem
// foi montado; o resto da tela é o de verdade.

const mockPorFotoAbrir = jest.fn();
let mockModoVendedor = true;
let mockPorFoto = false;
let mockOrcamento = false;
let mockPendente: unknown = null;
let mockSugestaoLigada = false;
let rotas = ['PedidoVenda'];

jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../../lib/useEspacoInferior', () => ({ useEspacoInferior: () => 0 }));
jest.mock('../../lib/auth/AuthContext', () => ({
  useAuth: () => ({
    usuario: {
      id: 'v1',
      nome: 'Vendedor',
      user_type: 'PROMOTOR',
      empresa: { pedidos_venda_habilitado: true, trade_habilitado: true },
      perfil: { id: 'p', nome: 'Perfil', permissoes: mockModoVendedor ? ['pedidos_venda.criar', 'pedidos_venda.modo_vendedor'] : ['pedidos_venda.criar'] },
    },
  }),
}));
jest.mock('../../lib/api/pedidosVenda', () => ({
  acaoPedidoVenda: jest.fn(),
  atualizarPedidoVenda: jest.fn(),
  buscarPedidoVenda: jest.fn(),
  buscarUltimaCompra: jest.fn(async () => null),
  criarPedidoVenda: jest.fn(),
}));
jest.mock('../../lib/api/parametros', () => ({
  buscarConfigOrcamento: jest.fn(async () => ({ habilitado: mockOrcamento, validadeDias: 7 })),
  buscarPedidoIntegracaoErp: jest.fn(async () => false),
  buscarPedidoPorFoto: jest.fn(async () => mockPorFoto),
  buscarPedidoSemVisitaPermitido: jest.fn(async () => true),
  buscarPedidoVendaOffline: jest.fn(async () => true),
  // docs/160: saldo flex e campanhas desligados (a tela fica como antes).
  buscarPoliticaSaldoFlex: jest.fn(async () => ({ habilitado: false, credito_pct: 100, limite_negativo: 0, sem_saldo: 'AUTORIZA' })),
  buscarCampanhasVendaLigadas: jest.fn(async () => false),
}));
jest.mock('../../lib/api/clientesNovos', () => ({ useCadastroPendenteDaLoja: () => mockPendente }));
jest.mock('../../lib/api/pedidoVendedor', () => ({ buscarAlertasPedido: jest.fn(), buscarMixCliente: jest.fn(async () => ({ dias: 180, produtos: [] })) }));
jest.mock('../../lib/api/pontosVenda', () => ({ listarPontosVenda: jest.fn(async () => ({ pontos_venda: [] })) }));
jest.mock('../../lib/api/leiturasPedido', () => ({ produtosDaLeitura: jest.fn(async () => []) }));
jest.mock('../../lib/api/sugestaoPedido', () => ({ buscarSugestaoPedidoLigada: jest.fn(async () => mockSugestaoLigada) }));
jest.mock('../../lib/api/condicoesPagamento', () => ({ buscarCondicoesPagamento: jest.fn(async () => ({ planos_pagamento: [], cobrancas: [], filiais: [], tipos_venda: [] })) }));
jest.mock('../../lib/db/database', () => ({ ehErroDeRede: () => false }));
jest.mock('../../lib/db/filaPedidosVenda', () => ({ criarPedidoLocal: jest.fn() }));
jest.mock('../../lib/filaEnvio', () => ({ processarFilaEnvio: jest.fn() }));
jest.mock('../../components/PedidosNaFila', () => ({ usePedidosNaFila: () => ({ pedidos: [], recarregar: jest.fn() }) }));
jest.mock('../../lib/network', () => ({ estaOnline: jest.fn(async () => true) }));
jest.mock('../../lib/uuid', () => ({ gerarUuidLocal: () => 'uuid-local' }));
jest.mock('./CompartilharPedido', () => ({ CompartilharPedido: () => null }));
jest.mock('./porFoto/ModalPedidoPorFoto', () => ({ ModalPedidoPorFoto: () => null, FaixaLeitura: () => null }));
jest.mock('./porFoto/usePedidoPorFoto', () => ({ usePedidoPorFoto: () => ({ fase: 'montando', abrir: mockPorFotoAbrir, aberto: false }) }));
jest.mock('./vendedor/HistoricoCompraFolha', () => ({ HistoricoCompraFolha: () => null }));
jest.mock('./vendedor/FolhaOrcamento', () => ({ FolhaOrcamento: () => null }));
// Stubs das abas: um Text com o nome de quem montou.
jest.mock('./AbaProdutos', () => {
  const { Text } = jest.requireActual('react-native');
  return { AbaProdutos: () => <Text>stub:AbaProdutos</Text> };
});
jest.mock('./AbaFechar', () => {
  const { Text } = jest.requireActual('react-native');
  return { AbaFechar: () => <Text>stub:AbaFechar</Text> };
});
jest.mock('./AbaItens', () => {
  const { Text } = jest.requireActual('react-native');
  return { AbaItens: (p: { linhas: { descricao: string }[] }) => <Text>{`stub:AbaItens:${p.linhas.map((l) => l.descricao).join(',')}`}</Text> };
});
jest.mock('./vendedor/AbaProdutosVendedor', () => {
  const { Text } = jest.requireActual('react-native');
  return { AbaProdutosVendedor: () => <Text>stub:AbaProdutosVendedor</Text> };
});
jest.mock('./vendedor/AbaFecharVendedor', () => {
  const { Text } = jest.requireActual('react-native');
  return { AbaFecharVendedor: () => <Text>stub:AbaFecharVendedor</Text> };
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { PedidoVendaScreen } from '../PedidoVendaScreen';

jest.setTimeout(30_000);

const CLIENTE = { id: 'pdv-1', fantasia: 'Comercial Aleixo' };
const navegacao = { navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: jest.fn(() => () => {}), getState: () => ({ routeNames: rotas }) };

let tela: ReactTestRenderer;
let qc: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  mockModoVendedor = true;
  mockPorFoto = false;
  mockOrcamento = false;
  mockPendente = null;
  mockSugestaoLigada = false;
  rotas = ['PedidoVenda'];
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});

afterEach(() => {
  act(() => tela?.unmount());
  qc.clear();
});

const elemento = (params: object) => (
  <QueryClientProvider client={qc}>
    <PedidoVendaScreen navigation={navegacao as never} route={{ key: 'k', name: 'PedidoVenda', params } as never} />
  </QueryClientProvider>
);

async function esperar() {
  for (let i = 0; i < 15; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

async function montar(params: object) {
  await act(async () => {
    tela = create(elemento(params));
  });
  await esperar();
}

const textos = () => tela.root.findAllByType(Text).map((t) => [t.props.children].flat().join(''));
async function irPara(aba: 'Produtos' | 'Itens' | 'Fechar') {
  const alvo = tela.root.findAll((n) => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => t.props.children === aba))[0];
  if (!alvo) throw new Error(`sem aba ${aba}`);
  await act(async () => alvo.props.onPress());
  await esperar();
}

describe('PedidoVendaScreen por modo', () => {
  it('modo promotor/trade segue com as abas de antes', async () => {
    mockModoVendedor = false;
    await montar({ pontoVenda: CLIENTE });
    await irPara('Produtos');
    expect(textos()).toContain('stub:AbaProdutos');
    expect(textos()).not.toContain('stub:AbaProdutosVendedor');
    await irPara('Fechar');
    expect(textos()).toContain('stub:AbaFechar');
    expect(textos()).not.toContain('stub:AbaFecharVendedor');
  });

  it('modo vendedor troca Produtos e Fechar pelas telas do vendedor', async () => {
    await montar({ pontoVenda: CLIENTE });
    await irPara('Produtos');
    expect(textos()).toContain('stub:AbaProdutosVendedor');
    expect(textos()).not.toContain('stub:AbaProdutos');
    await irPara('Fechar');
    expect(textos()).toContain('stub:AbaFecharVendedor');
    expect(textos()).not.toContain('stub:AbaFechar');
  });

  it('a volta da sugestão (popTo com merge) inclui os itens da última compra no pedido em edição', async () => {
    await montar({ pontoVenda: CLIENTE });
    const itens = [{ produto: { id: 'pr', descricao: 'Arroz 5 kg', codigo_barras: null, codigo_externo: '1', preco_tabela: 10, desconto_maximo_pct: null }, quantidade: 2 }];
    await act(async () => {
      tela.update(elemento({ pontoVenda: CLIENTE, incluirNoPedido: { chave: 'k1', origem: 'ULTIMA_COMPRA', itens } }));
    });
    await esperar();
    expect(textos()).toContain('stub:AbaItens:Arroz 5 kg');
    // A mesma chave de novo (re-render) não duplica.
    await act(async () => {
      tela.update(elemento({ pontoVenda: CLIENTE, incluirNoPedido: { chave: 'k1', origem: 'ULTIMA_COMPRA', itens } }));
    });
    await esperar();
    expect(textos()).toContain('stub:AbaItens:Arroz 5 kg');
  });

  it('"Pedido por foto" da carteira abre a foto uma vez quando o parâmetro está ligado', async () => {
    mockPorFoto = true;
    await montar({ pontoVenda: CLIENTE, abrirPorFoto: true });
    expect(mockPorFotoAbrir).toHaveBeenCalledTimes(1);
  });

  it('cliente novo aguardando aprovação: sem "Enviar", só "Salvar como orçamento" (também sem internet)', async () => {
    mockOrcamento = true;
    await montar({ pontoVenda: CLIENTE, soOrcamento: true });
    await irPara('Fechar');
    expect(textos()).not.toContain('Revisar e enviar');
    expect(textos()).toContain('Salvar como orçamento');
    act(() => tela.unmount());

    // Vindo de outro caminho (visita, foto, repetir), sem o parâmetro: o cadastro pendente no cache decide.
    mockPendente = { id: 'cn-1', loja: { id: 'pdv-1' }, pedido_liberado: false };
    await montar({ pontoVenda: CLIENTE });
    await irPara('Fechar');
    expect(textos()).not.toContain('Revisar e enviar');
    expect(textos()).toContain('Salvar como orçamento');
    act(() => tela.unmount());

    // Sem orçamento na empresa: nenhuma ação que o servidor recusaria.
    mockOrcamento = false;
    await montar({ pontoVenda: CLIENTE, soOrcamento: true });
    await irPara('Fechar');
    expect(textos()).not.toContain('Revisar e enviar');
    expect(textos()).not.toContain('Salvar como orçamento');
    expect(textos()).not.toContain('Salvar');
  });

  it('sem o parâmetro do pedido por foto, abrirPorFoto não abre nada', async () => {
    await montar({ pontoVenda: CLIENTE, abrirPorFoto: true });
    expect(mockPorFotoAbrir).not.toHaveBeenCalled();
  });
  it('"Montar pedido sugerido" do resumo da visita (abrirSugestao) abre a Sugestão de pedido uma vez', async () => {
    mockSugestaoLigada = true;
    rotas = ['PedidoVenda', 'SugestaoPedido'];
    await montar({ pontoVenda: CLIENTE, visitaLocalId: 'v-1', abrirSugestao: true });
    expect(navegacao.navigate).toHaveBeenCalledTimes(1);
    expect(navegacao.navigate).toHaveBeenCalledWith('SugestaoPedido', { pontoVendaUuid: 'pdv-1', pedidoUuid: undefined, fantasia: 'Comercial Aleixo' });
  });

  it('sem a Sugestão de pedido ligada, abrirSugestao não abre nada', async () => {
    rotas = ['PedidoVenda', 'SugestaoPedido'];
    await montar({ pontoVenda: CLIENTE, abrirSugestao: true });
    expect(navegacao.navigate).not.toHaveBeenCalledWith('SugestaoPedido', expect.anything());
  });
});
