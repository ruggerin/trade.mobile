import type { AcompanhamentoErpPedido, ItemAcompanhamentoErp, PedidoVendaHistorico } from '../types/api';
import { acompanhamentoTemCorte, criticasDoAcompanhamento, itensDaAbaFaltas, quantidadeErp, textoItensComCorte } from './faltasCortes';

// docs/152 — faltas, cortes e críticas do ERP no acompanhamento (dados do docs/141 §5).

function item(id: string, situacao: ItemAcompanhamentoErp['situacao'], cortada: number | null = null): ItemAcompanhamentoErp {
  return { id, produto_id: null, codigo_externo_produto: id, descricao: id, preco: 10, quantidade_pedida: 6, quantidade_atendida: null, quantidade_faturada: null, quantidade_cortada: cortada, situacao, motivo: null, motivo_codigo: null, numero_nf: null, data_nf: null, atualizado_em: null };
}

function acomp(extra: Partial<AcompanhamentoErpPedido> = {}): AcompanhamentoErpPedido {
  return {
    pedido_venda_id: 'p1', status_integracao: 'IMPORTADO', numero_pedido_erp: '1', posicao_erp: null, posicao_erp_em: null, tem_retorno_itens: true,
    resumo: { itens: 3, itens_com_corte: 2, valor_pedido: 180, valor_cortado: 80, criticas: 0, criticas_erro: 0, criticas_alerta: 0 },
    itens: [], criticas: [], ...extra,
  };
}

function hist(id: string, acao: string, extra: Partial<PedidoVendaHistorico> = {}): PedidoVendaHistorico {
  return { id, acao, descricao: acao, motivo: null, usuario: null, snapshot: null, created_at: '2026-12-07T13:00:00.000000Z', ...extra };
}

describe('faltasCortes', () => {
  it('itens cortados primeiro, mantendo a ordem do pedido no resto', () => {
    const a = acomp({ itens: [item('A', 'FATURADO', 0), item('B', 'CORTE_PARCIAL', 2), item('C', 'SEM_RETORNO'), item('D', 'CORTADO', 6)] });
    expect(itensDaAbaFaltas(a).map((i) => i.id)).toEqual(['D', 'B', 'A', 'C']);
  });

  it('resumo e quantidades sem inventar', () => {
    expect(acompanhamentoTemCorte(acomp())).toBe(true);
    expect(acompanhamentoTemCorte(acomp({ resumo: { itens: 1, itens_com_corte: 0, valor_pedido: 10, valor_cortado: 0, criticas: 0, criticas_erro: 0, criticas_alerta: 0 } }))).toBe(false);
    expect(acompanhamentoTemCorte(undefined)).toBe(false);
    expect(textoItensComCorte(acomp())).toBe('2 de 3 itens com corte');
    expect(quantidadeErp(null)).toBe('—');
    expect(quantidadeErp(2.5)).toBe('2,5');
    expect(quantidadeErp(0)).toBe('0');
  });

  it('críticas: estruturadas + fila do histórico, sem repetir a MENSAGEM_ERP da mesma crítica, em ordem de hora', () => {
    const historico = [
      hist('h1', 'ENVIADO_AO_ERP', { descricao: 'Enviado ao ERP', created_at: '2026-12-07T13:00:00.000000Z' }),
      // Repete a crítica c1 (snapshot.critica).
      hist('h2', 'MENSAGEM_ERP', { motivo: 'Bloqueado', snapshot: { tipo: 'ALERTA', critica: 'c1' }, created_at: '2026-12-07T13:10:00.000000Z' }),
      // Mensagem do retorno: também virou crítica (origem RETORNO), casa por nível + texto.
      hist('h3', 'MENSAGEM_ERP', { motivo: 'Rejeitado: sem CNPJ', snapshot: { tipo: 'ERRO' }, created_at: '2026-12-07T13:20:00.000000Z' }),
      // Linha do corte: só existe no histórico, fica.
      hist('h4', 'MENSAGEM_ERP', { descricao: 'ERP (alerta): corte em Feijão 1kg (2 de 6)', snapshot: { tipo: 'ALERTA', cortes: [] }, created_at: '2026-12-07T13:30:00.000000Z' }),
    ];
    const c = criticasDoAcompanhamento(historico, [
      { id: 'c2', nivel: 'ERRO', codigo: null, mensagem: 'Rejeitado: sem CNPJ', item: null, origem: 'RETORNO', ocorreu_em: '2026-12-07T13:20:00Z' },
      { id: 'c1', nivel: 'ALERTA', codigo: '12', mensagem: 'Bloqueado', item: { id: 'i2', produto_id: null, descricao: 'Feijão 1kg' }, origem: 'ERP', ocorreu_em: '2026-12-07T10:10:00-03:00' },
    ]);
    expect(c.map((x) => `${x.tipo}:${x.texto}`)).toEqual(['INFO:Enviado ao ERP', 'ALERTA:Bloqueado', 'ERRO:Rejeitado: sem CNPJ', 'ALERTA:ERP (alerta): corte em Feijão 1kg (2 de 6)']);
    expect(c[1].produto).toBe('Feijão 1kg');
  });

  it('sem crítica estruturada (pedido antigo), fica o histórico como antes', () => {
    const c = criticasDoAcompanhamento([hist('h1', 'MENSAGEM_ERP', { motivo: 'Sem crédito', snapshot: { tipo: 'ERRO' } })], []);
    expect(c.map((x) => `${x.tipo}:${x.texto}`)).toEqual(['ERRO:Sem crédito']);
  });
});
