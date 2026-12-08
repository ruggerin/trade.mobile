import {
  aConfirmarAoAbrir,
  aplicarAcoesLocais,
  contarNaoLidos,
  descricaoDoAnexo,
  destinoDaFalha,
  filtrarCaixa,
  nomeArquivoLocal,
  quandoComHora,
  quandoCurto,
  resumoDoTexto,
  seloDoComunicado,
  tipoDoAnexo,
  trocarNaCaixa,
  type Comunicado,
} from './comunicados';

// docs/159 — regras da caixa de comunicados, do sino e do comunicado que pede confirmação antes do Início.

function comunicado(id: string, extra: Partial<Comunicado> = {}): Comunicado {
  const base: Comunicado = {
    id,
    titulo: `Comunicado ${id}`,
    texto: 'Texto',
    prioridade: 'NORMAL',
    exige_confirmacao: false,
    vigente: true,
    vigencia_inicio: null,
    vigencia_fim: null,
    publicado_em: '2026-12-07T10:00:00Z',
    autor: { nome: 'Paulo' },
    anexo: null,
    lido_em: null,
    confirmado_em: null,
    pendente: true,
  };
  const c = { ...base, ...extra };
  return { ...c, pendente: extra.pendente ?? (c.lido_em === null || (c.exige_confirmacao && c.confirmado_em === null)) };
}

describe('aplicarAcoesLocais', () => {
  it('lido e confirmado feitos sem internet valem por cima da lista guardada', () => {
    const lista = [comunicado('a'), comunicado('b', { exige_confirmacao: true }), comunicado('c')];
    const r = aplicarAcoesLocais(lista, [
      { comunicadoId: 'a', acao: 'LIDO', em: '2026-12-08T08:00:00Z' },
      { comunicadoId: 'b', acao: 'CONFIRMAR', em: '2026-12-08T08:02:00Z' },
    ]);
    expect(r[0]).toMatchObject({ lido_em: '2026-12-08T08:00:00Z', pendente: false });
    // Confirmar também marca como lido.
    expect(r[1]).toMatchObject({ lido_em: '2026-12-08T08:02:00Z', confirmado_em: '2026-12-08T08:02:00Z', pendente: false });
    expect(r[2]).toBe(lista[2]);
  });

  it('a hora do servidor fica; confirmar o que não pede confirmação só marca lido', () => {
    const lista = [comunicado('a', { lido_em: '2026-12-07T11:00:00Z' }), comunicado('b')];
    const r = aplicarAcoesLocais(lista, [
      { comunicadoId: 'a', acao: 'LIDO', em: '2026-12-08T08:00:00Z' },
      { comunicadoId: 'b', acao: 'CONFIRMAR', em: '2026-12-08T08:00:00Z' },
    ]);
    expect(r[0].lido_em).toBe('2026-12-07T11:00:00Z');
    expect(r[1]).toMatchObject({ lido_em: '2026-12-08T08:00:00Z', confirmado_em: null, pendente: false });
  });

  it('lido sem confirmar continua pendente quando exige confirmação', () => {
    const r = aplicarAcoesLocais([comunicado('a', { exige_confirmacao: true })], [{ comunicadoId: 'a', acao: 'LIDO', em: '2026-12-08T08:00:00Z' }]);
    expect(r[0]).toMatchObject({ lido_em: '2026-12-08T08:00:00Z', confirmado_em: null, pendente: true });
  });
});

describe('sino e confirmação ao abrir', () => {
  it('o sino conta só os vigentes não lidos', () => {
    const lista = [comunicado('a'), comunicado('b', { lido_em: '2026-12-07T11:00:00Z' }), comunicado('c', { vigente: false })];
    expect(contarNaoLidos(lista)).toBe(1);
  });

  it('antes do Início: vigentes que exigem confirmação e não foram confirmados, importantes primeiro', () => {
    const lista = [
      comunicado('normal-antigo', { exige_confirmacao: true, publicado_em: '2026-12-01T10:00:00Z' }),
      comunicado('importante', { exige_confirmacao: true, prioridade: 'IMPORTANTE', publicado_em: '2026-12-07T10:00:00Z' }),
      comunicado('ja-confirmado', { exige_confirmacao: true, lido_em: '2026-12-07T11:00:00Z', confirmado_em: '2026-12-07T11:00:00Z' }),
      comunicado('vencido', { exige_confirmacao: true, vigente: false }),
      comunicado('sem-confirmacao'),
      comunicado('normal-novo', { exige_confirmacao: true, publicado_em: '2026-12-05T10:00:00Z' }),
    ];
    expect(aConfirmarAoAbrir(lista).map((c) => c.id)).toEqual(['importante', 'normal-antigo', 'normal-novo']);
  });
});

describe('filtrarCaixa', () => {
  const lista = [
    comunicado('lido', { lido_em: '2026-12-03T10:00:00Z', publicado_em: '2026-12-03T10:00:00Z' }),
    comunicado('novo', { publicado_em: '2026-12-07T10:00:00Z' }),
    comunicado('importante', { prioridade: 'IMPORTANTE', publicado_em: '2026-12-06T10:00:00Z' }),
    comunicado('falta-confirmar', { exige_confirmacao: true, lido_em: '2026-12-07T09:00:00Z' }),
    comunicado('vencido', { vigente: false, publicado_em: '2026-11-01T10:00:00Z' }),
  ];

  it('"Não lidos" mostra só os vigentes sem ler (mesma conta do sino), importantes primeiro', () => {
    expect(filtrarCaixa(lista, 'NAO_LIDOS').map((c) => c.id)).toEqual(['importante', 'novo']);
    // O número do filtro bate com o do sino (revisão docs/159).
    expect(filtrarCaixa(lista, 'NAO_LIDOS')).toHaveLength(contarNaoLidos(lista));
  });

  it('"Todos" inclui lidos e o histórico', () => {
    expect(filtrarCaixa(lista, 'TODOS').map((c) => c.id)).toEqual(['importante', 'novo', 'vencido', 'falta-confirmar', 'lido']);
  });
});

describe('textos', () => {
  const agora = new Date(2026, 11, 8, 9, 0);

  it('quando: hoje com hora, ontem e data curta', () => {
    expect(quandoCurto(new Date(2026, 11, 8, 7, 30).toISOString(), agora)).toBe('hoje 07:30');
    expect(quandoCurto(new Date(2026, 11, 7, 18, 0).toISOString(), agora)).toBe('ontem');
    expect(quandoCurto(new Date(2026, 11, 3, 10, 0).toISOString(), agora)).toBe('03/12');
    expect(quandoCurto(null, agora)).toBe('');
    expect(quandoComHora(new Date(2026, 11, 8, 8, 2).toISOString(), agora)).toBe('hoje às 08:02');
    expect(quandoComHora(new Date(2026, 11, 1, 8, 2).toISOString(), agora)).toBe('01/12 às 08:02');
  });

  it('selo do cartão (protótipo): Não lido, Falta confirmar, Lido 03/12, Confirmado 01/12', () => {
    expect(seloDoComunicado(comunicado('a'), agora)).toEqual({ texto: 'Não lido', tom: 'pendente' });
    expect(seloDoComunicado(comunicado('b', { exige_confirmacao: true, lido_em: new Date(2026, 11, 8, 8).toISOString() }), agora)).toEqual({ texto: 'Falta confirmar', tom: 'pendente' });
    expect(seloDoComunicado(comunicado('c', { lido_em: new Date(2026, 11, 3, 10).toISOString() }), agora)).toEqual({ texto: 'Lido 03/12', tom: 'feito' });
    expect(seloDoComunicado(comunicado('d', { exige_confirmacao: true, lido_em: new Date(2026, 11, 1, 10).toISOString(), confirmado_em: new Date(2026, 11, 1, 10).toISOString() }), agora)).toEqual({ texto: 'Confirmado 01/12', tom: 'feito' });
    expect(seloDoComunicado(comunicado('e', { lido_em: new Date(2026, 11, 8, 8).toISOString() }), agora).texto).toBe('Lido hoje');
  });

  it('resumo: primeira linha com texto, cortada', () => {
    expect(resumoDoTexto('\n  Pedidos depois das 16h saem amanhã.\nSegunda linha')).toBe('Pedidos depois das 16h saem amanhã.');
    expect(resumoDoTexto('x'.repeat(200), 10)).toBe(`${'x'.repeat(9)}…`);
  });

  it('anexo: tipo, descrição e nome do arquivo guardado', () => {
    const pdf = { nome: 'Horários.pdf', mime: 'application/pdf', tamanho: 1_258_291, url: 'https://x/api/comunicados/u/anexo' };
    expect(tipoDoAnexo(pdf)).toBe('PDF');
    expect(tipoDoAnexo({ ...pdf, mime: 'image/png' })).toBe('Imagem');
    expect(tipoDoAnexo(null)).toBeNull();
    expect(descricaoDoAnexo(pdf)).toBe('PDF · 1,2 MB');
    expect(descricaoDoAnexo({ ...pdf, mime: 'image/jpeg', tamanho: 300_000 })).toBe('Imagem · 293 KB');
    expect(nomeArquivoLocal('9b2f-1c/../x', pdf)).toBe('9b2f-1cx.pdf');
    expect(nomeArquivoLocal('abc', { ...pdf, mime: 'image/webp' })).toBe('abc.webp');
  });
});

describe('destinoDaFalha', () => {
  it('rede, 5xx e sessão: tenta de novo; 404 e 422: descarta', () => {
    expect(destinoDaFalha(null)).toBe('TENTAR_DE_NOVO');
    expect(destinoDaFalha(503)).toBe('TENTAR_DE_NOVO');
    expect(destinoDaFalha(401)).toBe('TENTAR_DE_NOVO');
    expect(destinoDaFalha(404)).toBe('DESCARTAR');
    expect(destinoDaFalha(422)).toBe('DESCARTAR');
  });
});

describe('trocarNaCaixa', () => {
  it('troca só a linha devolvida pelo servidor e mantém o resto da caixa guardada', () => {
    const caixa = { habilitado: true, comunicados: [comunicado('a', { exige_confirmacao: true }), comunicado('b')] };
    const confirmado = comunicado('a', { exige_confirmacao: true, lido_em: '2026-12-08T10:00:00Z', confirmado_em: '2026-12-08T10:00:00Z', pendente: false });
    const nova = trocarNaCaixa(caixa, confirmado);
    expect(nova.comunicados[0]).toBe(confirmado);
    expect(nova.comunicados[1]).toBe(caixa.comunicados[1]);
    expect(nova.habilitado).toBe(true);
    expect(aConfirmarAoAbrir(nova.comunicados)).toHaveLength(0);
  });
});
