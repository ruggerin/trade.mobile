import * as SecureStore from 'expo-secure-store';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

/**
 * Versão mínima do app (docs/201, tarefa #55). A API diz a mínima que vale para a empresa (a maior
 * entre a do ambiente e o parâmetro APP_VERSAO_MINIMA) no cabeçalho X-App-Versao-Minima de toda
 * resposta, no corpo do 426 e em GET /app/versao-minima. O app compara com a própria versão (o
 * `version` do app.json, que sobe a cada OTA — lib/versao.ts).
 *
 * Regras:
 * - Abaixo da mínima informada AGORA pelo servidor: bloqueia (AuthContext.appDesatualizado →
 *   AtualizarAppScreen, que primeiro tenta baixar o OTA).
 * - Sem internet o app não sabe a mínima: NÃO bloqueia. A última mínima conhecida (guardada no
 *   aparelho) só serve para avisar (FaixaVersaoMinima).
 * - Nada local é apagado: a fila de envio fica guardada e vai depois de atualizar (o 426 conta como
 *   falha passageira em ehErroTransitorio/destinoDaFalha, nunca como recusa).
 */

const CHAVE_GUARDADA = 'horus.versaoMinima';

/** "0.0.0" (o que a API manda quando não há mínima), vazio ou fora do formato = sem mínima. */
export function normalizarVersao(valor: string | null | undefined): string | null {
  const texto = (valor ?? '').trim();
  if (!/^\d{1,4}(\.\d{1,4}){0,2}$/.test(texto)) return null;
  const partes = texto.split('.').map((p) => Number(p));
  while (partes.length < 3) partes.push(0);
  const normal = partes.join('.');
  return normal === '0.0.0' ? null : normal;
}

/** Negativo se a < b, zero se iguais, positivo se a > b ("1.10.0" > "1.9.0"). */
export function compararVersoes(a: string, b: string): number {
  const pa = a.split('.').map((p) => Number(p) || 0);
  const pb = b.split('.').map((p) => Number(p) || 0);
  for (let i = 0; i < 3; i++) {
    const diferenca = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diferenca !== 0) return diferenca;
  }
  return 0;
}

/** A versão do app está abaixo da mínima? Sem mínima, nunca. Versão ilegível conta como 0.0.0. */
export function estaAbaixoDaMinima(versaoApp: string, minima: string | null | undefined): boolean {
  const minimaNormal = normalizarVersao(minima);
  if (!minimaNormal) return false;
  return compararVersoes(normalizarVersao(versaoApp) ?? '0.0.0', minimaNormal) < 0;
}

export interface EstadoVersaoMinima {
  /** Última mínima conhecida (normalizada) ou null. */
  minima: string | null;
  /** true = veio do servidor nesta abertura do app; false = só a guardada no aparelho. */
  confirmadaOnline: boolean;
  /** Texto do servidor no 426 ("Esta versão do app não é mais aceita..."), se veio. */
  motivo: string | null;
}

let estado: EstadoVersaoMinima = { minima: null, confirmadaOnline: false, motivo: null };
const ouvintes = new Set<() => void>();

function publicar(novo: EstadoVersaoMinima): void {
  estado = novo;
  ouvintes.forEach((ouvinte) => ouvinte());
}

function assinar(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
}

export function obterEstadoVersaoMinima(): EstadoVersaoMinima {
  return estado;
}

export function useVersaoMinima(): EstadoVersaoMinima {
  return useSyncExternalStore(assinar, () => estado);
}

/**
 * Mínima que o servidor acabou de informar (cabeçalho ou corpo do 426). `undefined` = a resposta
 * não trouxe o cabeçalho (API antiga): não mexe no que já se sabe. Guarda no aparelho para o aviso
 * sem internet.
 */
export function registrarVersaoMinima(valor: string | null | undefined, motivo?: string | null): void {
  if (valor === undefined) return;
  const minima = normalizarVersao(valor);
  const novoMotivo = motivo ?? (minima === estado.minima ? estado.motivo : null);
  if (estado.confirmadaOnline && minima === estado.minima && novoMotivo === estado.motivo) return;
  const guardar = minima !== estado.minima || !estado.confirmadaOnline;
  publicar({ minima, confirmadaOnline: true, motivo: novoMotivo });
  if (guardar) {
    const gravacao = minima ? SecureStore.setItemAsync(CHAVE_GUARDADA, minima) : SecureStore.deleteItemAsync(CHAVE_GUARDADA);
    void gravacao.catch(() => {});
  }
}

/** Ao abrir o app: lê a última mínima guardada (só para o aviso offline). O servidor sempre vence. */
export async function carregarVersaoMinimaGuardada(): Promise<void> {
  try {
    const guardada = normalizarVersao(await SecureStore.getItemAsync(CHAVE_GUARDADA));
    if (!estado.confirmadaOnline) publicar({ minima: guardada, confirmadaOnline: false, motivo: null });
  } catch {
    // Sem leitura do aparelho: segue sem aviso.
  }
}

export type SituacaoVersao = 'LIBERADO' | 'AVISO_OFFLINE' | 'BLOQUEADO';

/**
 * O que fazer com a versão do app. Bloqueia só com a mínima dita pelo servidor nesta abertura;
 * a guardada (sem internet) só avisa.
 */
export function situacaoDaVersao(versaoApp: string, atual: EstadoVersaoMinima): SituacaoVersao {
  if (!estaAbaixoDaMinima(versaoApp, atual.minima)) return 'LIBERADO';
  return atual.confirmadaOnline ? 'BLOQUEADO' : 'AVISO_OFFLINE';
}

export interface DependenciasAtualizacao {
  otaNoBuild: () => boolean;
  baixarOta: () => Promise<boolean>;
  recarregar: () => Promise<void>;
}

export type ResultadoTentativaOta = 'RECARREGANDO' | 'SEM_OTA_NO_BUILD' | 'SEM_ATUALIZACAO' | 'FALHOU_AO_RECARREGAR';

/**
 * Primeiro passo do bloqueio: tentar o OTA (useBaixarAtualizacao/baixarAtualizacaoSeHouver, docs/107).
 * Se baixou, recarrega na hora: a tela de bloqueio já parou tudo, então não há formulário nem visita
 * para perder (a visita e a fila ficam no SQLite). Sem OTA para este APK (runtime antigo, Expo Go),
 * sobra a instrução de reinstalar.
 */
export async function tentarAtualizarPorOta(dep: DependenciasAtualizacao): Promise<ResultadoTentativaOta> {
  if (!dep.otaNoBuild()) return 'SEM_OTA_NO_BUILD';
  const baixou = await dep.baixarOta();
  if (!baixou) return 'SEM_ATUALIZACAO';
  try {
    await dep.recarregar();
    return 'RECARREGANDO';
  } catch {
    return 'FALHOU_AO_RECARREGAR';
  }
}

/**
 * Na tela "Atualize o Horus": a mínima ainda vale? O gestor pode ter baixado ou apagado a mínima
 * (ex.: digitou errado) depois que o celular travou; sem perguntar de novo, o celular só destravaria
 * fechando o app, e o rastreamento em segundo plano pode manter o app vivo. Destrava só quando o
 * servidor respondeu agora que esta versão NÃO está abaixo (o interceptor já guardou o cabeçalho).
 * Sem internet ou erro: continua travado (quem travou foi o servidor).
 */
export async function versaoLiberadaPeloServidor(
  consultar: () => Promise<{ abaixo_da_minima?: boolean } | null | undefined>,
  versaoApp: string,
): Promise<boolean> {
  try {
    const resposta = await consultar();
    if (!resposta || resposta.abaixo_da_minima !== false) return false;
    const atual = obterEstadoVersaoMinima();
    return atual.confirmadaOnline && situacaoDaVersao(versaoApp, atual) === 'LIBERADO';
  } catch {
    return false;
  }
}

/** De quanto em quanto tempo, no máximo, o app pergunta a mínima ao voltar para o primeiro plano. */
export const INTERVALO_CONSULTA_VERSAO_MS = 15 * 60 * 1000;

/**
 * Ao abrir: carrega a mínima guardada (aviso offline) e pergunta ao servidor; ao voltar para o
 * primeiro plano, pergunta de novo (no máximo a cada INTERVALO_CONSULTA_VERSAO_MS). Sem internet a
 * consulta falha calada e nada trava. `consultar` é injetado para não prender este módulo ao apiClient.
 */
export function useConferirVersaoMinima(consultar: () => Promise<unknown>): void {
  const ultima = useRef(0);

  useEffect(() => {
    function perguntar() {
      ultima.current = Date.now();
      void consultar().catch(() => {});
    }

    void carregarVersaoMinimaGuardada().finally(perguntar);
    const assinatura = AppState.addEventListener('change', (estadoApp) => {
      if (estadoApp !== 'active') return;
      if (Date.now() - ultima.current < INTERVALO_CONSULTA_VERSAO_MS) return;
      perguntar();
    });
    return () => assinatura.remove();
  }, []);
}

/** Só para os testes: volta ao estado de quem acabou de abrir o app. */
export function __reiniciarVersaoMinimaParaTestes(): void {
  estado = { minima: null, confirmadaOnline: false, motivo: null };
  ouvintes.clear();
}
