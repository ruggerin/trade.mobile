// docs/137 — telas de depois do envio do app do vendedor: acompanhamento em esteira, lista por abas
// (sem "Novo pedido", menu ⋮ por tipo) e "O que mudou".

const mockBuscar = jest.fn();
const mockAcompanhamento = jest.fn();
const mockListar = jest.fn();
const mockTransformar = jest.fn();
let mockOnline = true;
const mockNavegarAbas = jest.fn();
let mockSimilaresLigado = false;
const mockBuscarSimilares = jest.fn();

jest.mock('../../lib/api/pedidosVenda', () => ({
  buscarPedidoVenda: (...a: unknown[]) => mockBuscar(...a),
  buscarAcompanhamentoErp: (...a: unknown[]) => mockAcompanhamento(...a),
  acaoPedidoVenda: jest.fn(),
}));
jest.mock('../../lib/api/posVendaPedido', () => ({
  listarPedidosDoVendedor: (...a: unknown[]) => mockListar(...a),
  transformarEmPedido: (...a: unknown[]) => mockTransformar(...a),
}));
jest.mock('../../lib/network', () => ({ useEstaOnline: () => mockOnline }));
// docs/193: parâmetros e similares sem SQLite (o cache dos parâmetros não roda no jest).
jest.mock('../../lib/api/parametros', () => ({
  buscarPedidoVendaSimilares: async () => mockSimilaresLigado,
  buscarPedidoSemVisitaPermitido: async () => true,
  buscarConfigOrcamento: async () => ({ habilitado: false, validadeDias: 7 }),
}));
jest.mock('../../lib/api/pontosVenda', () => ({ buscarPontoVenda: jest.fn() }));
jest.mock('../../lib/api/similares', () => ({
  ...jest.requireActual('../../lib/api/similares'),
  buscarSimilares: (...a: unknown[]) => mockBuscarSimilares(...a),
}));
jest.mock('../../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: { id: 'u1', empresa: { nome_fantasia: 'Boa Mesa' } } }) }));
jest.mock('../../lib/useRecarregarAoFocar', () => ({ useRecarregarAoFocar: () => ({ atualizando: false, puxarParaAtualizar: jest.fn() }) }));
jest.mock('../../components/PedidosNaFila', () => ({ PedidosNaFila: () => null }));
jest.mock('../pedidoVenda/CompartilharPedido', () => ({ CompartilharPedido: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavegarAbas }) }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Modal, Text } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import type { AcompanhamentoErpPedido, PedidoVenda } from '../../types/api';
import { AcompanhamentoPedidoScreen } from './AcompanhamentoPedidoScreen';
import { OQueMudouScreen } from './OQueMudouScreen';
import { PedidosVendedorScreen } from './PedidosVendedorScreen';
import { moedaBR } from './ui';

function pedido(extra: Partial<PedidoVenda> = {}): PedidoVenda {
  return {
    id: 'p1',
    numero: 4861,
    status: 'CONCLUIDO',
    erp: { situacao: 'IMPORTADO', numero_pedido: '101042863', mensagem: 'Limite de crédito excedido', posicao: 'B', pedido: null },
    ponto_venda: { id: 'c1', fantasia: 'Comercial Aleixo', razao_social: null, cnpj: null },
    observacao: null,
    total: 2136.9,
    total_itens: 1,
    requer_autorizacao: false,
    itens: [{ id: 'i1', produto: { id: 'pr1', descricao: 'Arroz 5 kg', codigo_barras: null, codigo_externo: '1', imagem_url: null }, quantidade: 2, preco_tabela: 10, desconto_maximo_pct: null, preco_minimo: 9, preco: 10, desconto_pct: 0, subtotal: 20, requer_autorizacao: false }],
    historico: [{ id: 'h1', acao: 'MENSAGEM_ERP', descricao: 'ERP (erro): Limite de crédito excedido', motivo: 'Limite de crédito excedido', usuario: null, snapshot: { tipo: 'ERRO' }, created_at: '2026-12-07T10:52:00-03:00' }],
    concluido_em: null,
    created_at: '2026-12-07T10:41:00-03:00',
    updated_at: '2026-12-07T10:52:00-03:00',
    ...extra,
  } as PedidoVenda;
}

// docs/141 §5: o que o servidor devolve sem nada do ERP (extrator desligado).
function acompanhamentoVazio(extra: Partial<AcompanhamentoErpPedido> = {}): AcompanhamentoErpPedido {
  return {
    pedido_venda_id: 'p1',
    status_integracao: 'IMPORTADO',
    numero_pedido_erp: '101042863',
    posicao_erp: 'B',
    posicao_erp_em: null,
    tem_retorno_itens: false,
    resumo: { itens: 1, itens_com_corte: 0, valor_pedido: 20, valor_cortado: 0, criticas: 0, criticas_erro: 0, criticas_alerta: 0 },
    itens: [
      { id: 'i1', produto_id: 'pr1', codigo_externo_produto: '1', descricao: 'Arroz 5 kg', preco: 10, quantidade_pedida: 2, quantidade_atendida: null, quantidade_faturada: null, quantidade_cortada: null, situacao: 'SEM_RETORNO', motivo: null, motivo_codigo: null, numero_nf: null, data_nf: null, atualizado_em: null },
    ],
    criticas: [],
    ...extra,
  };
}

function textos(arvore: ReactTestRenderer): string[] {
  return arvore.root.findAllByType(Text).map((t) => {
    const junta = (c: unknown): string => (Array.isArray(c) ? c.map(junta).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : c && typeof c === 'object' && 'props' in c ? junta((c as { props: { children?: unknown } }).props.children) : '');
    return junta(t.props.children);
  });
}

function botao(arvore: ReactTestRenderer, rotulo: string): ReactTestInstance {
  const achados = arvore.root.findAll((n) => typeof n.props.onPress === 'function' && (n.props.accessibilityLabel === rotulo || textoDe(n) === rotulo));
  if (!achados.length) throw new Error(`Botão não encontrado: ${rotulo}`);
  return achados[0];
}

function textoDe(n: ReactTestInstance): string {
  return n.findAllByType(Text).map((t) => (typeof t.props.children === 'string' ? t.props.children : '')).join('');
}

async function montar(el: ReactElement): Promise<ReactTestRenderer> {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let arvore!: ReactTestRenderer;
  await act(async () => {
    arvore = create(<QueryClientProvider client={qc}>{el}</QueryClientProvider>);
  });
  // Espera as consultas assentarem (o carregando sumir).
  for (let i = 0; i < 50; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    // Pelo menos alguns ciclos: a consulta do acompanhamento do ERP só começa depois do pedido (docs/152).
    if (i >= 5 && !arvore.root.findAll((n) => (n.type as unknown as { displayName?: string })?.displayName === 'ActivityIndicator').length) break;
  }
  return arvore;
}

const navegacao = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), setOptions: jest.fn() });

jest.setTimeout(90_000);

beforeEach(() => {
  mockOnline = true;
  mockSimilaresLigado = false;
  jest.clearAllMocks();
  mockAcompanhamento.mockResolvedValue(acompanhamentoVazio());
});

describe('AcompanhamentoPedidoScreen', () => {
  it('mostra a esteira bloqueada, faltas sem dado inventado e as críticas do ERP', async () => {
    mockBuscar.mockResolvedValue({ pedido_venda: pedido(), permissoes: { duplicar: true } });
    const nav = navegacao();
    const arvore = await montar(<AcompanhamentoPedidoScreen navigation={nav as never} route={{ key: 'k', name: 'AcompanhamentoPedido', params: { pedidoId: 'p1' } } as never} />);

    expect(textos(arvore)).toContain('Pedido 4.861');
    expect(textos(arvore).some((t) => t.startsWith('Bloqueado no ERP'))).toBe(true);
    expect(textos(arvore)).toContain('Limite de crédito excedido');

    await act(async () => botao(arvore, 'Faltas e cortes').props.onPress());
    expect(textos(arvore).some((t) => t.includes('O ERP ainda não mandou ao Horus o que atendeu de cada item deste pedido'))).toBe(true);
    expect(textos(arvore).some((t) => t.startsWith('Ficou fora'))).toBe(false);
    expect(textos(arvore).some((t) => /R\$/.test(t) && t.includes('não foram faturados'))).toBe(false);

    await act(async () => botao(arvore, 'Críticas (1)').props.onPress());
    expect(textos(arvore)).toContain('Erro');

    await act(async () => botao(arvore, 'Duplicar pedido').props.onPress());
    expect(nav.navigate).toHaveBeenCalledWith('DuplicarPedido', { pedidoId: 'p1' });
  });

  it('com retorno do ERP: faltas item a item, resumo na esteira e críticas estruturadas sem repetir o histórico', async () => {
    const historico = [
      { id: 'h0', acao: 'ENVIADO_AO_ERP', descricao: 'Enviado ao ERP', motivo: null, usuario: null, snapshot: null, created_at: '2026-12-07T13:41:00.000000Z' },
      // A crítica estruturada também gera esta linha no histórico (docs/141 §1): não pode aparecer duas vezes.
      { id: 'h1', acao: 'MENSAGEM_ERP', descricao: 'ERP (alerta): Pedido bloqueado: limite de crédito', motivo: 'Pedido bloqueado: limite de crédito', usuario: null, snapshot: { tipo: 'ALERTA', critica: 'c1' }, created_at: '2026-12-07T13:50:00.000000Z' },
    ];
    const itemBase = { id: 'i1', produto: { id: 'pr1', descricao: 'Arroz 5 kg', codigo_barras: null, codigo_externo: 'P1', imagem_url: null }, quantidade: 12, preco_tabela: 10, desconto_maximo_pct: null, preco_minimo: 9, preco: 10, desconto_pct: 0, subtotal: 120, requer_autorizacao: false };
    mockBuscar.mockResolvedValue({
      pedido_venda: pedido({
        erp: { situacao: 'IMPORTADO', numero_pedido: '554120', mensagem: null, posicao: 'F', pedido: null },
        itens: [itemBase, { ...itemBase, id: 'i2', produto: { ...itemBase.produto, id: 'pr2', descricao: 'Feijão 1kg', codigo_externo: 'P2' }, quantidade: 6, preco: 20, subtotal: 120 }],
        historico,
      }),
      permissoes: { duplicar: true },
    });
    mockAcompanhamento.mockResolvedValue(
      acompanhamentoVazio({
        posicao_erp: 'F',
        tem_retorno_itens: true,
        resumo: { itens: 2, itens_com_corte: 1, valor_pedido: 240, valor_cortado: 40, criticas: 1, criticas_erro: 0, criticas_alerta: 1 },
        itens: [
          { id: 'i1', produto_id: 'pr1', codigo_externo_produto: 'P1', descricao: 'Arroz 5 kg', preco: 10, quantidade_pedida: 12, quantidade_atendida: 12, quantidade_faturada: 12, quantidade_cortada: 0, situacao: 'FATURADO', motivo: null, motivo_codigo: null, numero_nf: '88001', data_nf: '2026-12-07', atualizado_em: null },
          { id: 'i2', produto_id: 'pr2', codigo_externo_produto: 'P2', descricao: 'Feijão 1kg', preco: 20, quantidade_pedida: 6, quantidade_atendida: 4, quantidade_faturada: 4, quantidade_cortada: 2, situacao: 'CORTE_PARCIAL', motivo: 'Falta no Winthor', motivo_codigo: 'FALTA', numero_nf: null, data_nf: null, atualizado_em: null },
        ],
        criticas: [
          { id: 'c1', nivel: 'ALERTA', codigo: '12', mensagem: 'Pedido bloqueado: limite de crédito', item: null, origem: 'ERP', ocorreu_em: '2026-12-07T13:50:00Z' },
          { id: 'c2', nivel: 'INFO', codigo: null, mensagem: 'Falta de estoque', item: { id: 'i2', produto_id: 'pr2', descricao: 'Feijão 1kg' }, origem: 'ERP', ocorreu_em: '2026-12-07T14:00:00Z' },
        ],
      }),
    );
    const nav = navegacao();
    const arvore = await montar(<AcompanhamentoPedidoScreen navigation={nav as never} route={{ key: 'k', name: 'AcompanhamentoPedido', params: { pedidoId: 'p1' } } as never} />);
    expect(mockAcompanhamento).toHaveBeenCalledWith('p1');

    // Resumo na esteira e no Detalhes.
    expect(textos(arvore)).toContain(`Ficou fora: ${moedaBR(40)} · 1 de 2 itens com corte`);
    expect(textos(arvore)).toContain(`${moedaBR(40)} · 1 de 2 itens com corte`);

    // O toque no resumo abre a aba Faltas e cortes; o item cortado vem primeiro.
    await act(async () => botao(arvore, `Ficou fora: ${moedaBR(40)} · 1 de 2 itens com corte. Ver faltas e cortes`).props.onPress());
    const t = textos(arvore);
    expect(t).toContain('Faltas e cortes (1)');
    expect(t).toContain('Corte parcial');
    expect(t).toContain('Faturado');
    expect(t).toContain('Motivo: Falta no Winthor');
    expect(t).toContain(`Valor que ficou fora: ${moedaBR(40)}`);
    expect(t).toContain('NF 88001 · 07/12/2026');
    expect(t.indexOf('Feijão 1kg')).toBeLessThan(t.indexOf('Arroz 5 kg'));
    expect(t.some((x) => x.includes('O ERP ainda não mandou'))).toBe(false);
    // PEDIDO_VENDA_SIMILARES desligado (padrão): sem o botão do protótipo (docs/193).
    expect(t).not.toContain('Emitir pedido com similares');

    // Críticas: a fila do histórico + as estruturadas, sem a linha repetida, com o produto.
    await act(async () => botao(arvore, 'Críticas (3)').props.onPress());
    const c = textos(arvore);
    expect(c.filter((x) => x === 'Pedido bloqueado: limite de crédito')).toHaveLength(1);
    expect(c).toContain('Enviado ao ERP');
    expect(c).toContain('Produto: Feijão 1kg');
    expect(c).toContain('Alerta');
  });

  it('se a leitura do acompanhamento falha, as críticas seguem do histórico e a aba de faltas oferece tentar de novo', async () => {
    mockBuscar.mockResolvedValue({ pedido_venda: pedido(), permissoes: { duplicar: true } });
    mockAcompanhamento.mockRejectedValue(new Error('500'));
    const arvore = await montar(<AcompanhamentoPedidoScreen navigation={navegacao() as never} route={{ key: 'k', name: 'AcompanhamentoPedido', params: { pedidoId: 'p1' } } as never} />);
    await act(async () => botao(arvore, 'Faltas e cortes').props.onPress());
    expect(textos(arvore)).toContain('Não foi possível buscar as faltas e cortes no servidor.');
    mockAcompanhamento.mockResolvedValue(acompanhamentoVazio());
    await act(async () => botao(arvore, 'Tentar de novo').props.onPress());
    await act(async () => botao(arvore, 'Críticas (1)').props.onPress());
    expect(textos(arvore)).toContain('Limite de crédito excedido');
  });

  it('rascunho não consulta o acompanhamento do ERP', async () => {
    mockBuscar.mockResolvedValue({ pedido_venda: pedido({ status: 'RASCUNHO', erp: undefined }), permissoes: {} });
    await montar(<AcompanhamentoPedidoScreen navigation={navegacao() as never} route={{ key: 'k', name: 'AcompanhamentoPedido', params: { pedidoId: 'p1' } } as never} />);
    expect(mockAcompanhamento).not.toHaveBeenCalled();
  });

  it('sem conexão, diz que a tela precisa de internet', async () => {
    mockOnline = false;
    mockBuscar.mockRejectedValue(new Error('Network Error'));
    const arvore = await montar(<AcompanhamentoPedidoScreen navigation={navegacao() as never} route={{ key: 'k', name: 'AcompanhamentoPedido', params: { pedidoId: 'p1' } } as never} />);
    expect(textos(arvore).some((t) => t.startsWith('Sem conexão. Esta tela precisa de internet'))).toBe(true);
  });

  it('orçamento abre a tela do orçamento', async () => {
    mockBuscar.mockResolvedValue({ pedido_venda: pedido({ status: 'RASCUNHO', orcamento: true, erp: undefined }), permissoes: {} });
    const nav = navegacao();
    await montar(<AcompanhamentoPedidoScreen navigation={nav as never} route={{ key: 'k', name: 'AcompanhamentoPedido', params: { pedidoId: 'p1' } } as never} />);
    expect(nav.replace).toHaveBeenCalledWith('Orcamento', { pedidoId: 'p1' });
  });
});

describe('PedidosVendedorScreen', () => {
  const lista = [
    pedido({ id: 'a', numero: 4861 }),
    pedido({ id: 'r', numero: null, status: 'RASCUNHO', erp: undefined, historico: undefined }),
    pedido({ id: 'f', numero: 4781, erp: { situacao: 'IMPORTADO', numero_pedido: '9', mensagem: null, posicao: 'F', pedido: null } }),
  ];

  it('não oferece pedido novo e só mostra Orçamentos com o parâmetro ligado', async () => {
    mockListar.mockResolvedValue({ pedidos: lista, orcamentoHabilitado: false });
    const arvore = await montar(<PedidosVendedorScreen navigation={navegacao() as never} route={{ key: 'k', name: 'PedidosLista', params: undefined } as never} />);
    const t = textos(arvore);
    expect(t).toEqual(expect.arrayContaining(['Em aberto', 'Encerrados', 'Todos']));
    expect(t).not.toContain('Orçamentos');
    expect(t.some((x) => /Novo pedido|Emitir pedido/.test(x))).toBe(false);
    // Em aberto: o bloqueado e o rascunho; o faturado fica nos encerrados.
    expect(t).toContain('Bloqueado no ERP');
    expect(t).toContain('Rascunho');
    expect(t).not.toContain('Faturado');
    expect(mockListar).toHaveBeenCalledWith({ orcamento: 0, status: ['RASCUNHO', 'PENDENTE_AUTORIZACAO', 'APROVADO', 'CONCLUIDO'] });
  });

  it('ícone "faltas e cortes" só no pedido com corte informado pelo ERP (docs/152)', async () => {
    const itemCortado = { id: 'i1', produto: null, quantidade: 6, preco_tabela: 10, desconto_maximo_pct: null, preco_minimo: 9, preco: 10, desconto_pct: 0, subtotal: 60, requer_autorizacao: false, quantidade_cortada: 2 };
    mockListar.mockResolvedValue({
      pedidos: [
        pedido({ id: 'c', numero: 5001, erp: { situacao: 'IMPORTADO', numero_pedido: '7', mensagem: null, posicao: 'L', pedido: null }, itens: [itemCortado] }),
        pedido({ id: 's', numero: 5002, erp: { situacao: 'IMPORTADO', numero_pedido: '8', mensagem: null, posicao: 'L', pedido: null }, itens: [{ ...itemCortado, quantidade_cortada: null }] }),
      ],
      orcamentoHabilitado: false,
    });
    const arvore = await montar(<PedidosVendedorScreen navigation={navegacao() as never} route={{ key: 'k', name: 'PedidosLista', params: undefined } as never} />);
    const rotulos = arvore.root.findAll((n) => typeof n.props.accessibilityLabel === 'string' && typeof n.props.onPress === 'function' && n.props.accessibilityLabel.includes('Comercial Aleixo')).map((n) => n.props.accessibilityLabel as string);
    expect(rotulos.find((r) => r.startsWith('Pedido 5.001'))).toContain('Tem faltas ou cortes');
    expect(rotulos.find((r) => r.startsWith('Pedido 5.002'))).not.toContain('Tem faltas ou cortes');
  });

  it('menu ⋮ por tipo: rascunho pode continuar, duplicar e cancelar', async () => {
    mockListar.mockResolvedValue({ pedidos: lista, orcamentoHabilitado: true });
    const nav = navegacao();
    const arvore = await montar(<PedidosVendedorScreen navigation={nav as never} route={{ key: 'k', name: 'PedidosLista', params: undefined } as never} />);
    expect(textos(arvore)).toContain('Orçamentos');

    await act(async () => botao(arvore, 'Mais opções: Rascunho de Comercial Aleixo').props.onPress());
    const menu = arvore.root.findByType(Modal);
    const opcoes = menu.findAllByType(Text).map((x) => x.props.children).filter((x) => typeof x === 'string');
    expect(opcoes).toEqual(expect.arrayContaining(['Continuar rascunho', 'Duplicar pedido', 'Cancelar rascunho']));

    await act(async () => botao(arvore, 'Mais opções: Pedido 4.861 de Comercial Aleixo').props.onPress());
    const opcoesPedido = arvore.root.findByType(Modal).findAllByType(Text).map((x) => x.props.children).filter((x) => typeof x === 'string');
    expect(opcoesPedido).toEqual(expect.arrayContaining(['Acompanhar pedido', 'Duplicar pedido', 'Enviar espelho']));
    expect(opcoesPedido).not.toContain('Cancelar rascunho');

    await act(async () => botao(arvore, 'Duplicar pedido').props.onPress());
    expect(nav.navigate).toHaveBeenCalledWith('DuplicarPedido', { pedidoId: 'a' });
  });
});

describe('PedidosVendedorScreen montada (sem barra inferior)', () => {
  it('o Início chama de novo com aba: a lista volta para a aba pedida', async () => {
    mockListar.mockResolvedValue({ pedidos: [], orcamentoHabilitado: false });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const nav = navegacao();
    const tela = (params: unknown) => (
      <QueryClientProvider client={qc}>
        <PedidosVendedorScreen navigation={nav as never} route={{ key: 'k', name: 'PedidosLista', params } as never} />
      </QueryClientProvider>
    );
    let arvore!: ReactTestRenderer;
    await act(async () => {
      arvore = create(tela({ aba: 'aberto' }));
    });
    const ativa = () => arvore.root.find((n) => typeof n.props.onEscolher === 'function' && 'ativa' in n.props).props.ativa;
    await act(async () => botao(arvore, 'Encerrados').props.onPress());
    expect(ativa()).toBe('enc');

    // Mesma aba de antes, mas uma navegação nova (objeto de params novo).
    await act(async () => arvore.update(tela({ aba: 'aberto' })));
    expect(ativa()).toBe('aberto');
    act(() => arvore.unmount());
  });
});

describe('OQueMudouScreen', () => {
  it('resume o que mudou e abre o rascunho', async () => {
    const nav = navegacao();
    const novo = pedido({ id: 'novo', status: 'RASCUNHO', total: 1986.4, itens: [pedido().itens![0], { ...pedido().itens![0], id: 'i2' }] });
    const arvore = await montar(
      <OQueMudouScreen
        navigation={nav as never}
        route={{
          key: 'k',
          name: 'OQueMudou',
          params: {
            origem: 'duplicar',
            pedido: novo,
            mudancas: [
              { produto: { id: 'x', descricao: 'Achocolatado 400 g' }, tipo: 'removido_bloqueado', de: 1, para: null, mensagem: '' },
              { produto: { id: 'pr1', descricao: 'Arroz 5 kg' }, tipo: 'preco_subiu', de: 146.9, para: 149.4, mensagem: '' },
            ],
            anterior: { titulo: 'Pedido 4.790', cliente: 'Mercadinho São Raimundo', total: 2240.1, itens: 3, criadoEm: '2026-12-01T10:00:00-03:00' },
          },
        } as never}
      />,
    );
    const t = textos(arvore);
    expect(t).toContain('Saíram do pedido (1)');
    expect(t).toContain('Venda bloqueada nesta filial');
    expect(t).toContain('Preço subiu (1)');
    expect(t).toContain('2 de 3');
    expect(t.some((x) => x.startsWith('= 1 item sem mudança'))).toBe(true);
    expect(t).toContain('Pedido 4.790 não muda. O novo nasce como rascunho.');

    await act(async () => botao(arvore, 'Abrir pedido em rascunho').props.onPress());
    expect(nav.replace).toHaveBeenCalledWith('PedidoVenda', { pedidoId: 'novo' });
  });
});

describe('Emitir pedido com similares (docs/193)', () => {
  it('com o parâmetro ligado e um corte: escolhe o similar e o pedido novo nasce com a quantidade cortada', async () => {
    mockSimilaresLigado = true;
    mockBuscar.mockResolvedValue({ pedido_venda: pedido(), permissoes: { duplicar: true } });
    mockAcompanhamento.mockResolvedValue(
      acompanhamentoVazio({
        tem_retorno_itens: true,
        resumo: { itens: 1, itens_com_corte: 1, valor_pedido: 20, valor_cortado: 20, criticas: 0, criticas_erro: 0, criticas_alerta: 0 },
        itens: [
          { id: 'i1', produto_id: 'pr1', codigo_externo_produto: '1', descricao: 'Feijão Carioca 1kg', preco: 7.8, quantidade_pedida: 6, quantidade_atendida: 0, quantidade_faturada: null, quantidade_cortada: 6, situacao: 'CORTADO', motivo: 'Sem estoque', motivo_codigo: null, numero_nf: null, data_nf: null, atualizado_em: null },
        ],
      }),
    );
    mockBuscarSimilares.mockResolvedValue({
      produto: { id: 'pr1', descricao: 'Feijão Carioca 1kg' },
      similares: [{ produto: { id: 'pr9', descricao: 'Feijão Grão Nobre 1kg', codigo_barras: '789', codigo_externo: '3240', desconto_maximo_pct: null }, motivo: 'MESMA_MARCA', preco_tabela: 7.5, estoque: 80 }],
    });
    const nav = navegacao();
    const arvore = await montar(<AcompanhamentoPedidoScreen navigation={nav as never} route={{ key: 'k', name: 'AcompanhamentoPedido', params: { pedidoId: 'p1' } } as never} />);

    await act(async () => botao(arvore, 'Faltas e cortes (1)').props.onPress());
    await act(async () => botao(arvore, 'Emitir pedido com similares').props.onPress());
    await act(async () => botao(arvore, 'Escolher similar para Feijão Carioca 1kg').props.onPress());
    for (let i = 0; i < 5; i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10));
      });
    }
    expect(mockBuscarSimilares).toHaveBeenCalledWith('pr1', { pontoVendaId: 'c1', planoId: null, filialId: null });
    await act(async () => botao(arvore, 'Escolher por Feijão Grão Nobre 1kg').props.onPress());
    expect(textos(arvore)).toContain('Ficou fora: 6 un');
    await act(async () => botao(arvore, 'Emitir pedido com 1 similar').props.onPress());
    expect(nav.navigate).toHaveBeenCalledWith('PedidoVenda', {
      pontoVenda: { id: 'c1', fantasia: 'Comercial Aleixo' },
      repetirItens: [{ produto: { id: 'pr9', descricao: 'Feijão Grão Nobre 1kg', codigo_barras: '789', codigo_externo: '3240', preco_tabela: 7.5, desconto_maximo_pct: null }, quantidade: 6 }],
    });
  });
});
