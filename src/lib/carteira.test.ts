import type { NaoVenda, OrdemServico, PedidoVenda, PontoVenda } from '../types/api';
import { montarCarteira, situacaoDoCliente } from './carteira';

const cliente = (id: string, fantasia: string) => ({ id, fantasia }) as PontoVenda;
const os = (pdv: string, horario: string | null, status = 'PENDENTE') =>
  ({ ponto_venda: { id: pdv, fantasia: pdv }, horario_previsto: horario, status }) as OrdemServico;
const pedido = (pdv: string, status: PedidoVenda['status']) => ({ ponto_venda: { id: pdv }, status }) as PedidoVenda;
const naoVenda = (pdv: string) => ({ ponto_venda: { id: pdv } }) as NaoVenda;

describe('carteira do dia', () => {
  it('positivado só com pedido enviado; rascunho e não venda à parte; cancelado não conta', () => {
    expect(situacaoDoCliente('a', [pedido('a', 'APROVADO')], [])).toBe('POSITIVADO');
    expect(situacaoDoCliente('a', [pedido('a', 'RASCUNHO')], [naoVenda('a')])).toBe('RASCUNHO');
    expect(situacaoDoCliente('a', [pedido('a', 'CANCELADO')], [naoVenda('a')])).toBe('NAO_VENDEU');
    expect(situacaoDoCliente('a', [pedido('b', 'APROVADO')], [])).toBe('A_VISITAR');
    // Fechado sem internet: ainda no aparelho, antes de qualquer coisa do servidor que não seja venda.
    expect(situacaoDoCliente('a', [], [naoVenda('a')], new Set(['a']))).toBe('NA_FILA');
    expect(situacaoDoCliente('a', [pedido('a', 'APROVADO')], [], new Set(['a']))).toBe('POSITIVADO');
  });

  it('rota de hoje por horário, uma linha por cliente; resto da carteira em ordem alfabética', () => {
    const carteira = montarCarteira({
      clientes: [cliente('a', 'Zeca'), cliente('b', 'Bazar'), cliente('c', 'Casa'), cliente('d', 'Alfa')],
      ordensHoje: [os('a', '10:00'), os('b', '09:00'), os('a', '08:00'), os('d', null, 'CANCELAMENTO_SOLICITADO'), os('x', '07:00')],
      pedidosHoje: [pedido('b', 'PENDENTE_AUTORIZACAO'), pedido('c', 'CONCLUIDO')],
      naoVendasHoje: [naoVenda('a')],
    });

    expect(carteira.rota.map((i) => [i.cliente.id, i.horario, i.situacao])).toEqual([
      ['a', '08:00', 'NAO_VENDEU'],
      ['b', '09:00', 'POSITIVADO'],
    ]);
    expect(carteira.outros.map((i) => i.cliente.id)).toEqual(['d', 'c']);
    expect(carteira.resumo).toEqual({ naRota: 2, positivados: 2, naoVendas: 1 });
  });
});
