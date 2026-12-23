// docs/193 — selo NOVO no card, "Ver similar" no produto sem estoque, troca pelo similar mantendo a
// quantidade e o pedido novo com similares depois de um corte.

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => {
  const { View } = jest.requireActual('react-native');
  const Icone = (props: { accessibilityLabel?: string }) => <View accessibilityLabel={props.accessibilityLabel} />;
  Icone.glyphMap = {};
  return { MaterialCommunityIcons: Icone };
});
jest.mock('../../lib/api/produtosAuditoria', () => ({ buscarProdutosParaPedido: jest.fn() }));
let mockOnline = true;
jest.mock('../../lib/network', () => ({ useEstaOnline: () => mockOnline }));
const mockBuscarSimilares = jest.fn();
jest.mock('../../lib/api/similares', () => ({
  ...jest.requireActual('../../lib/api/similares'),
  buscarSimilares: (...a: unknown[]) => mockBuscarSimilares(...a),
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestInstance } from 'react-test-renderer';
import type { Similar } from '../../lib/api/similares';
import type { AcompanhamentoErpPedido, ItemAcompanhamentoErp, ProdutoCatalogo } from '../../types/api';
import { novaLinha, unidadesDaLinha } from './linhas';
import { itensCortados, pedidoComSimilares, podeVerSimilar, trocarPorSimilar } from './similares';
import { CardProduto } from './vendedor/AbaProdutosVendedor';
import { FolhaSimilares } from './vendedor/FolhaSimilares';

const condicoes = { regiaoId: null, coluna: null, filialId: null, regras: undefined };

function textos(raiz: ReactTestInstance): string {
  return raiz
    .findAll((n) => (n.type as unknown) === 'Text')
    .map((n) => (n.children as unknown[]).filter((c) => typeof c === 'string').join(''))
    .join(' | ');
}

function botao(raiz: ReactTestInstance, rotulo: string): ReactTestInstance {
  return raiz.find((n) => n.props.accessibilityLabel === rotulo && typeof n.type !== 'string' && !!n.props.onPress);
}

function produto(id: string, extra: Partial<ProdutoCatalogo> = {}, estoque: number | null = 40): ProdutoCatalogo {
  return {
    id,
    descricao: `Produto ${id}`,
    codigo_barras: `789${id}`,
    codigo_externo: id,
    propriedade: null,
    ativo: true,
    status_aprovacao: null,
    preco_tabela: 10,
    embalagens: [
      { codigo_barras: `UN-${id}`, descricao: null, unidade: 'UN', fator: 1, padrao: false },
      { codigo_barras: `CX-${id}`, descricao: null, unidade: 'CX', fator: 12, padrao: true },
    ],
    por_filial: [{ filial_id: null, estoque_disponivel: estoque, estoque_atualizado_em: null, multiplo_venda: null, aceita_fracao: null, venda_bloqueada: false }],
    ...extra,
  } as ProdutoCatalogo;
}

const acoes = { onIncluir: jest.fn(), onSomar: jest.fn(), onAbrir: jest.fn(), onMenu: jest.fn(), onTrocarEmbalagem: jest.fn() };

describe('selo NOVO e "Ver similar" no card', () => {
  beforeEach(() => jest.clearAllMocks());

  it('produto novo ganha o selo; sem o campo (parâmetro em 0) não aparece', () => {
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<CardProduto produto={produto('a', { novo: true })} linha={undefined} escolhida={undefined} condicoes={condicoes} exigeCodigoErp={false} mostrarEstoque doMix={false} aviso={null} {...acoes} />);
    });
    expect(textos(r.root)).toContain('NOVO');
    act(() => {
      r.update(<CardProduto produto={produto('a')} linha={undefined} escolhida={undefined} condicoes={condicoes} exigeCodigoErp={false} mostrarEstoque doMix={false} aviso={null} {...acoes} />);
    });
    expect(textos(r.root)).not.toContain('NOVO');
  });

  it('sem estoque e com similares ligado: botão "Ver similar"; desligado ou com estoque, nada', () => {
    const onSimilar = jest.fn();
    const sem = produto('b', {}, 0);
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<CardProduto produto={sem} linha={undefined} escolhida={undefined} condicoes={condicoes} exigeCodigoErp={false} mostrarEstoque doMix={false} aviso={null} {...acoes} onSimilar={onSimilar} />);
    });
    expect(textos(r.root)).toContain('Sem estoque: ver similar');
    act(() => botao(r.root, 'Ver similar de Produto b').props.onPress());
    expect(onSimilar).toHaveBeenCalledWith(sem);

    act(() => {
      r.update(<CardProduto produto={sem} linha={undefined} escolhida={undefined} condicoes={condicoes} exigeCodigoErp={false} mostrarEstoque doMix={false} aviso={null} {...acoes} onSimilar={null} />);
    });
    expect(textos(r.root)).not.toContain('ver similar');
    act(() => {
      r.update(<CardProduto produto={produto('c')} linha={undefined} escolhida={undefined} condicoes={condicoes} exigeCodigoErp={false} mostrarEstoque doMix={false} aviso={null} {...acoes} onSimilar={onSimilar} />);
    });
    expect(textos(r.root)).not.toContain('ver similar');
  });

  it('regra do botão: precisa do parâmetro, do estoque visível e de estoque conhecido zerado', () => {
    expect(podeVerSimilar({ ligado: true, mostrarEstoque: true, estoque: 0 })).toBe(true);
    expect(podeVerSimilar({ ligado: true, mostrarEstoque: true, estoque: -2 })).toBe(true);
    expect(podeVerSimilar({ ligado: false, mostrarEstoque: true, estoque: 0 })).toBe(false);
    expect(podeVerSimilar({ ligado: true, mostrarEstoque: false, estoque: 0 })).toBe(false);
    expect(podeVerSimilar({ ligado: true, mostrarEstoque: true, estoque: null })).toBe(false);
    expect(podeVerSimilar({ ligado: true, mostrarEstoque: true, estoque: 5 })).toBe(false);
  });
});

describe('troca pelo similar mantendo a quantidade', () => {
  const antigo = produto('velho', {}, 0);
  const similar = produto('novo');

  it('item no pedido: mesma quantidade em unidades, na mesma posição', () => {
    const l1 = novaLinha(produto('x'), condicoes)!;
    const velha = { ...novaLinha(antigo, condicoes)!, quantidade: '3' }; // 3 CX de 12 = 36 un
    const l3 = novaLinha(produto('y'), condicoes)!;
    const trocadas = trocarPorSimilar([l1, velha, l3], 'velho', similar, condicoes)!;
    expect(trocadas.map((l) => l.produtoId)).toEqual(['x', 'novo', 'y']);
    expect(unidadesDaLinha(trocadas[1])).toBe(36);
    expect(trocadas[1]).toMatchObject({ embalagem: 'CX-novo', fator: 12, quantidade: '3' });
  });

  it('quantidade que não fecha na caixa do similar vai em unidade', () => {
    const semCaixaDe12 = produto('n2', { embalagens: [{ codigo_barras: 'UN-n2', descricao: null, unidade: 'UN', fator: 1, padrao: false }, { codigo_barras: 'CX-n2', descricao: null, unidade: 'CX', fator: 24, padrao: true }] });
    const velha = { ...novaLinha(antigo, condicoes)!, quantidade: '1' }; // 12 un
    const [t] = trocarPorSimilar([velha], 'velho', semCaixaDe12, condicoes)!;
    expect(t).toMatchObject({ produtoId: 'n2', embalagem: 'UN-n2', fator: 1, quantidade: '12' });
  });

  it('similar que já estava no pedido soma as unidades', () => {
    const jaTinha = { ...novaLinha(similar, condicoes)!, quantidade: '1' };
    const velha = { ...novaLinha(antigo, condicoes)!, quantidade: '2' };
    const trocadas = trocarPorSimilar([jaTinha, velha], 'velho', similar, condicoes)!;
    expect(trocadas).toHaveLength(1);
    expect(unidadesDaLinha(trocadas[0])).toBe(36);
  });

  it('produto fora do pedido: o similar entra como item novo', () => {
    const trocadas = trocarPorSimilar([], 'velho', similar, condicoes)!;
    expect(trocadas.map((l) => l.produtoId)).toEqual(['novo']);
  });

  it('similar sem preço não entra', () => {
    expect(trocarPorSimilar([], 'velho', produto('sp', { preco_tabela: null }), condicoes)).toBeNull();
  });
});

describe('pedido com similares depois de um corte', () => {
  const item = (id: string, extra: Partial<ItemAcompanhamentoErp>): ItemAcompanhamentoErp => ({
    id,
    produto_id: `p-${id}`,
    codigo_externo_produto: id,
    descricao: `Item ${id}`,
    preco: 7.8,
    quantidade_pedida: 10,
    quantidade_atendida: 10,
    quantidade_faturada: null,
    quantidade_cortada: 0,
    situacao: 'ATENDIDO',
    motivo: null,
    motivo_codigo: null,
    numero_nf: null,
    data_nf: null,
    atualizado_em: null,
    ...extra,
  });
  const acomp = {
    itens: [
      item('1', { situacao: 'CORTADO', quantidade_atendida: 0, quantidade_cortada: 10 }),
      item('2', { situacao: 'CORTE_PARCIAL', quantidade_atendida: 2, quantidade_cortada: null, quantidade_pedida: 3 }),
      item('3', {}),
      item('4', { situacao: 'CORTADO', produto_id: null, quantidade_cortada: 5 }),
    ],
  } as unknown as AcompanhamentoErpPedido;
  const similar = (id: string, preco: number): Similar => ({ produto: produto(id), motivo: 'MESMA_MARCA', preco_tabela: preco, estoque: 50 });

  it('só os itens que ficaram fora e têm produto, com a quantidade cortada', () => {
    expect(itensCortados(acomp)).toEqual([
      { id: '1', produtoId: 'p-1', descricao: 'Item 1', quantidade: 10 },
      { id: '2', produtoId: 'p-2', descricao: 'Item 2', quantidade: 1 },
    ]);
    expect(itensCortados(undefined)).toEqual([]);
  });

  it('troca o cortado pelo similar escolhido mantendo a quantidade; sem escolha fica de fora', () => {
    const cortados = itensCortados(acomp);
    expect(pedidoComSimilares(cortados, {})).toEqual([]);
    const itens = pedidoComSimilares(cortados, { '1': similar('s1', 7.5) });
    expect(itens).toEqual([
      { produto: { id: 's1', descricao: 'Produto s1', codigo_barras: '789s1', codigo_externo: 's1', preco_tabela: 7.5, desconto_maximo_pct: null }, quantidade: 10 },
    ]);
  });

  it('dois cortes trocados pelo mesmo similar somam', () => {
    const cortados = itensCortados(acomp);
    const s = similar('s1', 7.5);
    expect(pedidoComSimilares(cortados, { '1': s, '2': s })).toMatchObject([{ produto: { id: 's1' }, quantidade: 11 }]);
  });
});

async function esperar() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

describe('folha de similares', () => {
  function montar(onEscolher = jest.fn()) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(
        <QueryClientProvider client={qc}>
          <FolhaSimilares produto={{ id: 'p1', descricao: 'Feijão Carioca 1kg' }} contexto={{ pontoVendaId: 'pv1', planoId: 'pl1', filialId: null }} rotuloAcao="Trocar" onEscolher={onEscolher} onFechar={jest.fn()} />
        </QueryClientProvider>,
      );
    });
    return r;
  }

  beforeEach(() => {
    mockOnline = true;
    mockBuscarSimilares.mockReset();
  });

  it('sem internet avisa e não busca', () => {
    mockOnline = false;
    const r = montar();
    expect(textos(r.root)).toContain('Sem internet: os similares só aparecem com internet.');
    expect(mockBuscarSimilares).not.toHaveBeenCalled();
  });

  it('com internet lista os similares e devolve o escolhido', async () => {
    const s: Similar = { produto: produto('s9', { descricao: 'Feijão Grão Nobre 1kg' }), motivo: 'FAIXA_PRECO', preco_tabela: 7.5, estoque: 120 };
    mockBuscarSimilares.mockResolvedValue({ produto: { id: 'p1', descricao: 'Feijão Carioca 1kg' }, similares: [s] });
    const onEscolher = jest.fn();
    const r = montar(onEscolher);
    await esperar();
    expect(mockBuscarSimilares).toHaveBeenCalledWith('p1', { pontoVendaId: 'pv1', planoId: 'pl1', filialId: null });
    const t = textos(r.root);
    expect(t).toContain('Feijão Grão Nobre 1kg');
    expect(t).toContain('Preço parecido');
    expect(t).toContain('120 un em estoque');
    act(() => botao(r.root, 'Trocar por Feijão Grão Nobre 1kg').props.onPress());
    expect(onEscolher).toHaveBeenCalledWith(s);
  });

  it('nenhum similar: diz isso', async () => {
    mockBuscarSimilares.mockResolvedValue({ produto: { id: 'p1', descricao: 'x' }, similares: [] });
    const r = montar();
    await esperar();
    expect(textos(r.root)).toContain('Nenhum similar com estoque na tabela deste cliente.');
  });
});
