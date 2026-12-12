import { requireOptionalNativeModule } from 'expo';

// Câmera do leitor de código de barras (docs/170). O expo-camera é módulo nativo: só existe no APK
// gerado a partir da branch do build nativo. O pacote JS chama o módulo nativo já no `import` e
// quebraria o app num binário sem ele (APK antigo, Expo Go sem o módulo). Por isso ele é carregado
// só aqui, sob demanda, depois de conferir que o módulo nativo existe; sem ele, o botão do leitor
// não aparece e a busca digitada segue como antes.

export type ModuloCamera = typeof import('expo-camera');

let carregado: ModuloCamera | null | undefined;

export function cameraNativaDisponivel(): boolean {
  try {
    return requireOptionalNativeModule('ExpoCamera') != null;
  } catch {
    return false;
  }
}

/** O expo-camera, ou null se o aparelho não tem o módulo nativo. Carrega uma vez só. */
export function carregarCamera(): ModuloCamera | null {
  if (carregado !== undefined) return carregado;
  if (!cameraNativaDisponivel()) {
    carregado = null;
    return carregado;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    carregado = require('expo-camera') as ModuloCamera;
  } catch {
    carregado = null;
  }
  return carregado;
}
