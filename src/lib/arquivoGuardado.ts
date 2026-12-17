import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Linking, Platform } from 'react-native';
import { tokenStorage } from './auth/tokenStorage';
import { headersAutenticados } from './seguranca/chaveAparelho';

// Arquivo de rota autenticada guardado na pasta do app (docs/159; Material de apoio, tarefa #604):
// baixado uma vez com o token, abre sem internet daí em diante. Usado pelo anexo de comunicado
// (lib/anexoComunicado.ts) e pelo material de apoio (lib/arquivoMaterial.ts). Sem dependência
// nativa nova: expo-file-system e expo-intent-launcher já estão no APK.

/** Pasta dentro do documentDirectory, sempre terminada em "/". */
export function pastaDoApp(nome: string): string {
  return `${FileSystem.documentDirectory ?? ''}${nome}/`;
}

/** Caminho do arquivo se já foi baixado (e não está vazio), senão null. */
export async function arquivoGuardado(pasta: string, nome: string): Promise<string | null> {
  const destino = `${pasta}${nome}`;
  const info = await FileSystem.getInfoAsync(destino).catch(() => null);
  return info?.exists && (info.size ?? 0) > 0 ? destino : null;
}

/**
 * Baixa (se ainda não tem) e devolve o caminho local. Erro = sem rede ou recusado. Baixa num
 * temporário `.parcial` e só renomeia completo: download que cai no meio não vira arquivo "baixado".
 * `aoProgredir` recebe de 0 a 1 quando o servidor informa o tamanho.
 */
export async function baixarArquivo(pasta: string, nome: string, url: string, aoProgredir?: (fracao: number) => void): Promise<string> {
  const existente = await arquivoGuardado(pasta, nome);
  if (existente) return existente;
  const token = await tokenStorage.get();
  if (!token) throw new Error('Sessão encerrada.');
  await FileSystem.makeDirectoryAsync(pasta, { intermediates: true }).catch(() => {});
  const destino = `${pasta}${nome}`;
  const temporario = `${destino}.parcial`;
  const headers = await headersAutenticados(url, token);
  let status: number | undefined;
  if (aoProgredir) {
    const download = FileSystem.createDownloadResumable(url, temporario, { headers }, (p) => {
      if (p.totalBytesExpectedToWrite > 0) aoProgredir(Math.min(1, p.totalBytesWritten / p.totalBytesExpectedToWrite));
    });
    status = (await download.downloadAsync())?.status;
  } else {
    status = (await FileSystem.downloadAsync(url, temporario, { headers })).status;
  }
  if (status !== 200) {
    await FileSystem.deleteAsync(temporario, { idempotent: true }).catch(() => {});
    throw new Error(`HTTP ${status ?? 'sem resposta'}`);
  }
  await FileSystem.moveAsync({ from: temporario, to: destino });
  return destino;
}

/** Apaga um arquivo guardado (some do "No celular"). */
export async function apagarArquivo(pasta: string, nome: string): Promise<void> {
  await FileSystem.deleteAsync(`${pasta}${nome}`, { idempotent: true }).catch(() => {});
}

/** Nomes dos arquivos da pasta (vazio se ela não existe). */
export async function listarArquivos(pasta: string): Promise<string[]> {
  return FileSystem.readDirectoryAsync(pasta).catch(() => []);
}

/** Apaga a pasta inteira. */
export async function apagarPasta(pasta: string): Promise<void> {
  await FileSystem.deleteAsync(pasta, { idempotent: true }).catch(() => {});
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
