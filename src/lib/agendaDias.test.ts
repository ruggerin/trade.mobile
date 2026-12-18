// Agenda de outros dias (tarefas #308 e #600): subtítulo do dia escolhido e limites da faixa da semana.
import { DIAS_PARA_FRENTE, DIAS_PARA_TRAS, dentroDoLimite, rotuloDoDia, somarDias } from './agendaDias';

const hoje = '2026-12-16'; // quarta

describe('rotuloDoDia', () => {
  it('hoje, ontem e amanhã com o dia da semana e a data', () => {
    expect(rotuloDoDia(hoje, hoje)).toBe('Hoje · quarta, 16/12');
    expect(rotuloDoDia('2026-12-15', hoje)).toBe('Ontem · terça, 15/12');
    expect(rotuloDoDia('2026-12-17', hoje)).toBe('Amanhã · quinta, 17/12');
  });

  it('outros dias: só o dia da semana com maiúscula e a data', () => {
    expect(rotuloDoDia('2026-12-18', hoje)).toBe('Sexta, 18/12');
    expect(rotuloDoDia('2026-12-09', hoje)).toBe('Quarta, 09/12');
    expect(rotuloDoDia('2027-01-02', hoje)).toBe('Sábado, 02/01');
  });

  it('virada de mês e de ano conta como ontem/amanhã', () => {
    expect(rotuloDoDia('2026-11-30', '2026-12-01')).toBe('Ontem · segunda, 30/11');
    expect(rotuloDoDia('2027-01-01', '2026-12-31')).toBe('Amanhã · sexta, 01/01');
  });
});

describe('dentroDoLimite', () => {
  it('vai de 30 dias para trás até 14 para frente', () => {
    expect(DIAS_PARA_TRAS).toBe(30);
    expect(DIAS_PARA_FRENTE).toBe(14);
    expect(dentroDoLimite(hoje, hoje)).toBe(true);
    expect(dentroDoLimite(somarDias(hoje, -30), hoje)).toBe(true);
    expect(dentroDoLimite(somarDias(hoje, 14), hoje)).toBe(true);
  });

  it('fora do limite: 31 para trás e 15 para frente', () => {
    expect(somarDias(hoje, -31)).toBe('2026-11-15');
    expect(somarDias(hoje, 15)).toBe('2026-12-31');
    expect(dentroDoLimite('2026-11-15', hoje)).toBe(false);
    expect(dentroDoLimite('2026-12-31', hoje)).toBe(false);
  });
});
