import { MENSAGEM_ROTA_AUSENTE, ehRotaAusente, textoDaFalha, traduzirRotaAusente } from './rotaAusente';

describe('rota ausente na API antiga', () => {
  it('404 de rota do Laravel vira aviso em português', () => {
    const corpo = { message: 'The route api/pedidos-venda/abc/duplicar could not be found.' };
    traduzirRotaAusente(404, corpo);
    expect(corpo.message).toBe(MENSAGEM_ROTA_AUSENTE);
  });

  it('405 de método não suportado também', () => {
    expect(ehRotaAusente(405, 'The POST method is not supported for route api/pedidos-venda/leituras. Supported methods: GET, HEAD.')).toBe(true);
  });

  it('404 de registro não encontrado continua como veio', () => {
    const corpo = { message: 'Recurso não encontrado.' };
    traduzirRotaAusente(404, corpo);
    expect(corpo.message).toBe('Recurso não encontrado.');
    expect(ehRotaAusente(500, 'The route x could not be found.')).toBe(false);
  });

  it('corpo sem mensagem não quebra', () => {
    expect(() => traduzirRotaAusente(404, undefined)).not.toThrow();
    expect(() => traduzirRotaAusente(404, 'texto')).not.toThrow();
  });

  it('textoDaFalha: aviso de rota ausente ou o texto da tela', () => {
    const traduzido = { response: { status: 404, data: { message: MENSAGEM_ROTA_AUSENTE } } };
    const cru = { response: { status: 404, data: { message: 'The route api/equipe-vendas/inicio could not be found.' } } };
    const outro = { response: { status: 500, data: { message: 'Erro' } } };
    expect(textoDaFalha(traduzido, 'padrão')).toBe(MENSAGEM_ROTA_AUSENTE);
    expect(textoDaFalha(cru, 'padrão')).toBe(MENSAGEM_ROTA_AUSENTE);
    expect(textoDaFalha(outro, 'padrão')).toBe('padrão');
    expect(textoDaFalha(new Error('rede'), 'padrão')).toBe('padrão');
  });
});
