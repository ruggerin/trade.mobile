import {
  avaliarFlex,
  calcularFlex,
  liquidoDaFila,
  montarExtrato,
  saldoParaOPedido,
  textoCredito,
  valorDoItem,
  type MovimentoFlexApi,
  type PoliticaFlex,
} from './saldoFlex';

const politica: PoliticaFlex = { habilitado: true, credito_pct: 50, limite_negativo: 200, sem_saldo: 'AUTORIZA' };

// Os mesmos números do protótipo V3 (ItemPreco): tabela 158 a caixa, 6 caixas, saldo 436,30.
describe('valor do item (espelho de SaldoFlex::valorBrutoDoItem)', () => {
  it('abaixo da tabela sai do saldo', () => {
    expect(valorDoItem({ produtoId: 'oleo', quantidade: 6, preco: 154, precoTabela: 158, precoCampanha: null }, 50)).toBe(-24);
  });

  it('acima da tabela volta com o % de crédito', () => {
    expect(valorDoItem({ produtoId: 'cafe', quantidade: 2, preco: 196, precoTabela: 178, precoCampanha: null }, 50)).toBe(18);
    expect(valorDoItem({ produtoId: 'cafe', quantidade: 2, preco: 196, precoTabela: 178, precoCampanha: null }, 0)).toBe(0);
  });

  it('desconto de campanha não sai do saldo; o que passa dela sai', () => {
    expect(valorDoItem({ produtoId: 'a', quantidade: 12, preco: 9.5, precoTabela: 10, precoCampanha: 9.5 }, 100)).toBe(0);
    expect(valorDoItem({ produtoId: 'a', quantidade: 12, preco: 9, precoTabela: 10, precoCampanha: 9.5 }, 100)).toBe(-6);
  });

  it('brinde não mexe no saldo', () => {
    expect(valorDoItem({ produtoId: 'b', quantidade: 3, preco: 0, precoTabela: 3, precoCampanha: null, brinde: true }, 100)).toBe(0);
  });

  it('o pedido lança o líquido', () => {
    const conta = calcularFlex(
      [
        { produtoId: 'oleo', quantidade: 6, preco: 154, precoTabela: 158, precoCampanha: null },
        { produtoId: 'cafe', quantidade: 2, preco: 196, precoTabela: 178, precoCampanha: null },
      ],
      50,
    );
    expect(conta).toEqual({ creditos: 18, debitos: 24, liquido: -6, itens: { oleo: -24, cafe: 18 } });
  });
});

describe('cobertura (espelho de SaldoFlex::avaliar)', () => {
  it('saldo cobre', () => {
    expect(avaliarFlex(436.3, -24, politica)).toMatchObject({ saldoApos: 412.3, coberto: true, requerAutorizacao: false, impedeEnvio: false, disponivel: 636.3 });
  });

  it('fica negativo dentro do limite: coberto', () => {
    expect(avaliarFlex(10, -150, politica)).toMatchObject({ saldoApos: -140, coberto: true });
  });

  it('passa do limite: AUTORIZA pede autorização, IMPEDE não deixa enviar', () => {
    expect(avaliarFlex(10, -250, politica)).toMatchObject({ coberto: false, requerAutorizacao: true, impedeEnvio: false });
    expect(avaliarFlex(10, -250, { ...politica, sem_saldo: 'IMPEDE' })).toMatchObject({ coberto: false, requerAutorizacao: false, impedeEnvio: true });
  });

  it('líquido positivo sempre cobre, mesmo com saldo abaixo do limite', () => {
    expect(avaliarFlex(-500, 5, politica).coberto).toBe(true);
  });

  it('a mesma folga de centavo do servidor', () => {
    expect(avaliarFlex(0, -200.004, politica).coberto).toBe(true);
  });
});

describe('fila do aparelho', () => {
  const fila = [
    { id: 'a', cliente: 'Comercial Aleixo', criadoEm: '2026-12-07T10:00:00', flexLiquido: -24 },
    { id: 'b', cliente: 'Minibox', criadoEm: '2026-12-07T11:00:00', flexLiquido: 10 },
    { id: 'c', cliente: 'Orçamento', criadoEm: '2026-12-07T12:00:00', flexLiquido: -99, orcamento: true },
    { id: 'd', cliente: 'Pedido antigo', criadoEm: '2026-12-07T12:00:00', flexLiquido: undefined },
  ];

  it('desconta o que a fila ainda vai lançar, fora orçamento e o próprio pedido', () => {
    expect(liquidoDaFila(fila)).toBe(-14);
    expect(liquidoDaFila(fila, 'a')).toBe(10);
  });

  it('pedido que já lançou e voltou para edição não conta duas vezes', () => {
    expect(saldoParaOPedido(436.3, fila, null, null)).toBe(422.3);
    expect(saldoParaOPedido(436.3, [], 'x', -24)).toBe(460.3);
  });
});

describe('extrato', () => {
  const movimentos: MovimentoFlexApi[] = [
    { id: '1', origem: 'PEDIDO', valor: 18, saldo_apos: 436.3, motivo: null, pedido: { id: 'p', numero: 4858, cliente: 'Mercantil Compensa' }, criado_por: null, detalhe: null, created_at: '2026-12-06T10:00:00' },
    { id: '2', origem: 'AJUSTE', valor: 100, saldo_apos: 418.3, motivo: 'reforço de fim de ano', pedido: null, criado_por: { id: 'g', nome: 'Paulo' }, detalhe: null, created_at: '2026-12-01T10:00:00' },
    { id: '3', origem: 'ESTORNO', valor: -5, saldo_apos: 318.3, motivo: 'Cancelado', pedido: { id: 'q', numero: 4850, cliente: null }, criado_por: null, detalhe: null, created_at: '2026-11-30T10:00:00' },
  ];
  const fila = [{ id: 'a', cliente: 'Comercial Aleixo', criadoEm: '2026-12-07T10:00:00', flexLiquido: -24 }];

  it('fila do aparelho primeiro, marcada local', () => {
    const e = montarExtrato(movimentos, fila, 'todos');
    expect(e.map((m) => [m.titulo, m.local, m.valor])).toEqual([
      ['Pedido no aparelho · Comercial Aleixo', true, -24],
      ['Pedido 4.858 · Mercantil Compensa', false, 18],
      ['Ajuste do gestor', false, 100],
      ['Estorno do pedido 4.850', false, -5],
    ]);
    expect(e[2].texto).toBe('reforço de fim de ano · Paulo');
    expect(e[0].data).toBe('07/12');
  });

  it('filtra saídas e entradas', () => {
    expect(montarExtrato(movimentos, fila, 'saidas').map((m) => m.valor)).toEqual([-24, -5]);
    expect(montarExtrato(movimentos, fila, 'entradas').map((m) => m.valor)).toEqual([18, 100]);
  });

  it('texto da regra de crédito', () => {
    expect(textoCredito(50)).toBe('volta 50% do acréscimo');
    expect(textoCredito(100)).toBe('volta todo o acréscimo');
    expect(textoCredito(0)).toBe('não volta ao saldo');
  });
});

describe('saldo ainda não carregado no aparelho (revisão docs/160)', () => {
  it('sem saldo conhecido não trava nem manda para autorização, mesmo com IMPEDE e limite 0', () => {
    const a = avaliarFlex(null, -5, { ...politica, limite_negativo: 0, sem_saldo: 'IMPEDE' });
    expect(a.saldoConhecido).toBe(false);
    expect(a.impedeEnvio).toBe(false);
    expect(a.requerAutorizacao).toBe(false);
    expect(a.liquido).toBe(-5);
  });

  it('com saldo conhecido a avaliação segue a de antes', () => {
    const a = avaliarFlex(0, -5, { ...politica, limite_negativo: 0, sem_saldo: 'IMPEDE' });
    expect(a.saldoConhecido).toBe(true);
    expect(a.impedeEnvio).toBe(true);
  });

  it('saldoParaOPedido devolve null sem o saldo do servidor (não conta com R$ 0)', () => {
    expect(saldoParaOPedido(null, [], null, null)).toBeNull();
    expect(saldoParaOPedido(0, [], null, null)).toBe(0);
  });
});
