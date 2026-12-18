import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Coordenadas } from './useLocalizacaoAtual';

// Leitura contínua do GPS para a correção de localização (docs/151): acompanha o aparelho enquanto
// a tela está aberta e mostra a leitura mais recente, com a precisão — o vendedor espera na porta
// até ela ficar boa. Nunca usa a última posição conhecida (pode ser de outro lugar).

export interface LeituraNaPorta extends Coordenadas {
  /** Hora da leitura, em ISO (vai como `capturada_em`). */
  capturadaEm: string;
}

export function useGpsNaPorta() {
  const [leitura, setLeitura] = useState<LeituraNaPorta | null>(null);
  const [permissaoNegada, setPermissaoNegada] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const assinatura = useRef<Location.LocationSubscription | null>(null);

  const parar = useCallback(() => {
    assinatura.current?.remove();
    assinatura.current = null;
  }, []);

  const iniciar = useCallback(async () => {
    parar();
    setLeitura(null);
    setErro(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setPermissaoNegada(true);
        return;
      }
      setPermissaoNegada(false);
      assinatura.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
        (p) =>
          setLeitura({
            latitude: p.coords.latitude,
            longitude: p.coords.longitude,
            precisaoMetros: p.coords.accuracy ?? null,
            aproximada: false,
            simulada: p.mocked === true,
            capturadaEm: new Date(p.timestamp || Date.now()).toISOString(),
          }),
      );
    } catch {
      setErro('Não foi possível ligar o GPS. Confira se a localização do celular está ligada.');
    }
  }, [parar]);

  useEffect(() => {
    void iniciar();
    return parar;
  }, [iniciar, parar]);

  return { leitura, permissaoNegada, erro, lerDeNovo: iniciar };
}
