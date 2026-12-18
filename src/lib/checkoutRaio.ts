import type { ConfigCheckout } from './api/parametros';
import type { PontoVenda } from '../types/api';

// Aviso local do "Finalizar visita" quando o promotor está longe da loja (docs/92 peça A) — só
// aviso/bloqueio na tela, quem decide é a API (VisitaController::checkout). Mesmas regras dela:
// - cerca travada (docs/185 §2.6): loja confirmada com CERCA_LOJA_CONFIRMADA ligado bloqueia fora do
//   raio da cerca, qualquer que seja CHECKOUT_FORA_DO_RAIO (e mesmo sem CHECKOUT_RAIO_METROS);
// - senão, CHECKOUT_RAIO_METROS com AVISA (aviso) ou BLOQUEIA (bloqueio); sem raio ou REGISTRA, nada.
// O ponto medido é o da loja, ou o da correção na fila que liberou o check-in (LIBERA, docs/185 §2.3).
// Sem rede o GPS funciona: o bloqueio na tela evita finalizar no aparelho um check-out que a API vai
// recusar quando a fila subir (e aí a visita reabre depois de o promotor já ter ido embora).

export interface RegraRaioCheckout {
  raioMetros: number;
  bloqueia: boolean;
  cerca: boolean;
  latitude: number;
  longitude: number;
}

type LojaDaVisita = Pick<PontoVenda, 'latitude' | 'longitude' | 'coordenada_confirmada_em' | 'ponto_checkin_correcao'>;

export function regraDoRaioNoCheckout(config: ConfigCheckout | null | undefined, loja: LojaDaVisita | null | undefined): RegraRaioCheckout | null {
  if (!config || !loja) return null;
  const ponto =
    loja.ponto_checkin_correcao ??
    (loja.latitude != null && loja.longitude != null ? { latitude: Number(loja.latitude), longitude: Number(loja.longitude) } : null);
  // Loja sem localização (docs/124 §2.4): não há o que medir, a API também não confere.
  if (!ponto) return null;

  if (config.cercaLojaConfirmada && loja.coordenada_confirmada_em) {
    const raio = config.raioCercaMetros ?? config.raioMetros;
    if (raio != null && raio > 0) return { raioMetros: raio, bloqueia: true, cerca: true, ...ponto };
  }
  if (config.raioMetros === null || config.foraDoRaio === 'REGISTRA') return null;
  return { raioMetros: config.raioMetros, bloqueia: config.foraDoRaio === 'BLOQUEIA', cerca: false, ...ponto };
}
