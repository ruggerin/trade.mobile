import { abrirDestinoNotificacao, destinoDaNotificacao, type ExecutorDestino } from './destinoNotificacao';

const PROMOTOR = ['Agenda', 'PontosVenda', 'Historico', 'Perfil'];
const VENDAS = ['Carteira', 'Historico', 'Perfil'];

function executor(extra: Partial<ExecutorDestino> = {}) {
  const navegar = jest.fn();
  const ex: ExecutorDestino = {
    navegar,
    visitaLocal: jest.fn(async () => null),
    cliente: jest.fn(async () => null),
    ...extra,
  };
  return { ex, navegar };
}

describe('destinoDaNotificacao (Praxis #602): o mesmo mapa do push e da central', () => {
  it('comentário abre o registro na visita; pedido abre o detalhe; comunicado abre o comunicado', () => {
    expect(destinoDaNotificacao({ tipo: 'comentario', visita_id: 'v1', registro_id: 'r1' }, PROMOTOR)).toEqual({
      tipo: 'navegar', aba: 'Historico', params: { screen: 'VisitaDetalhe', params: { visitaId: 'v1', abrirRegistroId: 'r1' } },
    });
    expect(destinoDaNotificacao({ tipo: 'pedido', pedido_id: 'p1' }, VENDAS)).toEqual({
      tipo: 'navegar', aba: 'Historico', params: { screen: 'PedidoDetalhe', params: { pedidoId: 'p1' } },
    });
    expect(destinoDaNotificacao({ tipo: 'comunicado', comunicado_id: 'c1' }, PROMOTOR)).toEqual({
      tipo: 'navegar', aba: 'Historico', params: { screen: 'ComunicadoDetalhe', params: { comunicadoId: 'c1' } },
    });
  });

  it('ação abre pela Agenda no promotor e pela Carteira no modo vendas', () => {
    expect(destinoDaNotificacao({ tipo: 'acao_plano', etapa_id: 'e1' }, PROMOTOR)).toMatchObject({ aba: 'Agenda' });
    expect(destinoDaNotificacao({ tipo: 'acao_plano', etapa_id: 'e1' }, VENDAS)).toMatchObject({ aba: 'Carteira' });
  });

  it('correção de localização: ficha do cliente no modo vendas, lista de lojas como reserva', () => {
    const d = destinoDaNotificacao({ tipo: 'correcao_localizacao', correcao_id: 'x', ponto_venda_id: 'pv1' }, VENDAS);
    expect(d).toEqual({ tipo: 'cliente', pontoVendaId: 'pv1', params: {}, reserva: { tipo: 'navegar', aba: 'Carteira', params: { screen: 'Carteira' } } });
    // Aviso antigo (sem a loja) e promotor: a lista de lojas.
    expect(destinoDaNotificacao({ tipo: 'correcao_localizacao', correcao_id: 'x' }, VENDAS)).toEqual({ tipo: 'navegar', aba: 'Carteira', params: { screen: 'Carteira' } });
    expect(destinoDaNotificacao({ tipo: 'correcao_localizacao', ponto_venda_id: 'pv1' }, PROMOTOR)).toEqual({
      tipo: 'navegar', aba: 'PontosVenda', params: { screen: 'PontosVendaLista' },
    });
  });

  it('ruptura leva à ficha com a aba Trade enquanto o aviso vale', () => {
    const agora = new Date('2026-12-16T10:00:00Z');
    expect(destinoDaNotificacao({ tipo: 'ruptura_loja', ponto_venda_id: 'pv1', produto_id: 'p1', expira_em: '2026-12-17T10:00:00Z' }, VENDAS, agora)).toMatchObject({
      tipo: 'cliente', params: { abrirAba: 'trade', produtoSugeridoId: 'p1' },
    });
  });

  it('material de apoio: aba própria, dentro dos Planogramas, ou nenhum destino (tarefa #604)', () => {
    const dados = { tipo: 'material_apoio', material_id: 'm-1' };
    const detalhe = { screen: 'MaterialApoioDetalhe', params: { materialId: 'm-1' } };
    expect(destinoDaNotificacao(dados, [...PROMOTOR, 'MaterialApoio'])).toEqual({ tipo: 'navegar', aba: 'MaterialApoio', params: detalhe });
    expect(destinoDaNotificacao(dados, [...PROMOTOR, 'Planogramas'])).toEqual({ tipo: 'navegar', aba: 'Planogramas', params: detalhe });
    expect(destinoDaNotificacao(dados, PROMOTOR)).toEqual({ tipo: 'nenhum' });
    expect(destinoDaNotificacao(dados, [...VENDAS, 'Planogramas'])).toEqual({ tipo: 'nenhum' });
  });

  it('tipo desconhecido ou sem ids: nenhum destino (nunca erro)', () => {
    expect(destinoDaNotificacao({ tipo: 'algo_novo' }, PROMOTOR)).toEqual({ tipo: 'nenhum' });
    expect(destinoDaNotificacao({ tipo: 'pedido' }, PROMOTOR)).toEqual({ tipo: 'nenhum' });
    expect(destinoDaNotificacao(undefined, PROMOTOR)).toEqual({ tipo: 'nenhum' });
  });
});

describe('abrirDestinoNotificacao', () => {
  it('saída detectada abre a visita deste aparelho; sem ela, o detalhe do servidor', async () => {
    const d = destinoDaNotificacao({ tipo: 'saida_detectada', visita_id: 'srv-1' }, PROMOTOR);
    const comLocal = executor({ visitaLocal: jest.fn(async () => 'local-1') });
    expect(await abrirDestinoNotificacao(d, comLocal.ex)).toBe(true);
    expect(comLocal.navegar).toHaveBeenCalledWith('Agenda', { screen: 'VisitaAndamento', params: { visitaLocalId: 'local-1', abrirFinalizar: true } });

    const semLocal = executor();
    await abrirDestinoNotificacao(d, semLocal.ex);
    expect(semLocal.navegar).toHaveBeenCalledWith('Historico', { screen: 'VisitaDetalhe', params: { visitaId: 'srv-1' } });
  });

  it('cliente fora da carteira cai na reserva; sem reserva, devolve false', async () => {
    const d = destinoDaNotificacao({ tipo: 'correcao_localizacao', ponto_venda_id: 'pv9' }, VENDAS);
    const { ex, navegar } = executor();
    expect(await abrirDestinoNotificacao(d, ex)).toBe(true);
    expect(navegar).toHaveBeenCalledWith('Carteira', { screen: 'Carteira' });

    const cliente = { id: 'pv9', fantasia: 'Loja' };
    const achou = executor({ cliente: jest.fn(async () => cliente) });
    await abrirDestinoNotificacao(d, achou.ex);
    expect(achou.navegar).toHaveBeenCalledWith('Carteira', { screen: 'Cliente', params: { cliente } });

    expect(await abrirDestinoNotificacao({ tipo: 'nenhum' }, ex)).toBe(false);
  });
});
