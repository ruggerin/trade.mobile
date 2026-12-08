import type { RegrasComerciais } from '../types/api';
import { arredondarAoPasso, avisosDaLinha, conferirPedido, passoDaEmbalagem, type ContextoConferencia, type LinhaParaConferir } from './conferenciaPedido';

const regras = (r: Partial<RegrasComerciais> = {}): RegrasComerciais => ({
  cliente_bloqueado: 'DESLIGADO',
  limite_credito: 'DESLIGADO',
  valor_minimo: 'DESLIGADO',
  estoque: 'DESLIGADO',
  multiplo: 'DESLIGADO',
  exige_plano: false,
  mostrar_estoque: false,
  ...r,
});

const linha = (l: Partial<LinhaParaConferir> = {}): LinhaParaConferir => ({
  produtoId: 'p1',
  descricao: 'Arroz 5 kg',
  unidades: 12,
  preco: 10,
  piso: 9,
  fator: 6,
  multiplo: null,
  aceitaFracao: null,
  estoque: null,
  estoqueEm: null,
  bloqueado: false,
  ...l,
});

const ctx = (c: Partial<ContextoConferencia> = {}): ContextoConferencia => ({
  total: 1000,
  valorMinimo: null,
  minimoDe: null,
  creditoDisponivel: null,
  usaCredito: true,
  clienteBloqueado: false,
  motivoBloqueio: null,
  filialNome: 'Filial 1',
  filialVendeSemEstoque: false,
  faltaPlano: false,
  tipoVenda: null,
  ...c,
});

describe('conferência do pedido (docs/120 §6)', () => {
  it('passo da embalagem fecha no múltiplo só com a regra em IMPEDE', () => {
    expect(passoDaEmbalagem({ multiplo: 6, aceitaFracao: false, fator: 12 }, regras({ multiplo: 'IMPEDE' }))).toBe(1);
    expect(passoDaEmbalagem({ multiplo: 6, aceitaFracao: false, fator: 4 }, regras({ multiplo: 'IMPEDE' }))).toBe(3);
    expect(passoDaEmbalagem({ multiplo: 10, aceitaFracao: false, fator: 1 }, regras({ multiplo: 'IMPEDE' }))).toBe(10);
    expect(passoDaEmbalagem({ multiplo: 10, aceitaFracao: false, fator: 1 }, regras({ multiplo: 'AVISA' }))).toBe(1);
    expect(passoDaEmbalagem({ multiplo: 10, aceitaFracao: true, fator: 1 }, regras({ multiplo: 'IMPEDE' }))).toBe(1);
    expect(arredondarAoPasso(4, 3)).toBe(6);
    expect(arredondarAoPasso(0, 3)).toBe(3);
    expect(arredondarAoPasso(2.5, 1)).toBe(2.5);
  });

  it('item: bloqueado sempre impede; múltiplo e estoque seguem a regra', () => {
    expect(avisosDaLinha(linha({ bloqueado: true }), ctx())[0]).toMatchObject({ nivel: 'impede' });
    expect(avisosDaLinha(linha({ multiplo: 10 }), ctx({ regras: regras() }))).toEqual([]);
    expect(avisosDaLinha(linha({ multiplo: 10 }), ctx({ regras: regras({ multiplo: 'IMPEDE' }) }))[0].nivel).toBe('impede');
    // Sem regras (API anterior): só avisa.
    expect(avisosDaLinha(linha({ multiplo: 10 }), ctx())[0].nivel).toBe('avisa');
  });

  it('estoque: impede só em filial que não vende sem estoque e com dado recente', () => {
    const agora = new Date('2026-11-26T12:00:00Z');
    const r = regras({ estoque: 'IMPEDE', mostrar_estoque: true });
    const curta = linha({ estoque: 5, estoqueEm: '2026-11-26T11:00:00Z' });
    expect(avisosDaLinha(curta, ctx({ regras: r, agora }))[0]).toMatchObject({ nivel: 'impede', texto: 'Acima do estoque: 5 un disponíveis.' });
    expect(avisosDaLinha(curta, ctx({ regras: r, agora, filialVendeSemEstoque: true }))[0].nivel).toBe('avisa');
    expect(avisosDaLinha({ ...curta, estoqueEm: '2026-11-24T11:00:00Z' }, ctx({ regras: r, agora }))[0].nivel).toBe('avisa');
    // Sem mostrar o estoque, o aviso não diz a quantidade.
    expect(avisosDaLinha(curta, ctx({ regras: { ...r, mostrar_estoque: false }, agora }))[0].texto).toBe('Acima do estoque na Filial 1.');
  });

  it('pedido: bloqueio, crédito, mínimo, plano e tipo de venda, do mais grave ao menos', () => {
    const r = regras({ cliente_bloqueado: 'AVISA', limite_credito: 'IMPEDE', valor_minimo: 'IMPEDE' });
    const pontos = conferirPedido([linha({ preco: 8 })], ctx({
      regras: r,
      total: 1000,
      valorMinimo: 1500,
      minimoDe: '28 dias',
      creditoDisponivel: 800,
      clienteBloqueado: true,
      motivoBloqueio: 'títulos vencidos',
      tipoVenda: { descricao: 'Bonificação', exige_autorizacao: true },
    }));
    expect(pontos.map((p) => p.nivel)).toEqual(['impede', 'impede', 'avisa', 'info', 'info']);
    expect(pontos[1].texto.replace(/\s/g, ' ')).toBe('Faltam R$ 500,00 para o mínimo de 28 dias (R$ 1.500,00).');
    expect(pontos[3]).toMatchObject({ texto: 'Arroz 5 kg: Abaixo do preço mínimo: vai para autorização.', alvo: { produtoId: 'p1' } });
    // Cobrança que não usa crédito não confere o limite.
    expect(conferirPedido([], ctx({ regras: r, creditoDisponivel: 1, usaCredito: false }))).toEqual([]);
  });
});

describe('saldo flex não carregado no aparelho (revisão docs/160)', () => {
  const flexDesconhecido = { coberto: false, semSaldo: 'IMPEDE' as const, liquido: -10, disponivel: 0, saldoConhecido: false };

  it('não inclui o "impede" do saldo insuficiente: o servidor confere no envio', () => {
    const pontos = conferirPedido([linha()], ctx({ flex: flexDesconhecido }));
    expect(pontos.some((p) => p.nivel === 'impede')).toBe(false);
    expect(pontos.some((p) => p.tipo === 'saldo_flex_insuficiente')).toBe(false);
    expect(pontos.some((p) => p.texto.includes('servidor confere no envio'))).toBe(true);
  });

  it('com o saldo conhecido e insuficiente, IMPEDE segue barrando', () => {
    const pontos = conferirPedido([linha()], ctx({ flex: { ...flexDesconhecido, saldoConhecido: true } }));
    expect(pontos.some((p) => p.nivel === 'impede' && p.tipo === 'saldo_flex_insuficiente')).toBe(true);
  });

  it('item abaixo do mínimo sem saldo conhecido não diz que o flex cobre', () => {
    const a = avisosDaLinha(linha({ preco: 8, piso: 9 }), { filialNome: null, filialVendeSemEstoque: false, flex: flexDesconhecido });
    expect(a.some((p) => p.tipo === 'coberto_flex')).toBe(false);
    expect(a.some((p) => p.tipo === 'preco_abaixo_minimo')).toBe(true);
  });
});
