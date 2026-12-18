import type { ConfigCheckout } from './api/parametros';
import { regraDoRaioNoCheckout } from './checkoutRaio';

const padrao: ConfigCheckout = { raioMetros: null, foraDoRaio: 'REGISTRA', sugerirSaida: false, automaticoMinutos: 0, cercaLojaConfirmada: false, raioCercaMetros: 200 };
const loja = { latitude: -3.1, longitude: -60, coordenada_confirmada_em: null, ponto_checkin_correcao: null };
const confirmada = { ...loja, coordenada_confirmada_em: '2026-12-18T10:00:00Z' };

describe('regraDoRaioNoCheckout (docs/92 peça A, docs/185)', () => {
  it('padrão (sem raio, REGISTRA, sem cerca): nada a avisar, como hoje', () => {
    expect(regraDoRaioNoCheckout(padrao, confirmada)).toBeNull();
    expect(regraDoRaioNoCheckout(undefined, confirmada)).toBeNull();
  });

  it('raio do checkout com AVISA ou BLOQUEIA segue como hoje', () => {
    expect(regraDoRaioNoCheckout({ ...padrao, raioMetros: 150, foraDoRaio: 'AVISA' }, loja)).toMatchObject({ raioMetros: 150, bloqueia: false, cerca: false });
    expect(regraDoRaioNoCheckout({ ...padrao, raioMetros: 150, foraDoRaio: 'BLOQUEIA' }, loja)).toMatchObject({ raioMetros: 150, bloqueia: true });
    expect(regraDoRaioNoCheckout({ ...padrao, raioMetros: 150, foraDoRaio: 'REGISTRA' }, loja)).toBeNull();
  });

  it('cerca ligada em loja confirmada bloqueia mesmo sem raio de checkout e com REGISTRA', () => {
    expect(regraDoRaioNoCheckout({ ...padrao, cercaLojaConfirmada: true }, confirmada)).toEqual({
      raioMetros: 200,
      bloqueia: true,
      cerca: true,
      latitude: -3.1,
      longitude: -60,
    });
    // Loja não confirmada: a regra de hoje.
    expect(regraDoRaioNoCheckout({ ...padrao, cercaLojaConfirmada: true }, loja)).toBeNull();
  });

  it('check-in liberado pela correção na fila mede pelo ponto dela', () => {
    const liberada = { ...loja, ponto_checkin_correcao: { latitude: -3.1032, longitude: -59.9921 } };
    expect(regraDoRaioNoCheckout({ ...padrao, raioMetros: 150, foraDoRaio: 'BLOQUEIA' }, liberada)).toMatchObject({ latitude: -3.1032, longitude: -59.9921 });
  });

  it('loja sem localização: não há o que medir', () => {
    expect(regraDoRaioNoCheckout({ ...padrao, cercaLojaConfirmada: true }, { ...confirmada, latitude: null, longitude: null })).toBeNull();
  });
});
