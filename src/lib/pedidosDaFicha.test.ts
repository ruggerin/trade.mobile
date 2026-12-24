jest.mock('./db/database', () => ({
  ehErroDeRede: (e: { isAxiosError?: boolean; response?: unknown }) => !!e?.isAxiosError && e.response === undefined,
}));
import { falhaDaLista, textoPedidosVazio } from './pedidosDaFicha';

const rede = { isAxiosError: true };
const http = (status: number) => ({ isAxiosError: true, response: { status, data: {} } });

describe('aba Pedidos da ficha: texto da lista vazia (docs/206)', () => {
  it('classifica a falha de cada lista', () => {
    expect(falhaDaLista({ isError: false, error: null })).toBeNull();
    expect(falhaDaLista({ isError: true, error: rede })).toBe('rede');
    expect(falhaDaLista({ isError: true, error: http(403) })).toBe('sem_acesso');
    expect(falhaDaLista({ isError: true, error: http(500) })).toBe('servidor');
  });

  it('403 dos faturados diz que não tem acesso, sem pedir para tentar de novo', () => {
    const t = textoPedidosVazio('todos', null, 'sem_acesso');
    expect(t).toBe('Você não tem acesso aos pedidos faturados deste cliente.');
    expect(t).not.toContain('tentar de novo');
    expect(textoPedidosVazio('erp', null, 'sem_acesso')).toBe('Você não tem acesso aos pedidos faturados deste cliente.');
  });

  it('"Emitidos no app" não depende da rota dos faturados', () => {
    expect(textoPedidosVazio('app', null, 'sem_acesso')).toBe('Nenhum pedido ainda.');
    expect(textoPedidosVazio('app', null, 'servidor')).toBe('Nenhum pedido ainda.');
    expect(textoPedidosVazio('app', null, 'rede')).toBe('Nenhum pedido ainda.');
    expect(textoPedidosVazio('erp', 'servidor', null)).toBe('Nenhum pedido ainda.');
  });

  it('rede e erro do servidor continuam como antes', () => {
    expect(textoPedidosVazio('todos', 'rede', 'sem_acesso')).toBe('Sem conexão para buscar os pedidos.');
    expect(textoPedidosVazio('todos', null, 'servidor')).toBe('Não deu para buscar os pedidos agora. Puxe para baixo para tentar de novo.');
    expect(textoPedidosVazio('todos', 'sem_acesso', null)).toBe('Você não tem acesso aos pedidos deste cliente.');
    expect(textoPedidosVazio('todos', null, null)).toBe('Nenhum pedido ainda.');
  });
});
