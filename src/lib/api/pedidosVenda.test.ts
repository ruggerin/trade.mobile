// Espelho do pedido em PDF (docs/135): o app só pede o link assinado; o PDF sai do servidor.

const mockPost = jest.fn();
jest.mock('./client', () => ({ apiClient: { post: (...args: unknown[]) => mockPost(...args) } }));
jest.mock('../db/consultasCache', () => ({ consultaComCache: jest.fn() }));

import { gerarLinkEspelho } from './pedidosVenda';

describe('gerarLinkEspelho', () => {
  beforeEach(() => mockPost.mockReset());

  it('faz POST em /pedidos-venda/{uuid}/espelho/link com a finalidade e devolve url e validade', async () => {
    const resposta = {
      url: 'https://api.exemplo.com.br/api/espelhos/pedido/abc?expires=1&signature=x',
      expira_em: '2026-12-13T15:00:00-03:00',
      validade_dias: 7,
      nome_arquivo: 'pedido-321.pdf',
    };
    mockPost.mockResolvedValue({ data: resposta });

    await expect(gerarLinkEspelho('abc', 'compartilhar')).resolves.toEqual(resposta);
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith('/pedidos-venda/abc/espelho/link', { finalidade: 'compartilhar' });
  });

  it("'ver' manda a finalidade para o servidor não registrar envio no histórico", async () => {
    mockPost.mockResolvedValue({ data: { url: 'https://x/y', expira_em: '2026-12-06T12:30:00-03:00', validade_dias: null, validade_minutos: 30 } });
    await gerarLinkEspelho('abc', 'ver');
    expect(mockPost).toHaveBeenCalledWith('/pedidos-venda/abc/espelho/link', { finalidade: 'ver' });
  });

  it('erro do servidor (403/404) sobe para a tela tratar', async () => {
    const erro = Object.assign(new Error('403'), { response: { status: 403, data: { message: 'Sem permissão.' } } });
    mockPost.mockRejectedValue(erro);
    await expect(gerarLinkEspelho('abc', 'compartilhar')).rejects.toBe(erro);
  });
});
