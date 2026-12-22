import {
  acoesNaLoja,
  agruparPorPrazo,
  aplicarFila,
  concluiForaDaVisita,
  faltaParaConcluir,
  noFiltroSemana,
  proximaSexta,
  resumoSemana,
  suaSemanaLigada,
  segundaDaSemana,
  tituloFiltroSemana,
  resumoConclusao,
  rotuloAtraso,
  rotuloPrazo,
  textoProva,
  travadaPeloGestor,
  type MinhaAcao,
  type MovimentoLocal,
  type RespostaMinhasAcoes,
} from './minhasAcoes';

const HOJE = '2026-12-15';

function acao(extra: Partial<MinhaAcao> = {}): MinhaAcao {
  return {
    id: 'e1',
    ordem: 2,
    total_etapas: 3,
    titulo: 'Montar ponta de gôndola',
    descricao: null,
    prazo: HOJE,
    status: 'PENDENTE',
    atrasada: false,
    prova: 'NENHUMA',
    evidencia_obrigatoria: false,
    motivo: null,
    feita_em: null,
    atualizada_em: null,
    evidencia_texto: null,
    fotos_qtd: 0,
    pedido_ligado: null,
    plano: { id: 'p1', titulo: 'Ruptura de arroz', status: 'EM_ANDAMENTO', criado_em: '2026-12-01T10:00:00Z', criado_por: 'Gestor' },
    ponto_venda: { id: 'pdv-1', fantasia: 'Bazar', codigo_externo: null, endereco: null, bairro: null, cidade: null, telefone: null },
    origem: null,
    etapas: [],
    ...extra,
  };
}

function resposta(abertas: MinhaAcao[], concluidas: MinhaAcao[] = []): RespostaMinhasAcoes {
  return { habilitado: true, hoje: HOJE, gerado_em: '2026-12-15T10:00:00Z', resumo: { abertas: abertas.length, atrasadas: 0, hoje: 0, concluidas: concluidas.length }, abertas, concluidas };
}

function mov(extra: Partial<MovimentoLocal> = {}): MovimentoLocal {
  return { id: 'm1', etapaId: 'e1', acao: 'CONCLUIR', observacao: 'ok', motivo: null, fotos: [], pedido: null, visitaLocalId: null, em: '2026-12-15T12:00:00Z', status: 'PENDENTE', erro: null, ...extra };
}

describe('aplicarFila', () => {
  test('concluída no aparelho sai das abertas e entra nas concluídas', () => {
    const r = aplicarFila(resposta([acao(), acao({ id: 'e2' })]), [mov({ fotos: ['a.jpg'] })]);
    expect(r.abertas.map((a) => a.id)).toEqual(['e2']);
    expect(r.concluidas[0]).toMatchObject({ id: 'e1', status: 'FEITA', fotos_qtd: 1, evidencia_texto: 'ok' });
  });

  test('travada no aparelho continua aberta, como BLOQUEADA com o motivo', () => {
    const r = aplicarFila(resposta([acao()]), [mov({ acao: 'TRAVAR', motivo: 'comprador de férias', observacao: null })]);
    expect(r.abertas[0]).toMatchObject({ status: 'BLOQUEADA', motivo: 'comprador de férias' });
  });

  test('recusada pelo servidor volta a contar como aberta', () => {
    const r = aplicarFila(resposta([acao()]), [mov({ status: 'ERRO', erro: 'x' })]);
    expect(r.abertas[0].status).toBe('PENDENTE');
    expect(r.concluidas).toHaveLength(0);
  });

  test('sem resposta guardada, nada', () => {
    expect(aplicarFila(null, [mov()])).toEqual({ abertas: [], concluidas: [] });
  });
});

describe('prazos', () => {
  test('agrupa em atrasadas, hoje e próximos dias, só os grupos com itens', () => {
    const g = agruparPorPrazo([acao({ id: 'a', prazo: '2026-12-12', atrasada: true }), acao({ id: 'b' }), acao({ id: 'c', prazo: '2026-12-17' }), acao({ id: 'd', prazo: null })], HOJE);
    expect(g.map((x) => [x.titulo, x.itens.map((i) => i.id)])).toEqual([
      ['Atrasadas · 1', ['a']],
      ['Hoje · 1', ['b']],
      ['Próximos dias · 2', ['c', 'd']],
    ]);
  });

  test('rótulos do selo e do atraso', () => {
    expect(rotuloPrazo({ prazo: '2026-12-12' }, HOJE)).toBe('Venceu 12/12 · há 3 dias');
    expect(rotuloPrazo({ prazo: '2026-12-14' }, HOJE)).toBe('Venceu ontem');
    expect(rotuloPrazo({ prazo: HOJE }, HOJE)).toBe('Hoje');
    expect(rotuloPrazo({ prazo: '2026-12-16' }, HOJE)).toBe('Amanhã');
    expect(rotuloPrazo({ prazo: '2026-12-17' }, HOJE)).toBe('Qui, 17/12');
    expect(rotuloPrazo({ prazo: null }, HOJE)).toBe('Sem prazo');
    expect(rotuloAtraso({ prazo: '2026-12-12' }, HOJE)).toBe('Atrasada há 3 dias');
    expect(rotuloAtraso({ prazo: '2026-12-14' }, HOJE)).toBe('Atrasada há 1 dia');
    expect(rotuloAtraso({ prazo: HOJE }, HOJE)).toBeNull();
  });
});

describe('o que cada etapa pede', () => {
  test('foto e pedido só dentro da visita', () => {
    expect(concluiForaDaVisita({ prova: 'FOTO' })).toBe(false);
    expect(concluiForaDaVisita({ prova: 'PEDIDO' })).toBe(false);
    expect(concluiForaDaVisita({ prova: 'OBSERVACAO' })).toBe(true);
    expect(concluiForaDaVisita({ prova: 'NENHUMA' })).toBe(true);
  });

  test('texto da linha de baixo do cartão', () => {
    expect(textoProva({ prova: 'FOTO', evidencia_obrigatoria: false })).toBe('Concluir com foto');
    expect(textoProva({ prova: 'PEDIDO', evidencia_obrigatoria: false })).toBe('Concluir ligando o pedido emitido');
    expect(textoProva({ prova: 'NENHUMA', evidencia_obrigatoria: true })).toBe('Concluir com observação');
  });

  test('o botão Concluir só liga com a prova pedida', () => {
    const vazio = { observacao: ' ', fotos: [], pedido: null };
    expect(faltaParaConcluir({ prova: 'FOTO', evidencia_obrigatoria: false }, vazio)).toBe('Tire a foto para concluir.');
    expect(faltaParaConcluir({ prova: 'FOTO', evidencia_obrigatoria: false }, { ...vazio, fotos: ['a'] })).toBeNull();
    expect(faltaParaConcluir({ prova: 'OBSERVACAO', evidencia_obrigatoria: false }, vazio)).toBe('Escreva a observação para concluir.');
    expect(faltaParaConcluir({ prova: 'PEDIDO', evidencia_obrigatoria: false }, vazio)).toBe('Ligue o pedido emitido para concluir.');
    expect(faltaParaConcluir({ prova: 'PEDIDO', evidencia_obrigatoria: false }, { ...vazio, pedido: { uuid: 'x', uuidAparelho: null, numero: 20481 } })).toBeNull();
    expect(faltaParaConcluir({ prova: 'NENHUMA', evidencia_obrigatoria: true }, vazio)).toBe('Escreva uma observação ou tire uma foto.');
    expect(faltaParaConcluir({ prova: 'NENHUMA', evidencia_obrigatoria: false }, vazio)).toBeNull();
  });

  test('resumo das concluídas', () => {
    expect(resumoConclusao({ ...acao({ status: 'FEITA', pedido_ligado: { id: 'x', numero: 20481 } }), local: null })).toBe('Pedido 20481 ligado');
    expect(resumoConclusao({ ...acao({ status: 'FEITA', fotos_qtd: 2, evidencia_texto: 'ok' }), local: null })).toBe('Com foto e observação');
    expect(resumoConclusao({ ...acao({ status: 'CANCELADA', motivo: 'loja fechou' }), local: null })).toBe('Não se aplica: loja fechou');
    expect(resumoConclusao({ ...acao({ status: 'FEITA' }), local: null })).toBe('Feita');
  });

  test('ações nesta loja', () => {
    const lista = [acao({ id: 'a' }), acao({ id: 'b', ponto_venda: null })];
    expect(acoesNaLoja(lista, 'pdv-1').map((a) => a.id)).toEqual(['a']);
    expect(acoesNaLoja(lista, null)).toEqual([]);
  });
});

describe('etapa travada pelo gestor', () => {
  it('só a BLOQUEADA marcada pelo servidor; a trava do próprio usuário e a lista guardada antiga não', () => {
    expect(travadaPeloGestor({ status: 'BLOQUEADA', travada_pelo_gestor: true })).toBe(true);
    expect(travadaPeloGestor({ status: 'BLOQUEADA', travada_pelo_gestor: false })).toBe(false);
    expect(travadaPeloGestor({ status: 'BLOQUEADA' })).toBe(false);
    expect(travadaPeloGestor({ status: 'PENDENTE', travada_pelo_gestor: true })).toBe(false);
  });
});

describe('Sua semana (docs/189 §3)', () => {
  // HOJE = ter, 15/12/2026: semana de seg 14/12, sexta 18/12.
  it('segunda da semana e próxima sexta', () => {
    expect(segundaDaSemana(HOJE)).toBe('2026-12-14');
    expect(segundaDaSemana('2026-12-20')).toBe('2026-12-14'); // domingo ainda é a semana de 14/12
    expect(proximaSexta(HOJE)).toBe('2026-12-18');
    expect(proximaSexta('2026-12-18')).toBe('2026-12-18');
    expect(proximaSexta('2026-12-19')).toBe('2026-12-25'); // sábado: a sexta que vem
  });

  it('conta atrasadas, hoje, até sexta e feitas na semana', () => {
    const abertas = [
      acao({ id: 'a', prazo: '2026-12-12', atrasada: true }),
      acao({ id: 'b', prazo: HOJE }),
      acao({ id: 'c', prazo: '2026-12-17' }),
      acao({ id: 'd', prazo: '2026-12-18' }),
      acao({ id: 'e', prazo: '2026-12-21' }), // depois da sexta
      acao({ id: 'f', prazo: null }),
    ];
    const concluidas = [
      acao({ id: 'g', status: 'FEITA', feita_em: new Date(2026, 11, 14, 10, 0).toISOString() }),
      acao({ id: 'h', status: 'FEITA', feita_em: new Date(2026, 11, 13, 18, 0).toISOString() }), // domingo anterior
      acao({ id: 'i', status: 'CANCELADA', feita_em: new Date(2026, 11, 15, 8, 0).toISOString() }),
    ];
    expect(resumoSemana(abertas, concluidas, HOJE)).toEqual([
      { filtro: 'atrasadas', valor: 1, rotulo: 'atrasada' },
      { filtro: 'hoje', valor: 1, rotulo: 'hoje' },
      { filtro: 'ate_sexta', valor: 2, rotulo: 'até sexta' },
      { filtro: 'feitas', valor: 1, rotulo: 'feitas' },
    ]);
    expect(abertas.filter((a) => noFiltroSemana(a, 'ate_sexta', HOJE)).map((a) => a.id)).toEqual(['c', 'd']);
    expect(resumoSemana([], [], HOJE).map((c) => c.valor)).toEqual([0, 0, 0, 0]);
  });

  it('título do filtro ativo', () => {
    expect(tituloFiltroSemana('ate_sexta', 2)).toBe('Até sexta · 2');
    expect(tituloFiltroSemana('feitas', 3)).toBe('Feitas nesta semana · 3');
  });
});

describe('faixa "Sua semana" atrás de PLANO_ACAO_SUA_SEMANA (docs/189 §3)', () => {
  it('só aparece com o parâmetro ligado na empresa', () => {
    expect(suaSemanaLigada({ empresa: { plano_acao_sua_semana: true } })).toBe(true);
    expect(suaSemanaLigada({ empresa: { plano_acao_sua_semana: false } })).toBe(false);
    // API antiga (campo ausente) ou sem empresa: a tela de antes.
    expect(suaSemanaLigada({ empresa: {} })).toBe(false);
    expect(suaSemanaLigada({ empresa: null })).toBe(false);
    expect(suaSemanaLigada(null)).toBe(false);
  });
});
