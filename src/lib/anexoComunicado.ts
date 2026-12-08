import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Linking, Platform } from 'react-native';
import { tokenStorage } from './auth/tokenStorage';
import { nomeArquivoLocal, type AnexoComunicado } from './comunicados';
import { headersAutenticados } from './seguranca/chaveAparelho';

// Anexo do comunicado (imagem ou PDF, docs/155) guardado no aparelho (docs/159): baixado uma vez com
// o token (a URL exige autenticação) para a pasta do app, abre sem internet daí em diante. Sem
// dependência nativa nova: expo-file-system e expo-intent-launcher já estão no APK.

const PASTA = `${FileSystem.documentDirectory ?? ''}comunicados/`;

export function caminhoLocal(comunicadoId: string, anexo: AnexoComunicado): string {
  return `${PASTA}${nomeArquivoLocal(comunicadoId, anexo)}`;
}

/** Caminho do arquivo se já foi baixado, senão null. */
export async function anexoBaixado(comunicadoId: string, anexo: AnexoComunicado): Promise<string | null> {
  const destino = caminhoLocal(comunicadoId, anexo);
  const info = await FileSystem.getInfoAsync(destino).catch(() => null);
  return info?.exists && (info.size ?? 0) > 0 ? destino : null;
}

/** Baixa (se ainda não tem) e devolve o caminho local. Erro = sem rede ou recusado. */
export async function baixarAnexo(comunicadoId: string, anexo: AnexoComunicado): Promise<string> {
  const existente = await anexoBaixado(comunicadoId, anexo);
  if (existente) return existente;
  const token = await tokenStorage.get();
  if (!token) throw new Error('Sessão encerrada.');
  await FileSystem.makeDirectoryAsync(PASTA, { intermediates: true }).catch(() => {});
  const destino = caminhoLocal(comunicadoId, anexo);
  // Baixa num temporário e só renomeia completo: download que cai no meio não vira arquivo "baixado".
  const temporario = `${destino}.parcial`;
  const r = await FileSystem.downloadAsync(anexo.url, temporario, { headers: await headersAutenticados(anexo.url, token) });
  if (r.status !== 200) {
    await FileSystem.deleteAsync(temporario, { idempotent: true }).catch(() => {});
    throw new Error(`HTTP ${r.status}`);
  }
  await FileSystem.moveAsync({ from: temporario, to: destino });
  return destino;
}

/**
 * Abre o arquivo local no leitor do aparelho. Android: content:// do FileProvider do
 * expo-file-system + ACTION_VIEW (o leitor de PDF/galeria abre sem internet). iOS: o sistema abre o
 * arquivo local.
 */
export async function abrirArquivoLocal(caminho: string, mime: string): Promise<void> {
  if (Platform.OS === 'android') {
    const contentUri = await FileSystem.getContentUriAsync(caminho);
    // flags 1 = FLAG_GRANT_READ_URI_PERMISSION: o leitor de PDF precisa ler o arquivo do app.
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: contentUri, flags: 1, type: mime });
    return;
  }
  await Linking.openURL(caminho);
}

/** Apaga os anexos guardados (logout/troca de usuário não precisa: o nome é o uuid do comunicado). */
export async function apagarAnexosGuardados(): Promise<void> {
  await FileSystem.deleteAsync(PASTA, { idempotent: true }).catch(() => {});
}
