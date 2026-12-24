import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

// docs/201 — "Atualize o Horus": tenta o OTA primeiro; sem OTA, mostra o motivo, a instrução e que a
// fila continua guardada (nada é apagado).

let mockTemOta = true;
let mockBaixou = true;
const mockRecarregar = jest.fn(() => Promise.resolve());
const mockContar = jest.fn(() => Promise.resolve(2));

jest.mock('expo-updates', () => ({ reloadAsync: () => mockRecarregar() }));
jest.mock('../lib/atualizacao', () => ({
  atualizacaoDisponivelNoBuild: () => mockTemOta,
  baixarAtualizacaoSeHouver: () => Promise.resolve(mockBaixou),
}));
jest.mock('../lib/filaEnvio', () => ({ contarPendenciasEnvio: (...a: unknown[]) => mockContar(...(a as [])) }));
jest.mock('../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: { id: 'u1' } }) }));
jest.mock('../lib/versao', () => ({ VERSAO_APP: '1.4.0' }));
jest.mock('../lib/versaoMinima', () => ({
  ...jest.requireActual('../lib/versaoMinima'),
  useVersaoMinima: () => ({ minima: '1.5.0', confirmadaOnline: true, motivo: 'Esta versão do app não é mais aceita.' }),
}));

import { AtualizarAppScreen } from './BloqueioScreen';

jest.setTimeout(60_000);

function textos(arvore: ReactTestRenderer): string {
  return arvore.root
    .findAllByType(Text)
    .map((t) => [].concat(t.props.children).filter((c) => typeof c === 'string').join(''))
    .join(' | ');
}

async function montar(): Promise<ReactTestRenderer> {
  let arvore!: ReactTestRenderer;
  await act(async () => {
    arvore = create(<AtualizarAppScreen />);
  });
  await act(async () => {
    await Promise.resolve();
  });
  return arvore;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockTemOta = true;
  mockBaixou = true;
});

it('com OTA para este APK: baixa e recarrega sozinho', async () => {
  const arvore = await montar();
  expect(mockRecarregar).toHaveBeenCalledTimes(1);
  expect(textos(arvore)).toContain('Abrindo a versão nova');
});

it('sem OTA (APK antigo): motivo, versões, instrução e a fila guardada', async () => {
  mockBaixou = false;
  const arvore = await montar();
  expect(mockRecarregar).not.toHaveBeenCalled();
  const t = textos(arvore);
  expect(t).toContain('Esta versão do app não é mais aceita.');
  expect(t).toContain('Versão mínima: 1.5.0');
  expect(t).toContain('1.4.0');
  expect(t).toContain('2 visitas estão guardadas neste celular. Nada foi apagado');
  expect(mockContar).toHaveBeenCalledWith('u1');
});

it('build sem expo-updates: vai direto para a instrução', async () => {
  mockTemOta = false;
  const arvore = await montar();
  expect(mockRecarregar).not.toHaveBeenCalled();
  expect(textos(arvore)).toContain('Procurar atualização de novo');
});
