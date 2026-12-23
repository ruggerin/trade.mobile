// docs/197 — Restos do V2 nos relatórios do vendedor: a curva ABC por marca e por seção (seletor no
// mesmo relatório) e "Não vendas por motivo", que só aparece com o parâmetro ligado (prévia no resumo).

const mockResumo = jest.fn();
const mockCurva = jest.fn();
const mockNaoVendas = jest.fn();

jest.mock('../../lib/api/relatoriosVendedor', () => ({
  buscarResumoRelatorios: (...a: unknown[]) => mockResumo(...a),
  buscarCurvaAbc: (...a: unknown[]) => mockCurva(...a),
  buscarNaoVendas: (...a: unknown[]) => mockNaoVendas(...a),
}));
jest.mock('../../lib/api/metas', () => ({ buscarMinhasMetas: jest.fn(async () => ({ metas: [] })) }));
jest.mock('../../lib/api/pontosVenda', () => ({
  listarPontosVenda: jest.fn(async () => ({ pontos_venda: [{ id: 'c1', fantasia: 'Mercantil A' }] })),
}));
jest.mock('../../lib/useRecarregarAoFocar', () => ({ useRecarregarAoFocar: () => ({ atualizando: false, puxarParaAtualizar: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { CurvaAbcDoVendedor, NaoVendasDoVendedor, ResumoRelatorios } from '../../lib/api/relatoriosVendedor';
import { gruposDeRelatorios, linhasDaClasse } from '../../lib/relatoriosVendedor';
import { CurvaAbcScreen } from './CurvaAbcScreen';
import { NaoVendasScreen } from './NaoVendasScreen';
import { RelatoriosScreen } from './RelatoriosScreen';

jest.setTimeout(30_000);

const resumo = (extra: Partial<ResumoRelatorios> = {}): ResumoRelatorios => ({
  atualizado_em: '2026-12-07T13:42:00Z',
  periodo: { de: '2026-12-01', ate: '2026-12-07' },
  venda: { valor: 55190, anterior: 58710, variacao_pct: -6 },
  positivacao: { carteira: 64, positivados: 27 },
  cortes: { disponivel: false, valor: null, pedidos: null },
  ...extra,
});

const curvaProduto = (): CurvaAbcDoVendedor => ({
  agrupamento: 'produto',
  periodo: { id: 'mes', de: '2026-12-01', ate: '2026-12-07', rotulo: 'Dezembro, até hoje' },
  fonte: 'pedidos',
  fontes: { pedidos: true, faturado: false },
  total: { valor: 90, quantidade: 15, produtos: 2, clientes: 2, linhas: 2 },
  classes: { A: { itens: 1, produtos: 1, valor: 75, pct: 83.3 }, B: { itens: 1, produtos: 1, valor: 15, pct: 16.7 }, C: { itens: 0, produtos: 0, valor: 0, pct: 0 } },
  produtos: [
    { id: 'p1', codigo: '10', descricao: 'Arroz 5kg', classe: 'A', valor: 75, quantidade: 10, pct: 83.3, pct_acumulado: 83.3, clientes: 2 },
    { id: 'p2', codigo: '20', descricao: 'Feijão 1kg', classe: 'B', valor: 15, quantidade: 5, pct: 16.7, pct_acumulado: 100, clientes: 1 },
  ],
  produtos_total: 2,
});

const curvaMarca = (): CurvaAbcDoVendedor => ({
  ...curvaProduto(),
  agrupamento: 'marca',
  total: { valor: 90, quantidade: 15, produtos: 5, clientes: 2, linhas: 2 },
  classes: { A: { itens: 1, produtos: 3, valor: 75, pct: 83.3 }, B: { itens: 1, produtos: 2, valor: 15, pct: 16.7 }, C: { itens: 0, produtos: 0, valor: 0, pct: 0 } },
  produtos: [
    { id: 'm1', codigo: null, descricao: 'Tio João', classe: 'A', valor: 75, quantidade: 10, pct: 83.3, pct_acumulado: 83.3, clientes: 2, produtos: 3 },
    { id: null, codigo: null, descricao: 'Sem marca', classe: 'B', valor: 15, quantidade: 5, pct: 16.7, pct_acumulado: 100, clientes: 1, produtos: 2 },
  ],
});

const naoVendas = (): NaoVendasDoVendedor => ({
  periodo: { id: 'mes', de: '2026-12-01', ate: '2026-12-07', rotulo: 'Dezembro, até hoje' },
  total: { nao_vendas: 4, clientes: 3, motivos: 2 },
  motivos: [
    {
      id: 'mo1', descricao: 'Estoque cheio', nao_vendas: 3, pct: 75, clientes_total: 2,
      clientes: [
        { id: 'c1', fantasia: 'Mercantil A', bairro: 'Centro', nao_vendas: 2, ultima: '2026-12-04' },
        { id: 'c9', fantasia: 'Fora da carteira', bairro: null, nao_vendas: 1, ultima: '2026-12-02' },
      ],
    },
    { id: 'mo2', descricao: 'Preço', nao_vendas: 1, pct: 25, clientes_total: 1, clientes: [{ id: 'c3', fantasia: 'Bar C', bairro: null, nao_vendas: 1, ultima: '2026-12-03' }] },
  ],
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
  mockResumo.mockReset();
  mockCurva.mockReset();
  mockNaoVendas.mockReset();
});

describe('regras', () => {
  test('parâmetro desligado (prévia null ou API antiga sem a chave): sem Não vendas por motivo', () => {
    for (const r of [resumo(), resumo({ nao_venda: null })]) {
      const destinos = gruposDeRelatorios(r, null, false).flatMap((g) => g.itens.map((i) => i.destino));
      expect(destinos).not.toContain('RelatorioNaoVendas');
    }
  });

  test('ligado: Não vendas por motivo em CLIENTES, entre Positivação e Visitas × pedidos, com a prévia', () => {
    const g = gruposDeRelatorios(
      resumo({ nao_venda: { nao_vendas: 14, motivos: 3, principal: 'Estoque cheio' }, conversao: { visitas: 48, com_pedido: 31, conversao_pct: 64.6 } }),
      null,
      false,
    );
    expect(g[1].itens.map((i) => i.destino)).toEqual(['RelatorioPositivacao', 'RelatorioNaoVendas', 'RelatorioVisitas']);
    expect(g[1].itens[1]).toMatchObject({ nome: 'Não vendas por motivo', valor: '14', sub: 'no mês', descricao: 'Mais comum: Estoque cheio' });
  });

  test('linhas da classe: itens (docs/197) ou produtos (API antiga)', () => {
    expect(linhasDaClasse({ itens: 2, produtos: 7 })).toBe(2);
    expect(linhasDaClasse({ produtos: 7 })).toBe(7);
  });
});

describe('telas', () => {
  test('Relatórios abre Não vendas por motivo', async () => {
    mockResumo.mockResolvedValue(resumo({ nao_venda: { nao_vendas: 4, motivos: 2, principal: 'Estoque cheio' } }));
    const navigation = { navigate: jest.fn() };
    const arvore = await montar(<RelatoriosScreen navigation={navigation as never} route={{ key: 'k', name: 'Relatorios' } as never} />);
    expect(textos(arvore)).toEqual(expect.arrayContaining(['Não vendas por motivo', '4', 'no mês']));
    tocar(arvore, 'Não vendas por motivo');
    expect(navigation.navigate).toHaveBeenCalledWith('RelatorioNaoVendas');
  });

  test('Curva ABC: seletor Produto / Marca / Seção pede o agrupamento e mostra as marcas', async () => {
    mockCurva.mockImplementation(async (_f: unknown, _fonte: unknown, _hoje: unknown, agrupamento?: string) => (agrupamento === 'marca' ? curvaMarca() : curvaProduto()));
    const arvore = await montar(<CurvaAbcScreen navigation={{} as never} route={{ key: 'k', name: 'RelatorioCurvaAbc' } as never} />);
    expect(mockCurva).toHaveBeenCalledWith({ periodo: 'mes' }, null, expect.any(String));
    expect(textos(arvore)).toEqual(expect.arrayContaining(['Produto', 'Marca', 'Seção', 'Produtos, do maior para o menor', 'Arroz 5kg']));

    tocar(arvore, 'Marca');
    await esperar();
    expect(mockCurva).toHaveBeenLastCalledWith({ periodo: 'mes' }, null, expect.any(String), 'marca');
    const t = textos(arvore);
    expect(t).toEqual(expect.arrayContaining(['Marcas, da maior para a menor', 'Tio João', 'Sem marca', '3 produtos · 2 clientes']));
    expect(t).toContain('2 marcas · 5 produtos · 2 clientes');
    expect(t).not.toContain('Arroz 5kg');
  });

  test('Não vendas: total, motivos com %, clientes do motivo e toque abre o cliente', async () => {
    mockNaoVendas.mockResolvedValue(naoVendas());
    const navigation = { navigate: jest.fn() };
    const arvore = await montar(<NaoVendasScreen navigation={navigation as never} route={{ key: 'k', name: 'RelatorioNaoVendas' } as never} />);
    expect(mockNaoVendas).toHaveBeenCalledWith({ periodo: 'mes' }, expect.any(String));
    let t = textos(arvore);
    expect(t).toEqual(expect.arrayContaining(['4 não vendas', '3 clientes · 2 motivos', 'Estoque cheio', 'Preço', '75%', '25%']));
    // O motivo mais comum abre sozinho, com os clientes.
    expect(t).toEqual(expect.arrayContaining(['Mercantil A', 'Centro · última em 04/12', '2×', 'Fora da carteira']));
    expect(t).not.toContain('Bar C');

    tocar(arvore, 'Mercantil A');
    expect(navigation.navigate).toHaveBeenCalledWith('Cliente', { cliente: { id: 'c1', fantasia: 'Mercantil A' } });
    // Cliente que não está na carteira do aparelho não abre.
    tocar(arvore, 'Fora da carteira');
    expect(navigation.navigate).toHaveBeenCalledTimes(1);

    tocar(arvore, 'Preço');
    t = textos(arvore);
    expect(t).toContain('Bar C');
    expect(t).not.toContain('Mercantil A');
  });

  test('Não vendas: período vazio', async () => {
    mockNaoVendas.mockResolvedValue({ ...naoVendas(), total: { nao_vendas: 0, clientes: 0, motivos: 0 }, motivos: [] });
    const arvore = await montar(<NaoVendasScreen navigation={{ navigate: jest.fn() } as never} route={{ key: 'k', name: 'RelatorioNaoVendas' } as never} />);
    expect(textos(arvore)).toEqual(expect.arrayContaining(['0 não vendas', 'Nenhuma não venda registrada neste período.']));
  });
});
