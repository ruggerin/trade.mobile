import { assinaturaPendente, enderecoEscolhido, itensDaAssinatura, faltaNaAssinatura, MAX_PONTOS, MAX_TRACOS, montarAssinatura, novoTraco, pontoNormalizado, rotuloEndereco, segmentos, somarPonto, type Ponto } from './assinatura';
import type { EnderecoEntrega } from '../types/api';

// Assinatura do comprador e endereço de entrega (docs/170, Praxis #456).

function risco(n: number, y = 0.5): Ponto[] {
  return Array.from({ length: n }, (_, i) => [Math.min(1, 0.05 + i * 0.01), y] as Ponto);
}

describe('traço da assinatura', () => {
  it('normaliza o toque para 0..1, limita ao quadro e arredonda', () => {
    expect(pontoNormalizado(150, 50, 300, 100)).toEqual([0.5, 0.5]);
    expect(pontoNormalizado(-10, 500, 300, 100)).toEqual([0, 1]);
    expect(pontoNormalizado(100, 33.333333, 300, 100)).toEqual([0.3333, 0.3333]);
    // Quadro ainda sem medida: não quebra.
    expect(pontoNormalizado(10, 10, 0, 0)).toEqual([0, 0]);
  });

  it('soma pontos ao último risco só quando o dedo andou', () => {
    let t = novoTraco([], [0.1, 0.1]);
    t = somarPonto(t, [0.1001, 0.1001]);
    expect(t[0]).toHaveLength(1);
    t = somarPonto(t, [0.2, 0.1]);
    expect(t[0]).toEqual([
      [0.1, 0.1],
      [0.2, 0.1],
    ]);
    // Sem risco aberto, nada a somar.
    expect(somarPonto([], [0.5, 0.5])).toEqual([]);
  });

  it('respeita os limites do servidor (riscos e pontos)', () => {
    let t: Ponto[][] = [];
    for (let i = 0; i < MAX_TRACOS + 5; i++) t = novoTraco(t, [0.5, 0.5]);
    expect(t).toHaveLength(MAX_TRACOS);

    const cheio: Ponto[][] = [Array.from({ length: MAX_PONTOS }, () => [0.5, 0.5] as Ponto)];
    expect(somarPonto(cheio, [0.9, 0.9])).toBe(cheio);
    expect(novoTraco(cheio, [0.9, 0.9])).toBe(cheio);
  });

  it('vira segmentos para desenhar com Views', () => {
    const sg = segmentos([[[0, 0], [1, 0]], [[0.5, 0.5]]], 200, 100);
    expect(sg[0]).toEqual({ x: 100, y: 0, comprimento: 200, angulo: 0 });
    expect(sg[1]).toEqual({ x: 100, y: 50, comprimento: 0, angulo: 0 });
  });

  it('só vale com traço de verdade e o nome de quem assinou', () => {
    expect(faltaNaAssinatura('Maria', [])).toMatch(/assinar no quadro/);
    expect(faltaNaAssinatura('Maria', [[[0.1, 0.1]]])).toMatch(/assinar no quadro/);
    expect(faltaNaAssinatura(' ', [risco(10)])).toMatch(/nome/);
    expect(faltaNaAssinatura('Maria', [risco(10)])).toBeNull();
  });

  it('monta o payload do pedido com nome aparado, proporção limitada e a hora', () => {
    const a = montarAssinatura('  Maria Souza ', [risco(3), []], 12, new Date('2026-12-12T15:00:00Z'));
    expect(a).toEqual({ nome: 'Maria Souza', proporcao: 8, tracos: [risco(3)], assinado_em: '2026-12-12T15:00:00.000Z' });
    expect(montarAssinatura('M', [risco(3)], NaN, new Date()).proporcao).toBe(3);
  });

  it('pendente só com OBRIGATORIA, sem assinatura e fora do orçamento', () => {
    expect(assinaturaPendente('OBRIGATORIA', false, false)).toBe(true);
    expect(assinaturaPendente('OBRIGATORIA', true, false)).toBe(false);
    expect(assinaturaPendente('OBRIGATORIA', false, true)).toBe(false);
    expect(assinaturaPendente('OPCIONAL', false, false)).toBe(false);
    expect(assinaturaPendente('DESLIGADA', false, false)).toBe(false);
    expect(assinaturaPendente(undefined, false, false)).toBe(false);
  });
});

describe('endereço de entrega', () => {
  const end = (id: string, descricao: string | null): EnderecoEntrega =>
    ({ id, codigo_externo: `C${id}`, descricao, texto: 'Rua A, 1', padrao: false }) as unknown as EnderecoEntrega;

  it('rótulo: o nome do endereço, senão o código do ERP', () => {
    expect(rotuloEndereco(end('1', 'Depósito'))).toBe('Depósito');
    expect(rotuloEndereco(end('2', null))).toBe('Endereço C2');
  });

  it('escolhido: null = o do cadastro', () => {
    const lista = [end('1', 'Depósito')];
    expect(enderecoEscolhido(lista, '1')?.descricao).toBe('Depósito');
    expect(enderecoEscolhido(lista, null)).toBeNull();
    expect(enderecoEscolhido(lista, 'x')).toBeNull();
  });
});

describe('itens que a assinatura cobre', () => {
  const itens = [
    { produto_uuid: 'arroz', quantidade: 10, preco: 24.9 },
    { produto_uuid: 'feijao', quantidade: 12, preco: 8.5 },
  ];
  it('mesma lista em outra ordem é a mesma; quantidade, preço ou item diferente não', () => {
    const base = itensDaAssinatura(itens);
    expect(itensDaAssinatura([...itens].reverse())).toBe(base);
    expect(itensDaAssinatura([{ ...itens[0], quantidade: 30 }, itens[1]])).not.toBe(base);
    expect(itensDaAssinatura([{ ...itens[0], preco: 23.9 }, itens[1]])).not.toBe(base);
    expect(itensDaAssinatura([itens[0]])).not.toBe(base);
    // Item zerado não conta (é o mesmo que não estar).
    expect(itensDaAssinatura([...itens, { produto_uuid: 'sal', quantidade: 0, preco: 2 }])).toBe(base);
  });
});
