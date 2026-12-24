import { AxiosError, AxiosHeaders } from 'axios';
import * as SecureStore from 'expo-secure-store';
import {
  __reiniciarVersaoMinimaParaTestes,
  carregarVersaoMinimaGuardada,
  compararVersoes,
  estaAbaixoDaMinima,
  normalizarVersao,
  obterEstadoVersaoMinima,
  registrarVersaoMinima,
  situacaoDaVersao,
  tentarAtualizarPorOta,
} from './versaoMinima';
import { destinoDaFalha } from './comunicados';

// docs/201 — versão mínima do app: comparação, bloqueio só com a mínima do servidor, aviso offline
// pela guardada, OTA antes da instrução e fila preservada no 426.

const mockGuardado = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn((k: string) => Promise.resolve(mockGuardado.get(k) ?? null)),
  setItemAsync: jest.fn((k: string, v: string) => {
    mockGuardado.set(k, v);
    return Promise.resolve();
  }),
  deleteItemAsync: jest.fn((k: string) => {
    mockGuardado.delete(k);
    return Promise.resolve();
  }),
}));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({ deleteAsync: jest.fn(() => Promise.resolve()) }));

beforeEach(() => {
  mockGuardado.clear();
  jest.clearAllMocks();
  __reiniciarVersaoMinimaParaTestes();
});

function erroHttp(status: number): AxiosError {
  return new AxiosError('x', 'ERR', undefined, undefined, { status, statusText: '', headers: {}, config: { headers: new AxiosHeaders() }, data: {} });
}

describe('comparação', () => {
  it('compara por número, não por texto', () => {
    expect(compararVersoes('1.10.0', '1.9.0')).toBeGreaterThan(0);
    expect(compararVersoes('1.4.9', '1.5.0')).toBeLessThan(0);
    expect(compararVersoes('1.4.0', '1.4.0')).toBe(0);
  });

  it('"0.0.0", vazio e lixo = sem mínima; "1.4" vale 1.4.0', () => {
    expect(normalizarVersao('0.0.0')).toBeNull();
    expect(normalizarVersao('')).toBeNull();
    expect(normalizarVersao('1.2.3-beta')).toBeNull();
    expect(normalizarVersao('1.4')).toBe('1.4.0');
    expect(estaAbaixoDaMinima('0.0.1', null)).toBe(false);
    expect(estaAbaixoDaMinima('1.4.0', '1.4')).toBe(false);
    expect(estaAbaixoDaMinima('1.4.9', '1.5.0')).toBe(true);
    expect(estaAbaixoDaMinima('lixo', '1.0.0')).toBe(true);
  });
});

describe('quando bloqueia', () => {
  it('mínima vazia (como hoje): nunca bloqueia', () => {
    registrarVersaoMinima('0.0.0');
    expect(situacaoDaVersao('0.0.1', obterEstadoVersaoMinima())).toBe('LIBERADO');
  });

  it('mínima dita pelo servidor agora: bloqueia abaixo dela e guarda no aparelho', async () => {
    registrarVersaoMinima('1.5.0', 'Esta versão do app não é mais aceita.');
    expect(situacaoDaVersao('1.4.9', obterEstadoVersaoMinima())).toBe('BLOQUEADO');
    expect(situacaoDaVersao('1.5.0', obterEstadoVersaoMinima())).toBe('LIBERADO');
    expect(obterEstadoVersaoMinima().motivo).toBe('Esta versão do app não é mais aceita.');
    await Promise.resolve();
    expect(mockGuardado.get('horus.versaoMinima')).toBe('1.5.0');
  });

  it('sem internet não trava: a mínima guardada só avisa', async () => {
    mockGuardado.set('horus.versaoMinima', '1.5.0');
    await carregarVersaoMinimaGuardada();
    expect(obterEstadoVersaoMinima()).toEqual({ minima: '1.5.0', confirmadaOnline: false, motivo: null });
    expect(situacaoDaVersao('1.4.9', obterEstadoVersaoMinima())).toBe('AVISO_OFFLINE');
  });

  it('o servidor vence a guardada (inclusive para baixar a mínima)', async () => {
    mockGuardado.set('horus.versaoMinima', '1.5.0');
    await carregarVersaoMinimaGuardada();
    registrarVersaoMinima('0.0.0');
    expect(situacaoDaVersao('1.4.9', obterEstadoVersaoMinima())).toBe('LIBERADO');
    await Promise.resolve();
    expect(mockGuardado.has('horus.versaoMinima')).toBe(false);
    // Carregar a guardada depois da resposta do servidor não volta atrás.
    mockGuardado.set('horus.versaoMinima', '9.0.0');
    await carregarVersaoMinimaGuardada();
    expect(obterEstadoVersaoMinima().minima).toBeNull();
  });

  it('resposta sem o cabeçalho (API antiga) não mexe no que se sabe', () => {
    registrarVersaoMinima('1.5.0');
    registrarVersaoMinima(undefined);
    expect(obterEstadoVersaoMinima().minima).toBe('1.5.0');
  });
});

describe('abaixo da mínima: OTA primeiro', () => {
  it('com OTA para este APK: baixa e recarrega', async () => {
    const recarregar = jest.fn(() => Promise.resolve());
    await expect(tentarAtualizarPorOta({ otaNoBuild: () => true, baixarOta: () => Promise.resolve(true), recarregar })).resolves.toBe('RECARREGANDO');
    expect(recarregar).toHaveBeenCalledTimes(1);
  });

  it('sem OTA novo (APK de runtime antigo): fica na instrução, sem recarregar', async () => {
    const recarregar = jest.fn(() => Promise.resolve());
    await expect(tentarAtualizarPorOta({ otaNoBuild: () => true, baixarOta: () => Promise.resolve(false), recarregar })).resolves.toBe('SEM_ATUALIZACAO');
    expect(recarregar).not.toHaveBeenCalled();
  });

  it('build sem expo-updates (Expo Go / dev): nem tenta', async () => {
    const baixarOta = jest.fn(() => Promise.resolve(true));
    await expect(tentarAtualizarPorOta({ otaNoBuild: () => false, baixarOta, recarregar: jest.fn() })).resolves.toBe('SEM_OTA_NO_BUILD');
    expect(baixarOta).not.toHaveBeenCalled();
  });

  it('falha ao recarregar: volta para a instrução', async () => {
    await expect(
      tentarAtualizarPorOta({ otaNoBuild: () => true, baixarOta: () => Promise.resolve(true), recarregar: () => Promise.reject(new Error('x')) }),
    ).resolves.toBe('FALHOU_AO_RECARREGAR');
  });
});

describe('fila preservada no 426', () => {
  it('ehErroTransitorio: o 426 fica na fila (as outras recusas 4xx continuam recusa)', () => {
    const { ehErroTransitorio } = jest.requireActual<typeof import('./db/database')>('./db/database');
    expect(ehErroTransitorio(erroHttp(426))).toBe(true);
    expect(ehErroTransitorio(erroHttp(422))).toBe(false);
    expect(ehErroTransitorio(erroHttp(503))).toBe(true);
  });

  it('ações de comunicado/material/notificação: 426 tenta de novo, não descarta', () => {
    expect(destinoDaFalha(426)).toBe('TENTAR_DE_NOVO');
    expect(destinoDaFalha(422)).toBe('DESCARTAR');
  });

  it('não apaga nada do aparelho ao bloquear', () => {
    registrarVersaoMinima('9.0.0');
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
  });
});
