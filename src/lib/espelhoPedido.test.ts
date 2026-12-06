import { AxiosError, AxiosHeaders } from 'axios';
import type { PedidoVenda } from '../types/api';
import { dataCurta, linkAindaValido, mensagemDoEspelho, mensagemErroEspelho } from './espelhoPedido';

const pedido = (extra: Partial<PedidoVenda> = {}) =>
  ({
    id: 'p1',
    status: 'APROVADO',
    erp: { situacao: 'IMPORTADO', numero_pedido: '554120', mensagem: null, posicao: null, pedido: null },
    ponto_venda: { id: 'l', fantasia: 'Mercado Bom Preço', razao_social: null, cnpj: null },
    total: 1234.5,
    itens: [],
    observacao: null,
    created_at: '2026-12-06T10:00:00-03:00',
    ...extra,
  }) as PedidoVenda;

const link = { url: 'https://api.exemplo.com.br/api/espelhos/pedido/p1?expires=1&signature=x', expira_em: '2026-12-13T15:00:00-03:00' };

function erroAxios(status?: number, data?: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() };
  const response = status ? { status, statusText: '', headers: {}, config, data } : undefined;
  return new AxiosError('falhou', status ? 'ERR_BAD_REQUEST' : 'ERR_NETWORK', config, null, response);
}

describe('espelho do pedido (docs/135)', () => {
  it('data curta dd/mm, inválida = null', () => {
    expect(dataCurta('2026-12-13T15:00:00-03:00')).toBe('13/12');
    expect(dataCurta('2026-01-05T12:00:00-03:00')).toBe('05/01');
    expect(dataCurta('lixo')).toBeNull();
    expect(dataCurta(null)).toBeNull();
  });

  it('mensagem curta: empresa, nº, cliente, total em R$, link e validade', () => {
    const texto = mensagemDoEspelho(pedido(), 'Boa Mesa', link);
    expect(texto.split('\n')).toEqual([
      'Espelho do pedido Boa Mesa nº 554120',
      'Cliente: Mercado Bom Preço',
      expect.stringMatching(/^Total: R\$\s1\.234,50$/),
      '',
      link.url,
      'Link válido até 13/12.',
    ]);
  });

  it('sem número do ERP, sem empresa e sem total: só o que existe', () => {
    const texto = mensagemDoEspelho(pedido({ erp: undefined, total: null, ponto_venda: null }), null, link);
    expect(texto).toBe(['Espelho do pedido', '', link.url, 'Link válido até 13/12.'].join('\n'));
  });

  it('erro sem rede tem texto próprio; com resposta, usa a mensagem do servidor', () => {
    expect(mensagemErroEspelho(erroAxios())).toMatch(/^Sem conexão — o espelho em PDF precisa de internet/);
    expect(mensagemErroEspelho(erroAxios(403, { message: 'O módulo Pedido de Venda não está habilitado.' }))).toBe(
      'O módulo Pedido de Venda não está habilitado.',
    );
    expect(mensagemErroEspelho(erroAxios(500, {}))).toBe('Não foi possível gerar o espelho do pedido.');
    expect(mensagemErroEspelho(new Error('x'))).toBe('Não foi possível gerar o espelho do pedido.');
  });

  it('reaproveita o link só enquanto falta mais de 1 h para vencer', () => {
    const agora = new Date('2026-12-13T13:00:00-03:00');
    expect(linkAindaValido(link, agora)).toBe(true);
    expect(linkAindaValido(link, new Date('2026-12-13T14:30:00-03:00'))).toBe(false);
    expect(linkAindaValido(null, agora)).toBe(false);
    expect(linkAindaValido({ expira_em: 'lixo' }, agora)).toBe(false);
  });
});
