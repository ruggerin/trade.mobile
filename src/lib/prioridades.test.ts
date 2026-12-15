import {
  comAcao,
  contar,
  filtrar,
  formatarTelefone,
  listaDeHoje,
  montarLista,
  resumoEmDia,
  subtituloDaLista,
  telefoneParaDiscar,
  textoDaAcao,
  type ClientePrioridade,
  type RespostaPrioridades,
} from './prioridades';

function cliente(id: string, extra: Partial<ClientePrioridade> = {}, pv: Partial<ClientePrioridade['ponto_venda']> = {}): ClientePrioridade {
  return {
    posicao: 1,
    ponto_venda: { id, codigo_externo: null, fantasia: id, razao_social: null, bairro: null, cidade: null, telefone: '(92) 98123-4410', bloqueado: false, ...pv },
    score: 50,
    acao: 'VISITAR',
    acao_motivo: null,
    na_agenda_hoje: false,
    atendido_hoje: false,
    atendimento_hoje: null,
    motivos: [],
    indicadores: { ultima_compra: null, dias_sem_compra: null, ticket_medio: null, mix: null, titulos_vencidos_valor: null, dias_sem_visita: null },
    ...extra,
  };
}

function resposta(clientes: ClientePrioridade[], extra: Partial<RespostaPrioridades> = {}): RespostaPrioridades {
  return { hoje: '2026-12-15', gerado_em: '2026-12-15T07:42:00', resumo: { clientes: 120, visitar: 0, ligar: 0, na_agenda_hoje: 0, atendidos_hoje: 0 }, clientes, meta: { total: clientes.length }, ...extra };
}

describe('montarLista', () => {
  const dados = resposta([
    cliente('a'),
    cliente('b', { acao: 'LIGAR' }),
    cliente('c', { acao: 'NENHUMA', score: 5 }),
    cliente('d', { acao: 'NENHUMA', atendido_hoje: true, atendimento_hoje: 'COMPROU', score: 40 }),
    cliente('e', { acao: 'NENHUMA', atendido_hoje: true, atendimento_hoje: 'VISITOU', score: 5 }),
    cliente('f', { na_agenda_hoje: false }, { telefone: null }),
  ]);

  test('só quem tem ação ou foi atendido com motivo; atendidos no fim', () => {
    const l = montarLista(dados);
    expect(l.map((i) => `${i.cliente.ponto_venda.id}:${i.tipo}`)).toEqual(['a:visitar', 'b:ligar', 'f:visitar', 'd:atendido']);
    expect(contar(l)).toEqual({ todos: 4, visitar: 2, ligar: 1, atendido: 1 });
    expect(filtrar(l, 'ligar').map((i) => i.cliente.ponto_venda.id)).toEqual(['b']);
    expect(comAcao(l)).toHaveLength(3);
  });

  test('fora da rota e sem telefone pede "Encaixar na rota"', () => {
    const f = montarLista(dados).find((i) => i.cliente.ponto_venda.id === 'f')!;
    expect(f.encaixar).toBe(true);
    expect(textoDaAcao(f)).toBe('Fora da rota e sem telefone cadastrado');
  });

  test('marcas do aparelho: encaixado sobe, não atendeu desce para o fim dos que têm ação', () => {
    const l = montarLista(dados, {
      a: { tipo: 'NAO_ATENDEU', em: '2026-12-15T09:10:00' },
      f: { tipo: 'ENCAIXADO', em: '2026-12-15T09:12:00' },
    });
    expect(l.map((i) => i.cliente.ponto_venda.id)).toEqual(['f', 'b', 'a', 'd']);
    expect(textoDaAcao(l[2])).toBe('Não atendeu às 09:10');
  });

  test('pedido na fila do aparelho aparece no texto', () => {
    const l = montarLista(dados, {}, { b: 'PEDIDO' });
    expect(textoDaAcao(l.find((i) => i.cliente.ponto_venda.id === 'b')!)).toBe('Pedido na fila: sai quando conectar');
  });

  test('carteira em dia resume os atendidos', () => {
    expect(resumoEmDia(montarLista(resposta([cliente('d', { acao: 'NENHUMA', atendido_hoje: true, atendimento_hoje: 'COMPROU' })])))).toContain('1 comprou');
  });
});

test('a lista guardada só vale no dia', () => {
  const d = resposta([]);
  expect(listaDeHoje(d, '2026-12-15')).toBe(d);
  expect(listaDeHoje(d, '2026-12-16')).toBeNull();
  expect(listaDeHoje(null, '2026-12-15')).toBeNull();
});

test('subtítulo mostra a hora do cálculo, ou a da lista guardada', () => {
  const agora = new Date(2026, 11, 15, 9, 0);
  expect(subtituloDaLista(resposta([]), agora)).toMatch(/15\/12 · atualizada às 07:42$/);
  expect(subtituloDaLista(resposta([], { do_aparelho: true }), agora)).toBe('Lista guardada às 07:42');
});

test('telefone', () => {
  expect(telefoneParaDiscar('(92) 98123-4410')).toBe('92981234410');
  expect(telefoneParaDiscar('123')).toBeNull();
  expect(formatarTelefone('5592981234410')).toBe('(92) 98123-4410');
  expect(formatarTelefone('9232345678')).toBe('(92) 3234-5678');
});
