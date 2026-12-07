// docs/134 — telas do pedido por foto: botão na aba Itens só com o parâmetro, ícone "Veio da foto"
// e o botão da conferência bloqueado até resolver os itens em dúvida.

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => {
  const { View } = jest.requireActual('react-native');
  const Icone = (props: { accessibilityLabel?: string }) => <View accessibilityLabel={props.accessibilityLabel} />;
  Icone.glyphMap = {};
  return { MaterialCommunityIcons: Icone };
});
jest.mock('./TrocarProduto', () => ({ TrocarProduto: () => null }));

import { act, create, type ReactTestInstance } from 'react-test-renderer';
import { itemDaLeitura, type ItemLeitura, type LeituraPedido } from '../../../lib/pedidoPorFoto';
import { AbaItens } from '../AbaItens';
import { novaLinha } from '../linhas';
import { TelaConferir } from './TelaConferir';
import type { PedidoPorFoto } from './usePedidoPorFoto';

const condicoes = { regiaoId: null, coluna: null, filialId: null, regras: undefined };

function porRotulo(raiz: ReactTestInstance, rotulo: string | RegExp): ReactTestInstance[] {
  return raiz.findAll((n) => {
    const r = n.props.accessibilityLabel;
    return typeof r === 'string' && (typeof rotulo === 'string' ? r === rotulo : rotulo.test(r)) && typeof n.type !== 'string';
  });
}

describe('aba Itens', () => {
  const base = { avisos: new Map(), editavel: true, ultimaCompra: null, onAbrir: jest.fn(), onIrProdutos: jest.fn(), onRepetir: jest.fn() };

  it('sem o parâmetro (onPedidoPorFoto null) não mostra "Pedido por foto" — comportamento de antes', () => {
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<AbaItens {...base} linhas={[]} onPedidoPorFoto={null} />);
    });
    expect(porRotulo(r.root, /Pedido por foto/)).toHaveLength(0);
  });

  it('com o parâmetro, o vazio oferece o botão e tocar abre o pedido por foto', () => {
    const abrir = jest.fn();
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<AbaItens {...base} linhas={[]} onPedidoPorFoto={abrir} />);
    });
    const botao = porRotulo(r.root, /^Pedido por foto/)[0];
    act(() => botao.props.onPress());
    expect(abrir).toHaveBeenCalled();
  });

  it('item da foto leva o ícone "Veio da foto" e o aviso de quantos entraram', () => {
    const produto = { id: 'p1', descricao: 'Arroz Tio João 5kg', codigo_barras: null, propriedade: null, ativo: true, status_aprovacao: null, preco_tabela: 27.9 };
    const linha = novaLinha(produto, condicoes)!;
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<AbaItens {...base} linhas={[linha]} onPedidoPorFoto={jest.fn()} daFoto={new Set(['p1'])} avisoFoto="1 item da foto entrou no pedido." />);
    });
    expect(porRotulo(r.root, 'Veio da foto').length).toBeGreaterThan(0);
    expect(JSON.stringify(r.toJSON())).toContain('1 item da foto entrou no pedido.');
  });
});

function itemLido(i: number, parcial: Partial<ItemLeitura>): ItemLeitura {
  return {
    pedido: 0,
    item: i,
    lido: { linha_original: `escrito ${i}`, descricao: null, codigo: null, codigo_barras: null, quantidade_escrita: null, quantidade: null, unidade: null, confianca: null, motivo: null, rasura: false },
    alertas: [],
    sugestao: null,
    candidatos: [],
    precisa_revisar: false,
    ...parcial,
  };
}

describe('conferência', () => {
  const sug = (uuid: string, quantidade: number | null) => ({ produto_uuid: uuid, descricao: `Produto ${uuid}`, codigo_externo: null, quantidade, codigo_barras_embalagem: null, fator: 1, origem: 'codigo' as const });
  const pronto = itemDaLeitura(itemLido(0, { sugestao: sug('a', 3) }), new Map());
  const duvida = itemDaLeitura(itemLido(1, { precisa_revisar: true, sugestao: sug('b', null) }), new Map());

  function fake(conferencia = [pronto, duvida]): PedidoPorFoto {
    return {
      conferencia,
      leitura: { id: 'l1', tipo: 'imagem', fotos: 1, aviso: null } as LeituraPedido,
      folhas: [],
      produtos: new Map(),
      incluindo: false,
      erroIncluir: null,
      atualizarItem: jest.fn(),
      lembrarProduto: jest.fn(),
      acrescentar: jest.fn(),
      incluir: jest.fn(),
      fechar: jest.fn(),
      voltarParaFolhas: jest.fn(),
    } as unknown as PedidoPorFoto;
  }

  it('duvidoso aparece antes dos prontos e o botão fica bloqueado até informar a quantidade', () => {
    let r!: ReturnType<typeof create>;
    const pf = fake();
    act(() => {
      r = create(<TelaConferir porFoto={pf} condicoes={condicoes} exigeCodigoErp={false} />);
    });
    const texto = JSON.stringify(r.toJSON());
    expect(texto.indexOf('Confira estes')).toBeLessThan(texto.indexOf('Prontos'));
    expect(texto).toContain('Falta informar a quantidade de Produto b.');
    const botao = porRotulo(r.root, 'Incluir 2 itens no pedido')[0];
    expect(botao.props.accessibilityState.disabled).toBe(true);

    act(() => {
      r.update(<TelaConferir porFoto={fake([pronto, { ...duvida, quantidade: 4 }])} condicoes={condicoes} exigeCodigoErp={false} />);
    });
    const liberado = porRotulo(r.root, 'Incluir 2 itens no pedido')[0];
    expect(liberado.props.accessibilityState.disabled).toBe(false);
  });

  it('"Remover" marca o item como removido', () => {
    let r!: ReturnType<typeof create>;
    const pf = fake();
    act(() => {
      r = create(<TelaConferir porFoto={pf} condicoes={condicoes} exigeCodigoErp={false} />);
    });
    const remover = porRotulo(r.root, 'Remover Produto b')[0];
    act(() => remover.props.onPress());
    expect(pf.atualizarItem).toHaveBeenCalledWith('0:1', expect.any(Function));
    const mudar = (pf.atualizarItem as jest.Mock).mock.calls[0][1];
    expect(mudar(duvida).removido).toBe(true);
  });

  it('"Qual destes?" não deixa escolher candidato que não pode entrar no pedido (achado da revisão)', () => {
    const candidatos = [
      { produto_uuid: 'sem-erp', descricao: 'Sem ERP', codigo_externo: null },
      { produto_uuid: 'sem-preco', descricao: 'Sem preço', codigo_externo: 'X1' },
      { produto_uuid: 'ok', descricao: 'Vendável', codigo_externo: 'X2' },
    ];
    const lido = itemDaLeitura(itemLido(2, { precisa_revisar: true, candidatos }), new Map());
    const pf = fake([lido]);
    (pf as { produtos: Map<string, unknown> }).produtos = new Map([['sem-preco', { id: 'sem-preco', descricao: 'Sem preço', codigo_externo: 'X1', preco_tabela: null, embalagens: [] }]]);
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<TelaConferir porFoto={pf} condicoes={condicoes} exigeCodigoErp />);
    });
    const semErp = porRotulo(r.root, /^Sem ERP: Sem código do ERP/)[0];
    const semPreco = porRotulo(r.root, /^Sem preço: Sem preço/)[0];
    expect(semErp.props.accessibilityState.disabled).toBe(true);
    expect(semPreco.props.accessibilityState.disabled).toBe(true);
    act(() => semErp.props.onPress());
    expect(pf.atualizarItem).not.toHaveBeenCalled();
    act(() => porRotulo(r.root, 'Escolher Vendável')[0].props.onPress());
    expect(pf.atualizarItem).toHaveBeenCalledWith('0:2', expect.any(Function));
    // O candidato desconhecido não vai para o mapa de produtos (o "Incluir" busca o completo).
    expect(pf.lembrarProduto).not.toHaveBeenCalled();
  });

  it('"Incluir" passa a conferência de bloqueio (sem preço, filial, código do ERP) ao gravar', () => {
    const pf = fake([pronto]);
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<TelaConferir porFoto={pf} condicoes={condicoes} exigeCodigoErp />);
    });
    act(() => porRotulo(r.root, 'Incluir 1 item no pedido')[0].props.onPress());
    const bloqueio = (pf.incluir as jest.Mock).mock.calls[0][0];
    expect(bloqueio({ id: 'x', descricao: 'X', codigo_externo: null, preco_tabela: 5 })).toBe('Sem código do ERP');
    expect(bloqueio({ id: 'x', descricao: 'X', codigo_externo: 'C', preco_tabela: null })).toBe('Sem preço');
  });

  it('item com bloqueio aparece em "Confira estes" com o motivo e trava o botão', () => {
    const pf = fake([{ ...pronto, bloqueio: 'Sem preço' }]);
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<TelaConferir porFoto={pf} condicoes={condicoes} exigeCodigoErp={false} />);
    });
    const texto = JSON.stringify(r.toJSON());
    expect(texto).toContain('Confira estes');
    expect(texto).toContain('Sem preço');
    expect(porRotulo(r.root, 'Incluir 1 item no pedido')[0].props.accessibilityState.disabled).toBe(true);
  });
});

