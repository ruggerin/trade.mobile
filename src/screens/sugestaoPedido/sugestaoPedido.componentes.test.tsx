// docs/139 — telas da sugestão de pedido: os três caminhos do pedido vazio (só com a sugestão), a
// lista com selo, marcar/desmarcar, "Ficaram fora" e "sem conexão", e o "Adicionar" que volta ao
// pedido com os itens escolhidos.

const mockSugestao = jest.fn();
const mockUltima = jest.fn();

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => {
  const { View } = jest.requireActual('react-native');
  const Icone = (props: { accessibilityLabel?: string }) => <View accessibilityLabel={props.accessibilityLabel} />;
  Icone.glyphMap = {};
  return { MaterialCommunityIcons: Icone };
});
jest.mock('../../lib/api/sugestaoPedido', () => ({ buscarSugestaoPedido: (...a: unknown[]) => mockSugestao(...a) }));
jest.mock('../../lib/api/pedidosVenda', () => ({ buscarUltimaCompra: (...a: unknown[]) => mockUltima(...a) }));
jest.mock('../../lib/db/database', () => ({
  ehErroDeRede: (e: { isAxiosError?: boolean; response?: unknown }) => !!e?.isAxiosError && e.response === undefined,
}));
jest.mock('../../lib/api/parametros', () => ({ buscarPedidoIntegracaoErp: jest.fn(async () => false) }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import type { SugestaoPedido } from '../../lib/api/sugestaoPedido';
import { itensDaSugestao } from '../../lib/sugestaoPedido';
import { AbaItens } from '../pedidoVenda/AbaItens';
import { ListaSugestao } from './ListaSugestao';
import { SugestaoPedidoScreen } from './SugestaoPedidoScreen';

function porRotulo(raiz: ReactTestInstance, rotulo: string | RegExp): ReactTestInstance[] {
  return raiz.findAll((n) => {
    const r = n.props.accessibilityLabel;
    return typeof r === 'string' && (typeof rotulo === 'string' ? r === rotulo : rotulo.test(r)) && typeof n.props.onPress === 'function';
  });
}

function texto(r: ReactTestRenderer): string {
  return JSON.stringify(r.toJSON());
}

const sugestao: SugestaoPedido = {
  ponto_venda_id: 'pdv',
  gerada_em: '2026-12-07T12:00:00Z',
  base: { compras_consideradas: 3, janela_dias: 365, visita_trade: '2026-12-05', limite: 30 },
  ficaram_fora: [{ produto: { id: 'f', descricao: 'Farinha' }, motivo: { tipo: 'RECOMPRA', texto: '…' }, fora: 'Sem estoque na filial Manaus.' }],
  itens: [
    {
      produto: { id: 'oleo', descricao: 'Óleo de Soja', codigo_externo: '1', codigo_barras: null, preco_tabela: 8, desconto_maximo_pct: null },
      quantidade: 12,
      embalagem: { codigo_barras: '789CX', unidade: 'CX', fator: 12 },
      quantidade_embalagem: 1,
      preco: 8,
      subtotal: 96,
      motivo: { tipo: 'FALTOU_NA_GONDOLA', texto: 'A ruptura foi registrada na visita de 05/12.' },
      motivos: [],
      forca: 100,
      historico: null,
    },
    {
      produto: { id: 'cafe', descricao: 'Café', codigo_externo: '2', codigo_barras: null, preco_tabela: 10, desconto_maximo_pct: null },
      quantidade: 2,
      embalagem: null,
      quantidade_embalagem: 2,
      preco: 10,
      subtotal: 20,
      motivo: { tipo: 'SORTIMENTO_NUNCA_COMPROU', texto: 'Está no mix deste cliente e ele nunca comprou.' },
      motivos: [],
      forca: 20,
      historico: null,
    },
  ],
};

describe('pedido vazio: três caminhos', () => {
  const base = { avisos: new Map(), editavel: true, ultimaCompra: { quando: '04/12', itens: 3, fora: 0 }, onAbrir: jest.fn(), onIrProdutos: jest.fn(), onRepetir: jest.fn() };

  it('sem a sugestão (fora do modo vendedor ou parâmetro desligado) o vazio fica como antes', () => {
    let r!: ReactTestRenderer;
    act(() => {
      r = create(<AbaItens {...base} linhas={[]} onPedidoPorFoto={null} onSugestao={null} />);
    });
    expect(porRotulo(r.root, /^Sugestão de pedido/)).toHaveLength(0);
    expect(texto(r)).toContain('Repetir a compra de ');
  });

  it('com a sugestão: Sugestão (principal), Pedido por foto e Escolher produtos, sem duplicar a foto', () => {
    const abrir = jest.fn();
    const foto = jest.fn();
    const produtos = jest.fn();
    let r!: ReactTestRenderer;
    act(() => {
      r = create(<AbaItens {...base} onIrProdutos={produtos} linhas={[]} onPedidoPorFoto={foto} onSugestao={abrir} />);
    });
    act(() => porRotulo(r.root, /^Sugestão de pedido/)[0].props.onPress());
    act(() => porRotulo(r.root, /^Pedido por foto/)[0].props.onPress());
    act(() => porRotulo(r.root, /^Escolher produtos/)[0].props.onPress());
    expect(abrir).toHaveBeenCalled();
    expect(foto).toHaveBeenCalled();
    expect(produtos).toHaveBeenCalled();
    expect(porRotulo(r.root, /^Pedido por foto/)).toHaveLength(1);
    // O "Repetir a compra de …" agora mora na aba "Repetir última compra" da sugestão.
    expect(texto(r)).not.toContain('Repetir a compra de ');
  });

  it('com a sugestão e sem o pedido por foto, só dois caminhos', () => {
    let r!: ReactTestRenderer;
    act(() => {
      r = create(<AbaItens {...base} linhas={[]} onPedidoPorFoto={null} onSugestao={jest.fn()} />);
    });
    expect(porRotulo(r.root, /^Pedido por foto/)).toHaveLength(0);
    expect(porRotulo(r.root, /^Escolher produtos/)).toHaveLength(1);
  });
});

describe('lista da sugestão', () => {
  it('mostra selo, motivo, aviso e "Ficaram fora"; desmarcar e "Marcar todos" mudam a lista', () => {
    const onMudar = jest.fn();
    let r!: ReactTestRenderer;
    act(() => {
      r = create(<ListaSugestao estado={{ tipo: 'pronto' }} aviso="É uma sugestão." itens={itensDaSugestao(sugestao)} fora={sugestao.ficaram_fora} onMudar={onMudar} />);
    });
    const t = texto(r);
    expect(t).toContain('Faltou na gôndola');
    expect(t).toContain('A ruptura foi registrada na visita de 05/12.');
    expect(t).toContain('Farinha: Sem estoque na filial Manaus.');
    expect(t).toContain('2 de 2 marcados');
    expect(t).toContain('Desmarcar todos');

    act(() => porRotulo(r.root, 'Incluir Café')[0].props.onPress());
    expect(onMudar.mock.calls[0][0].map((i: { marcado: boolean }) => i.marcado)).toEqual([true, false]);
  });

  it('sem conexão mostra o aviso e "Tentar de novo"', () => {
    const tentar = jest.fn();
    let r!: ReactTestRenderer;
    act(() => {
      r = create(<ListaSugestao estado={{ tipo: 'sem_conexao', texto: 'Precisa de internet.' }} aviso="" itens={[]} fora={[]} onMudar={jest.fn()} onTentarDeNovo={tentar} />);
    });
    expect(texto(r)).toContain('Sem conexão');
    const botao = r.root.findAll((n) => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function')[0];
    act(() => botao.props.onPress());
    expect(tentar).toHaveBeenCalled();
  });
});

describe('tela da sugestão', () => {
  async function montar() {
    const popTo = jest.fn();
    const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let r!: ReactTestRenderer;
    await act(async () => {
      r = create(
        <QueryClientProvider client={cliente}>
          <SugestaoPedidoScreen
            route={{ key: 'k', name: 'SugestaoPedido', params: { pontoVendaUuid: 'pdv', fantasia: 'Comercial Aleixo' } }}
            navigation={{ popTo } as never}
          />
        </QueryClientProvider>,
      );
    });
    for (let i = 0; i < 5; i++) {
      await act(async () => {
        await new Promise((ok) => setTimeout(ok, 0));
      });
    }
    return { r, popTo, cliente };
  }

  beforeEach(() => {
    mockSugestao.mockReset();
    mockUltima.mockReset();
  });

  it('total ao vivo no rodapé e "Adicionar" volta ao pedido com os marcados em unidade', async () => {
    mockSugestao.mockResolvedValue(sugestao);
    mockUltima.mockResolvedValue(null);
    const { r, popTo } = await montar();
    expect(texto(r)).toContain('Adicionar 2 itens ao pedido · ');
    expect(texto(r)).toContain('Comercial Aleixo · pedido novo');

    act(() => porRotulo(r.root, 'Incluir Café')[0].props.onPress());
    expect(texto(r)).toContain('Adicionar 1 item ao pedido · ');
    const adicionar = r.root.findAll((n) => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function' && n.props.accessibilityState?.disabled === false)[0];
    act(() => adicionar.props.onPress());
    expect(popTo).toHaveBeenCalledWith(
      'PedidoVenda',
      { incluirNoPedido: expect.objectContaining({ origem: 'SUGESTAO', itens: [{ produto_uuid: 'oleo', descricao: 'Óleo de Soja', codigo: '1', quantidade: 12, codigo_barras_embalagem: '789CX' }] }) },
      { merge: true },
    );
  });

  it('sem internet a inteligente diz "Sem conexão" e a última compra segue pelo cache', async () => {
    mockSugestao.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true }));
    mockUltima.mockResolvedValue({
      origem: 'ERP', data: '2026-12-04', numero_pedido: '4835', itens_fora: 0,
      itens: [{ produto: { id: 'a', descricao: 'Arroz', codigo_barras: null, codigo_externo: '1', preco_tabela: 10, desconto_maximo_pct: null }, quantidade: 4 }],
    });
    const { r, popTo } = await montar();
    expect(texto(r)).toContain('Sem conexão');

    const abaUltima = r.root.findAll((n) => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function')[1];
    act(() => abaUltima.props.onPress());
    expect(texto(r)).toContain('Pedido 4835 de 04/12: 4 un.');
    const adicionar = r.root.findAll((n) => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function' && n.props.accessibilityState?.disabled === false).pop()!;
    act(() => adicionar.props.onPress());
    expect(popTo).toHaveBeenCalledWith('PedidoVenda', { incluirNoPedido: expect.objectContaining({ origem: 'ULTIMA_COMPRA', itens: [expect.objectContaining({ quantidade: 4 })] }) }, { merge: true });
  });
});
