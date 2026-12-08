// docs/163 — comissão prevista: % do ERP (produto, senão vendedor), previsão do pedido no aparelho
// (sem internet), textos do Fechar, do Início e da tela. Sem % do ERP, nenhum número inventado.
import type { ComissaoDoMes } from './api/comissaoPrevista';
import type { CampanhaVendaApp } from './campanhasVenda';
import { resumirPedido, type ContextoResumo } from './pedidoCampanhaFlex';
import {
  cartaoInicio,
  comissaoDaLinha,
  faturadoDaLinha,
  linhaFechar,
  mesesDaTela,
  percentualDoItem,
  precoParaComissao,
  previstaDoPedido,
  resumoDoMes,
  SUB_FECHAR,
  textoAtualizado,
  textoPct,
} from './comissaoPrevista';

const moeda = (v: string) => v.replace(/\s/g, ' ');

function mes(extra: Partial<ComissaoDoMes> = {}): ComissaoDoMes {
  return {
    habilitado: true,
    mes: '2026-12',
    fechado: false,
    atualizado_em: '2026-12-08T14:42:00Z',
    percentual_vendedor: null,
    tem_dado: true,
    transmitido: { valor: 55190, comissao: 1655.7, pedidos: 20, pedidos_sem_percentual: 0, percentual_medio: 3 },
    faturado: { valor: 41300, comissao: 1239, pedidos: 15, valor_devolvido: 0, percentual_medio: 3 },
    pedidos: [],
    aviso: 'Comissão prevista. A oficial é a do ERP.',
    ...extra,
  };
}

describe('percentualDoItem', () => {
  it('usa o do produto, senão o do vendedor, senão nenhum', () => {
    expect(percentualDoItem(2.5, 4)).toBe(2.5);
    expect(percentualDoItem(0, 4)).toBe(0);
    expect(percentualDoItem(null, 4)).toBe(4);
    expect(percentualDoItem(undefined, null)).toBeNull();
  });
});

describe('previstaDoPedido', () => {
  it('soma quantidade × preço × % de cada item', () => {
    const p = previstaDoPedido([
      { unidades: 12, preco: 10, percentual: 2.5 },
      { unidades: 6, preco: 20, percentual: 4 },
    ]);
    expect(p.valor).toBe(240);
    expect(p.comissao).toBe(7.8);
    expect(p.percentualMedio).toBe(3.25);
    expect(p.itensSemPercentual).toBe(0);
  });

  it('item sem % entra no valor mas não na comissão; sem nenhum % a comissão é null', () => {
    const p = previstaDoPedido([
      { unidades: 10, preco: 10, percentual: 3 },
      { unidades: 10, preco: 10, percentual: null },
    ]);
    expect(p.valor).toBe(200);
    expect(p.comissao).toBe(3);
    expect(p.itensSemPercentual).toBe(1);
    expect(previstaDoPedido([{ unidades: 1, preco: 10, percentual: null }]).comissao).toBeNull();
  });

  it('ignora linha sem quantidade (ainda digitando) e brinde conta com preço zero', () => {
    const p = previstaDoPedido([
      { unidades: 0, preco: 10, percentual: 3 },
      { unidades: 2, preco: 0, percentual: 3 },
    ]);
    expect(p.valor).toBe(0);
    expect(p.comissao).toBe(0);
  });
});

describe('linhaFechar', () => {
  it('mostra o valor com "% do ERP · oficial só depois de faturar"', () => {
    const l = linhaFechar(previstaDoPedido([{ unidades: 10, preco: 30.61, percentual: 30 }]));
    expect(moeda(l.valor)).toBe('R$ 91,83');
    expect(l.sub).toBe(SUB_FECHAR);
  });

  it('avisa quando só parte dos itens tem % e quando nenhum tem', () => {
    const parte = linhaFechar(previstaDoPedido([{ unidades: 1, preco: 10, percentual: 3 }, { unidades: 1, preco: 10, percentual: null }]));
    expect(parte.sub).toBe('% do ERP em 1 de 2 itens · oficial só depois de faturar');
    expect(linhaFechar(previstaDoPedido([{ unidades: 1, preco: 10, percentual: null }]))).toEqual({ valor: 'Sem dado', sub: 'o ERP ainda não manda o % de comissão' });
  });
});

describe('textos da tela', () => {
  it('mês atual e o anterior', () => {
    expect(mesesDaTela(new Date(2026, 11, 8))).toEqual([{ mes: '2026-12', nome: 'Dezembro' }, { mes: '2026-11', nome: 'Novembro' }]);
    expect(mesesDaTela(new Date(2027, 0, 3))[1]).toEqual({ mes: '2026-12', nome: 'Dezembro' });
  });

  it('mês aberto: previsto sobre o transmitido; fechado: o faturado', () => {
    const aberto = resumoDoMes(mes());
    expect(aberto.rotulo).toBe('Prevista em dezembro (até hoje)');
    expect(moeda(aberto.prevista)).toBe('R$ 1.655,70');
    expect(moeda(aberto.sub)).toBe('sobre R$ 55.190,00 transmitidos · 3,0% em média');

    const fechado = resumoDoMes(mes({ mes: '2026-11', fechado: true, faturado: { valor: 239900, comissao: 7197, pedidos: 80, valor_devolvido: 0, percentual_medio: 3 } }));
    expect(fechado.rotulo).toBe('Novembro (mês fechado)');
    expect(moeda(fechado.prevista)).toBe('R$ 7.197,00');
    expect(moeda(fechado.sub)).toBe('sobre R$ 239.900,00 faturados · 3,0% em média');
  });

  it('sem % do ERP diz que não há dado', () => {
    const r = resumoDoMes(mes({ tem_dado: false, transmitido: { valor: 100, comissao: null, pedidos: 1, pedidos_sem_percentual: 1, percentual_medio: null } }));
    expect(r.prevista).toBe('Sem dado');
    expect(r.sub).toContain('O ERP ainda não manda o % de comissão');
  });

  it('cartão do Início some com o parâmetro desligado', () => {
    expect(cartaoInicio({ habilitado: false })).toBeNull();
    expect(cartaoInicio(null)).toBeNull();
    expect(cartaoInicio(mes())).toEqual({ valor: expect.stringContaining('1.655,70'), sub: 'no mês, sobre o transmitido' });
    expect(cartaoInicio(mes({ tem_dado: false }))).toEqual({ valor: 'Sem dado', sub: 'o ERP ainda não manda o %' });
  });

  it('valor da linha: comissão do transmitido (fecha com valor × %), zero no cancelado, traço sem %', () => {
    expect(moeda(comissaoDaLinha({ comissao: 64.11, situacao: 'BLOQUEADO' }))).toBe('R$ 64,11');
    // Pedido 1001 do teste da API: R$ 240,00 · 4,0% → R$ 9,60, mesmo com o faturado em R$ 9,00.
    expect(moeda(comissaoDaLinha({ comissao: 9.6, situacao: 'FATURADO_CORTE' }))).toBe('R$ 9,60');
    expect(moeda(comissaoDaLinha({ comissao: 22.8, situacao: 'CANCELADO' }))).toBe('R$ 0,00');
    expect(comissaoDaLinha({ comissao: null, situacao: 'AGUARDANDO_FATURAR' })).toBe('—');
  });

  it('linha do faturado só aparece quando difere do transmitido', () => {
    const base = { valor: 240, comissao: 9.6, valor_faturado: null as number | null, comissao_faturada: null as number | null };
    expect(faturadoDaLinha({ ...base, situacao: 'AGUARDANDO_FATURAR' })).toBeNull();
    expect(faturadoDaLinha({ ...base, valor_faturado: 240, comissao_faturada: 9.6, situacao: 'FATURADO' })).toBeNull();
    expect(moeda(faturadoDaLinha({ ...base, valor_faturado: 220, comissao_faturada: 9, situacao: 'FATURADO_CORTE' }) ?? '')).toBe('Faturado R$ 220,00 · comissão R$ 9,00');
    expect(moeda(faturadoDaLinha({ ...base, comissao: null, valor_faturado: 200, comissao_faturada: null, situacao: 'FATURADO_DEVOLUCAO' }) ?? '')).toBe('Faturado R$ 200,00');
    expect(faturadoDaLinha({ ...base, valor_faturado: 220, comissao_faturada: 9, situacao: 'CANCELADO' })).toBeNull();
  });

  it('percentual e "Atualizado às"', () => {
    expect(textoPct(3)).toBe('3,0%');
    expect(textoPct(2.25)).toBe('2,25%');
    expect(textoPct(null)).toBe('—');
    const agora = new Date(2026, 11, 8, 15, 0);
    expect(textoAtualizado(new Date(2026, 11, 8, 10, 42).toISOString(), agora)).toBe('Atualizado às 10:42');
    expect(textoAtualizado(new Date(2026, 11, 7, 10, 42).toISOString(), agora)).toBe('Atualizado em 07/12 às 10:42');
    expect(textoAtualizado(null, agora)).toBeNull();
  });
});

describe('comissão com campanha no mesmo pedido', () => {
  // 10 un. a R$ 10,00, campanha de 10% e comissão de 3%: o servidor grava o item a R$ 9,00
  // (CampanhasVenda::aplicar) e a comissão sai R$ 2,70, não R$ 3,00 sobre o digitado.
  const campanha: CampanhaVendaApp = {
    id: 'c1',
    nome: 'Leve mais',
    tipo: 'PROGRESSIVO',
    ordem: 1,
    inicio: '2026-12-01',
    fim: '2026-12-31',
    faixas: [{ quantidade_minima: 10, desconto_pct: 10 }],
    compra_quantidade: null,
    brinde_quantidade: null,
    brinde_maximo: null,
    brinde_produto: null,
    produtos: ['A'],
    clientes: null,
  };
  const ctx: ContextoResumo = {
    campanhasLigadas: true,
    campanhas: [campanha],
    precoBrinde: () => null,
    politica: { habilitado: false, credito_pct: 0, limite_negativo: 0, sem_saldo: 'AUTORIZA' },
    participaFlex: false,
    saldoBase: null,
    doServidor: null,
  };

  it('usa o preço com a campanha, o mesmo do total do Fechar', () => {
    const resumo = resumirPedido([{ produtoId: 'A', descricao: 'Arroz', unidades: 10, precoInformado: 10, precoTabela: 10, piso: 9 }], ctx);
    const preco = precoParaComissao(10, resumo.porProduto.get('A')?.precoAplicado);
    expect(preco).toBe(9);
    const p = previstaDoPedido([{ unidades: 10, preco, percentual: 3 }]);
    expect(p.valor).toBe(resumo.total);
    expect(p.comissao).toBe(2.7);
  });

  it('sem campanha (ou campanhas desligadas) fica o preço digitado', () => {
    expect(precoParaComissao(10, undefined)).toBe(10);
    expect(precoParaComissao(10, null)).toBe(10);
    const resumo = resumirPedido([{ produtoId: 'A', descricao: 'Arroz', unidades: 10, precoInformado: 10, precoTabela: 10, piso: 9 }], { ...ctx, campanhasLigadas: false });
    expect(previstaDoPedido([{ unidades: 10, preco: precoParaComissao(10, resumo.porProduto.get('A')?.precoAplicado), percentual: 3 }]).comissao).toBe(3);
  });
});
