// docs/195 — atalho "Financeiro" no Resumo da ficha do cliente: vencido e a vencer.
import { atalhoFinanceiro } from './financeiroCliente';
import { formatarMoeda } from './pedidoVenda';

const HOJE = '2026-12-23';
const titulo = (vencimento: string, valor: number) => ({ vencimento, valor });

describe('atalho Financeiro da ficha (docs/195)', () => {
  it('soma vencido e a vencer pelos títulos, contados hoje no aparelho', () => {
    const a = atalhoFinanceiro([titulo('2026-12-10', 1280), titulo('2026-12-23', 400), titulo('2027-01-05', 3000)], null, HOJE);
    expect(a.vencido).toBe(1280);
    expect(a.qtdVencidos).toBe(1);
    // Vence hoje conta como a vencer (não está atrasado).
    expect(a.aVencer).toBe(3400);
    expect(a.qtdAVencer).toBe(2);
    expect(a.temVencido).toBe(true);
    expect(a.texto).toBe(`${formatarMoeda(1280)} vencido (1 título) · ${formatarMoeda(3400)} a vencer (2 títulos)`);
  });

  it('sem nada em aberto', () => {
    const a = atalhoFinanceiro([], null, HOJE);
    expect(a.temVencido).toBe(false);
    expect(a.texto).toBe('Nada vencido · nada a vencer');
  });

  it('sem a lista de títulos usa o vencido do crédito e não inventa o a vencer', () => {
    const a = atalhoFinanceiro(undefined, { titulos_vencidos: 500, titulos_vencidos_qtd: 2 }, HOJE);
    expect(a.vencido).toBe(500);
    expect(a.aVencer).toBeNull();
    expect(a.texto).toBe(`${formatarMoeda(500)} vencido (2 títulos)`);
    expect(atalhoFinanceiro(undefined, { titulos_vencidos: 0, titulos_vencidos_qtd: 0 }, HOJE).texto).toBe('Nada vencido');
  });

  it('sem a lista e sem o resumo do ERP não diz "Nada vencido" (carregando, falhou ou offline sem cache)', () => {
    for (const credito of [null, undefined, { titulos_vencidos: null }]) {
      const a = atalhoFinanceiro(undefined, credito, HOJE);
      expect(a.vencido).toBeNull();
      expect(a.temVencido).toBe(false);
      expect(a.texto).toBe('Vencido: —');
    }
  });
});
