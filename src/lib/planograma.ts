import type { Usuario } from '../types/api';

// Planogramas por empresa (tarefa #603, parâmetro PLANOGRAMA_HABILITADO): desligado, a aba
// Planogramas e o atalho da Agenda somem. O valor vem em usuario.empresa (guardado no aparelho,
// vale offline). Ausente (API antiga) = ligado, para o app poder sair antes da API.

/** A empresa usa planogramas: só `planograma_habilitado === false` desliga. */
export function planogramaLigado(usuario: Pick<Usuario, 'empresa'> | null | undefined): boolean {
  return usuario?.empresa?.planograma_habilitado !== false;
}
