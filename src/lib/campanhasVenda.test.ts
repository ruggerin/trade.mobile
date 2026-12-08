import {
  aplicarCampanhas,
  arredondar,
  campanhasVigentes,
  faixasParaTela,
  numeroCampanha,
  proximaFaixa,
  quantidadeNaCampanha,
  unidadesBrinde,
  type CampanhaVendaApp,
} from './campanhasVenda';

const FIXTURE_PARIDADE_SHA256 = '2e679f793b363c8c853438af66d11531f660caecb0ec736d37917a3914468854';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fixture = require('./campanhasVenda.paridade.json') as {
  produtos: Record<string, { preco_tabela: number | null; ativo?: boolean }>;
  casos: {
    nome: string;
    campanhas: {
      chave: string;
      tipo: 'PROGRESSIVO' | 'BRINDE';
      faixas?: { quantidade_minima: number; desconto_pct: number }[];
      compra_quantidade?: number;
      brinde?: string;
      brinde_quantidade?: number;
      brinde_maximo?: number | null;
      produtos: string[];
    }[];
    itens: { produto: string; quantidade: number; preco: number }[];
    esperado: {
      itens: { produto: string; preco: number; campanha: string | null; desconto_pct: number | null; preco_campanha: number | null }[];
      brindes: { produto: string; quantidade: number; campanha: string }[];
    };
  }[];
};

function campanhaDoCaso(c: (typeof fixture.casos)[number]['campanhas'][number], ordem: number): CampanhaVendaApp {
  const brinde = c.brinde ? fixture.produtos[c.brinde] : null;
  return {
    id: c.chave,
    nome: c.chave,
    tipo: c.tipo,
    ordem,
    inicio: '2026-12-01',
    fim: '2026-12-31',
    faixas: c.faixas ?? null,
    compra_quantidade: c.compra_quantidade ?? null,
    brinde_quantidade: c.brinde_quantidade ?? null,
    brinde_maximo: c.brinde_maximo ?? null,
    brinde_produto: c.brinde && brinde ? { id: c.brinde, descricao: c.brinde, codigo_externo: null, ativo: brinde.ativo ?? true } : null,
    produtos: c.produtos,
    clientes: null,
  };
}

describe('paridade com CampanhasVenda::aplicar (mesmos casos da API)', () => {
  it('tem casos', () => expect(fixture.casos.length).toBeGreaterThan(10));

  // O MESMO hash está em api/tests/Feature/Doc160CampanhasAppTest.php (FIXTURE_PARIDADE_SHA256):
  // mudou uma cópia da fixture e não a outra, um dos dois testes falha.
  it('a fixture é a mesma da API (SHA-256, fim de linha LF)', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createHash } = require('crypto') as typeof import('crypto');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { readFileSync } = require('fs') as typeof import('fs');
    const conteudo = readFileSync(`${__dirname}/campanhasVenda.paridade.json`, 'utf8').replace(/\r\n/g, '\n');
    expect(createHash('sha256').update(conteudo, 'utf8').digest('hex')).toBe(FIXTURE_PARIDADE_SHA256);
  });

  it.each(fixture.casos.map((c) => [c.nome, c] as const))('%s', (_nome, caso) => {
    const campanhas = caso.campanhas.map((c, i) => campanhaDoCaso(c, i + 1));
    const linhas = caso.itens.map((i) => ({ produtoId: i.produto, quantidade: i.quantidade, precoInformado: i.preco, precoTabela: fixture.produtos[i.produto].preco_tabela ?? 0 }));
    const r = aplicarCampanhas(linhas, campanhas, (id) => fixture.produtos[id]?.preco_tabela ?? null);
    for (const e of caso.esperado.itens) {
      const l = r.linhas.find((x) => x.produtoId === e.produto)!;
      expect(l.precoAplicado).toBeCloseTo(e.preco, 6);
      expect(l.campanhaId).toBe(e.campanha);
      expect(l.descontoPct).toBe(e.desconto_pct);
      if (e.preco_campanha === null) expect(l.precoCampanha).toBeNull();
      else expect(l.precoCampanha).toBeCloseTo(e.preco_campanha, 6);
    }
    expect(r.brindes.map((b) => ({ produto: b.produtoId, quantidade: b.quantidade, campanha: b.campanhaId }))).toEqual(caso.esperado.brindes);
  });
});

const progressivo: CampanhaVendaApp = {
  id: 'p',
  nome: 'Arroz de Dezembro',
  tipo: 'PROGRESSIVO',
  ordem: 1,
  inicio: '2026-12-01',
  fim: '2026-12-31',
  faixas: [
    { quantidade_minima: 60, desconto_pct: 5 },
    { quantidade_minima: 30, desconto_pct: 3 },
  ],
  compra_quantidade: null,
  brinde_quantidade: null,
  brinde_maximo: null,
  brinde_produto: null,
  produtos: ['arroz'],
  clientes: null,
};

const brinde: CampanhaVendaApp = {
  ...progressivo,
  id: 'b',
  tipo: 'BRINDE',
  faixas: null,
  compra_quantidade: 60,
  brinde_quantidade: 6,
  brinde_maximo: 12,
  brinde_produto: { id: 'feijao', descricao: 'Feijão Carioca 1 kg', codigo_externo: null, ativo: true },
};

describe('vigência e cliente', () => {
  it('filtra pela data do aparelho e pelo cliente', () => {
    const lista = [
      { ...progressivo, id: 'hoje' },
      { ...progressivo, id: 'futura', inicio: '2026-12-10' },
      { ...progressivo, id: 'encerrada', fim: '2026-12-07' },
      { ...progressivo, id: 'outro-cliente', clientes: ['outro'] },
      { ...progressivo, id: 'este-cliente', clientes: ['loja'] },
    ];
    expect(campanhasVigentes(lista, 'loja', '2026-12-08').map((c) => c.id)).toEqual(['hoje', 'este-cliente']);
    expect(campanhasVigentes(lista, 'loja', '2026-12-10').map((c) => c.id)).toContain('futura');
    expect(campanhasVigentes(lista, null, '2026-12-08').map((c) => c.id)).toEqual(['hoje']);
  });
});

describe('próxima faixa e brinde', () => {
  it('diz quanto falta para a próxima faixa', () => {
    expect(proximaFaixa(progressivo, 0)).toEqual({ falta: 30, ganho: '−3%' });
    expect(proximaFaixa(progressivo, 48)).toEqual({ falta: 12, ganho: '−5%' });
    expect(proximaFaixa(progressivo, 60)).toBeNull();
  });

  it('diz quanto falta para o próximo brinde e para no teto', () => {
    expect(proximaFaixa(brinde, 48)).toEqual({ falta: 12, ganho: '6 un. de Feijão Carioca 1 kg de brinde' });
    expect(proximaFaixa(brinde, 60)).toEqual({ falta: 60, ganho: '6 un. de Feijão Carioca 1 kg de brinde' });
    expect(proximaFaixa(brinde, 120)).toBeNull();
    expect(proximaFaixa({ ...brinde, brinde_produto: { ...brinde.brinde_produto!, ativo: false } }, 10)).toBeNull();
  });

  it('soma só as linhas cobertas', () => {
    expect(quantidadeNaCampanha(progressivo, [{ produtoId: 'arroz', quantidade: 12 }, { produtoId: 'cafe', quantidade: 40 }, { produtoId: 'arroz', quantidade: -1 }])).toBe(12);
  });

  it('teto e múltiplos do brinde', () => {
    expect(unidadesBrinde(brinde, 59)).toBe(0);
    expect(unidadesBrinde(brinde, 125)).toBe(12);
    expect(unidadesBrinde({ ...brinde, brinde_maximo: null }, 125)).toBe(12);
    expect(unidadesBrinde({ ...brinde, brinde_maximo: null }, 180)).toBe(18);
  });

  it('mostra as faixas na embalagem', () => {
    expect(faixasParaTela(progressivo, 6, 'fd')).toEqual([
      { rotulo: 'até 4 fd', desconto: 'Tabela', minimo: 0 },
      { rotulo: '5 a 9 fd', desconto: '−3%', minimo: 30 },
      { rotulo: '10 fd ou mais', desconto: '−5%', minimo: 60 },
    ]);
  });
});

describe('números', () => {
  it('arredonda como o PHP', () => {
    expect(arredondar(1.005, 2)).toBe(1.01);
    expect(arredondar(8 * 0.97, 6)).toBe(7.76);
    expect(arredondar(-2.345, 2)).toBe(-2.35);
  });

  it('escreve o número do motivo como o servidor', () => {
    expect(numeroCampanha(12)).toBe('12');
    expect(numeroCampanha(1.5)).toBe('1,5');
    expect(numeroCampanha(1234.25)).toBe('1.234,25');
  });

  it('motivo igual ao do servidor', () => {
    const r = aplicarCampanhas([{ produtoId: 'arroz', quantidade: 48, precoInformado: 22, precoTabela: 22 }], [progressivo]);
    expect(r.linhas[0].motivo).toBe('Arroz de Dezembro: 48 un. na faixa a partir de 30 → 3% de desconto.');
    expect(r.linhas[0].precoAplicado).toBeCloseTo(21.34, 6);
  });
});
