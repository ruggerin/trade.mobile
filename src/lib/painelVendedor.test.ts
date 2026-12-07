// docs/137 §2 — números do Início do vendedor: só pedidos transmitidos, semana de segunda a domingo,
// linha da meta derivada da meta do mês e a lista de pendências.
import type { PedidoLocal } from './db/filaPedidosVenda';
import type { PedidoVenda } from '../types/api';
import { inicioDaBusca, metaSemanal, pendenciasDoVendedor, quandoCurto, segundaDaSemana, transmitido, valorCurto, vendaPorSemana } from './painelVendedor';

let seq = 0;
function pedido(extra: Partial<PedidoVenda> = {}): PedidoVenda {
  seq++;
  return {
    id: `p${seq}`,
    status: 'APROVADO',
    erp: undefined,
    ponto_venda: { id: 'c1', fantasia: 'Mercearia Tarumã', razao_social: null, cnpj: null },
    observacao: null,
    total: 100,
    total_itens: 2,
    requer_autorizacao: false,
    itens: [],
    concluido_em: null,
    created_at: '2026-12-07T10:00:00',
    updated_at: '2026-12-07T10:00:00',
    ...extra,
  } as PedidoVenda;
}

const hoje = new Date(2026, 11, 7, 15); // segunda-feira, 07/12/2026

describe('transmitido', () => {
  it('conta só o enviado (autorização, aprovado, concluído) no período, com clientes distintos', () => {
    const lista = [
      pedido({ total: 100 }),
      pedido({ total: 50, status: 'PENDENTE_AUTORIZACAO', ponto_venda: { id: 'c2', fantasia: 'B', razao_social: null, cnpj: null } }),
      pedido({ total: 30, status: 'CONCLUIDO' }),
      pedido({ total: 999, status: 'RASCUNHO' }),
      pedido({ total: 999, status: 'RASCUNHO', orcamento: true }),
      pedido({ total: 999, status: 'CANCELADO' }),
      pedido({ total: 70, created_at: '2026-12-01T10:00:00' }),
    ];
    expect(transmitido(lista, '2026-12-07', '2026-12-07')).toEqual({ valor: 180, pedidos: 3, clientes: 2 });
    expect(transmitido(lista, '2026-12-01', '2026-12-07')).toEqual({ valor: 250, pedidos: 4, clientes: 2 });
  });
});

describe('semanas', () => {
  it('segunda-feira da semana', () => {
    expect(segundaDaSemana(new Date(2026, 11, 6)).getDate()).toBe(30); // domingo 06/12 → segunda 30/11
    expect(segundaDaSemana(hoje).getDate()).toBe(7);
  });

  it('últimas 5 semanas, a atual por último como "Esta"', () => {
    const lista = [pedido({ total: 10, created_at: '2026-12-07T09:00:00' }), pedido({ total: 20, created_at: '2026-12-06T09:00:00' }), pedido({ total: 5, created_at: '2026-11-09T09:00:00' })];
    const s = vendaPorSemana(lista, hoje);
    expect(s.map((x) => x.rotulo)).toEqual(['09/11', '16/11', '23/11', '30/11', 'Esta']);
    expect(s.map((x) => x.valor)).toEqual([5, 0, 0, 20, 10]);
    expect(s[4].atual).toBe(true);
  });

  it('a busca começa no menor entre o dia 1 e a segunda de 4 semanas atrás', () => {
    expect(inicioDaBusca(hoje)).toBe('2026-11-09');
    expect(inicioDaBusca(new Date(2026, 11, 31))).toBe('2026-11-30');
    // 31/08/2026 é segunda: 4 semanas antes cai em 03/08, depois do dia 1.
    expect(inicioDaBusca(new Date(2026, 7, 31))).toBe('2026-08-01');
  });

  it('meta semanal = meta do mês ÷ dias úteis × 5; sem meta, sem linha', () => {
    expect(metaSemanal(260000, 22)).toBeCloseTo(59090.91, 2);
    expect(metaSemanal(null, 22)).toBeNull();
    expect(metaSemanal(1000, 0)).toBeNull();
    expect(valorCurto(59090.91)).toBe('R$ 59,1 mil');
    expect(valorCurto(950)).toBe('R$ 950');
  });
});

describe('pendenciasDoVendedor', () => {
  it('ordena do mais grave ao menos e ignora o que não pede ação', () => {
    const fila = [
      { id: 'l1', pontoVenda: { id: 'c9', fantasia: 'Loja da fila' }, status: 'ERRO', erro: 'Cliente bloqueado', servidorId: 's1' },
      { id: 'l2', pontoVenda: { id: 'c8', fantasia: 'Sem sinal' }, status: 'PENDENTE', erro: null, servidorId: null },
    ] as unknown as PedidoLocal[];
    const bloqueado = pedido({ numero: 4861, status: 'CONCLUIDO', erp: { situacao: 'IMPORTADO', numero_pedido: '1', mensagem: 'limite de crédito', posicao: 'B', pedido: null } });
    const autorizacao = pedido({ status: 'PENDENTE_AUTORIZACAO', itens: [{ requer_autorizacao: true }, { requer_autorizacao: true }, { requer_autorizacao: false }] as never });
    const rascunho = pedido({ status: 'RASCUNHO', total_itens: 6, updated_at: '2026-12-06T17:05:00' });
    const orcVence = pedido({ status: 'RASCUNHO', orcamento: true, orcamento_validade: '2026-12-08', total: 3420 });
    const orcLonge = pedido({ status: 'RASCUNHO', orcamento: true, orcamento_validade: '2026-12-20' });
    const orcVencido = pedido({ status: 'RASCUNHO', orcamento: true, orcamento_validade: '2026-12-01', orcamento_vencido: true });
    const tranquilo = pedido({ status: 'CONCLUIDO', erp: { situacao: 'IMPORTADO', numero_pedido: '2', mensagem: null, posicao: 'L', pedido: null } });

    const lista = pendenciasDoVendedor([orcVence, rascunho, tranquilo, autorizacao, bloqueado, orcLonge, orcVencido, rascunho], fila, hoje);
    expect(lista.map((p) => p.selo)).toEqual(['Recusado', 'Bloqueado', 'Autorização', 'No aparelho', 'Rascunho', 'Vence amanhã']);
    expect(lista[1]).toMatchObject({ cliente: 'Mercearia Tarumã · 4.861', texto: 'ERP bloqueou: limite de crédito', destino: 'acompanhar' });
    expect(lista[2].texto).toBe('2 itens pedem autorização de preço');
    expect(lista[4]).toMatchObject({ texto: 'Rascunho de ontem, 6 itens', destino: 'continuar' });
    expect(lista[5].destino).toBe('orcamento');
    expect(lista[5].texto).toMatch(/^Orçamento de R\$\s3\.420,00$/);
    expect(lista[0]).toMatchObject({ pedidoId: 's1', destino: 'fila' });
  });

  it('quandoCurto: hoje, ontem ou dd/mm', () => {
    expect(quandoCurto('2026-12-07T08:00:00', hoje)).toBe('hoje');
    expect(quandoCurto('2026-12-06T08:00:00', hoje)).toBe('ontem');
    expect(quandoCurto('2026-11-30T08:00:00', hoje)).toBe('30/11');
  });
});
