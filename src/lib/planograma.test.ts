import type { Usuario } from '../types/api';
import { planogramaLigado } from './planograma';

const comEmpresa = (empresa: Partial<NonNullable<Usuario['empresa']>> | null) => ({ empresa } as unknown as Usuario);

describe('planogramaLigado (tarefa #603)', () => {
  it('só desliga com false explícito', () => {
    expect(planogramaLigado(comEmpresa({ planograma_habilitado: false }))).toBe(false);
    expect(planogramaLigado(comEmpresa({ planograma_habilitado: true }))).toBe(true);
  });

  it('ausente (API antiga), sem empresa ou sem usuário = ligado', () => {
    expect(planogramaLigado(comEmpresa({}))).toBe(true);
    expect(planogramaLigado(comEmpresa(null))).toBe(true);
    expect(planogramaLigado(null)).toBe(true);
    expect(planogramaLigado(undefined)).toBe(true);
  });
});
