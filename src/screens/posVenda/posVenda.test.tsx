// docs/137 — telas de depois do envio do app do vendedor: acompanhamento em esteira, lista por abas
// (sem "Novo pedido", menu ⋮ por tipo) e "O que mudou".

const mockBuscar = jest.fn();
const mockListar = jest.fn();
const mockTransformar = jest.fn();
let mockOnline = true;
const mockNavegarAbas = jest.fn();

jest.mock('../../lib/api/pedidosVenda', () => ({ buscarPedidoVenda: (...a: unknown[]) => mockBuscar(...a), acaoPedidoVenda: jest.fn() }));
jest.mock('../../lib/api/posVendaPedido', () => ({
  listarPedidosDoVendedor: (...a: unknown[]) => mockListar(...a),
  transformarEmPedido: (...a: unknown[]) => mockTransformar(...a),
}));
jest.mock('../../lib/network', () => ({ useEstaOnline: () => mockOnline }));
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
import type { PedidoVenda } from '../../types/api';
import { AcompanhamentoPedidoScreen } from './AcompanhamentoPedidoScreen';
import { OQueMudouScreen } from './OQueMudouScreen';
import { PedidosVendedorScreen } from './PedidosVendedorScreen';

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
    if (!arvore.root.findAll((n) => (n.type as unknown as { displayName?: string })?.displayName === 'ActivityIndicator').length) break;
  }
  return arvore;
}

const navegacao = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), setOptions: jest.fn() });

jest.setTimeout(30_000);

beforeEach(() => {
  mockOnline = true;
  jest.clearAllMocks();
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
    expect(textos(arvore).some((t) => t.includes('O ERP ainda não manda ao Horus o que foi faturado item a item'))).toBe(true);
    expect(textos(arvore).some((t) => /R\$/.test(t) && t.includes('não foram faturados'))).toBe(false);

    await act(async () => botao(arvore, 'Críticas (1)').props.onPress());
    expect(textos(arvore)).toContain('Erro');

    await act(async () => botao(arvore, 'Duplicar pedido').props.onPress());
    expect(nav.navigate).toHaveBeenCalledWith('DuplicarPedido', { pedidoId: 'p1' });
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
