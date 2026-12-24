// docs/138 — folha rápida da carteira, abas Mix/Trade e a ficha do cliente do vendedor.

const mockNavigate = jest.fn();
let mockRotas: string[] = ['Cliente', 'PedidoVenda', 'PontoVendaCheckin', 'NaoVenda'];
let mockSemVisita = false;
let mockPorFoto = false;
let mockTrade = true;
let mockSugestao = false;
let mockPendente: unknown = null;
let mockOrcamento = false;
let mockPermissoes = ['pedidos_venda.criar', 'pedidos_venda.modo_vendedor'];
const mockMix = jest.fn();
const mockOcorrencias = jest.fn();
let mockLeituraLigada = false;
let mockLeituraSupervisorLigada = false;
const mockLeitura = jest.fn();
const mockTitulos = jest.fn();
const mockLimite = jest.fn();
const mockPedidosLoja = jest.fn();
const mockDetalhe = jest.fn();

jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: mockNavigate, getState: () => ({ routeNames: mockRotas }) }),
    useFocusEffect: (efeito: () => void) => useEffect(efeito, [efeito]),
  };
});
jest.mock('../../lib/api/parametros', () => ({
  buscarPedidoSemVisitaPermitido: jest.fn(async () => mockSemVisita),
  buscarPedidoPorFoto: jest.fn(async () => mockPorFoto),
  buscarConfigOrcamento: jest.fn(async () => ({ habilitado: mockOrcamento, validadeDias: 7 })),
}));
jest.mock('../../lib/api/clientesNovos', () => ({ useCadastroPendenteDaLoja: () => mockPendente }));
jest.mock('../../lib/auth/AuthContext', () => ({
  useAuth: () => ({
    usuario: {
      id: 'v1',
      nome: 'Vendedor',
      user_type: 'PROMOTOR',
      empresa: { pedidos_venda_habilitado: true, trade_habilitado: mockTrade },
      perfil: { id: 'p', nome: 'Vendedor', permissoes: mockPermissoes },
    },
  }),
}));
jest.mock('../../lib/api/sugestaoPedido', () => ({ buscarSugestaoPedidoLigada: jest.fn(async () => mockSugestao) }));
jest.mock('../../lib/api/fichaCliente', () => ({
  buscarCarteiraDiasSemCompra: jest.fn(async () => 30),
  buscarMixCliente: (...a: unknown[]) => mockMix(...a),
  buscarOcorrenciasTrade: (...a: unknown[]) => mockOcorrencias(...a),
}));
jest.mock('../../lib/api/leituraCliente', () => ({
  CHAVE_LEITURA_CLIENTE: 'CLIENTE_LEITURA_COMERCIAL_APP',
  CHAVE_LEITURA_SUPERVISOR: 'CLIENTE_LEITURA_COMERCIAL_SUPERVISOR',
  buscarLeituraClienteHabilitada: jest.fn(async () => mockLeituraLigada),
  buscarLeituraSupervisorHabilitada: jest.fn(async () => mockLeituraSupervisorLigada),
  buscarLeituraCliente: (...a: unknown[]) => mockLeitura(...a),
}));
jest.mock('../../lib/api/condicoesPagamento', () => ({ buscarCondicoesPagamento: jest.fn(async () => ({ planos_pagamento: [], cobrancas: [], filiais: [] })) }));
jest.mock('../../lib/api/historicoLoja', () => ({ buscarPedidosLoja: (...a: unknown[]) => mockPedidosLoja(...a) }));
jest.mock('../../lib/api/naoVendas', () => ({ listarMinhasNaoVendas: jest.fn(async () => []) }));
jest.mock('../../lib/api/pedidosVenda', () => ({
  listarMeusPedidosVenda: jest.fn(async (p: { ponto_venda_uuid?: string }) => ({
    pedidos_venda: p.ponto_venda_uuid
      ? [{ id: 'ped-1', status: 'CONCLUIDO', total: 120, total_itens: 1, itens: [{ id: 'i1', quantidade: 2, subtotal: 120, produto: { id: 'pr', descricao: 'Arroz' } }], created_at: '2026-12-01T10:00:00-04:00' }]
      : [],
  })),
}));
jest.mock('../../lib/api/limiteCredito', () => ({ buscarPedidosLimite: (...a: unknown[]) => mockLimite(...a) }));
jest.mock('../../lib/api/pontosVenda', () => ({
  buscarTitulosCliente: (...a: unknown[]) => mockTitulos(...a),
  buscarPontoVenda: (...a: unknown[]) => mockDetalhe(...a),
}));
jest.mock('../../components/PedidosNaFila', () => ({ usePedidosNaFila: () => ({ pedidos: [], recarregar: () => {} }) }));
jest.mock('../../lib/network', () => ({ estaOnline: jest.fn(async () => true) }));
jest.mock('../../lib/uuid', () => ({ gerarUuidLocal: () => 'uuid-local' }));
jest.mock('../../lib/db/database', () => ({
  ehErroDeRede: (e: { isAxiosError?: boolean; response?: unknown }) => !!e?.isAxiosError && e.response === undefined,
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Alert, Text } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { FolhaCliente } from '../../components/cliente/FolhaCliente';
import type { ItemCarteira } from '../../lib/carteira';
import type { PontoVenda } from '../../types/api';
import { ClienteScreen } from '../ClienteScreen';
import { AbaMix } from './AbaMix';
import { AbaTrade } from './AbaTrade';

jest.setTimeout(30_000);

const HOJE = new Date().toISOString().slice(0, 10);
const CLIENTE = {
  id: 'pdv-1',
  fantasia: 'Comercial Aleixo',
  razao_social: 'Comercial Aleixo Ltda',
  codigo_externo: '10217',
  bairro: 'Aleixo',
  cidade: 'Manaus',
  endereco: 'Rua das Palmeiras',
  numero: '410',
  telefone: null,
  latitude: null,
  longitude: null,
  credito: { limite: 15000, disponivel: -1230, titulos_vencidos: null, atualizado_em: '2026-12-07T08:00:00-04:00' },
  comercial: { bloqueado: false, motivo_bloqueio: null, filial_id: null, regiao_id: null, plano_pagamento_padrao_id: null, cobranca_padrao_id: null, planos_permitidos: [] },
  ultima_compra_em: HOJE,
} as unknown as PontoVenda;
const ITEM: ItemCarteira = { cliente: CLIENTE, situacao: 'A_VISITAR', horario: null, naRota: true, ordemServico: null };

let tela: ReactTestRenderer;
let queryClient: QueryClient;

beforeEach(() => {
  mockNavigate.mockClear();
  mockSugestao = false;
  mockPendente = null;
  mockOrcamento = false;
  mockRotas = ['Cliente', 'PedidoVenda', 'PontoVendaCheckin', 'NaoVenda'];
  mockSemVisita = false;
  mockPorFoto = false;
  mockTrade = true;
  mockPermissoes = ['pedidos_venda.criar', 'pedidos_venda.modo_vendedor'];
  mockLeituraLigada = false;
  mockLeituraSupervisorLigada = false;
  mockLeitura.mockReset();
  mockTitulos.mockReset().mockResolvedValue({ titulos: [], resumo: { aberto: 0, vencido: 0, quantidade: 0 } });
  mockLimite.mockReset().mockResolvedValue({ habilitado: false, pode_pedir: false, pedidos: [] });
  mockPedidosLoja.mockReset().mockResolvedValue([]);
  mockDetalhe.mockReset();
  mockMix.mockResolvedValue({
    sortimento_total: 4,
    comprando: 1,
    percentual: 25,
    dias_parou: 45,
    janela_dias: 365,
    compra_sempre: [{ produto: { id: 'a', descricao: 'Arroz 5 kg' }, ultima_compra: HOJE, dias_desde_ultima: 2, compras: 3, frequencia_dias: 14 }],
    parou_de_comprar: [{ produto: { id: 'l', descricao: 'Leite em pó' }, ultima_compra: HOJE, dias_desde_ultima: 52, compras: 1, frequencia_dias: null }],
    nunca_comprou: [{ produto: { id: 'c', descricao: 'Café 500 g', codigo_externo: '77' } }],
  });
  mockOcorrencias.mockResolvedValue({ ocorrencias: [], dias: 30, ciente_disponivel: false });
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});

afterEach(() => {
  act(() => tela?.unmount());
  queryClient.clear();
});

async function montar(no: ReactNode) {
  await act(async () => {
    tela = create(<QueryClientProvider client={queryClient}>{no}</QueryClientProvider>);
  });
  await esperar();
}

async function esperar() {
  for (let i = 0; i < 10; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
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

describe('folha rápida do cliente', () => {
  it('mostra chips, crédito negativo e aviso; Iniciar pedido abre a visita quando a empresa exige', async () => {
    const fechar = jest.fn();
    await montar(<FolhaCliente item={ITEM} hoje={HOJE} limiteDias={30} onFechar={fechar} />);
    const t = textos();
    expect(t).toEqual(expect.arrayContaining(['Visitar hoje', 'Crédito estourado', 'Comprou hoje', 'Abrir ficha', 'Registrar não venda']));
    expect(t.some((x) => x.startsWith('Crédito estourado em'))).toBe(true);
    expect(t).not.toContain('Pedido por foto');

    await tocar('Iniciar pedido');
    expect(fechar).toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('PontoVendaCheckin', { pontoVenda: CLIENTE, ordemServico: undefined });
  });

  it('com pedido sem visita e por foto ligados, abre o pedido (e a foto)', async () => {
    mockSemVisita = true;
    mockPorFoto = true;
    await montar(<FolhaCliente item={ITEM} hoje={HOJE} limiteDias={30} onFechar={() => {}} />);
    await tocar('Iniciar pedido');
    expect(mockNavigate).toHaveBeenLastCalledWith('PedidoVenda', { pontoVenda: { id: 'pdv-1', fantasia: 'Comercial Aleixo' } });
    await tocar('Pedido por foto');
    expect(mockNavigate).toHaveBeenLastCalledWith('PedidoVenda', { pontoVenda: { id: 'pdv-1', fantasia: 'Comercial Aleixo' }, abrirPorFoto: true });
    await tocar('Registrar não venda');
    expect(mockNavigate).toHaveBeenLastCalledWith('NaoVenda', { cliente: { id: 'pdv-1', fantasia: 'Comercial Aleixo' } });
    await tocar('Abrir ficha');
    expect(mockNavigate).toHaveBeenLastCalledWith('Cliente', { cliente: CLIENTE, ordemServico: undefined });
  });
});

describe('folha rápida com visita obrigatória e pedido por foto', () => {
  it('Pedido por foto abre o check-in e o texto diz onde a foto fica (não promete a câmera)', async () => {
    mockSemVisita = false;
    mockPorFoto = true;
    await montar(<FolhaCliente item={ITEM} hoje={HOJE} limiteDias={30} onFechar={() => {}} />);
    expect(textos().some((x) => x.includes('o check-in abre primeiro') && x.includes('escolha "Pedido por foto"'))).toBe(true);
    await tocar('Pedido por foto');
    expect(mockNavigate).toHaveBeenLastCalledWith('PontoVendaCheckin', { pontoVenda: CLIENTE, ordemServico: undefined });
  });
});

describe('abas Mix e Trade', () => {
  it('Mix mostra cobertura e os três grupos; sem sortimento, estado vazio honesto', async () => {
    const mix = await mockMix();
    await montar(<AbaMix mix={mix} carregando={false} erro={null} onTentar={() => {}} onVerSugestao={null} />);
    expect(textos()).toEqual(expect.arrayContaining(['Compra 1 de 4 itens do sortimento', 'Compra sempre', 'Parou de comprar', 'Nunca comprou', 'Arroz 5 kg', 'a cada 14 dias', 'última há 52 dias', 'Café 500 g']));
    expect(textos()).not.toContain('Ver sugestão de pedido');

    act(() => tela.unmount());
    await montar(<AbaMix mix={{ ...mix, sortimento_total: 0 }} carregando={false} erro={null} onTentar={() => {}} onVerSugestao={null} />);
    expect(textos().some((x) => x.includes('ainda não tem sortimento'))).toBe(true);

    act(() => tela.unmount());
    await montar(<AbaMix mix={undefined} carregando={false} erro="rede" onTentar={() => {}} onVerSugestao={null} />);
    expect(textos().some((x) => x.startsWith('Sem conexão'))).toBe(true);

    // Erro com resposta (403, 500): não é falta de rede.
    act(() => tela.unmount());
    await montar(<AbaMix mix={undefined} carregando={false} erro="servidor" onTentar={() => {}} onVerSugestao={null} />);
    expect(textos().some((x) => x.startsWith('Sem conexão'))).toBe(false);
    expect(textos().some((x) => x.startsWith('Não foi possível carregar o mix'))).toBe(true);
  });

  it('Mix: o servidor corta a lista e o "e mais N" vem do total', async () => {
    const mix = await mockMix();
    await montar(<AbaMix mix={{ ...mix, nunca_comprou_total: 45, limite_lista: 30 }} carregando={false} erro={null} onTentar={() => {}} onVerSugestao={null} />);
    expect(textos()).toContain('e mais 44');
  });

  it('Trade: Incluir no pedido só em ruptura com produto vendável; alerta é só leitura', async () => {
    const incluir = jest.fn();
    const oleo = { id: 'o', descricao: 'Óleo 900 ml', codigo_barras: null, codigo_externo: '1', preco_tabela: 8.5, desconto_maximo_pct: null, ativo: true };
    await montar(
      <AbaTrade
        dados={{
          dias: 30,
          ciente_disponivel: false,
          ocorrencias: [
            { id: '1', tipo: 'RUPTURA', tipo_registro: 'Ruptura', icone: null, produto: oleo, observacao: 'Faltou na gôndola', promotor: 'Ana', visita_em: '2026-12-05T10:00:00-04:00', ocorrido_em: null },
            { id: '2', tipo: 'RUPTURA', tipo_registro: 'Ruptura', icone: null, produto: { ...oleo, id: 'x', descricao: 'Sem preço', preco_tabela: null }, observacao: null, promotor: null, visita_em: null, ocorrido_em: null },
            { id: '3', tipo: 'ALERTA', tipo_registro: 'Preço acima', icone: null, produto: null, observacao: null, promotor: null, visita_em: null, ocorrido_em: null },
          ],
        }}
        carregando={false}
        erro={null}
        onTentar={() => {}}
        onIncluir={incluir}
        onEmitirReposicao={null}
      />,
    );
    expect(textos()).toEqual(expect.arrayContaining(['Óleo 900 ml', 'Preço acima']));
    expect(textos().filter((x) => x === 'Incluir no pedido')).toHaveLength(1);
    expect(textos()).not.toContain('Ciente');
    await tocar('Incluir no pedido');
    expect(incluir).toHaveBeenCalledWith(oleo);
    // Sem quem emita o pedido, nada de reposição.
    expect(textos()).not.toContain('Emitir pedido de reposição');
  });

  it('Trade: "Emitir pedido de reposição" leva todas as rupturas vendáveis, sem repetir produto', async () => {
    const emitir = jest.fn();
    const oleo = { id: 'o', descricao: 'Óleo 900 ml', codigo_barras: null, codigo_externo: '1', preco_tabela: 8.5 as number | null, desconto_maximo_pct: null, ativo: true };
    const arroz = { ...oleo, id: 'a', descricao: 'Arroz 5 kg', preco_tabela: 25 };
    const ruptura = (id: string, produto: typeof oleo) => ({ id, tipo: 'RUPTURA' as const, tipo_registro: 'Ruptura', icone: null, produto, observacao: null, promotor: null, visita_em: null, ocorrido_em: null });
    await montar(
      <AbaTrade
        dados={{
          dias: 30,
          ciente_disponivel: false,
          ocorrencias: [ruptura('1', oleo), ruptura('2', arroz), ruptura('3', oleo), ruptura('4', { ...oleo, id: 'x', preco_tabela: null }), ruptura('5', { ...oleo, id: 'y', ativo: false })],
        }}
        carregando={false}
        erro={null}
        onTentar={() => {}}
        onIncluir={() => {}}
        onEmitirReposicao={emitir}
      />,
    );
    expect(textos()).toContain('Abre o pedido com os 2 produtos em ruptura');
    await tocar('Emitir pedido de reposição');
    expect(emitir).toHaveBeenCalledWith([oleo, arroz]);
  });
});

describe('ficha do cliente', () => {
  async function abrirFicha(extra: object = {}) {
    await montar(<ClienteScreen navigation={{ navigate: mockNavigate, goBack: jest.fn(), setOptions: jest.fn(), getState: () => ({ routeNames: mockRotas }) } as never} route={{ key: 'k', name: 'Cliente', params: { cliente: CLIENTE, ...extra } } as never} />);
  }
  const PELO_PUSH = { abrirAba: 'trade', produtoSugeridoId: 'o' };
  const OLEO = { id: 'o', descricao: 'Óleo 900 ml', codigo_barras: null, codigo_externo: '1', preco_tabela: 8.5, desconto_maximo_pct: null, ativo: true };
  const ARROZ = { ...OLEO, id: 'a', descricao: 'Arroz 5 kg', codigo_externo: '2', preco_tabela: 25 };
  const rupturaDe = (produto: typeof OLEO) => ({ id: `r-${produto.id}`, tipo: 'RUPTURA', tipo_registro: 'Ruptura', icone: null, produto, observacao: null, promotor: null, visita_em: null, ocorrido_em: null });
  const NAO_ABERTA = 'A ruptura deste aviso não está mais aberta: alguém resolveu ou o produto voltou à gôndola.';

  describe('aviso do push de ruptura (docs/168 §5)', () => {
    it('com a ruptura aberta, mostra o produto; com a lista nova do servidor sem ela, diz que fechou', async () => {
      mockOcorrencias.mockResolvedValue({ ocorrencias: [rupturaDe(OLEO)], dias: 30, ciente_disponivel: false });
      await abrirFicha(PELO_PUSH);
      expect(textos()).toContain('Óleo 900 ml está em ruptura nesta loja.');
      act(() => tela.unmount());
      queryClient.clear();

      mockOcorrencias.mockResolvedValue({ ocorrencias: [], dias: 30, ciente_disponivel: false });
      await abrirFicha(PELO_PUSH);
      expect(textos()).toContain(NAO_ABERTA);
    });

    it('sem internet não afirma que a ruptura fechou', async () => {
      mockOcorrencias.mockRejectedValue({ isAxiosError: true });
      await abrirFicha(PELO_PUSH);
      expect(textos()).not.toContain(NAO_ABERTA);
      expect(textos().some((x) => x.startsWith('Sem conexão: não deu para conferir a ruptura deste aviso'))).toBe(true);
      expect(textos()).toContain('Tentar de novo');
    });

    it('com a lista antiga guardada no aparelho (sem a ruptura nova) também não afirma', async () => {
      mockOcorrencias.mockResolvedValue({ ocorrencias: [], dias: 30, ciente_disponivel: false, doCache: true });
      await abrirFicha(PELO_PUSH);
      expect(textos()).not.toContain(NAO_ABERTA);
      expect(textos().some((x) => x.startsWith('Sem conexão: não deu para conferir'))).toBe(true);
    });

    it('erro do servidor: não deu para conferir, com "Tentar de novo"', async () => {
      mockOcorrencias.mockRejectedValue({ isAxiosError: true, response: { status: 500 } });
      await abrirFicha(PELO_PUSH);
      expect(textos()).not.toContain(NAO_ABERTA);
      expect(textos()).toContain('Não foi possível conferir a ruptura deste aviso agora.');
    });

    it('quem não emite pedido abre o Resumo, sem aba Trade nem aviso', async () => {
      mockPermissoes = [];
      mockOcorrencias.mockClear();
      await abrirFicha(PELO_PUSH);
      expect(textos()).not.toContain('Aviso do trade');
      expect(textos()).not.toContain(NAO_ABERTA);
      expect(textos()).not.toContain('Trade');
      expect(mockOcorrencias).not.toHaveBeenCalled();
    });
  });

  it('"Emitir pedido de reposição" na aba Trade abre um pedido com os produtos em ruptura', async () => {
    mockSemVisita = true;
    mockOcorrencias.mockResolvedValue({ ocorrencias: [rupturaDe(OLEO), rupturaDe(ARROZ)], dias: 30, ciente_disponivel: false });
    await abrirFicha(PELO_PUSH);
    await tocar('Emitir pedido de reposição');
    const item = (p: typeof OLEO) => ({ produto: { id: p.id, descricao: p.descricao, codigo_barras: null, codigo_externo: p.codigo_externo, preco_tabela: p.preco_tabela, desconto_maximo_pct: null }, quantidade: 1 });
    expect(mockNavigate).toHaveBeenLastCalledWith('PedidoVenda', { pontoVenda: { id: 'pdv-1', fantasia: CLIENTE.fantasia }, repetirItens: [item(OLEO), item(ARROZ)] });
  });

  it('cliente novo aguardando aprovação: "Salvar orçamento" só com orçamento ligado, e abre só como orçamento', async () => {
    mockPendente = { id: 'cn-1', loja: { id: 'pdv-1' }, pedido_liberado: false };
    mockSemVisita = true;
    mockPorFoto = true;
    await abrirFicha();
    // Sem PEDIDO_VENDA_ORCAMENTO: nada de botão que leva a um pedido que o servidor recusa.
    expect(textos()).not.toContain('Salvar orçamento');
    expect(textos()).not.toContain('Iniciar pedido');
    expect(textos()).not.toContain('Pedido por foto');
    expect(textos().some((x) => x.startsWith('Cliente novo aguardando aprovação: o pedido libera quando aprovar.'))).toBe(true);
    act(() => tela.unmount());

    mockOrcamento = true;
    await abrirFicha();
    await tocar('Salvar orçamento');
    expect(mockNavigate).toHaveBeenLastCalledWith('PedidoVenda', { pontoVenda: { id: 'pdv-1', fantasia: 'Comercial Aleixo' }, soOrcamento: true });
  });

  it('abas Resumo, Financeiro, Pedidos, Mix e Trade; rodapé com as três ações', async () => {
    await abrirFicha();
    const t = textos();
    expect(t).toEqual(expect.arrayContaining(['Resumo', 'Financeiro', 'Pedidos', 'Mix', 'Trade', 'Iniciar pedido', 'Registrar não venda', 'Crédito disponível', 'Em atraso', 'Condições', 'Cadastro do ERP']));
    // docs/150: crédito e títulos foram para a aba Financeiro; o Resumo fica só com o total vencido.
    expect(t).not.toContain('Títulos');
    expect(t.some((x) => x.startsWith('Títulos em aberto'))).toBe(false);
    // Sem PEDIDO_VENDA_SUGESTAO (ou sem a rota registrada), o cartão não aparece.
    expect(t).not.toContain('Ver sugestão de pedido');
  });

  it('empresa sem trade não mostra a aba Trade; com a sugestão ligada, o cartão abre o pedido e a sugestão por cima', async () => {
    mockTrade = false;
    mockSugestao = true;
    mockSemVisita = true;
    mockRotas = [...mockRotas, 'SugestaoPedido'];
    await abrirFicha();
    expect(textos()).not.toContain('Trade');
    await tocar('Ver sugestão de pedido');
    expect(mockNavigate).toHaveBeenCalledWith('PedidoVenda', { pontoVenda: { id: 'pdv-1', fantasia: CLIENTE.fantasia } });
    expect(mockNavigate).toHaveBeenLastCalledWith('SugestaoPedido', { pontoVendaUuid: 'pdv-1', fantasia: CLIENTE.fantasia });
  });

  it('sugestão com visita obrigatória abre a visita, como o Iniciar pedido', async () => {
    mockSugestao = true;
    mockSemVisita = false;
    mockRotas = [...mockRotas, 'SugestaoPedido'];
    await abrirFicha();
    await tocar('Ver sugestão de pedido');
    expect(mockNavigate).not.toHaveBeenCalledWith('SugestaoPedido', expect.anything());
  });

  it('a rota de sugestão registrada sem o parâmetro ligado não mostra o cartão', async () => {
    mockRotas = [...mockRotas, 'SugestaoPedido'];
    await abrirFicha();
    expect(textos()).not.toContain('Ver sugestão de pedido');
  });

  it('Acompanhar e Duplicar pedido abrem as telas do pós-venda (docs/137)', async () => {
    await abrirFicha();
    await tocar('Pedidos');
    await tocar('Acompanhar');
    expect(mockNavigate).toHaveBeenLastCalledWith('AcompanhamentoPedido', { pedidoId: 'ped-1' });
    await tocar('Duplicar pedido');
    expect(mockNavigate).toHaveBeenLastCalledWith('DuplicarPedido', { pedidoId: 'ped-1' });
  });

  it('Repetir este pedido abre um pedido novo com os itens, sem servidor', async () => {
    mockSemVisita = true;
    await abrirFicha();
    await tocar('Pedidos');
    await tocar('Emitido no app');
    await tocar('Repetir este pedido');
    expect(mockNavigate).toHaveBeenLastCalledWith('PedidoVenda', {
      pontoVenda: { id: 'pdv-1', fantasia: CLIENTE.fantasia },
      repetirItens: [{ produto: { id: 'pr', descricao: 'Arroz', codigo_barras: undefined, codigo_externo: undefined, preco_tabela: undefined, desconto_maximo_pct: undefined }, quantidade: 2 }],
    });
  });

  it('aba Mix com erro do servidor e internet não diz "Sem conexão"', async () => {
    mockMix.mockRejectedValue({ isAxiosError: true, response: { status: 500 } });
    await abrirFicha();
    await tocar('Mix');
    expect(textos().some((x) => x.startsWith('Não foi possível carregar o mix'))).toBe(true);
    expect(textos().some((x) => x.startsWith('Sem conexão'))).toBe(false);
  });

  it('aba Mix carrega do servidor', async () => {
    await abrirFicha();
    await tocar('Mix');
    expect(mockMix).toHaveBeenCalledWith('pdv-1');
    expect(textos()).toContain('Compra 1 de 4 itens do sortimento');
  });

  describe('leitura comercial do cliente (docs/188)', () => {
    const CAFE = { id: 'cafe', descricao: 'Café Serra 500 g', codigo_barras: null, codigo_externo: '9412', preco_tabela: 16.4, desconto_maximo_pct: null, ativo: true, vendavel: true };
    const LEITURA = {
      gerado_em: '2026-12-21T18:40:00-04:00',
      fuso: 'America/Manaus',
      faturamento_desde: '2024-01-02',
      ano: { ano: 2026, de: '2026-01-01', ate: '2026-12-17', anterior_de: '2025-01-01', anterior_ate: '2025-12-17', atual: 31880, anterior: 38878, minimo_pct: 3000, variacao: { tipo: 'pct', valor: -18 } },
      meses: Array.from({ length: 12 }, (_, i) => ({ mes: `2026-${String(i + 1).padStart(2, '0')}`, rotulo: `m${i + 1}/26`, valor: 2000 + i * 100, ano_anterior: 2500 })),
      parecidos: {
        criterio: 'classe_ramo',
        total_parecidas: 10,
        abaixo_do_minimo: false,
        rede_compra_pct: 60,
        total_produtos: 2,
        itens: [
          { descricao: 'Café Serra 500 g', lojas: 8, parecidas_pct: 80, situacao: 'fora_do_mix', produto: CAFE },
          { descricao: 'Produto só no ERP', lojas: 7, parecidas_pct: 70, situacao: 'nunca', produto: null },
        ],
      },
      trade: { ultima_visita: { em: '2026-12-14T10:00:00-04:00', dias: 3, promotor: 'Paulo' }, rupturas_abertas: 2, outros_alertas_abertos: 1, dias: 30, presenca_mix_pct: null },
    };

    it('desligado: a ficha fica como antes e nem chama o servidor', async () => {
      await abrirFicha();
      expect(mockLeitura).not.toHaveBeenCalled();
      expect(textos().some((x) => x.startsWith('Comprado no ano'))).toBe(false);
      expect(textos()).not.toContain('Oportunidades neste cliente');
      expect(textos()).not.toContain('Mix comprado');
    });

    it('Resumo do protótipo V1: Comprado no ano na grade e Oportunidades com PAROU, PARECIDOS e RUPTURA', async () => {
      mockSemVisita = true;
      mockLeituraLigada = true;
      mockLeitura.mockResolvedValue(LEITURA);
      mockOcorrencias.mockResolvedValue({ ocorrencias: [rupturaDe(OLEO)], dias: 30, ciente_disponivel: false });
      await abrirFicha();
      const t = textos();
      // Grade: última compra, ticket médio, mix comprado e comprado no ano, nessa ordem.
      const ordem = ['Última compra', 'Ticket médio', 'Mix comprado', 'Comprado no ano (2026)'].map((x) => t.indexOf(x));
      expect(ordem.every((i) => i >= 0)).toBe(true);
      expect([...ordem].sort((x, y) => x - y)).toEqual(ordem);
      expect(t).toContain('1 de 4');
      expect(t).toContain('Oportunidades neste cliente');
      expect(t).toEqual(expect.arrayContaining(['PAROU', 'Leite em pó', 'PARECIDOS', 'Café Serra 500 g', '8 de 10 lojas parecidas compram', 'RUPTURA', 'Óleo 900 ml em falta na gôndola']));
      // A oportunidade vem antes da linha do trade e depois da grade.
      expect(t.indexOf('Oportunidades neste cliente')).toBeGreaterThan(t.indexOf('Comprado no ano (2026)'));
      await tocar('Montar pedido sugerido');
      // Leite em pó não tem preço: fica de fora; café (parecidos) e óleo (ruptura), 1 de cada.
      const ultima = mockNavigate.mock.calls[mockNavigate.mock.calls.length - 1];
      expect(ultima[0]).toBe('PedidoVenda');
      expect(ultima[1].repetirItens.map((i: { produto: { id: string }; quantidade: number }) => [i.produto.id, i.quantidade])).toEqual([
        ['cafe', 1],
        ['o', 1],
      ]);
    });

    it('a linha PARECIDOS abre a aba Mix com a lista inteira', async () => {
      mockLeituraLigada = true;
      mockLeitura.mockResolvedValue(LEITURA);
      await abrirFicha();
      await tocar('Café Serra 500 g');
      expect(textos()).toContain('Clientes parecidos compram');
    });

    it('ERP começou dentro do ano: "Comprado desde 10/06", sem parecer o ano inteiro', async () => {
      mockLeituraLigada = true;
      mockLeitura.mockResolvedValue({ ...LEITURA, faturamento_desde: '2026-06-10', ano: { ...LEITURA.ano, parcial_desde: '2026-06-10', anterior: null, variacao: null } });
      await abrirFicha();
      expect(textos()).toContain('Comprado desde 10/06');
      expect(textos()).toContain('início dos dados do ERP, sem o ano inteiro');
      expect(textos()).not.toContain('Comprado no ano (2026)');
    });

    it('ligado: comprado no ano, variação, gráfico e a linha do trade que abre a aba Trade', async () => {
      mockLeituraLigada = true;
      mockLeitura.mockResolvedValue(LEITURA);
      await abrirFicha();
      expect(mockLeitura).toHaveBeenCalledWith('pdv-1');
      expect(textos()).toContain('Comprado no ano (2026)');
      expect(textos()).toContain('−18% vs. ano passado');
      expect(textos()).toContain('Evolução das compras');
      expect(textos()).toContain('Promotor esteve há 3 dias · 2 rupturas abertas');
      await tocar('Execução do trade nesta loja');
      expect(mockOcorrencias).toHaveBeenCalled();
      expect(textos().some((x) => x.startsWith('Comprado no ano'))).toBe(false);
    });

    it('empresa sem trade: sem a linha do trade', async () => {
      mockLeituraLigada = true;
      mockTrade = false;
      mockLeitura.mockResolvedValue({ ...LEITURA, trade: null });
      await abrirFicha();
      expect(textos()).toContain('Comprado no ano (2026)');
      expect(textos()).not.toContain('Execução do trade nesta loja');
    });

    it('sem internet: mostra a última leitura guardada com a data', async () => {
      mockLeituraLigada = true;
      mockLeitura.mockResolvedValue({ ...LEITURA, doCache: true });
      await abrirFicha();
      expect(textos().some((x) => x.startsWith('Leitura de ') && x.endsWith('sem conexão agora'))).toBe(true);
    });

    it('Mix: "Clientes parecidos compram" com o motivo e o "+" que inclui no pedido', async () => {
      mockSemVisita = true;
      mockLeituraLigada = true;
      mockLeitura.mockResolvedValue(LEITURA);
      await abrirFicha();
      await tocar('Mix');
      expect(textos()).toContain('Clientes parecidos compram');
      expect(textos()).toContain('8 de 10 lojas parecidas compram · nunca comprou');
      expect(textos()).toContain('Produto só no ERP');
      const mais = tela.root.findAll((n: ReactTestInstance) => typeof n.props.onPress === 'function' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Incluir '));
      // Só o item com produto no cadastro tem "+".
      expect(mais.map((n) => n.props.accessibilityLabel)).toEqual(['Incluir Café Serra 500 g no pedido']);
      await act(async () => {
        mais[0].props.onPress();
      });
      expect(mockNavigate).toHaveBeenLastCalledWith('PedidoVenda', expect.objectContaining({ pontoVenda: { id: 'pdv-1', fantasia: CLIENTE.fantasia } }));
    });

    // docs/203: o supervisor (aprova pedido) vê a mesma leitura no cliente de um RCA da equipe.
    describe('leitura do supervisor (docs/203)', () => {
      const DO_SUPERVISOR = { ...LEITURA, vendedores_responsaveis: ['Ana Souza'] };

      it('parâmetro do supervisor desligado: quem só aprova não chama a leitura, como antes', async () => {
        mockPermissoes = ['pedidos_venda.aprovar', 'pedidos_venda.modo_vendedor'];
        mockLeituraLigada = true;
        await abrirFicha();
        expect(mockLeitura).not.toHaveBeenCalled();
        expect(textos().some((x) => x.startsWith('Carteira de'))).toBe(false);
        expect(textos().some((x) => x.startsWith('Comprado no ano'))).toBe(false);
      });

      it('ligado: o supervisor vê a leitura com o vendedor responsável no topo, sem montar pedido', async () => {
        mockPermissoes = ['pedidos_venda.aprovar', 'pedidos_venda.modo_vendedor'];
        mockLeituraSupervisorLigada = true;
        mockLeitura.mockResolvedValue(DO_SUPERVISOR);
        await abrirFicha();
        expect(mockLeitura).toHaveBeenCalledWith('pdv-1');
        const t = textos();
        expect(t).toContain('Carteira de Ana Souza');
        expect(t).toContain('Comprado no ano (2026)');
        expect(t).toContain('Evolução das compras');
        expect(t).toContain('Promotor esteve há 3 dias · 2 rupturas abertas');
        expect(t).not.toContain('Montar pedido sugerido');
        // O nome vem no topo, antes da grade.
        expect(t.indexOf('Carteira de Ana Souza')).toBeLessThan(t.indexOf('Comprado no ano (2026)'));
      });

      it('supervisor que também vende: no cliente da equipe não oferece "Montar pedido sugerido"', async () => {
        mockPermissoes = ['pedidos_venda.criar', 'pedidos_venda.aprovar', 'pedidos_venda.modo_vendedor'];
        mockLeituraSupervisorLigada = true;
        mockLeitura.mockResolvedValue(DO_SUPERVISOR);
        mockOcorrencias.mockResolvedValue({ ocorrencias: [rupturaDe(OLEO)], dias: 30, ciente_disponivel: false });
        await abrirFicha();
        expect(textos()).toContain('Oportunidades neste cliente');
        expect(textos()).not.toContain('Montar pedido sugerido');
      });

      it('cliente fora da equipe (404): a ficha fica como antes, sem leitura', async () => {
        mockPermissoes = ['pedidos_venda.aprovar', 'pedidos_venda.modo_vendedor'];
        mockLeituraSupervisorLigada = true;
        mockLeitura.mockRejectedValue(Object.assign(new Error('404'), { isAxiosError: true, response: { status: 404 } }));
        await abrirFicha();
        expect(mockLeitura).toHaveBeenCalled();
        expect(textos().some((x) => x.startsWith('Carteira de'))).toBe(false);
        expect(textos().some((x) => x.startsWith('Comprado no ano'))).toBe(false);
      });

      it('vendedor (sem aprovar) com o parâmetro do supervisor ligado: igual a antes, sem nome no topo', async () => {
        mockLeituraLigada = true;
        mockLeituraSupervisorLigada = true;
        mockLeitura.mockResolvedValue(LEITURA);
        await abrirFicha();
        expect(textos()).toContain('Comprado no ano (2026)');
        expect(textos().some((x) => x.startsWith('Carteira de'))).toBe(false);
      });
    });

    // docs/206: o supervisor que só aprova — os blocos de leitura do cliente da equipe sem erro, nada
    // de ação de quem emite pedido, e o aviso quando o cliente não é de um vendedor ativo da equipe.
    describe('supervisor que só aprova (docs/206)', () => {
      const DA_EQUIPE = { ...LEITURA, vendedores_responsaveis: ['Ana Souza'] };
      const SEM_CREDITO = { ...CLIENTE, credito: undefined, comercial: undefined } as unknown as PontoVenda;
      const AVISO = 'Este cliente não está na carteira de um vendedor ativo da sua equipe. Por isso a leitura comercial não aparece aqui.';
      const erro404 = (data: object) => Object.assign(new Error('404'), { isAxiosError: true, response: { status: 404, data } });

      beforeEach(() => {
        mockPermissoes = ['pedidos_venda.aprovar', 'pedidos_venda.modo_vendedor'];
        mockLeituraSupervisorLigada = true;
      });

      it('cliente da equipe: busca o crédito no detalhe, abre o Financeiro com títulos e limite, sem ações de quem emite', async () => {
        mockLeitura.mockResolvedValue(DA_EQUIPE);
        mockDetalhe.mockResolvedValue(CLIENTE);
        mockTitulos.mockResolvedValue({ titulos: [], resumo: { aberto: 1280, vencido: 1280, quantidade: 1, vencidos_qtd: 1, maior_atraso_dias: 5 } });
        await abrirFicha({ cliente: SEM_CREDITO });
        expect(mockDetalhe).toHaveBeenCalledWith('pdv-1');
        expect(mockTitulos).toHaveBeenCalledWith('pdv-1');
        expect(mockLimite).toHaveBeenCalledWith('pdv-1');
        expect(mockPedidosLoja).toHaveBeenCalledWith('pdv-1');
        const t = textos();
        expect(t).toContain('Carteira de Ana Souza');
        expect(t).toContain('Financeiro');
        expect(t).not.toContain('Iniciar pedido');
        expect(t).not.toContain('Registrar não venda');
        expect(t).not.toContain('Montar pedido sugerido');
        expect(t).not.toContain(AVISO);

        await tocar('Pedidos');
        expect(textos().some((x) => x.startsWith('Sem conexão') || x.startsWith('Não deu para buscar'))).toBe(false);
      });

      it('sem a leitura da equipe (parâmetro desligado): não busca o detalhe e não mostra o Financeiro, como antes', async () => {
        mockLeituraSupervisorLigada = false;
        await abrirFicha({ cliente: SEM_CREDITO });
        expect(mockLeitura).not.toHaveBeenCalled();
        expect(mockDetalhe).not.toHaveBeenCalled();
        expect(mockTitulos).not.toHaveBeenCalled();
        expect(textos()).not.toContain('Financeiro');
        expect(textos()).not.toContain(AVISO);
      });

      it('cliente fora da carteira de um vendedor ativo da equipe: aviso no lugar da leitura', async () => {
        mockLeitura.mockRejectedValue(erro404({ message: 'x', motivo: 'fora_da_carteira_da_equipe' }));
        await abrirFicha({ cliente: SEM_CREDITO });
        const t = textos();
        expect(t).toContain(AVISO);
        expect(t.some((x) => x.startsWith('Carteira de'))).toBe(false);
        expect(t.some((x) => x.startsWith('Comprado no ano'))).toBe(false);
        expect(mockDetalhe).not.toHaveBeenCalled();
        expect(t).not.toContain('Financeiro');
      });

      it('404 sem o motivo ou erro de rede não viram o aviso', async () => {
        mockLeitura.mockRejectedValue(erro404({ message: 'Not Found' }));
        await abrirFicha({ cliente: SEM_CREDITO });
        expect(textos()).not.toContain(AVISO);
        act(() => tela.unmount());
        queryClient.clear();

        mockLeitura.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true }));
        await abrirFicha({ cliente: SEM_CREDITO });
        expect(textos()).not.toContain(AVISO);
      });

      it('aberta para o Financeiro: abre a aba quando o crédito chega pelo detalhe', async () => {
        mockLeitura.mockResolvedValue(DA_EQUIPE);
        mockDetalhe.mockResolvedValue(CLIENTE);
        await abrirFicha({ cliente: SEM_CREDITO, abrirAba: 'financeiro' });
        const aba = tela.root.findAll((n: ReactTestInstance) => n.props.accessibilityRole === 'tab' && n.props.accessibilityState?.selected === true);
        expect([...new Set(aba.map((n) => n.findAllByType(Text).map((t) => [t.props.children].flat().join('')).join('')))]).toEqual(['Financeiro']);
      });

      it('Pedidos sem acesso (403) não pede para tentar de novo; "Emitidos no app" não depende dos faturados', async () => {
        mockLeitura.mockRejectedValue(erro404({ message: 'x', motivo: 'fora_da_carteira_da_equipe' }));
        mockPedidosLoja.mockRejectedValue(Object.assign(new Error('403'), { isAxiosError: true, response: { status: 403, data: { message: 'Você não atende este ponto de venda.' } } }));
        const { listarMeusPedidosVenda } = jest.requireMock('../../lib/api/pedidosVenda') as { listarMeusPedidosVenda: jest.Mock };
        listarMeusPedidosVenda.mockResolvedValueOnce({ pedidos_venda: [] }).mockResolvedValueOnce({ pedidos_venda: [] });
        await abrirFicha({ cliente: SEM_CREDITO });
        await tocar('Pedidos');
        expect(textos()).toContain('Você não tem acesso aos pedidos faturados deste cliente.');
        expect(textos().some((x) => x.startsWith('Não deu para buscar'))).toBe(false);
        await tocar('Emitidos no app');
        expect(textos()).toContain('Nenhum pedido ainda.');
      });

      it('quem emite pedido continua com "Registrar não venda" e sem o aviso', async () => {
        mockPermissoes = ['pedidos_venda.criar', 'pedidos_venda.modo_vendedor'];
        await abrirFicha();
        expect(textos()).toContain('Registrar não venda');
        expect(textos()).toContain('Iniciar pedido');
        expect(textos()).not.toContain(AVISO);
      });
    });
  });
});
