// docs/187 — aba Mix da visita, cartão "Oportunidades desta visita" e a separação guardada no
// aparelho (sem internet).

jest.mock('@expo/vector-icons', () => {
  const { View } = jest.requireActual('react-native');
  const Icone = (props: { accessibilityLabel?: string }) => <View accessibilityLabel={props.accessibilityLabel} />;
  Icone.glyphMap = {};
  return { MaterialCommunityIcons: Icone };
});

// SQLite em memória: a separação sobrevive ao "app fechar" (nova leitura) sem rede nenhuma.
const mockTabela = new Map<string, string>();
jest.mock('../../lib/db/database', () => ({
  getDatabase: async () => ({
    getFirstAsync: async (_sql: string, [id]: string[]) => (mockTabela.has(id) ? { dados_json: mockTabela.get(id) } : null),
  }),
  escrever: async (sql: string, args: string[]) => {
    if (sql.startsWith('DELETE')) mockTabela.delete(args[0]);
    else mockTabela.set(args[0], args[1]);
  },
}));

import { act, create, type ReactTestInstance } from 'react-test-renderer';
import { apagarSeparacaoVisita, lerSeparacaoVisita, salvarSeparacaoVisita } from '../../lib/db/separacaoVisita';
import { embalagemDoMix, somarNaSeparacao, type LinhaMixVisita, type Oportunidade } from '../../lib/sinergiaVisita';
import { AbaMixVisita } from './AbaMixVisita';
import { CartaoOportunidades } from './CartaoOportunidades';

function textos(raiz: ReactTestInstance): string {
  return raiz
    .findAll((n) => typeof n.props.children === 'string' || typeof n.props.children === 'number')
    .map((n) => String(n.props.children))
    .join(' | ');
}

function porRotulo(raiz: ReactTestInstance, rotulo: string | RegExp): ReactTestInstance[] {
  return raiz.findAll((n) => typeof n.props.onPress === 'function' && (typeof rotulo === 'string' ? n.props.accessibilityLabel === rotulo : rotulo.test(n.props.accessibilityLabel ?? '')));
}

function porTestId(raiz: ReactTestInstance, id: string): ReactTestInstance {
  return raiz.find((n) => n.props.testID === id && typeof n.type !== 'string');
}

const linhas: LinhaMixVisita[] = [
  { produtoId: 'arroz', descricao: 'Arroz 5 kg', codigo: '7104', precoTabela: 23.8, situacao: 'RUPTURA', motivo: 'Ruptura vista pelo promotor Ana ontem' },
  { produtoId: 'feijao', descricao: 'Feijão 1 kg', codigo: '3218', precoTabela: 7.99, situacao: 'COMPRA_SEMPRE', motivo: 'Compra sempre · a cada 15 dias, última há 38' },
  { produtoId: 'cafe', descricao: 'Café 500 g', codigo: '9412', precoTabela: 18.9, situacao: 'PAROU', motivo: 'Parou de comprar · última há 75 dias' },
];
const fd6 = { rotulo: 'FD 6', fator: 6, codigo_barras: '789-fd', preco: 142.8 };

function renderMix(extra: Partial<Parameters<typeof AbaMixVisita>[0]> = {}) {
  const onMais = jest.fn();
  const onRemover = jest.fn();
  let r!: ReturnType<typeof create>;
  act(() => {
    r = create(
      <AbaMixVisita
        linhas={linhas}
        embalagens={new Map([['arroz', fd6]])}
        separacao={{}}
        noPedido={new Set()}
        podeSeparar
        carregando={false}
        erro={null}
        semSortimento={false}
        onMais={onMais}
        onRemover={onRemover}
        onTentar={jest.fn()}
        {...extra}
      />,
    );
  });
  return { raiz: r.root, onMais, onRemover };
}

describe('AbaMixVisita', () => {
  it('lista com legenda, motivo e a embalagem do "+" (FD do catálogo, UN sem ele)', () => {
    const { raiz } = renderMix();
    const t = textos(raiz);
    expect(t).toContain('3 itens para olhar neste cliente');
    for (const nome of ['Ruptura', 'Compra sempre', 'Parou de comprar']) expect(t).toContain(nome);
    expect(t).not.toContain('Nunca comprou');
    expect(t).toMatch(/FD 6 · R\$\s142,80/);
    expect(t).toContain('+ FD 6');
    expect(t).toContain('+ UN');
  });

  it('o "+" separa a embalagem do item', () => {
    const { raiz, onMais } = renderMix();
    act(() => porRotulo(raiz, 'Adicionar ao pedido: FD 6 de Arroz 5 kg')[0].props.onPress());
    expect(onMais).toHaveBeenCalledWith(linhas[0], fd6);
  });

  it('o "+ FD 6" alterna como no protótipo: separado vira "No pedido" e tocar de novo remove', () => {
    const separacao = somarNaSeparacao(somarNaSeparacao({}, { id: 'arroz', descricao: 'Arroz 5 kg', codigo: '7104' }, fd6), { id: 'arroz', descricao: 'Arroz 5 kg', codigo: '7104' }, fd6);
    const { raiz, onRemover } = renderMix({ separacao, noPedido: new Set(['feijao']) });
    const t = textos(raiz);
    expect(t).toContain('2 × FD 6 no pedido da visita');
    expect(t).toContain('1 separado para o pedido da visita');
    expect(t).toContain('No pedido');
    expect(porRotulo(raiz, /Feijão/)).toHaveLength(0);
    act(() => porRotulo(raiz, 'Remover do pedido: Arroz 5 kg')[0].props.onPress());
    expect(onRemover).toHaveBeenCalledWith('arroz');
    // Separado não soma outra embalagem: o botão é o "No pedido" que remove.
    expect(porRotulo(raiz, /^Adicionar ao pedido: FD 6 de Arroz/)).toHaveLength(0);
  });

  it('com o pedido da visita emitido o "+" some', () => {
    const { raiz } = renderMix({ podeSeparar: false });
    expect(textos(raiz)).toContain('O pedido desta visita já foi emitido. Para mudar, abra o pedido.');
    expect(porRotulo(raiz, /^Adicionar/)).toHaveLength(0);
  });

  it('sem internet e sem mix guardado explica e oferece tentar de novo', () => {
    const { raiz } = renderMix({ linhas: [], erro: 'rede' });
    expect(textos(raiz)).toContain('Sem conexão e sem o mix guardado no celular');
    expect(textos(raiz)).toContain('Tentar de novo');
  });
});

const oportunidades: Oportunidade[] = [
  { id: 'ruptura:r1', tipo: 'RUPTURA', titulo: 'Arroz 5 kg', detalhe: 'Ruptura vista pelo promotor Ana ontem', acao: 'INCLUIR', rotulo: 'Incluir no pedido', feita: false, produto: { id: 'arroz', descricao: 'Arroz 5 kg', codigo: null, precoTabela: 23.8 } },
  { id: 'plano:e1', tipo: 'PLANO', titulo: 'Negociar a ponta de Natal', detalhe: 'Sua etapa 2 de 3 no plano de ação · hoje', acao: 'VER_ETAPA', rotulo: 'Ver etapa', feita: false, etapaId: 'e1' },
  { id: 'parou:cafe', tipo: 'PAROU', titulo: 'Café 500 g', detalhe: 'Parou de comprar · última há 75 dias', acao: 'VER_NO_MIX', rotulo: 'No pedido', feita: true },
];

function renderCartao(extra: Partial<Parameters<typeof CartaoOportunidades>[0]> = {}) {
  const onAcao = jest.fn();
  const onAlternar = jest.fn();
  let r!: ReturnType<typeof create>;
  act(() => {
    r = create(<CartaoOportunidades oportunidades={oportunidades} onAcao={onAcao} onAssistente={null} aberto={false} onAlternar={onAlternar} {...extra} />);
  });
  return { raiz: r.root, onAcao, onAlternar };
}

describe('CartaoOportunidades', () => {
  it('fechado mostra só o título e o resumo; tocar abre', () => {
    const { raiz, onAlternar } = renderCartao();
    const t = textos(raiz);
    expect(t).toContain('Oportunidades desta visita');
    expect(t).toContain('2 pontos para olhar nesta loja');
    expect(t).not.toContain('Arroz 5 kg');
    act(() => porTestId(raiz, 'oportunidades-alternar').props.onPress());
    expect(onAlternar).toHaveBeenCalled();
  });

  it('aberto: cada linha com o selo e a ação direta; a já atendida só mostra o selo', () => {
    const { raiz, onAcao } = renderCartao({ aberto: true });
    const t = textos(raiz);
    expect(t).toContain('Ruptura | Arroz 5 kg');
    expect(t).toContain('Plano de ação | Negociar a ponta de Natal');
    expect(t).toContain('No pedido');
    expect(porRotulo(raiz, /Café/)).toHaveLength(0);
    act(() => porRotulo(raiz, 'Incluir no pedido: Arroz 5 kg')[0].props.onPress());
    expect(onAcao).toHaveBeenCalledWith(oportunidades[0]);
    act(() => porRotulo(raiz, 'Ver etapa: Negociar a ponta de Natal')[0].props.onPress());
    expect(onAcao).toHaveBeenCalledWith(oportunidades[1]);
  });

  it('o link do assistente só existe com ele ligado e só abre a conversa', () => {
    expect(renderCartao({ aberto: true }).raiz.findAll((n) => n.props.testID === 'oportunidades-assistente')).toHaveLength(0);
    const onAssistente = jest.fn();
    const { raiz } = renderCartao({ aberto: true, onAssistente });
    expect(textos(raiz)).toContain('Perguntar ao assistente sobre esta loja');
    act(() => porTestId(raiz, 'oportunidades-assistente').props.onPress());
    expect(onAssistente).toHaveBeenCalledTimes(1);
  });

  it('sem nada e sem assistente o cartão não aparece', () => {
    expect(renderCartao({ oportunidades: [] }).raiz.findAll((n) => n.props.testID === 'cartao-oportunidades')).toHaveLength(0);
  });
});

describe('separação no aparelho (offline)', () => {
  beforeEach(() => mockTabela.clear());

  it('grava, relê depois de "fechar o app" e apaga quando o pedido é salvo', async () => {
    const sep = somarNaSeparacao({}, { id: 'arroz', descricao: 'Arroz 5 kg', codigo: null }, embalagemDoMix(null, 10));
    await salvarSeparacaoVisita('visita-local-1', sep);
    expect(await lerSeparacaoVisita('visita-local-1')).toEqual(sep);
    expect(await lerSeparacaoVisita('outra-visita')).toEqual({});
    await apagarSeparacaoVisita('visita-local-1');
    expect(await lerSeparacaoVisita('visita-local-1')).toEqual({});
  });

  it('separação vazia não deixa linha', async () => {
    await salvarSeparacaoVisita('v', {});
    expect(mockTabela.size).toBe(0);
  });
});
