import type { CorrecaoLocalizacao, EstadoCorrecaoLoja } from './api/correcoesLocalizacao';
import { avaliarLeitura, correcaoHabilitada, motivosDaLoja, podePedirCorrecao, precisaoMaximaMetros, situacaoLocalizacao, textoDistancia } from './correcaoLocalizacao';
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
