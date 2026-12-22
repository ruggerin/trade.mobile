// Separação da visita do vendedor (docs/187) passando pela TELA do pedido: a origem 'VISITA' de
// incluirNoPedido, a espera pelo rascunho que já existe (com o plano e a filial dele), o que some da
// separação ao salvar e a reabertura sem salvar. As abas viram stubs, como em PedidoVendaScreen.modos.

const mockPorFotoAbrir = jest.fn();
let mockModoVendedor = true;
let mockPorFoto = false;
let mockOrcamento = false;
let mockPendente: unknown = null;
let mockProdutos = new Map<string, unknown>();
let mockSeparacao: Record<string, unknown> = {};
const mockCondicoesUsadas: { coluna: number | null; filialId: string | null }[] = [];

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
jest.mock('../../lib/api/pontosVenda', () => ({
  listarPontosVenda: jest.fn(async () => ({ pontos_venda: [{ id: 'pdv-1', fantasia: 'Comercial Aleixo', comercial: { plano_pagamento_padrao_id: 'p14', filial_id: 'f1', regiao_id: null } }] })),
}));
jest.mock('../../lib/api/leiturasPedido', () => ({ produtosDaLeitura: jest.fn(async () => mockProdutos) }));
jest.mock('../../lib/db/separacaoVisita', () => ({
  lerSeparacaoVisita: jest.fn(async () => mockSeparacao),
  salvarSeparacaoVisita: jest.fn(async (_v: string, sep: Record<string, unknown>) => {
    mockSeparacao = sep;
  }),
  apagarSeparacaoVisita: jest.fn(async () => {
    mockSeparacao = {};
  }),
}));
// Guarda as condições com que cada inclusão foi precificada (o linhasDaFoto de verdade roda).
jest.mock('./linhas', () => {
  const real = jest.requireActual('./linhas');
  return { ...real, linhasDaFoto: (...a: unknown[]) => (mockCondicoesUsadas.push(a[2] as { coluna: number | null; filialId: string | null }), real.linhasDaFoto(...a)) };
});
jest.mock('../../lib/api/sugestaoPedido', () => ({ buscarSugestaoPedidoLigada: jest.fn(async () => false) }));
jest.mock('../../lib/api/condicoesPagamento', () => ({
  buscarCondicoesPagamento: jest.fn(async () => ({
    planos_pagamento: [
      { id: 'p14', descricao: '14 dias', coluna_preco: 1, tipo: 'NORMAL' },
      { id: 'p28', descricao: '28 dias', coluna_preco: 3, tipo: 'NORMAL' },
    ],
    cobrancas: [],
    filiais: [{ id: 'f1', descricao: 'Matriz' }, { id: 'f2', descricao: 'Filial 2' }],
    tipos_venda: [],
  })),
}));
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
  return {
    AbaItens: (p: { linhas: { descricao: string }[]; avisoSugestao: string | null }) => (
      <>
        <Text>{`stub:AbaItens:${p.linhas.map((l) => l.descricao).join(',')}`}</Text>
        {p.avisoSugestao ? <Text>{p.avisoSugestao}</Text> : null}
      </>
    ),
  };
});
jest.mock('./vendedor/AbaProdutosVendedor', () => {
  const { Text } = jest.requireActual('react-native');
  return { AbaProdutosVendedor: () => <Text>stub:AbaProdutosVendedor</Text> };
});
jest.mock('./vendedor/AbaFecharVendedor', () => {
  const { Text } = jest.requireActual('react-native');
  return { AbaFecharVendedor: (p: { onSalvarRascunho: (() => void) | null }) => <Text onPress={p.onSalvarRascunho ?? undefined}>stub:AbaFecharVendedor</Text> };
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Alert, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { PedidoVendaScreen } from '../PedidoVendaScreen';
import { atualizarPedidoVenda, buscarPedidoVenda } from '../../lib/api/pedidosVenda';
import { apagarSeparacaoVisita, salvarSeparacaoVisita } from '../../lib/db/separacaoVisita';

jest.setTimeout(30_000);

const CLIENTE = { id: 'pdv-1', fantasia: 'Comercial Aleixo' };
const navegacao = { navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), setParams: jest.fn(), addListener: jest.fn(() => () => {}), getState: () => ({ routeNames: ['PedidoVenda'] }) };

const produto = (id: string, descricao: string) => ({
  id,
  descricao,
  codigo_barras: null,
  codigo_externo: id,
  propriedade: null,
  ativo: true,
  status_aprovacao: 'APROVADO',
  preco_tabela: 10,
  precos: [{ regiao_id: null, colunas: [10, 11, 12, null, null, null, null], desconto_maximo_pct: null }],
});
const ARROZ = produto('arroz', 'Arroz 5 kg');
const FEIJAO = produto('feijao', 'Feijão 1 kg');

const separado = (id: string, descricao: string) => ({ produto_uuid: id, descricao, codigo: id, quantidade: 1, codigo_barras_embalagem: null });
const incluir = (chave: string, itens: ReturnType<typeof separado>[]) => ({ chave, origem: 'VISITA' as const, itens });

// Rascunho da visita salvo no plano de 28 dias (coluna 3) e na filial 2; o padrão do cliente é 14 dias e filial 1.
const RASCUNHO = {
  id: 'ped-1',
  status: 'RASCUNHO',
  orcamento: false,
  itens: [],
  total: 0,
  observacao: null,
  plano_pagamento: { id: 'p28', descricao: '28 dias' },
  cobranca: null,
  filial: { id: 'f2', descricao: 'Filial 2' },
  tipo_venda: null,
  ponto_venda: CLIENTE,
};

let tela: ReactTestRenderer;
let qc: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  mockModoVendedor = true;
  mockPorFoto = false;
  mockOrcamento = false;
  mockPendente = null;
  mockProdutos = new Map([['arroz', ARROZ], ['feijao', FEIJAO]]);
  mockSeparacao = {};
  mockCondicoesUsadas.length = 0;
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  (buscarPedidoVenda as jest.Mock).mockResolvedValue({ pedido_venda: RASCUNHO, permissoes: { editar: true }, rupturas: [] });
  (atualizarPedidoVenda as jest.Mock).mockImplementation(async (_id: string, corpo: { itens: { produto_uuid: string }[] }) => ({
    pedido_venda: { ...RASCUNHO, itens: corpo.itens.map((i) => ({ id: `i-${i.produto_uuid}`, produto: { id: i.produto_uuid, descricao: i.produto_uuid }, quantidade: 1, preco: 10, preco_tabela: 10 })) },
    permissoes: { editar: true },
    rupturas: [],
  }));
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
  for (let i = 0; i < 20; i++) {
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
async function salvarRascunho() {
  await irPara('Fechar');
  const botao = tela.root.findAll((n) => n.type === Text && n.props.children === 'stub:AbaFecharVendedor')[0];
  await act(async () => botao.props.onPress());
  await esperar();
}

describe('PedidoVendaScreen com a separação da visita (docs/187)', () => {
  it('rascunho que já existe: os itens separados entram com o plano e a filial do rascunho, não os padrões do cliente', async () => {
    // Pedido já em cache: chega no primeiro render, antes do efeito que aplica plano e filial.
    qc.setQueryData(['pedidos-venda', 'ped-1'], { pedido_venda: RASCUNHO, permissoes: { editar: true }, rupturas: [] });
    await montar({ pontoVenda: CLIENTE, pedidoId: 'ped-1', visitaLocalId: 'v1', incluirNoPedido: incluir('visita:v1:1', [separado('arroz', 'Arroz 5 kg')]), separacaoVisita: 'v1' });
    expect(mockCondicoesUsadas.length).toBeGreaterThan(0);
    for (const c of mockCondicoesUsadas) {
      expect(c.coluna).toBe(3);
      expect(c.filialId).toBe('f2');
    }
    expect(textos()).toContain('stub:AbaItens:Arroz 5 kg');
  });

  it('pedido novo: entra uma vez e a origem diz que veio da visita', async () => {
    await montar({ pontoVenda: CLIENTE, visitaLocalId: 'v1', incluirNoPedido: incluir('visita:v1:2', [separado('arroz', 'Arroz 5 kg')]), separacaoVisita: 'v1' });
    expect(textos()).toContain('stub:AbaItens:Arroz 5 kg');
    expect(textos().some((t) => t.includes('1 item separado na visita entrou no pedido.'))).toBe(true);
    expect(mockCondicoesUsadas).toHaveLength(1);
  });

  it('ao salvar, sai da separação só o que entrou; o item de fora continua separado', async () => {
    mockProdutos = new Map([['arroz', ARROZ]]); // feijão fora do catálogo
    mockSeparacao = { arroz: { ...separado('arroz', 'Arroz 5 kg'), embalagem: 'UN', fator: 1 }, feijao: { ...separado('feijao', 'Feijão 1 kg'), embalagem: 'UN', fator: 1 } };
    await montar({
      pontoVenda: CLIENTE,
      pedidoId: 'ped-1',
      visitaLocalId: 'v1',
      incluirNoPedido: incluir('visita:v1:3', [separado('arroz', 'Arroz 5 kg'), separado('feijao', 'Feijão 1 kg')]),
      separacaoVisita: 'v1',
    });
    expect(Alert.alert).toHaveBeenCalledWith('Um item ficou de fora', expect.stringContaining('Feijão 1 kg'));
    await salvarRascunho();
    expect(atualizarPedidoVenda).toHaveBeenCalled();
    expect(apagarSeparacaoVisita).not.toHaveBeenCalled();
    expect(salvarSeparacaoVisita).toHaveBeenCalledWith('v1', { feijao: expect.objectContaining({ produto_uuid: 'feijao' }) });
    expect(Object.keys(mockSeparacao)).toEqual(['feijao']);
    expect(qc.getQueryData(['separacao-visita', 'v1'])).toEqual({ feijao: expect.anything() });
  });

  it('tudo entrou: a separação é apagada ao salvar', async () => {
    mockSeparacao = { arroz: { ...separado('arroz', 'Arroz 5 kg'), embalagem: 'UN', fator: 1 } };
    await montar({ pontoVenda: CLIENTE, pedidoId: 'ped-1', visitaLocalId: 'v1', incluirNoPedido: incluir('visita:v1:4', [separado('arroz', 'Arroz 5 kg')]), separacaoVisita: 'v1' });
    await salvarRascunho();
    expect(apagarSeparacaoVisita).toHaveBeenCalledWith('v1');
    expect(mockSeparacao).toEqual({});
  });

  it('voltar sem salvar mantém a separação para a próxima abertura', async () => {
    mockSeparacao = { arroz: { ...separado('arroz', 'Arroz 5 kg'), embalagem: 'UN', fator: 1 } };
    await montar({ pontoVenda: CLIENTE, pedidoId: 'ped-1', visitaLocalId: 'v1', incluirNoPedido: incluir('visita:v1:5', [separado('arroz', 'Arroz 5 kg')]), separacaoVisita: 'v1' });
    act(() => tela.unmount());
    expect(apagarSeparacaoVisita).not.toHaveBeenCalled();
    expect(salvarSeparacaoVisita).not.toHaveBeenCalled();
    expect(Object.keys(mockSeparacao)).toEqual(['arroz']);
  });
});
