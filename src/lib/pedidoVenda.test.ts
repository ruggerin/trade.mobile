import type { PedidoVenda, Usuario } from '../types/api';
import { haQuantoTempo, itensParaRepetir, textoDoPedidoParaCliente, modoVendas, numeroDigitado, paraCampo, podeTirarPedido, precoMinimo, seloErp } from './pedidoVenda';

describe('pedidoVenda', () => {
  it('preço mínimo = tabela × (1 − desconto máximo), desconto nulo = 0', () => {
    expect(precoMinimo(10, 10)).toBe(9);
    expect(precoMinimo(12.9, 7.5)).toBe(11.93);
    expect(precoMinimo(5, null)).toBe(5);
  });

  it('entende o que o teclado do celular manda', () => {
    expect(numeroDigitado('10,50')).toBe(10.5);
    expect(numeroDigitado('1.234,56')).toBe(1234.56);
    expect(numeroDigitado('10.5')).toBe(10.5);
    expect(numeroDigitado(' 3 ')).toBe(3);
    expect(numeroDigitado('')).toBeNaN();
    expect(numeroDigitado('abc')).toBeNaN();
  });

  it('volta pro campo em pt-BR', () => {
    expect(paraCampo(2)).toBe('2');
    expect(paraCampo(2.5)).toBe('2,5');
    expect(paraCampo(10, 2)).toBe('10,00');
  });

  it('modo Vendedor = perfil com pedidos_venda.criar numa empresa com o módulo', () => {
    const empresa = { id: 'e', razao_social: 'X', nome_fantasia: 'X', cnpj: '1', ativo: true, pedidos_venda_habilitado: true };
    const base = {
      id: '1', nome: 'A', email: 'a@a', user_type: 'PROMOTOR', ativo: true, avatar_url: null, foto_url: null, empresa,
    } as Usuario;
    const vendedor = { id: 'p', nome: 'Vendedor', permissoes: ['pedidos_venda.criar'] };
    expect(podeTirarPedido({ ...base, perfil: vendedor, empresa: { ...empresa, pedidos_venda_habilitado: false } })).toBe(false);
    expect(podeTirarPedido(null)).toBe(false);
    expect(podeTirarPedido(base)).toBe(false);
    expect(podeTirarPedido({ ...base, perfil: { id: 'p', nome: 'Vendedor', permissoes: ['pedidos_venda.criar'] } })).toBe(true);
    expect(podeTirarPedido({ ...base, perfil: { id: 'p', nome: 'Visual', permissoes: ['pedidos_venda.visualizar'] } })).toBe(false);
  });

  it('repetir a última compra: com a fila do ERP, item sem código do ERP fica de fora', () => {
    const item = (id: string, codigo_externo: string | null) => ({
      produto: { id, descricao: id, codigo_barras: null, codigo_externo, preco_tabela: 10, desconto_maximo_pct: null },
      quantidade: 2,
    });
    const ultima = { origem: 'ERP' as const, data: '2026-11-20', numero_pedido: '1', itens: [item('a', '100'), item('b', null)], itens_fora: 0 };
    expect(itensParaRepetir(ultima, false).map((i) => i.produto.id)).toEqual(['a', 'b']);
    expect(itensParaRepetir(ultima, true).map((i) => i.produto.id)).toEqual(['a']);
  });

  it('cópia do pedido para o cliente: itens, total, número do ERP quando já tem', () => {
    const pedido = {
      created_at: '2026-11-25T13:00:00Z',
      ponto_venda: { fantasia: 'Bazar Amaral' },
      vendedor: { nome: 'Ana' },
      observacao: null,
      total: 25,
      erp: { numero_pedido: '554120' },
      itens: [{ quantidade: 2, preco: 12.5, subtotal: 25, produto: { descricao: 'Arroz 5kg' } }],
    } as unknown as PedidoVenda;
    const texto = textoDoPedidoParaCliente(pedido, 'Boa Mesa');
    expect(texto.split('\n')[0]).toBe('Pedido Boa Mesa nº 554120');
    expect(texto).toContain('Cliente: Bazar Amaral');
    expect(texto).toMatch(/2 × Arroz 5kg — R\$\s12,50 = R\$\s25,00/);
    expect(texto).toMatch(/Total: R\$\s25,00/);
    expect(texto).not.toContain('Obs.');
  });

  it('idade do catálogo salvo', () => {
    const agora = new Date('2026-11-25T12:00:00Z');
    expect(haQuantoTempo('2026-11-25T11:55:00Z', agora)).toBe('há 5 min');
    expect(haQuantoTempo('2026-11-25T09:00:00Z', agora)).toBe('há 3 h');
    expect(haQuantoTempo('2026-11-24T10:00:00Z', agora)).toBe('há 1 dia');
    expect(haQuantoTempo('2026-11-22T12:00:00Z', agora)).toBe('há 3 dias');
  });

  it('modo vendas = vendedor numa empresa com o trade desligado (docs/120)', () => {
    const empresa = { id: 'e', razao_social: 'X', nome_fantasia: 'X', cnpj: '1', ativo: true, pedidos_venda_habilitado: true };
    const vendedor = {
      id: '1', nome: 'A', email: 'a@a', user_type: 'PROMOTOR', ativo: true, avatar_url: null, foto_url: null,
      perfil: { id: 'p', nome: 'Vendedor', permissoes: ['pedidos_venda.criar'] },
    } as Usuario;
    expect(modoVendas({ ...vendedor, empresa: { ...empresa, trade_habilitado: false } })).toBe(true);
    // Sem o campo (API antiga, cache) = trade ligado, como sempre foi.
    expect(modoVendas({ ...vendedor, empresa })).toBe(false);
    expect(modoVendas({ ...vendedor, empresa: { ...empresa, trade_habilitado: true } })).toBe(false);
    // Só promotor (sem pedidos_venda.criar) numa empresa sem trade não vira vendedor.
    expect(modoVendas({ ...vendedor, perfil: null, empresa: { ...empresa, trade_habilitado: false } })).toBe(false);
    expect(modoVendas(null)).toBe(false);
  });

  it('modo vendas pelo perfil: vendedor numa empresa com trade, ao lado do promotor', () => {
    const empresa = { id: 'e', razao_social: 'X', nome_fantasia: 'X', cnpj: '1', ativo: true, pedidos_venda_habilitado: true, trade_habilitado: true };
    const usuario = (permissoes: string[]) =>
      ({ id: '1', nome: 'A', email: 'a@a', user_type: 'PROMOTOR', ativo: true, avatar_url: null, foto_url: null, empresa, perfil: { id: 'p', nome: 'P', permissoes } }) as Usuario;
    expect(modoVendas(usuario(['pedidos_venda.criar', 'pedidos_venda.modo_vendedor']))).toBe(true);
    // Promotor que também emite pedido segue no app de trade.
    expect(modoVendas(usuario(['pedidos_venda.criar']))).toBe(false);
    // A marca sozinha (sem emitir pedido) não vale.
    expect(modoVendas(usuario(['pedidos_venda.modo_vendedor']))).toBe(false);
  });

  it('selo do ERP: nada fora da fila, número e posição depois de importado (docs/118)', () => {
    const erp = { situacao: null, numero_pedido: null, mensagem: null, posicao: null, pedido: null };
    expect(seloErp(undefined)).toBeNull();
    expect(seloErp(erp)).toBeNull();
    expect(seloErp({ ...erp, situacao: 'ERRO', mensagem: 'Cliente bloqueado' })?.label).toBe('Erro no ERP');
    expect(seloErp({ ...erp, situacao: 'IMPORTADO', numero_pedido: '554120', posicao: 'Bloqueado' })?.label).toBe(
      'No ERP nº 554120 · Bloqueado',
    );
  });
});
