// docs/137 §5 — esteira do pedido, críticas e a separação da lista do vendedor, só com o que o servidor manda.
import type { PedidoVenda, PedidoVendaHistorico } from '../types/api';
import {
  abaDoPedido,
  criticasDoPedido,
  diasParaVencer,
  esteiraDoPedido,
  filtrosDaAba,
  iconesDoPedido,
  pedidosDaAba,
  posicaoErp,
  seloDoPedido,
  seloOrcamento,
  tipoDoMenu,
  tituloDoPedido,
} from './esteiraPedido';

function pedido(extra: Partial<PedidoVenda> = {}): PedidoVenda {
  return {
    id: 'p1',
    status: 'CONCLUIDO',
    erp: { situacao: 'IMPORTADO', numero_pedido: '101042863', mensagem: null, posicao: null, pedido: null },
    ponto_venda: { id: 'c1', fantasia: 'Comercial Aleixo', razao_social: null, cnpj: null },
    observacao: null,
    total: 2136.9,
    total_itens: 5,
    requer_autorizacao: false,
    itens: [],
    concluido_em: null,
    created_at: '2026-12-07T10:41:00-03:00',
    updated_at: '2026-12-07T10:52:00-03:00',
    ...extra,
  } as PedidoVenda;
}

const estados = (p: PedidoVenda) => esteiraDoPedido(p).etapas.map((e) => `${e.nome}:${e.estado}`);

function hist(acao: string, extra: Partial<PedidoVendaHistorico> = {}): PedidoVendaHistorico {
  return { id: `${acao}-${extra.created_at ?? ''}`, acao, descricao: acao, motivo: null, usuario: null, created_at: '2026-12-07T10:00:00-03:00', ...extra };
}

describe('posicaoErp', () => {
  it('entende a letra do Winthor e o texto livre', () => {
    expect(posicaoErp('L')).toBe('LIBERADO');
    expect(posicaoErp(' b ')).toBe('BLOQUEADO');
    expect(posicaoErp('Bloqueado')).toBe('BLOQUEADO');
    expect(posicaoErp('M')).toBe('MONTADO');
    expect(posicaoErp('F')).toBe('FATURADO');
    expect(posicaoErp('Faturado')).toBe('FATURADO');
    expect(posicaoErp('C')).toBe('CANCELADO');
    expect(posicaoErp('P')).toBe('PENDENTE');
    expect(posicaoErp('X')).toBeNull();
    expect(posicaoErp(null)).toBeNull();
  });
});

describe('esteiraDoPedido', () => {
  it('rascunho fica em Digitado; orçamento diz que não foi ao ERP', () => {
    expect(estados(pedido({ status: 'RASCUNHO', erp: undefined }))[0]).toBe('Digitado:atual');
    const orc = esteiraDoPedido(pedido({ status: 'RASCUNHO', orcamento: true, erp: undefined }));
    expect(orc.selo).toBe('Orçamento');
    expect(orc.texto).toMatch(/Não foi para o ERP/);
  });

  it('aguardando autorização para em Enviado', () => {
    const e = esteiraDoPedido(pedido({ status: 'PENDENTE_AUTORIZACAO', erp: { situacao: null, numero_pedido: null, mensagem: null, posicao: null, pedido: null } }));
    expect(e.etapas.map((x) => x.estado)).toEqual(['feita', 'atual', 'futura', 'futura', 'futura', 'futura']);
    expect(e.tom).toBe('atencao');
  });

  it('sem a fila do ERP não inventa etapa de ERP', () => {
    const aprovado = esteiraDoPedido(pedido({ status: 'APROVADO', erp: { situacao: null, numero_pedido: null, mensagem: null, posicao: null, pedido: null } }));
    expect(aprovado.semErp).toBe(true);
    expect(aprovado.etapas.map((x) => x.nome)).toEqual(['Digitado', 'Enviado', 'Aprovado', 'Concluído']);
    expect(aprovado.etapas[2].estado).toBe('atual');
    const concluido = esteiraDoPedido(pedido({ status: 'CONCLUIDO', erp: undefined }));
    expect(concluido.etapas.every((x) => x.estado === 'feita')).toBe(true);
    expect(concluido.selo).toBe('Concluído');
  });

  it('na fila do ERP: aguardando, recebido e erro com a mensagem do ERP', () => {
    expect(esteiraDoPedido(pedido({ status: 'APROVADO', erp: { situacao: 'AGUARDANDO', numero_pedido: null, mensagem: null, posicao: null, pedido: null } })).selo).toBe('Aguardando o ERP');
    expect(esteiraDoPedido(pedido({ status: 'APROVADO', erp: { situacao: 'RECEBIDO', numero_pedido: null, mensagem: null, posicao: null, pedido: null } })).selo).toBe('Recebido pelo ERP');
    const erro = esteiraDoPedido(pedido({ status: 'APROVADO', erp: { situacao: 'ERRO', numero_pedido: null, mensagem: 'Cliente sem cadastro', posicao: null, pedido: null } }));
    expect(erro.etapas[2].estado).toBe('problema');
    expect(erro.texto).toBe('Cliente sem cadastro');
    expect(erro.tom).toBe('erro');
  });

  it('bloqueado no ERP troca o nome da etapa e explica pela última mensagem de erro', () => {
    const p = pedido({
      erp: { situacao: 'IMPORTADO', numero_pedido: '1', mensagem: null, posicao: 'B', pedido: null },
      historico: [
        hist('MENSAGEM_ERP', { motivo: 'Aviso qualquer', snapshot: { tipo: 'INFO' } }),
        hist('MENSAGEM_ERP', { motivo: 'Limite de crédito excedido', snapshot: { tipo: 'ERRO' } }),
      ],
    });
    const e = esteiraDoPedido(p);
    expect(estados(p)[3]).toBe('Bloqueado:problema');
    expect(e.selo).toBe('Bloqueado no ERP');
    expect(e.texto).toBe('Limite de crédito excedido');
  });

  it('liberado, faturado e entregue', () => {
    expect(estados(pedido({ erp: { situacao: 'IMPORTADO', numero_pedido: '1', mensagem: null, posicao: 'L', pedido: null } }))[3]).toBe('Liberado:atual');
    const fat = esteiraDoPedido(pedido({ erp: { situacao: 'IMPORTADO', numero_pedido: '1', mensagem: null, posicao: 'F', pedido: { numero_nf: '58311', data_previsao_entrega: '2026-12-02' } } }));
    expect(fat.faturado).toBe(true);
    expect(fat.etapas[4].estado).toBe('atual');
    expect(fat.texto).toBe('NF 58311 · Entrega prevista para 02/12.');
    const ent = esteiraDoPedido(pedido({ erp: { situacao: 'IMPORTADO', numero_pedido: '1', mensagem: null, posicao: 'F', pedido: { entregue_em: '2026-12-02 09:40:00' } } }));
    expect(ent.entregue).toBe(true);
    expect(ent.etapas.every((x) => x.estado === 'feita')).toBe(true);
  });

  it('importado sem posição fica em ERP; posição desconhecida mostra o texto do ERP', () => {
    const e = esteiraDoPedido(pedido());
    expect(e.selo).toBe('No ERP nº 101042863');
    expect(e.etapas[3].estado).toBe('futura');
    expect(esteiraDoPedido(pedido({ erp: { situacao: 'IMPORTADO', numero_pedido: null, mensagem: null, posicao: 'Z', pedido: null } })).texto).toBe('Posição no ERP: Z.');
  });

  it('cancelado, no app ou no ERP', () => {
    expect(esteiraDoPedido(pedido({ status: 'CANCELADO', erp: undefined })).cancelado).toBe(true);
    const erp = esteiraDoPedido(pedido({ status: 'CANCELADO', erp: { situacao: 'CANCELADO_NO_ERP', numero_pedido: '1', mensagem: 'Pedido em duplicidade', posicao: null, pedido: null } }));
    expect(erp.selo).toBe('Cancelado no ERP');
    expect(erp.texto).toBe('Pedido em duplicidade');
    expect(esteiraDoPedido(pedido({ erp: { situacao: 'IMPORTADO', numero_pedido: '1', mensagem: null, posicao: 'C', pedido: null } })).cancelado).toBe(true);
  });
});

describe('criticasDoPedido', () => {
  it('só as ações do ERP, em ordem, com o tipo da mensagem', () => {
    const c = criticasDoPedido([
      hist('MENSAGEM_ERP', { descricao: 'ERP (erro): Sem crédito', motivo: 'Sem crédito', snapshot: { tipo: 'ERRO' }, created_at: '2026-12-07T10:52:00-03:00' }),
      hist('CRIADO', { created_at: '2026-12-07T10:40:00-03:00' }),
      hist('ENVIADO_AO_ERP', { descricao: 'Enviado ao ERP', created_at: '2026-12-07T10:41:00-03:00' }),
      hist('MENSAGEM_ERP', { motivo: 'Falta na filial', snapshot: { tipo: 'ALERTA' }, created_at: '2026-12-07T10:50:00-03:00' }),
      hist('CANCELADO_NO_ERP', { descricao: 'Cancelado no ERP', created_at: '2026-12-07T11:00:00-03:00' }),
    ]);
    expect(c.map((x) => `${x.tipo}:${x.texto}`)).toEqual(['INFO:Enviado ao ERP', 'ALERTA:Falta na filial', 'ERRO:Sem crédito', 'ALERTA:Cancelado no ERP']);
    expect(criticasDoPedido(undefined)).toEqual([]);
  });
});

describe('lista do vendedor', () => {
  const hoje = new Date(2026, 11, 7, 9);

  it('separa em aberto, orçamentos e encerrados', () => {
    const orc = pedido({ status: 'RASCUNHO', orcamento: true, erp: undefined });
    const rascunho = pedido({ status: 'RASCUNHO', erp: undefined });
    const bloqueado = pedido({ erp: { situacao: 'IMPORTADO', numero_pedido: '1', mensagem: null, posicao: 'B', pedido: null } });
    const faturado = pedido({ erp: { situacao: 'IMPORTADO', numero_pedido: '1', mensagem: null, posicao: 'F', pedido: null } });
    const entregue = pedido({ erp: { situacao: 'IMPORTADO', numero_pedido: '1', mensagem: null, posicao: 'L', pedido: { entregue_em: '2026-12-02' } } });
    const semErp = pedido({ status: 'CONCLUIDO', erp: undefined });
    const cancelado = pedido({ status: 'CANCELADO', erp: undefined });
    const orcCancelado = pedido({ status: 'CANCELADO', orcamento: true, erp: undefined });
    expect([orc, rascunho, bloqueado, faturado, entregue, semErp, cancelado, orcCancelado].map(abaDoPedido)).toEqual(['orc', 'aberto', 'aberto', 'enc', 'enc', 'enc', 'enc', 'enc']);
    expect(pedidosDaAba([orc, rascunho, faturado], 'aberto')).toEqual([rascunho]);
    expect(pedidosDaAba([orc, rascunho], 'todos')).toHaveLength(2);
  });

  it('filtros pedidos ao servidor por aba', () => {
    expect(filtrosDaAba('orc')).toEqual({ orcamento: 1, status: ['RASCUNHO'] });
    expect(filtrosDaAba('aberto').orcamento).toBe(0);
    expect(filtrosDaAba('enc')).toEqual({ status: ['CONCLUIDO', 'CANCELADO'] });
    expect(filtrosDaAba('todos')).toEqual({});
  });

  it('selo do orçamento conta os dias até a validade (vence no fim do dia)', () => {
    const orc = (validade: string, vencido = false) => pedido({ status: 'RASCUNHO', orcamento: true, orcamento_validade: validade, orcamento_vencido: vencido });
    expect(diasParaVencer('2026-12-07', hoje)).toBe(0);
    expect(seloOrcamento(orc('2026-12-07'), hoje).texto).toBe('Orçamento · vence hoje');
    expect(seloOrcamento(orc('2026-12-08'), hoje)).toEqual({ texto: 'Orçamento · vence amanhã', tom: 'atencao' });
    expect(seloOrcamento(orc('2026-12-12'), hoje)).toEqual({ texto: 'Orçamento · vence em 5 dias', tom: 'info' });
    expect(seloOrcamento(orc('2026-11-27', true), hoje)).toEqual({ texto: 'Orçamento vencido em 27/11', tom: 'neutro' });
    expect(seloDoPedido(orc('2026-12-08'), hoje).texto).toBe('Orçamento · vence amanhã');
  });

  it('título, ícones e o menu por tipo', () => {
    expect(tituloDoPedido(pedido({ numero: 4861 }))).toBe('Pedido 4.861');
    expect(tituloDoPedido(pedido({ numero: null }))).toBe('Pedido ERP 101042863');
    expect(tituloDoPedido(pedido({ status: 'RASCUNHO' }))).toBe('Rascunho');
    expect(tituloDoPedido(pedido({ status: 'RASCUNHO', orcamento: true }))).toBe('Orçamento');

    expect(iconesDoPedido(pedido({ erp: { situacao: 'IMPORTADO', numero_pedido: '1', mensagem: null, posicao: 'B', pedido: null } }))).toEqual(['critica']);
    expect(iconesDoPedido(pedido({ status: 'PENDENTE_AUTORIZACAO', requer_autorizacao: true, erp: undefined }))).toEqual(['preco']);
    expect(iconesDoPedido(pedido())).toEqual([]);
    // docs/152: faltas só com corte de verdade; nulo (ERP não informou) e zero não acendem.
    const item = (q: number | null) => ({ id: 'i', produto: null, quantidade: 6, preco_tabela: 1, desconto_maximo_pct: null, preco_minimo: 1, preco: 1, desconto_pct: 0, subtotal: 6, requer_autorizacao: false, quantidade_cortada: q });
    expect(iconesDoPedido(pedido({ itens: [item(null), item(0)] }))).toEqual([]);
    expect(iconesDoPedido(pedido({ itens: [item(0), item(2)] }))).toEqual(['faltas']);
    expect(iconesDoPedido(pedido({ status: 'CANCELADO', itens: [item(2)] }))).toEqual([]);

    expect(tipoDoMenu(pedido({ status: 'RASCUNHO', orcamento: true }))).toBe('orcamento');
    expect(tipoDoMenu(pedido({ status: 'RASCUNHO' }))).toBe('rascunho');
    expect(tipoDoMenu(pedido())).toBe('pedido');
  });
});
