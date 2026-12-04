import type { PedidoVenda } from '../types/api';
import { indicadoresDoCliente, resumoDoPeriodo, situacaoDosPedidos, vendaPorDia } from './resumoVendedor';

const pedido = (p: Partial<PedidoVenda> & { cliente?: string }): PedidoVenda =>
  ({
    id: Math.random().toString(),
    status: 'APROVADO',
    erp: { situacao: null, numero_pedido: null, mensagem: null, posicao: null, pedido: null },
    ponto_venda: { id: p.cliente ?? 'c1', fantasia: 'Bazar', razao_social: null, cnpj: null },
    observacao: null,
    total: 100,
    total_itens: 1,
    requer_autorizacao: false,
    itens: null,
    concluido_em: null,
    created_at: '2026-11-26T14:00:00',
    updated_at: '2026-11-26T14:00:00',
    ...p,
  }) as PedidoVenda;

describe('resumo do vendedor (docs/120)', () => {
  it('conta só pedido enviado; positivado é cliente da carteira com pedido', () => {
    const pedidos = [
      pedido({ total: 300, cliente: 'c1' }),
      pedido({ total: 100, cliente: 'c1', status: 'PENDENTE_AUTORIZACAO' }),
      pedido({ total: 200, cliente: 'fora' }),
      pedido({ total: 999, cliente: 'c2', status: 'RASCUNHO' }),
      pedido({ total: 999, cliente: 'c3', status: 'CANCELADO' }),
    ];
    expect(resumoDoPeriodo(pedidos, new Set(['c1', 'c2', 'c3', 'c4']))).toEqual({
      vendido: 600,
      pedidos: 3,
      ticketMedio: 200,
      positivados: 1,
      carteira: 4,
    });
    expect(resumoDoPeriodo([], new Set()).ticketMedio).toBeNull();
  });

  it('venda por dia do mês, pelo dia local da criação', () => {
    const dias = vendaPorDia([pedido({ total: 50, created_at: '2026-11-02T10:00:00' }), pedido({ total: 70, created_at: '2026-11-02T16:00:00' })], 2026, 11);
    expect(dias).toHaveLength(30);
    expect(dias[1]).toBe(120);
    expect(dias[0]).toBe(0);
  });

  it('situação: fila do aparelho, autorização, ERP e rascunho', () => {
    const erp = (situacao: NonNullable<PedidoVenda['erp']>['situacao']) => ({ situacao, numero_pedido: null, mensagem: null, posicao: null, pedido: null });
    const c = situacaoDosPedidos(
      [
        pedido({ status: 'PENDENTE_AUTORIZACAO' }),
        pedido({ status: 'APROVADO', erp: erp('AGUARDANDO') }),
        pedido({ status: 'APROVADO', erp: erp('IMPORTADO') }),
        pedido({ status: 'APROVADO', erp: erp('ERRO') }),
        pedido({ status: 'RASCUNHO' }),
        pedido({ status: 'CANCELADO' }),
      ],
      2,
    );
    expect(c).toEqual({ FILA: 2, AUTORIZACAO: 1, APROVADO: 1, NO_ERP: 1, ERRO_ERP: 1, RASCUNHO: 1 });
  });
});

describe('indicadores da ficha do cliente', () => {
  it('última compra, frequência e ticket juntando app e ERP', () => {
    const r = indicadoresDoCliente(
      [pedido({ total: 300, created_at: '2026-11-25T10:00:00' }), pedido({ total: 100, created_at: '2026-11-10T10:00:00' }), pedido({ total: 999, status: 'RASCUNHO', created_at: '2026-11-26T10:00:00' })],
      ['2026-10-26', '2026-11-10'],
      '2026-11-27',
    );
    expect(r).toEqual({ diasDesdeUltimaCompra: 2, frequenciaDias: 15, ticketMedio: 200, compradoEm90Dias: 400, pedidosEm90Dias: 2 });
    expect(indicadoresDoCliente([], [], '2026-11-27')).toMatchObject({ diasDesdeUltimaCompra: null, frequenciaDias: null, ticketMedio: null });
  });
});
