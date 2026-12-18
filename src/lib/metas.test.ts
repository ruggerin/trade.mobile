import type { ResultadoIndicador } from './api/metas';
import { diasUteis, faltaPorDia, situacaoMeta } from './metas';

const r = (previsto: number, realizado: number): ResultadoIndicador => ({
  indicador: 'valor',
  previsto,
  realizado,
  percentual: Math.round((realizado / previsto) * 1000) / 10,
});

describe('diasUteis', () => {
  it('conta seg–sex sem feriados nacionais (nov/2026: 02, 20 fora; 15 é domingo)', () => {
    const d = diasUteis('2026-11', new Date(2026, 10, 18));
    expect(d.total).toBe(19);
    expect(d.passados).toBe(12);
    expect(d.restantes).toBe(7);
    expect(d.aberto).toBe(true);
  });

  it('tira a Sexta-feira Santa (03/04/2026)', () => {
    expect(diasUteis('2026-04', new Date(2026, 5, 1)).total).toBe(20);
  });

  it('com a lista da API usa os feriados da empresa no lugar dos nacionais (docs/177 §B)', () => {
    // Dezembro/2026: 22 dias úteis com o Natal; a empresa cadastrou 08/12 (municipal) e não o Natal.
    const d = diasUteis('2026-12', new Date(2026, 11, 9), [{ data: '2026-12-08' }]);
    expect(d.total).toBe(22);
    expect(d.passados).toBe(6);
    // Lista vazia = a empresa não folga em nenhum dia do mês.
    expect(diasUteis('2026-12', new Date(2026, 11, 9), []).total).toBe(23);
    // Sem lista (API antiga): os nacionais embutidos.
    expect(diasUteis('2026-12', new Date(2026, 11, 9)).total).toBe(22);
  });

  it('mês fechado tem ritmo 100 e mês futuro 0', () => {
    expect(diasUteis('2026-10', new Date(2026, 10, 18))).toMatchObject({ ritmo: 100, aberto: false, restantes: 0 });
    expect(diasUteis('2026-12', new Date(2026, 10, 18))).toMatchObject({ ritmo: 0, aberto: true, passados: 0 });
  });
});

describe('situacaoMeta', () => {
  const meio = diasUteis('2026-11', new Date(2026, 10, 18)); // ritmo 12/19 ≈ 63%

  it('batida, no ritmo (com folga de 5 pontos) e abaixo', () => {
    expect(situacaoMeta(r(100, 101), meio)).toBe('batida');
    expect(situacaoMeta(r(100, 60), meio)).toBe('no_ritmo');
    expect(situacaoMeta(r(100, 50), meio)).toBe('abaixo');
  });

  it('mês fechado sem bater é "não batida" e não tem falta por dia', () => {
    const fechado = diasUteis('2026-10', new Date(2026, 10, 18));
    expect(situacaoMeta(r(100, 90), fechado)).toBe('nao_batida');
    expect(faltaPorDia(r(100, 90), fechado)).toBeNull();
  });

  it('falta por dia útil restante', () => {
    expect(faltaPorDia(r(180000, 111600), meio)).toBeCloseTo(68400 / 7);
  });
});
