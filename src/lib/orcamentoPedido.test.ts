import { ehOrcamento, opcoesDeValidade, textoValidade, validadeEmDias } from './orcamentoPedido';
import type { PedidoVenda } from '../types/api';

describe('orçamento (docs/140)', () => {
  it('opções 3/7/15/30 e a validade da empresa entra quando não é uma delas', () => {
    expect(opcoesDeValidade(7)).toEqual([3, 7, 15, 30]);
    expect(opcoesDeValidade(10)).toEqual([3, 7, 10, 15, 30]);
  });

  it('validade é hoje + dias, virando mês e ano', () => {
    expect(validadeEmDias(7, new Date(2026, 11, 7))).toBe('2026-12-14');
    expect(validadeEmDias(30, new Date(2026, 11, 7))).toBe('2027-01-06');
  });

  it('texto da data de vencimento com o dia da semana', () => {
    expect(textoValidade('2026-12-14')).toBe('Vale até 14/12/2026 (segunda)');
  });

  it('reconhece o orçamento pela marca do servidor; API antiga (sem o campo) é pedido', () => {
    expect(ehOrcamento({ orcamento: true } as unknown as PedidoVenda)).toBe(true);
    expect(ehOrcamento({} as PedidoVenda)).toBe(false);
    expect(ehOrcamento(null)).toBe(false);
  });
});
