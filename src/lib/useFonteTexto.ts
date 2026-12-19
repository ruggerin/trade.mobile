import * as Font from 'expo-font';
import { useEffect, useState } from 'react';
import { arquivosDaFonte, marcarFontePronta } from '../theme/fonte';

/** Tempo máximo segurando a primeira tela pela fonte. Passou disso, segue na fonte do sistema. */
const ESPERA_MAXIMA_MS = 1500;

/**
 * Carrega os arquivos da fonte do texto (theme/fonte.ts) na abertura do app. Devolve `true`
 * quando o app pode desenhar: fonte carregada, fonte do sistema escolhida, erro ou tempo esgotado.
 * Nunca trava o app: em erro/tempo esgotado a sessão inteira fica na fonte do sistema (não troca
 * de fonte no meio do uso se a carga terminar depois).
 *
 * Feito com Font.loadAsync em vez de useFonts para ter o tempo-limite e a regra "tudo ou nada".
 * Só JS + TTF no bundle: chega por OTA, sem config plugin nem build nativo.
 */
export function useFonteTexto(): boolean {
  const semArquivos = Object.keys(arquivosDaFonte).length === 0;
  const [pronto, setPronto] = useState(semArquivos);

  useEffect(() => {
    if (semArquivos) return;
    let decidido = false;
    const decidir = (carregou: boolean) => {
      if (decidido) return;
      decidido = true;
      if (carregou) marcarFontePronta();
      setPronto(true);
    };
    const relogio = setTimeout(() => decidir(false), ESPERA_MAXIMA_MS);
    Font.loadAsync(arquivosDaFonte)
      .then(() => decidir(true))
      .catch(() => decidir(false))
      .finally(() => clearTimeout(relogio));
    return () => clearTimeout(relogio);
  }, [semArquivos]);

  return pronto;
}
