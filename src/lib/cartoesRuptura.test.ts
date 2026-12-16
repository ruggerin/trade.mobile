import { cartoesVisiveis, rotuloRupturas, textoDoCartao, type CartaoRuptura, type RespostaCartoesRuptura } from './cartoesRuptura';

const agora = new Date('2026-12-12T15:00:00Z');

function cartao(extra: Partial<CartaoRuptura> = {}): CartaoRuptura {
  return {
    id: 'r1',
    cliente: { id: 'pv-1', fantasia: 'Mercado Aleixo', codigo_externo: '10' },
    produto: { id: 'p-oleo', descricao: 'Óleo 900 ml' },
    registrado_em: '2026-12-12T12:00:00Z',
    expira_em: '2026-12-13T12:00:00Z',
    ...extra,
  };
}

const resposta = (cartoes: CartaoRuptura[], habilitado = true): RespostaCartoesRuptura => ({ habilitado, modo: 'CARTAO', cartoes });

describe('cartoesVisiveis (docs/177 §D)', () => {
  it('desligado ou sem resposta: nada', () => {
    expect(cartoesVisiveis(null, [], agora)).toEqual([]);
    expect(cartoesVisiveis(resposta([cartao()], false), [], agora)).toEqual([]);
  });

  it('mostra o que vale e tira o que passou da validade (sem internet também)', () => {
    const vencido = cartao({ id: 'r2', expira_em: '2026-12-12T14:59:00Z' });
    expect(cartoesVisiveis(resposta([cartao(), vencido]), [], agora).map((c) => c.id)).toEqual(['r1']);
  });

  it('tira o produto que já está num pedido da fila do aparelho para a mesma loja, feito depois da ruptura', () => {
    const fila = (loja: string, produto: string, criadoEm: string) => [{ pontoVenda: { id: loja }, itens: [{ produto_uuid: produto }], criadoEm }];
    expect(cartoesVisiveis(resposta([cartao()]), fila('pv-1', 'p-oleo', '2026-12-12T13:00:00Z'), agora)).toEqual([]);
    // Outra loja, outro produto ou pedido de antes da ruptura: o cartão fica.
    expect(cartoesVisiveis(resposta([cartao()]), fila('pv-2', 'p-oleo', '2026-12-12T13:00:00Z'), agora)).toHaveLength(1);
    expect(cartoesVisiveis(resposta([cartao()]), fila('pv-1', 'p-arroz', '2026-12-12T13:00:00Z'), agora)).toHaveLength(1);
    expect(cartoesVisiveis(resposta([cartao()]), fila('pv-1', 'p-oleo', '2026-12-12T11:00:00Z'), agora)).toHaveLength(1);
  });

  it('textos', () => {
    expect(rotuloRupturas(1)).toBe('1 ruptura');
    expect(rotuloRupturas(3)).toBe('3 rupturas');
    expect(textoDoCartao(cartao())).toBe('Óleo 900 ml em falta na gôndola');
  });
});
