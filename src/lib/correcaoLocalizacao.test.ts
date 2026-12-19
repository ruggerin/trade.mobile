import type { CorrecaoLocalizacao, EstadoCorrecaoLoja } from './api/correcoesLocalizacao';
import { avaliarLeitura, caminhoDaCorrecao, correcaoFoiAplicada, correcaoHabilitada, motivosDaLoja, raioDoCheckinNaLoja, textoConfianca, podePedirCorrecao, precisaoMaximaMetros, situacaoLocalizacao, textoDistancia } from './correcaoLocalizacao';
import type { CorrecaoLocal } from './db/filaCorrecoesLocalizacao';

// docs/151 — regras da correção de localização no app.

const p = (chave: string, valor: string, ativo = true) => ({ chave, valor, ativo });

describe('parâmetros', () => {
  it('desligado por padrão: ausente, inativo ou false', () => {
    expect(correcaoHabilitada([])).toBe(false);
    expect(correcaoHabilitada([p('LOJA_CORRECAO_LOCALIZACAO', 'true', false)])).toBe(false);
    expect(correcaoHabilitada([p('LOJA_CORRECAO_LOCALIZACAO', 'false')])).toBe(false);
    expect(correcaoHabilitada([p('LOJA_CORRECAO_LOCALIZACAO', 'true')])).toBe(true);
  });

  it('precisão: padrão 30, entre 5 e 200', () => {
    expect(precisaoMaximaMetros([])).toBe(30);
    expect(precisaoMaximaMetros([p('LOJA_CORRECAO_LOCALIZACAO_PRECISAO_METROS', '50')])).toBe(50);
    expect(precisaoMaximaMetros([p('LOJA_CORRECAO_LOCALIZACAO_PRECISAO_METROS', '1')])).toBe(5);
    expect(precisaoMaximaMetros([p('LOJA_CORRECAO_LOCALIZACAO_PRECISAO_METROS', '999')])).toBe(200);
    expect(precisaoMaximaMetros([p('LOJA_CORRECAO_LOCALIZACAO_PRECISAO_METROS', 'abc')])).toBe(30);
  });
});

describe('avaliarLeitura', () => {
  it('só aceita leitura nova com a precisão da empresa', () => {
    expect(avaliarLeitura(null, 30).ok).toBe(false);
    expect(avaliarLeitura({ latitude: -3.1, longitude: -60, precisaoMetros: 6, aproximada: true }, 30).ok).toBe(false);
    expect(avaliarLeitura({ latitude: -3.1, longitude: -60, precisaoMetros: null }, 30).ok).toBe(false);
    expect(avaliarLeitura({ latitude: 0, longitude: 0, precisaoMetros: 5 }, 30).ok).toBe(false);
    const ruim = avaliarLeitura({ latitude: -3.1, longitude: -60, precisaoMetros: 44.2 }, 30);
    expect(ruim).toEqual({ ok: false, mensagem: expect.stringContaining('Precisão de 45 m: precisa ser de até 30 m') });
    expect(avaliarLeitura({ latitude: -3.1, longitude: -60, precisaoMetros: 6 }, 30)).toEqual({ ok: true });
  });
});

it('motivos: loja sem localização começa por "Cliente sem localização"', () => {
  expect(motivosDaLoja(true)).toEqual(['PINO_ERRADO', 'MUDOU_ENDERECO', 'ENTRADA_OUTRA_RUA', 'OUTRO']);
  expect(motivosDaLoja(false)[0]).toBe('SEM_LOCALIZACAO');
});

it('textoDistancia', () => {
  expect(textoDistancia(380.4)).toBe('380 m');
  expect(textoDistancia(1234)).toBe('1,2 km');
});

describe('situacaoLocalizacao', () => {
  const correcao = (extra: Partial<CorrecaoLocalizacao>) => ({ id: 'c1', status: 'PENDENTE', motivo: 'PINO_ERRADO', motivo_rotulo: 'Pino no lugar errado', eu_pedi: true, motivo_recusa: null, ...extra }) as CorrecaoLocalizacao;
  const estado = (extra: Partial<EstadoCorrecaoLoja>) => ({ habilitado: true, precisao_maxima_metros: 30, motivos: [], pendente: null, historico: [], ...extra }) as EstadoCorrecaoLoja;
  const local = (status: CorrecaoLocal['status'], erro: string | null = null) => ({ id: 'l1', status, erro }) as CorrecaoLocal;

  it('no celular vem antes do servidor; recusa no envio mostra o motivo', () => {
    expect(situacaoLocalizacao(true, estado({}), [local('ERRO', 'Este cliente já tem uma correção')]).tipo).toBe('erro_envio');
    const naFila = situacaoLocalizacao(true, null, [local('PENDENTE')]);
    expect(naFila.tipo).toBe('na_fila');
    expect(podePedirCorrecao(naFila)).toBe(false);
  });

  it('pendente com o gestor não deixa pedir outra; recusada mostra o motivo e deixa', () => {
    const pendente = situacaoLocalizacao(true, estado({ pendente: correcao({}) }), []);
    expect(pendente.tipo).toBe('pendente');
    expect(podePedirCorrecao(pendente)).toBe(false);

    const recusada = situacaoLocalizacao(true, estado({ historico: [correcao({ status: 'RECUSADA', motivo_recusa: 'O ponto atual está certo' })] }), []);
    expect(recusada).toMatchObject({ tipo: 'recusada', texto: 'Correção recusada: O ponto atual está certo' });
    expect(podePedirCorrecao(recusada)).toBe(true);
  });

  it('sem nada: no mapa ou sem localização', () => {
    expect(situacaoLocalizacao(true, estado({}), []).tipo).toBe('ok');
    expect(situacaoLocalizacao(false, undefined, []).tipo).toBe('sem_localizacao');
  });
});

describe('textoConfianca (docs/185 §2.4)', () => {
  it('confirmada: a origem e a data', () => {
    expect(textoConfianca('2026-12-18T12:00:00Z', 'CHECKIN')).toMatchObject({ confirmada: true, titulo: 'Coordenada confirmada' });
  });
  it('não confirmada do ERP: confirma no primeiro check-in no raio', () => {
    expect(textoConfianca(null, null).texto).toBe('Veio do ERP. Confirma no primeiro check-in dentro do raio.');
  });
  it('ponto capturado no check-in (CAPTURAR): não promete confirmar pelo check-in', () => {
    expect(textoConfianca(null, null, { capturadaNoCheckin: true }).texto).toBe('Veio do GPS de um check-in, ainda a conferir. O check-in não confirma: só a correção na porta da loja ou o admin.');
  });
  it('raio sem limite: não promete confirmar pelo check-in', () => {
    expect(textoConfianca(null, null, { raioSemLimite: true }).texto).toContain('Sem raio de check-in na empresa, o check-in não confirma');
  });
});

describe('correcaoFoiAplicada', () => {
  it('só na hora e com o código mudam a loja na resposta', () => {
    expect(correcaoFoiAplicada('APLICADA')).toBe(true);
    expect(correcaoFoiAplicada('APROVADA_CODIGO')).toBe(true);
    expect(correcaoFoiAplicada('PENDENTE')).toBe(false);
    expect(correcaoFoiAplicada(undefined)).toBe(false);
  });
});

describe('raioDoCheckinNaLoja (cerca travada, docs/185 §2.6)', () => {
  const CERCA = { chave: 'CERCA_LOJA_CONFIRMADA', valor: 'true', ativo: true };
  it('cerca desligada ou loja não confirmada: o raio da empresa', () => {
    expect(raioDoCheckinNaLoja(Infinity, [], true)).toEqual({ raio: Infinity, cerca: false });
    expect(raioDoCheckinNaLoja(Infinity, [CERCA], false)).toEqual({ raio: Infinity, cerca: false });
    expect(raioDoCheckinNaLoja(150, [{ ...CERCA, ativo: false }], true)).toEqual({ raio: 150, cerca: false });
  });
  it('cerca em loja confirmada: o "sem limite" vira o número guardado, ou 200 m', () => {
    expect(raioDoCheckinNaLoja(Infinity, [CERCA, { chave: 'CHECKIN_RAIO_METROS', valor: '120', ativo: false }], true)).toEqual({ raio: 120, cerca: true });
    expect(raioDoCheckinNaLoja(Infinity, [CERCA], true)).toEqual({ raio: 200, cerca: true });
    expect(raioDoCheckinNaLoja(80, [CERCA], true)).toEqual({ raio: 80, cerca: true });
  });
});

describe('caminhoDaCorrecao (docs/185 §4)', () => {
  const NA_HORA = { habilitado: true, vezes_por_loja: 1, vezes_usadas: 0, vez_disponivel: true, distancia_maxima_metros: 5000, ultima: null };
  const estado = (naHora: Partial<typeof NA_HORA> & { sem_vez_motivo?: 'VEZ_USADA' | 'CONFIRMADA_ADMIN' | null }) =>
    ({ na_hora: { ...NA_HORA, ...naHora } }) as unknown as EstadoCorrecaoLoja;

  it('vez livre e perto: na hora; longe demais: pelo admin', () => {
    expect(caminhoDaCorrecao(estado({}), 800)).toEqual({ tipo: 'na_hora' });
    expect(caminhoDaCorrecao(estado({}), 6000)).toMatchObject({ tipo: 'admin', motivo: 'distancia' });
  });

  it('loja conferida pelo admin: pelo admin, sem dizer que o app já corrigiu', () => {
    const caminho = caminhoDaCorrecao(estado({ vez_disponivel: false, sem_vez_motivo: 'CONFIRMADA_ADMIN' }), 100);
    expect(caminho).toMatchObject({ tipo: 'admin', motivo: 'vez_usada' });
    expect(caminho.tipo === 'admin' && caminho.texto).toContain('conferida pelo admin');
  });

  it('vez usada: diz quem corrigiu', () => {
    const caminho = caminhoDaCorrecao(estado({ vez_disponivel: false, vezes_usadas: 1, sem_vez_motivo: 'VEZ_USADA', ultima: { por: { id: 'u', nome: 'Bruno' }, em: null } } as never), 100);
    expect(caminho.tipo === 'admin' && caminho.texto).toContain('já foi corrigida pelo app (Bruno)');
  });
});
