// docs/163 — comissão prevista: % do ERP (produto, senão vendedor), previsão do pedido no aparelho
// (sem internet), textos do Fechar, do Início e da tela. Sem % do ERP, nenhum número inventado.
import type { ComissaoDoMes } from './api/comissaoPrevista';
import {
  cartaoInicio,
  comissaoDaLinha,
  linhaFechar,
  mesesDaTela,
  percentualDoItem,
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

  it('valor da linha: faturado quando faturou, zero no cancelado, traço sem %', () => {
    expect(moeda(comissaoDaLinha({ comissao: 64.11, comissao_faturada: null, situacao: 'BLOQUEADO' }))).toBe('R$ 64,11');
    expect(moeda(comissaoDaLinha({ comissao: 30, comissao_faturada: 26.72, situacao: 'FATURADO_CORTE' }))).toBe('R$ 26,72');
    expect(moeda(comissaoDaLinha({ comissao: 22.8, comissao_faturada: null, situacao: 'CANCELADO' }))).toBe('R$ 0,00');
    expect(comissaoDaLinha({ comissao: null, comissao_faturada: null, situacao: 'AGUARDANDO_FATURAR' })).toBe('—');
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
