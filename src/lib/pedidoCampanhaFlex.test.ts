// docs/160: resumo do pedido com campanha e saldo flex, e a simulação na tela do item.
import type { CampanhaVendaApp } from './campanhasVenda';
import { precoInformadoDoItem, resumirPedido, simularItem, type ContextoResumo, type LinhaResumo } from './pedidoCampanhaFlex';

const campanha: CampanhaVendaApp = {
  id: 'c1',
  nome: 'Leve mais',
  tipo: 'PROGRESSIVO',
  ordem: 1,
  inicio: '2026-12-01',
  fim: '2026-12-31',
  faixas: [
    { quantidade_minima: 10, desconto_pct: 5 },
    { quantidade_minima: 20, desconto_pct: 10 },
  ],
  compra_quantidade: null,
  brinde_quantidade: null,
  brinde_maximo: null,
  brinde_produto: null,
  produtos: ['A'],
  clientes: null,
};

const linha = (p: Partial<LinhaResumo> = {}): LinhaResumo => ({ produtoId: 'A', descricao: 'Arroz', unidades: 10, precoInformado: 10, precoTabela: 10, piso: 9.8, ...p });

const ctx = (p: Partial<ContextoResumo> = {}): ContextoResumo => ({
  campanhasLigadas: true,
  campanhas: [campanha],
  precoBrinde: () => null,
  politica: { habilitado: true, credito_pct: 50, limite_negativo: 20, sem_saldo: 'AUTORIZA' },
  participaFlex: true,
  saldoBase: 10,
  doServidor: null,
  ...p,
});

it('desconto de campanha não sai do saldo; o piso efetivo desce até o preço da campanha', () => {
  const r = resumirPedido([linha()], ctx());
  const s = r.porProduto.get('A')!;
  expect(s.precoCampanha).toBe(9.5);
  expect(s.precoAplicado).toBe(9.5);
  expect(s.pisoEfetivo).toBe(9.5);
  expect(r.tabela).toBe(100);
  expect(r.descontoCampanha).toBe(5);
  expect(r.seuDesconto).toBe(0);
  expect(r.total).toBe(95);
  expect(r.flex?.liquido).toBe(0);
  expect(r.aplicadas.map((a) => a.campanhaId)).toEqual(['c1']);
});

it('abaixo da campanha sai do saldo; dentro do limite negativo fica coberto, passando vai para autorização', () => {
  const dentro = resumirPedido([linha({ precoInformado: 8 })], ctx());
  // (8 − 9,5) × 10 = −15 → saldo 10 − 15 = −5, limite −20.
  expect(dentro.seuDesconto).toBe(15);
  expect(dentro.flex).toMatchObject({ liquido: -15, saldoApos: -5, coberto: true, requerAutorizacao: false });

  const fora = resumirPedido([linha({ precoInformado: 6 })], ctx());
  expect(fora.flex).toMatchObject({ liquido: -35, coberto: false, requerAutorizacao: true, impedeEnvio: false });

  const impede = resumirPedido([linha({ precoInformado: 6 })], ctx({ politica: { habilitado: true, credito_pct: 50, limite_negativo: 20, sem_saldo: 'IMPEDE' } }));
  expect(impede.flex).toMatchObject({ coberto: false, impedeEnvio: true });
});

it('acima da tabela volta só o % de crédito', () => {
  const r = resumirPedido([linha({ unidades: 5, precoInformado: 12 })], ctx());
  // Sem faixa (5 un.): (12 − 10) × 5 × 50% = 5.
  expect(r.porProduto.get('A')!.campanha).toBeNull();
  expect(r.flex?.liquido).toBe(5);
  expect(r.seuDesconto).toBe(-10);
});

it('bonificação/orçamento ou flex desligado: sem conta de flex', () => {
  expect(resumirPedido([linha({ precoInformado: 8 })], ctx({ participaFlex: false })).flex).toBeNull();
  expect(resumirPedido([linha({ precoInformado: 8 })], ctx({ politica: { habilitado: false, credito_pct: 100, limite_negativo: 0, sem_saldo: 'AUTORIZA' } })).flex).toBeNull();
});

it('simularItem: saldo antes deste item, o que ele tira e a próxima faixa', () => {
  const outra = linha({ produtoId: 'B', descricao: 'Feijão', unidades: 2, precoInformado: 7, precoTabela: 10, piso: 5 });
  const item = linha({ unidades: 12, precoInformado: 9 });
  const sim = simularItem(item, [outra], ctx({ saldoBase: 50 }), 6, 'fd');
  // Outra linha: (7 − 10) × 2 = −6 → antes = 44. Item: faixa 5% (9,50), (9 − 9,5) × 12 = −6.
  expect(sim.flex).toMatchObject({ antes: 44, valor: -6, depois: 38, coberto: true });
  expect(sim.campanha?.campanhaId).toBe('c1');
  // Faltam 8 un. para 20 → 2 fardos de 6.
  expect(sim.proxima).toContain('2 fd');
});

it('precoInformadoDoItem usa o preço que o vendedor digitou quando o servidor aplicou campanha', () => {
  expect(precoInformadoDoItem({ preco: 9.5, campanha: { preco_informado: 10 } as never })).toBe(10);
  expect(precoInformadoDoItem({ preco: 9.5, campanha: null } as never)).toBe(9.5);
});

describe('saldo flex indefinido (carregando, erro ou sem internet e sem cache)', () => {
  const impede = { habilitado: true, credito_pct: 50, limite_negativo: 0, sem_saldo: 'IMPEDE' as const };

  it('preço abaixo da tabela não trava o item nem o pedido: fica a conferir no envio', () => {
    const r = resumirPedido([linha({ precoInformado: 9 })], ctx({ campanhas: [], politica: impede, saldoBase: null }));
    expect(r.flex).not.toBeNull();
    expect(r.flex!.saldoConhecido).toBe(false);
    expect(r.flex!.impedeEnvio).toBe(false);
    expect(r.flex!.requerAutorizacao).toBe(false);
    expect(r.flex!.liquido).toBeLessThan(0);

    const sim = simularItem(linha({ precoInformado: 9 }), [], ctx({ campanhas: [], politica: impede, saldoBase: null }), 1, 'un');
    expect(sim.flex!.saldoConhecido).toBe(false);
    expect(sim.flex!.impedeEnvio).toBe(false);
    expect(sim.flex!.requerAutorizacao).toBe(false);
  });

  it('com o saldo carregado em R$ 0 e IMPEDE o mesmo preço trava (comportamento mantido)', () => {
    const r = resumirPedido([linha({ precoInformado: 9 })], ctx({ campanhas: [], politica: impede, saldoBase: 0 }));
    expect(r.flex!.saldoConhecido).toBe(true);
    expect(r.flex!.impedeEnvio).toBe(true);
  });
});
