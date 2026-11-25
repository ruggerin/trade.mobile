import type { Cobranca, PlanoPagamento } from '../types/api';
import { avisoDoItem, avisoDoPagamento, cobrancasDoPlano, embalagemInicial, emUnidades } from './condicoesVenda';

const semRegra = { embalagem: null, fator: 1, multiplo: null, aceitaFracao: null, estoque: null };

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

  it('aviso do item: sem dado do ERP não avisa nada', () => {
    expect(avisoDoItem(7.5, semRegra)).toBeNull();
    expect(avisoDoItem(7.5, { ...semRegra, aceitaFracao: false })).toBe('Vendido só em quantidade inteira.');
    expect(avisoDoItem(10, { ...semRegra, multiplo: 6 })).toBe('Vendido de 6 em 6 unidades.');
    expect(avisoDoItem(12, { ...semRegra, multiplo: 6 })).toBeNull();
    expect(avisoDoItem(10, { ...semRegra, fator: 12 })).toBe('A embalagem vai de 12 em 12.');
    expect(avisoDoItem(48, { ...semRegra, fator: 12, estoque: 40 })).toBe('Acima do estoque: disponível 40 un.');
    expect(avisoDoItem(36, { ...semRegra, fator: 12, estoque: 40 })).toBeNull();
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

  it('aviso do pagamento: mínimo do plano e crédito', () => {
    const plano = { descricao: '30 dias', valor_minimo: 150 } as PlanoPagamento;
    expect(avisoDoPagamento(100, plano, null, null)).toMatch(/"30 dias" pede pedido mínimo de R\$\s150,00/);
    expect(avisoDoPagamento(200, plano, null, 120)).toMatch(/crédito disponível do cliente \(R\$\s120,00\)/);
    expect(avisoDoPagamento(200, plano, null, undefined)).toBeNull();
  });
});
