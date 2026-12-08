// docs/148 — Relatórios do vendedor: lista em grupos só com o que abre, Venda por período com troca
// de período, comparação e venda por cliente, e as regras puras (variação, barras, datas).

const mockVendas = jest.fn();
const mockResumo = jest.fn();
const mockPositivacao = jest.fn();
const mockCortes = jest.fn();
let mockMetas: unknown = { metas: [] };

jest.mock('../../lib/api/relatoriosVendedor', () => ({
  buscarResumoRelatorios: (...a: unknown[]) => mockResumo(...a),
  buscarVendaPorPeriodo: (...a: unknown[]) => mockVendas(...a),
  buscarPositivacao: (...a: unknown[]) => mockPositivacao(...a),
  buscarCortes: (...a: unknown[]) => mockCortes(...a),
}));
jest.mock('../../lib/api/metas', () => ({ buscarMinhasMetas: jest.fn(async () => mockMetas) }));
jest.mock('../../lib/api/pontosVenda', () => ({
  listarPontosVenda: jest.fn(async () => ({ pontos_venda: [{ id: 'c1', fantasia: 'Mercantil Compensa' }] })),
}));
jest.mock('../../lib/useRecarregarAoFocar', () => ({ useRecarregarAoFocar: () => ({ atualizando: false, puxarParaAtualizar: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Text, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { ResumoRelatorios, VendaPorPeriodo } from '../../lib/api/relatoriosVendedor';
import { alturasDasBarras, dataDoTexto, filtroDasDatas, gruposDeRelatorios, mascararData, textoVariacao } from '../../lib/relatoriosVendedor';
import { CortesScreen } from './CortesScreen';
import { PositivacaoScreen } from './PositivacaoScreen';
import { RelatoriosScreen } from './RelatoriosScreen';
import { VendaPeriodoScreen } from './VendaPeriodoScreen';

jest.setTimeout(30_000);

const resumo = (cortes: boolean): ResumoRelatorios => ({
  atualizado_em: '2026-12-07T13:42:00Z',
  periodo: { de: '2026-12-01', ate: '2026-12-07' },
  venda: { valor: 55190, anterior: 58710, variacao_pct: -6 },
  positivacao: { carteira: 64, positivados: 27 },
  cortes: cortes ? { disponivel: true, valor: 2315, pedidos: 4 } : { disponivel: false, valor: null, pedidos: null },
});

const venda = (over: Partial<VendaPorPeriodo> = {}): VendaPorPeriodo => ({
  periodo: { id: 'mes', de: '2026-12-01', ate: '2026-12-07', rotulo: 'Dezembro, até hoje', em_andamento: true, agrupamento: 'semana' },
  anterior: { de: '2026-11-01', ate: '2026-11-07', rotulo: 'Mesmos dias de novembro (1 a 7)', valor: 58710 },
  total: { valor: 55190, pedidos: 31, clientes: 27, ticket_medio: 1780.32 },
  variacao_pct: -6,
  serie: [
    { rotulo: '01/12', valor: 48400, valor_anterior: 50900 },
    { rotulo: '07/12', valor: 6790, valor_anterior: 7810 },
  ],
  clientes: Array.from({ length: 7 }, (_, i) => ({ id: `c${i + 1}`, fantasia: i === 0 ? 'Mercantil Compensa' : `Cliente ${i + 1}`, bairro: null, pedidos: 2, valor: 1000 - i, participacao_pct: 10 })),
  ...over,
});

function textos(arvore: ReactTestRenderer): string[] {
  const junta = (c: unknown): string => (Array.isArray(c) ? c.map(junta).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '');
  return arvore.root.findAllByType(Text).map((t) => junta(t.props.children));
}

async function esperar() {
  for (let i = 0; i < 15; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
}

async function montar(el: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let arvore!: ReactTestRenderer;
  await act(async () => {
    arvore = create(<QueryClientProvider client={qc}>{el}</QueryClientProvider>);
  });
  await esperar();
  return arvore;
}

function tocar(arvore: ReactTestRenderer, texto: string) {
  const alvo = arvore.root
    .findAll((n) => typeof n.props.onPress === 'function' && typeof n.type !== 'string')
    .find((p) => p.findAllByType(Text).some((t) => [t.props.children].flat().join('') === texto));
  if (!alvo) throw new Error(`Sem botão "${texto}"`);
  act(() => alvo.props.onPress());
}

beforeEach(() => {
  mockVendas.mockReset();
  mockResumo.mockReset();
  mockMetas = { metas: [] };
});

describe('regras', () => {
  test('lista só mostra o que abre: cortes só com o ERP mandando, metas só com meta', () => {
    const sem = gruposDeRelatorios(resumo(false), null, false);
    expect(sem.map((g) => g.titulo)).toEqual(['VENDAS', 'CLIENTES']);
    expect(sem[0].itens.map((i) => i.destino)).toEqual(['RelatorioVendas', 'Desempenho']);

    const meta = { indicador: 'valor' as const, previsto: 100, realizado: 21, percentual: 21 };
    const com = gruposDeRelatorios(resumo(true), meta, true);
    expect(com.map((g) => g.titulo)).toEqual(['VENDAS', 'CLIENTES', 'PEDIDOS']);
    expect(com[0].itens.map((i) => [i.destino, i.valor, i.sub])).toEqual([
      ['RelatorioVendas', 'R$ 55,2 mil', '−6% vs nov'],
      ['Metas', '21%', 'da meta de valor'],
      ['Desempenho', null, null],
    ]);
    expect(com[1].itens[0]).toMatchObject({ valor: '27 de 64', sub: '37 sem pedido' });
    expect(com[2].itens[0]).toMatchObject({ destino: 'RelatorioCortes', valor: 'R$ 2,3 mil', tom: 'erro' });

    // Sem rede e sem cache: as linhas aparecem sem prévia, e cortes fica de fora.
    const offline = gruposDeRelatorios(undefined, null, false);
    expect(offline.flatMap((g) => g.itens).every((i) => i.valor === null)).toBe(true);
    expect(offline.map((g) => g.titulo)).toEqual(['VENDAS', 'CLIENTES']);
  });

  test('variação, barras e datas', () => {
    expect([textoVariacao(4.4), textoVariacao(-6), textoVariacao(0.2), textoVariacao(null)]).toEqual(['+4%', '−6%', '0%', null]);
    expect(alturasDasBarras([{ valor: 50, valor_anterior: 100 }, { valor: 0.1, valor_anterior: null }], 140)).toEqual([
      { atual: 70, anterior: 140 },
      { atual: 3, anterior: 0 },
    ]);
    expect(mascararData('07122026')).toBe('07/12/2026');
    expect(dataDoTexto('31/02/2026')).toBeNull();
    expect(filtroDasDatas('01/11/2026', '30/11/2026')).toEqual({ filtro: { periodo: 'datas', de: '2026-11-01', ate: '2026-11-30' } });
    expect(filtroDasDatas('30/11/2026', '01/11/2026')).toEqual({ erro: 'A data final é antes da inicial.' });
    expect(filtroDasDatas('01/01/2025', '01/06/2026')).toEqual({ erro: 'Escolha no máximo um ano.' });
    expect(filtroDasDatas('1/1', '')).toEqual({ erro: 'Digite as duas datas no formato DD/MM/AAAA.' });
  });
});

describe('telas', () => {
  test('Relatórios lista os grupos com prévia e abre o relatório tocado', async () => {
    mockResumo.mockResolvedValue(resumo(true));
    const navigation = { navigate: jest.fn() };
    const arvore = await montar(<RelatoriosScreen navigation={navigation as never} route={{ key: 'k', name: 'Relatorios' } as never} />);
    const t = textos(arvore);
    expect(t).toEqual(expect.arrayContaining(['VENDAS', 'CLIENTES', 'PEDIDOS', 'Venda por período', 'Desempenho no mês', 'Positivação', 'Cortes e faltas', '27 de 64']));
    expect(t).not.toContain('Metas');
    tocar(arvore, 'Venda por período');
    expect(navigation.navigate).toHaveBeenCalledWith('RelatorioVendas');
    tocar(arvore, 'Desempenho no mês');
    expect(navigation.navigate).toHaveBeenCalledWith('Desempenho');
  });

  test('Relatórios: servidor sem a rota nova (OTA antes da API) não diz "Sem conexão"', async () => {
    const erro404 = Object.assign(new Error('404'), {
      isAxiosError: true,
      response: { status: 404, data: { message: 'Esta função ainda não está disponível no servidor da sua empresa. Avise o suporte.' } },
    });
    mockResumo.mockRejectedValue(erro404);
    const arvore = await montar(<RelatoriosScreen navigation={{ navigate: jest.fn() } as never} route={{ key: 'k', name: 'Relatorios' } as never} />);
    expect(textos(arvore)).toContain('Esta função ainda não está disponível no servidor da sua empresa. Avise o suporte.');

    mockResumo.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true, response: undefined }));
    const semRede = await montar(<RelatoriosScreen navigation={{ navigate: jest.fn() } as never} route={{ key: 'k', name: 'Relatorios' } as never} />);
    expect(textos(semRede)).toContain('Sem conexão: os números aparecem quando a internet voltar.');
  });

  test('Venda por período: total × anterior, por cliente, troca de período e datas escolhidas', async () => {
    mockVendas.mockResolvedValue(venda());
    const navigation = { navigate: jest.fn() };
    const arvore = await montar(<VendaPeriodoScreen navigation={navigation as never} route={{ key: 'k', name: 'RelatorioVendas' } as never} />);
    expect(mockVendas).toHaveBeenLastCalledWith({ periodo: 'mes' }, expect.any(String));
    let t = textos(arvore);
    expect(t).toEqual(expect.arrayContaining(['Dezembro, até hoje', '−6%', 'Por semana', 'Por cliente', '31', '27']));
    expect(t.some((x) => x.startsWith('Mesmos dias de novembro (1 a 7): R$'))).toBe(true);
    // 5 maiores, depois todos.
    expect(t.filter((x) => x.startsWith('Cliente ')).length).toBe(4);
    tocar(arvore, 'Ver todos (7)');
    expect(textos(arvore).filter((x) => x.startsWith('Cliente ')).length).toBe(6);

    // Cliente da carteira abre a ficha.
    act(() => arvore.root.findAll((n) => n.props.accessibilityLabel?.startsWith?.('Mercantil Compensa'))[0].props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith('Cliente', { cliente: { id: 'c1', fantasia: 'Mercantil Compensa' } });

    mockVendas.mockResolvedValue(venda({ variacao_pct: null, anterior: { de: '', ate: '', rotulo: 'Segunda passada (30/11)', valor: 0 } }));
    tocar(arvore, 'Hoje');
    await esperar();
    expect(mockVendas).toHaveBeenLastCalledWith({ periodo: 'hoje' }, expect.any(String));
    expect(textos(arvore)).toContain('sem base para comparar');

    tocar(arvore, 'Escolher datas');
    const [de, ate] = arvore.root.findAllByType(TextInput);
    act(() => de.props.onChangeText('30112026'));
    act(() => ate.props.onChangeText('01112026'));
    tocar(arvore, 'Ver período');
    expect(textos(arvore)).toContain('A data final é antes da inicial.');
    act(() => de.props.onChangeText('01112026'));
    act(() => ate.props.onChangeText('30112026'));
    tocar(arvore, 'Ver período');
    await esperar();
    expect(mockVendas).toHaveBeenLastCalledWith({ periodo: 'datas', de: '2026-11-01', ate: '2026-11-30' }, expect.any(String));
    t = textos(arvore);
    expect(t).toContain('01/11 a 30/11');
  });

  test('sem internet e sem cópia do período: mensagem e "Tentar de novo"', async () => {
    mockVendas.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true, response: undefined }));
    const arvore = await montar(<VendaPeriodoScreen navigation={{ navigate: jest.fn() } as never} route={{ key: 'k', name: 'RelatorioVendas' } as never} />);
    const t = textos(arvore);
    expect(t).toContain('Sem internet, e este período ainda não foi aberto neste aparelho.');
    expect(t).toContain('Tentar de novo');
  });

  test('Positivação: quem não comprou primeiro, depois quem comprou', async () => {
    mockPositivacao.mockResolvedValue({
      periodo: { id: 'mes', de: '2026-12-01', ate: '2026-12-07', rotulo: 'Dezembro, até hoje' },
      carteira: 3, positivados: 1, positivacao_pct: 33.3,
      com_pedido: [{ id: 'c1', fantasia: 'Mercantil Compensa', bairro: null, valor: 120 }],
      sem_pedido: [{ id: 'c2', fantasia: 'Minibox Japiim', bairro: 'Japiim' }, { id: 'c3', fantasia: 'Mercearia Tarumã', bairro: null }],
    });
    const arvore = await montar(<PositivacaoScreen navigation={{ navigate: jest.fn() } as never} route={{ key: 'k', name: 'RelatorioPositivacao' } as never} />);
    expect(mockPositivacao).toHaveBeenLastCalledWith({ periodo: 'mes' }, expect.any(String));
    let t = textos(arvore);
    expect(t).toEqual(expect.arrayContaining(['Sem pedido (2)', 'Com pedido (1)', 'Minibox Japiim', 'Mercearia Tarumã']));
    expect(t).not.toContain('Hoje');
    tocar(arvore, 'Com pedido (1)');
    t = textos(arvore);
    expect(t).toContain('Mercantil Compensa');
    expect(t).not.toContain('Minibox Japiim');
  });

  test('Cortes: sem acompanhamento do ERP avisa; com corte mostra motivo e abre o pedido', async () => {
    const periodo = { id: 'mes', de: '2026-12-01', ate: '2026-12-07', rotulo: 'Dezembro, até hoje' };
    mockCortes.mockResolvedValue({ periodo, disponivel: false, total: { valor_cortado: 0, pedidos: 0, itens: 0 }, motivos: [], pedidos: [] });
    let arvore = await montar(<CortesScreen navigation={{ navigate: jest.fn() } as never} route={{ key: 'k', name: 'RelatorioCortes' } as never} />);
    expect(textos(arvore)).toContain('O ERP da sua empresa ainda não informa cortes e faltas dos pedidos.');

    mockCortes.mockResolvedValue({
      periodo, disponivel: true, total: { valor_cortado: 40, pedidos: 1, itens: 1 },
      motivos: [{ motivo: 'Falta de estoque', itens: 1, valor: 40 }],
      pedidos: [{ id: 'p1', numero: 4861, cliente: 'Comercial Aleixo', data: '2026-12-03', itens_cortados: 1, valor_cortado: 40 }],
    });
    const navigation = { navigate: jest.fn() };
    arvore = await montar(<CortesScreen navigation={navigation as never} route={{ key: 'k', name: 'RelatorioCortes' } as never} />);
    expect(textos(arvore)).toEqual(expect.arrayContaining(['Falta de estoque', 'Comercial Aleixo', 'Pedidos com corte']));
    tocar(arvore, 'Comercial Aleixo');
    expect(navigation.navigate).toHaveBeenCalledWith('AcompanhamentoPedido', { pedidoId: 'p1' });
  });
});
