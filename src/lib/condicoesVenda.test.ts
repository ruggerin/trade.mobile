import type { Cobranca, PlanoPagamento, ProdutoCatalogo } from '../types/api';
import { cobrancasDoPlano, comEmbalagemBipada, embalagemInicial, emUnidades } from './condicoesVenda';


describe('condições de venda (docs/120)', () => {
  it('embalagem padrão primeiro; quantidade digitada vira unidade', () => {
    const un = { codigo_barras: 'UN', descricao: null, unidade: 'UN', fator: 1, padrao: false };
    const cx = { codigo_barras: 'CX', descricao: null, unidade: 'CX', fator: 12, padrao: true };
    expect(embalagemInicial([un, cx])).toBe(cx);
    expect(embalagemInicial([un])).toBe(un);
    expect(embalagemInicial([])).toBeNull();
    expect(emUnidades(2, 12)).toBe(24);
    expect(emUnidades(1.5, 1)).toBe(1.5);
  });

  it('cobrança só com os planos que aceita', () => {
    const cobrancas = [
      { id: 'bk', planos: ['p30'] },
      { id: 'din', planos: [] },
    ] as unknown as Cobranca[];
    expect(cobrancasDoPlano(cobrancas, 'p30').map((c) => c.id)).toEqual(['bk', 'din']);
    expect(cobrancasDoPlano(cobrancas, 'p60').map((c) => c.id)).toEqual(['din']);
    expect(cobrancasDoPlano(cobrancas, null)).toHaveLength(2);
  });


  it('bipar a caixa deixa essa embalagem como a do item; outra busca não mexe', () => {
    const produto = {
      id: 'p1',
      embalagens: [
        { codigo_barras: '789', descricao: null, unidade: 'UN', fator: 1, padrao: true },
        { codigo_barras: '1789', descricao: null, unidade: 'CX', fator: 12, padrao: false },
      ],
    } as unknown as ProdutoCatalogo;

    expect(embalagemInicial(comEmbalagemBipada(produto, ' 1789 ').embalagens)?.unidade).toBe('CX');
    expect(comEmbalagemBipada(produto, 'arroz')).toBe(produto);
  });
});
