import type { AlertaAberto } from './encerramentoVisita';
import { ddmm, montarPendencias, paraPendencia, quandoDaRupturaAberta } from './pendencias';

const hoje = new Date(2026, 11, 21, 10, 0, 0);

function alerta(extra: Partial<AlertaAberto>): AlertaAberto {
  return {
    id: 'a1',
    tipo: 'RUPTURA',
    tipo_registro: { id: 't1', descricao: 'Ruptura', icone: null },
    produto: { id: 'p1', descricao: 'Café 500g', codigo_barras: null, codigo_externo: null, preco_tabela: null, desconto_maximo_pct: null, ativo: true, vendavel: true },
    vinculo: null,
    observacao: null,
    foto_url: null,
    promotor: 'Mikaely Souza',
    visita_id: 'v1',
    aberto_em: new Date(2026, 11, 12, 9, 0, 0).toISOString(),
    visita_em: null,
    expira_em: null,
    validade: null,
    dias_para_vencer: null,
    quantidade_gondola: null,
    quantidade_risco: null,
    ciente_por_mim: false,
    ciente_em: null,
    ...extra,
  };
}

describe('pendencias (docs/186)', () => {
  it('ruptura com entrega do ERP vai para "Chegou mercadoria", no topo', () => {
    const grupos = montarPendencias(
      [
        alerta({ id: 'sem', produto: null, vinculo: { tipo: 'SECAO', secao: 'Mercearia', departamento: null, marca: null } }),
        alerta({ id: 'val', tipo: 'VALIDADE', validade: '2026-12-23', dias_para_vencer: 2, quantidade_risco: 6 }),
        alerta({ id: 'com', entrega: { pedido: '48213', nota: null, entregue_em: new Date(2026, 11, 19, 14, 0, 0).toISOString(), quantidade: 24 } }),
      ],
      { hoje },
    );

    expect(grupos.map((g) => g.grupo)).toEqual(['ENTREGUE', 'RUPTURA', 'VALIDADE']);
    const entregue = grupos[0].itens[0];
    expect(entregue.entrega).toBe('Entregue 19/12 · pedido 48213 · 24 un');
    expect(entregue.pergunta).toBe('Já está na gôndola?');
    expect(entregue.rotuloResolvido).toBe('Sim, resolvido');
    expect(entregue.quando).toBe('Registrado em 12/12 por Mikaely · há 9 dias');
    expect(grupos[1].itens[0].titulo).toBe('Mercearia');
    expect(grupos[1].itens[0].rotuloResolvido).toBe('Já tem');
    expect(grupos[2].itens[0].detalhe).toBe('Vence em 23/12 (em 2 dias) · 6 un');
  });

  it('tira o que já é "Ainda está lá?" e o resolvido em outra visita do aparelho', () => {
    const grupos = montarPendencias([alerta({ id: 'a' }), alerta({ id: 'b' }), alerta({ id: 'c' })], {
      origensAcompanhamento: new Set(['a']),
      resolvidosEmOutrasVisitas: new Set(['b']),
      hoje,
    });

    expect(grupos.flatMap((g) => g.itens.map((p) => p.alerta.id))).toEqual(['c']);
  });

  it('textos por tipo', () => {
    expect(paraPendencia(alerta({ tipo: 'ESTOQUE_GONDOLA', quantidade_gondola: 4 }), hoje).detalhe).toBe('4 un na gôndola');
    expect(paraPendencia(alerta({ tipo: 'VALIDADE', validade: '2026-12-20', dias_para_vencer: -1 }), hoje).detalhe).toBe('Venceu em 20/12');
    const preco = paraPendencia(alerta({ tipo: 'ALERTA', tipo_registro: { id: 't2', descricao: 'Preço divergente', icone: null } }), hoje);
    expect(preco.titulo).toBe('Preço divergente · Café 500g');
    expect(preco.rotuloContinua).toBe('Ainda não');
  });

  it('ruptura aberta unificada pergunta "Ainda está em ruptura?" (docs/190)', () => {
    const ruptura_aberta = {
      aberta_desde: new Date(2026, 11, 7, 9, 0, 0).toISOString(),
      confirmacoes: 2,
      ultima_confirmacao_em: new Date(2026, 11, 18, 10, 0, 0).toISOString(),
      ultima_confirmacao_por: 'Ana Paula',
    };
    const p = paraPendencia(alerta({ ruptura_aberta }), hoje);
    expect(p.pergunta).toBe('Ainda está em ruptura?');
    expect(p.rotuloContinua).toBe('Sim, continua');
    expect(p.rotuloResolvido).toBe('Não, já tem na gôndola');
    expect(p.quando).toBe('Aberta desde 07/12 (há 14 dias) · confirmada 2 vezes · última 18/12 por Ana');

    // Com entrega do ERP, vale a pergunta da entrega; a linha do "desde" continua.
    const comEntrega = paraPendencia(
      alerta({ ruptura_aberta, entrega: { pedido: '48213', nota: null, entregue_em: new Date(2026, 11, 19, 14, 0, 0).toISOString(), quantidade: 24 } }),
      hoje,
    );
    expect(comEntrega.pergunta).toBe('Já está na gôndola?');
    expect(comEntrega.quando).toContain('Aberta desde 07/12');

    // Sem o parâmetro (sem ruptura_aberta): como antes.
    expect(paraPendencia(alerta({}), hoje).pergunta).toBe('Já tem o produto?');
    expect(paraPendencia(alerta({ ruptura_aberta: null }), hoje).rotuloContinua).toBe('Ainda falta');
    // Ainda sem confirmação: só o "desde".
    expect(quandoDaRupturaAberta({ ...ruptura_aberta, confirmacoes: 0, aberta_desde: hoje.toISOString() }, hoje)).toBe('Aberta desde 21/12');
  });

  it('ddmm não muda de dia em data pura', () => {
    expect(ddmm('2026-12-01')).toBe('01/12');
    expect(ddmm(null)).toBe('');
  });
});
