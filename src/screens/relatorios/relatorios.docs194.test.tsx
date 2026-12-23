// docs/194 — Relatórios do vendedor: Venda por produto (curva ABC) e Visitas × pedidos só aparecem
// com o parâmetro ligado (prévia no resumo), e as telas mostram o que a API calculou.

const mockResumo = jest.fn();
const mockCurva = jest.fn();
const mockVisitas = jest.fn();

jest.mock('../../lib/api/relatoriosVendedor', () => ({
  buscarResumoRelatorios: (...a: unknown[]) => mockResumo(...a),
  buscarCurvaAbc: (...a: unknown[]) => mockCurva(...a),
  buscarVisitasPedidos: (...a: unknown[]) => mockVisitas(...a),
}));
jest.mock('../../lib/api/metas', () => ({ buscarMinhasMetas: jest.fn(async () => ({ metas: [] })) }));
jest.mock('../../lib/useRecarregarAoFocar', () => ({ useRecarregarAoFocar: () => ({ atualizando: false, puxarParaAtualizar: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { CurvaAbcDoVendedor, ResumoRelatorios, VisitasDoVendedor } from '../../lib/api/relatoriosVendedor';
import { diaDaSemana, gruposDeRelatorios, partesDoDia, textoPct, textoQuantidade } from '../../lib/relatoriosVendedor';
import { CurvaAbcScreen } from './CurvaAbcScreen';
import { RelatoriosScreen } from './RelatoriosScreen';
import { VisitasPedidosScreen } from './VisitasPedidosScreen';

jest.setTimeout(30_000);

const resumo = (extra: Partial<ResumoRelatorios> = {}): ResumoRelatorios => ({
  atualizado_em: '2026-12-07T13:42:00Z',
  periodo: { de: '2026-12-01', ate: '2026-12-07' },
  venda: { valor: 55190, anterior: 58710, variacao_pct: -6 },
  positivacao: { carteira: 64, positivados: 27 },
  cortes: { disponivel: false, valor: null, pedidos: null },
  ...extra,
});

const curva = (over: Partial<CurvaAbcDoVendedor> = {}): CurvaAbcDoVendedor => ({
  periodo: { id: 'mes', de: '2026-12-01', ate: '2026-12-07', rotulo: 'Dezembro, até hoje' },
  fonte: 'faturado',
  fontes: { pedidos: true, faturado: true },
  total: { valor: 100, quantidade: 15, produtos: 3, clientes: 2 },
  classes: { A: { produtos: 1, valor: 80, pct: 80 }, B: { produtos: 1, valor: 15, pct: 15 }, C: { produtos: 1, valor: 5, pct: 5 } },
  produtos: [
    { id: 'p1', codigo: '10', descricao: 'Arroz 5kg', classe: 'A', valor: 80, quantidade: 10, pct: 80, pct_acumulado: 80, clientes: 2 },
    { id: 'p2', codigo: '20', descricao: 'Feijão 1kg', classe: 'B', valor: 15, quantidade: 3, pct: 15, pct_acumulado: 95, clientes: 1 },
    { id: null, codigo: '99', descricao: 'Sal 1kg', classe: 'C', valor: 5, quantidade: 2, pct: 5, pct_acumulado: 100, clientes: 1 },
  ],
  produtos_total: 3,
  ...over,
});

const numeros = (visitas: number, com: number, nv: number, coleta: number, valor: number) => ({
  visitas, com_pedido: com, nao_venda: nv, coleta, sem_desfecho: visitas - com - nv - coleta, pedidos: com, valor,
  conversao_pct: visitas ? Math.round((com * 1000) / visitas) / 10 : null, valor_medio: com ? valor / com : null,
});

const visitas = (): VisitasDoVendedor => ({
  periodo: { id: 'mes', de: '2026-12-01', ate: '2026-12-07', rotulo: 'Dezembro, até hoje' },
  total: numeros(7, 3, 2, 1, 180),
  dias: [{ ...numeros(3, 2, 1, 0, 150), data: '2026-12-01' }, { ...numeros(4, 1, 1, 1, 30), data: '2026-12-02' }],
  fora_de_visita: { pedidos: 1, valor: 20 },
});

function textos(arvore: ReactTestRenderer): string[] {
  const junta = (c: unknown): string => (Array.isArray(c) ? c.map(junta).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '');
  return arvore.root.findAllByType(Text).map((t) => junta(t.props.children));
}

async function montar(el: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let arvore!: ReactTestRenderer;
  await act(async () => {
    arvore = create(<QueryClientProvider client={qc}>{el}</QueryClientProvider>);
  });
  for (let i = 0; i < 15; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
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
  mockResumo.mockReset();
  mockCurva.mockReset();
  mockVisitas.mockReset();
});

describe('regras', () => {
  test('parâmetros desligados (prévia null ou API antiga sem a chave): sem as linhas novas', () => {
    for (const r of [resumo(), resumo({ curva_abc: null, conversao: null })]) {
      const destinos = gruposDeRelatorios(r, null, false).flatMap((g) => g.itens.map((i) => i.destino));
      expect(destinos).not.toContain('RelatorioCurvaAbc');
      expect(destinos).not.toContain('RelatorioVisitas');
    }
  });

  test('ligados: Venda por produto em VENDAS e Visitas × pedidos em CLIENTES, com a prévia', () => {
    const g = gruposDeRelatorios(resumo({ curva_abc: { fonte: 'faturado', produtos: 312, produtos_a: 41 }, conversao: { visitas: 48, com_pedido: 31, conversao_pct: 64.6 } }), null, false);
    expect(g[0].itens.map((i) => i.destino)).toEqual(['RelatorioVendas', 'RelatorioCurvaAbc', 'Desempenho']);
    expect(g[0].itens[1]).toMatchObject({ nome: 'Venda por produto', valor: '312 itens', sub: '41 fazem 80%' });
    expect(g[1].itens.map((i) => i.destino)).toEqual(['RelatorioPositivacao', 'RelatorioVisitas']);
    expect(g[1].itens[1]).toMatchObject({ nome: 'Visitas × pedidos', valor: '48 / 31', sub: 'visitas / com pedido' });
  });

  test('textos e barra do dia', () => {
    expect([textoPct(42.9), textoPct(null), textoQuantidade(12), textoQuantidade(2.5)]).toEqual(['42,9%', '—', '12', '2,5']);
    expect(partesDoDia(numeros(4, 1, 1, 1, 0))).toEqual([
      { chave: 'com_pedido', pct: 25 },
      { chave: 'nao_venda', pct: 25 },
      { chave: 'coleta', pct: 25 },
      { chave: 'sem_desfecho', pct: 25 },
    ]);
    expect(partesDoDia(numeros(0, 0, 0, 0, 0))).toEqual([]);
    expect(diaDaSemana('2026-12-07')).toBe('Seg, 07/12');
  });
});

describe('telas', () => {
  test('Relatórios abre Venda por produto e Visitas × pedidos', async () => {
    mockResumo.mockResolvedValue(resumo({ curva_abc: { fonte: 'pedidos', produtos: 3, produtos_a: 1 }, conversao: { visitas: 7, com_pedido: 3, conversao_pct: 42.9 } }));
    const navigation = { navigate: jest.fn() };
    const arvore = await montar(<RelatoriosScreen navigation={navigation as never} route={{ key: 'k', name: 'Relatorios' } as never} />);
    expect(textos(arvore)).toEqual(expect.arrayContaining(['Venda por produto', '3 itens', '1 faz 80%', 'Visitas × pedidos', '7 / 3']));
    tocar(arvore, 'Venda por produto');
    expect(navigation.navigate).toHaveBeenCalledWith('RelatorioCurvaAbc');
    tocar(arvore, 'Visitas × pedidos');
    expect(navigation.navigate).toHaveBeenCalledWith('RelatorioVisitas');
  });

  test('Curva ABC: classes, produtos e troca para os pedidos enviados', async () => {
    mockCurva.mockImplementation(async (_f: unknown, fonte: string | null) => (fonte === 'pedidos' ? curva({ fonte: 'pedidos' }) : curva()));
    const arvore = await montar(<CurvaAbcScreen navigation={{} as never} route={{ key: 'k', name: 'RelatorioCurvaAbc' } as never} />);
    const t = textos(arvore);
    expect(mockCurva).toHaveBeenCalledWith({ periodo: 'mes' }, null, expect.any(String));
    expect(t).toEqual(expect.arrayContaining(['Classe A', 'Classe B', 'Classe C', 'Arroz 5kg', 'Feijão 1kg', 'Sal 1kg', '3 meses', 'Faturado', 'Pedidos enviados']));
    expect(t).toContain('Pelo faturado do ERP, na data do faturamento, sem devoluções.');
    expect(t).toContain('Cód. 10 · 10 un. · 2 clientes');

    // Filtro pela classe.
    const classeB = arvore.root.findAll((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Classe B:') && typeof n.props.onPress === 'function')[0];
    act(() => classeB.props.onPress());
    expect(textos(arvore)).not.toContain('Arroz 5kg');
    expect(textos(arvore)).toContain('Classe B (1)');

    tocar(arvore, 'Pedidos enviados');
    for (let i = 0; i < 10; i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10));
      });
    }
    expect(mockCurva).toHaveBeenLastCalledWith({ periodo: 'mes' }, 'pedidos', expect.any(String));
    expect(textos(arvore)).toContain('Pelos pedidos que você enviou pelo app, na data do envio.');
  });

  test('Curva ABC sem faturado do ERP: sem a troca de fonte', async () => {
    mockCurva.mockResolvedValue(curva({ fonte: 'pedidos', fontes: { pedidos: true, faturado: false } }));
    const arvore = await montar(<CurvaAbcScreen navigation={{} as never} route={{ key: 'k', name: 'RelatorioCurvaAbc' } as never} />);
    expect(textos(arvore)).not.toContain('Faturado');
  });

  test('Visitas × pedidos: conversão, grupos, por dia e pedidos fora de visita', async () => {
    mockVisitas.mockResolvedValue(visitas());
    const arvore = await montar(<VisitasPedidosScreen navigation={{} as never} route={{ key: 'k', name: 'RelatorioVisitas' } as never} />);
    const t = textos(arvore);
    expect(t).toEqual(expect.arrayContaining(['42,9%', '3 de 7 visitas com pedido', 'Com pedido', 'Não venda', 'Só coleta', 'Sem desfecho', 'Ter, 01/12', 'Qua, 02/12']));
    expect(t).toContain('3 visitas · 2 com pedido · 1 não venda · 0 coleta');
    expect(t.some((x) => x.startsWith('Mais 1 pedido enviado fora de visita'))).toBe(true);
  });
});
