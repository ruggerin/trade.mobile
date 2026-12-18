import { emailParece, mensagemErroEmail, podeEnviarPorEmail, SEM_INTERNET_EMAIL } from './emailPedido';
import { dataLonga, mensagemDoEspelho } from './espelhoPedido';
import type { PedidoVenda } from '../types/api';

describe('envio por e-mail (docs/176)', () => {
  const ligado = { pedido: true, orcamento: true };

  it('pedido emitido sai com PEDIDO_EMAIL_CLIENTE; rascunho e cancelado não', () => {
    expect(podeEnviarPorEmail({ status: 'APROVADO' }, ligado)).toBe(true);
    expect(podeEnviarPorEmail({ status: 'PENDENTE_AUTORIZACAO' }, ligado)).toBe(true);
    expect(podeEnviarPorEmail({ status: 'CONCLUIDO' }, ligado)).toBe(true);
    expect(podeEnviarPorEmail({ status: 'RASCUNHO' }, ligado)).toBe(false);
    expect(podeEnviarPorEmail({ status: 'CANCELADO' }, ligado)).toBe(false);
    expect(podeEnviarPorEmail({ status: 'APROVADO' }, { pedido: false, orcamento: true })).toBe(false);
    expect(podeEnviarPorEmail({ status: 'APROVADO' }, null)).toBe(false);
  });

  it('orçamento tem parâmetro próprio', () => {
    expect(podeEnviarPorEmail({ status: 'RASCUNHO', orcamento: true }, { pedido: false, orcamento: true })).toBe(true);
    expect(podeEnviarPorEmail({ status: 'RASCUNHO', orcamento: true }, { pedido: true, orcamento: false })).toBe(false);
    expect(podeEnviarPorEmail({ status: 'CANCELADO', orcamento: true }, ligado)).toBe(false);
  });

  it('emailParece aceita um e-mail só', () => {
    expect(emailParece(' a@b.com ')).toBe(true);
    expect(emailParece('a@b')).toBe(false);
    expect(emailParece('a@b.com, c@d.com')).toBe(false);
    expect(emailParece('a b@c.com')).toBe(false);
  });

  it('mensagens de erro: sem rede, validação e padrão', () => {
    expect(mensagemErroEmail({ isAxiosError: true })).toBe(SEM_INTERNET_EMAIL);
    expect(mensagemErroEmail({ isAxiosError: true, response: { status: 429, data: { message: 'Limite do dia.' } } })).toBe('Limite do dia.');
    expect(mensagemErroEmail({ isAxiosError: true, response: { status: 422, data: { errors: { para: ['E-mail inválido.'] } } } })).toBe('E-mail inválido.');
    expect(mensagemErroEmail(new Error('x'))).toBe('Não foi possível enviar o e-mail.');
  });

  it('mensagem do link do orçamento diz que não é pedido e a validade', () => {
    expect(dataLonga('2026-12-23')).toBe('23/12/2026');
    expect(dataLonga(null)).toBeNull();
    const orcamento = {
      id: 'o1', status: 'RASCUNHO', orcamento: true, orcamento_validade: '2026-12-23', numero: 55,
      ponto_venda: { id: 'l', fantasia: 'Mercado', razao_social: null, cnpj: null }, total: 10,
    } as unknown as PedidoVenda;
    const msg = mensagemDoEspelho(orcamento, 'Boa Mesa', { url: 'https://x/y', expira_em: '2026-12-20T10:00:00-03:00' });
    expect(msg.split('\n')[0]).toBe('Orçamento Boa Mesa nº 55');
    expect(msg).toContain('Orçamento válido até 23/12/2026. Não é pedido.');
  });
});
