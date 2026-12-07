// docs/150 — aba Financeiro: atraso, vencido, texto do título e histórico de limite.
import type { PedidoLimiteCredito } from './api/limiteCredito';
import {
  detalheDoPedidoLimite,
  diasDeAtraso,
  pedidoEmAnalise,
  resumoVencido,
  seloDoTitulo,
  textoDoTituloParaCliente,
  valorDigitado,
  valoresDoPedidoLimite,
} from './financeiroCliente';

const HOJE = '2026-12-07';
const titulo = (vencimento: string, valor = 100, extra = {}) => ({ codigo_externo: 'T1', documento: '58102', parcela: '1', vencimento, valor, ...extra });

function pedido(extra: Partial<PedidoLimiteCredito>): PedidoLimiteCredito {
  return {
    id: 'p1',
    status: 'PENDENTE',
    status_rotulo: 'Em análise',
    limite_atual: 12000,
    credito_disponivel: 0,
    vencido: null,
    limite_solicitado: 15000,
    justificativa: 'Abriu outra loja',
    limite_aprovado: null,
    observacao_decisao: null,
    solicitado_por: { id: 'u', nome: 'Carlos' },
    decidido_por: null,
    decidido_em: null,
    created_at: '2026-08-14T10:00:00-04:00',
    ...extra,
  };
}

describe('financeiro do cliente', () => {
  it('conta os dias de atraso no aparelho, pelo vencimento', () => {
    expect(diasDeAtraso(titulo('2026-11-20'), HOJE)).toBe(17);
    expect(diasDeAtraso(titulo('2026-12-07'), HOJE)).toBe(0);
    expect(diasDeAtraso(titulo('2026-12-12'), HOJE)).toBe(0);
  });

  it('selo: atraso, vence hoje e vence em N dias', () => {
    expect(seloDoTitulo(titulo('2026-11-20'), HOJE)).toMatchObject({ texto: '17 dias de atraso', vencido: true });
    expect(seloDoTitulo(titulo('2026-12-06'), HOJE)).toMatchObject({ texto: '1 dia de atraso', vencido: true });
    expect(seloDoTitulo(titulo('2026-12-07'), HOJE)).toMatchObject({ texto: 'vence hoje', vencido: false });
    expect(seloDoTitulo(titulo('2026-12-12'), HOJE)).toMatchObject({ texto: 'vence em 5 dias', vencido: false });
  });

  it('resumo do vencido: soma, quantidade e maior atraso', () => {
    expect(resumoVencido([titulo('2026-11-20', 1280), titulo('2026-12-04', 20.1), titulo('2026-12-07', 999), titulo('2026-12-30', 50)], HOJE)).toEqual({ valor: 1300.1, quantidade: 2, maiorAtraso: 17 });
    expect(resumoVencido([], HOJE)).toEqual({ valor: 0, quantidade: 0, maiorAtraso: 0 });
  });

  it('texto do título para o cliente: documento, parcela, valor e vencimento, sem boleto', () => {
    const texto = textoDoTituloParaCliente(titulo('2026-11-20', 1280), { fantasia: 'Comercial Aleixo', contato_nome: 'Sr. Raimundo' }, HOJE);
    expect(texto).toContain('Olá, Sr. Raimundo!');
    expect(texto).toContain('Comercial Aleixo');
    expect(texto).toContain('Documento 58102, parcela 1');
    expect(texto).toMatch(/Valor: R\$\s1\.280,00/);
    expect(texto).toContain('Venceu em 20/11/2026 (17 dias em atraso)');
    expect(texto.toLowerCase()).not.toContain('linha digitável');

    const aVencer = textoDoTituloParaCliente(titulo('2026-12-12', 10, { documento: null, parcela: null }), { fantasia: 'X' }, HOJE);
    expect(aVencer).toContain('Olá!');
    expect(aVencer).toContain('Título T1');
    expect(aVencer).toContain('Vence em 12/12/2026');
  });

  it('valor digitado do novo limite: ponto em grupos de 3 é milhar', () => {
    expect(valorDigitado('20.000')).toBe(20000);
    expect(valorDigitado('20.000,50')).toBe(20000.5);
    expect(valorDigitado('R$ 1.250.000,00')).toBe(1250000);
    expect(valorDigitado('17000,00')).toBe(17000);
    expect(valorDigitado('17000')).toBe(17000);
    expect(valorDigitado('')).toBeNaN();
    expect(valorDigitado('abc')).toBeNaN();
  });

  it('histórico do pedido de limite', () => {
    expect(pedidoEmAnalise([pedido({ status: 'RECUSADO' }), pedido({ id: 'p2' })])?.id).toBe('p2');
    expect(pedidoEmAnalise([pedido({ status: 'APROVADO' })])).toBeNull();
    expect(pedidoEmAnalise(undefined)).toBeNull();

    expect(valoresDoPedidoLimite(pedido({}))).toMatch(/R\$\s12\.000,00 → R\$\s15\.000,00/);
    expect(valoresDoPedidoLimite(pedido({ limite_atual: null }))).toMatch(/^Pedido: R\$\s15\.000,00$/);

    expect(detalheDoPedidoLimite(pedido({}))).toBe('Carlos, 14/08/2026 · aguardando quem aprova');
    expect(detalheDoPedidoLimite(pedido({ status: 'APROVADO', decidido_por: { id: 'f', nome: 'Sônia' }, decidido_em: '2026-08-18T10:00:00-04:00', limite_aprovado: 15000 }))).toBe('Carlos, 14/08/2026 · Sônia aprovou em 18/08/2026');
    expect(detalheDoPedidoLimite(pedido({ status: 'APROVADO', decidido_por: { id: 'f', nome: 'Sônia' }, decidido_em: '2026-08-18T10:00:00-04:00', limite_aprovado: 14000 }))).toMatch(/aprovou em 18\/08\/2026 \(aprovou R\$\s14\.000,00\)$/);
    expect(detalheDoPedidoLimite(pedido({ status: 'RECUSADO', decidido_por: { id: 'f', nome: 'Sônia' }, decidido_em: '2026-05-02T10:00:00-04:00', observacao_decisao: 'Atraso recorrente em abril' }))).toBe(
      'Carlos, 14/08/2026 · Sônia recusou em 02/05/2026: "Atraso recorrente em abril"',
    );
  });
});
