import type { Notificacao } from './api/notificacoes';
import { agruparPorDia, aplicarAcoesLocais, diferencaDeLidas, juntarPaginas, maisNova, rotuloBadge } from './notificacoes';

function n(id: string, em: string, lida = false): Notificacao {
  return { id, tipo: 'comentario', titulo: id, corpo: null, dados: {}, lida, lida_em: lida ? em : null, em, falta_confirmar: false };
}

describe('central de notificações: regras puras (Praxis #602)', () => {
  it('aplica lida, não lida e "marcar todas" na ordem', () => {
    const lista = [n('a', '2026-12-16T10:00:00Z'), n('b', '2026-12-16T09:00:00Z'), n('c', '2026-12-16T08:00:00Z', true)];
    const r = aplicarAcoesLocais(lista, [
      { acao: 'LER_TODAS', alvo: '2026-12-16T09:30:00Z', em: '2026-12-16T11:00:00Z' },
      { acao: 'NAO_LIDA', alvo: 'c', em: '2026-12-16T11:01:00Z' },
    ]);
    // `a` chegou depois do `ate`: continua não lida.
    expect(r.map((x) => [x.id, x.lida])).toEqual([['a', false], ['b', true], ['c', false]]);
    expect(diferencaDeLidas(lista, r)).toBe(0);
    expect(aplicarAcoesLocais(lista, [])).toBe(lista);
  });

  it('agrupa por dia: Hoje, Ontem e dd/mm', () => {
    const agora = new Date(2026, 11, 16, 12, 0);
    const grupos = agruparPorDia(
      [{ em: new Date(2026, 11, 16, 9).toISOString() }, { em: new Date(2026, 11, 15, 18).toISOString() }, { em: new Date(2026, 11, 12, 10).toISOString() }, { em: new Date(2026, 11, 12, 8).toISOString() }],
      agora,
    );
    expect(grupos.map((g) => [g.titulo, g.data.length])).toEqual([['Hoje', 1], ['Ontem', 1], ['12/12', 2]]);
  });

  it('badge com teto 99+', () => {
    expect(rotuloBadge(5)).toBe('5');
    expect(rotuloBadge(99)).toBe('99');
    expect(rotuloBadge(100)).toBe('99+');
  });

  it('juntar páginas não repete e a mais nova é o `ate`', () => {
    const p1 = [n('a', '2026-12-16T10:00:00Z'), n('b', '2026-12-16T09:00:00Z')];
    const p2 = [n('b', '2026-12-16T09:00:00Z'), n('c', '2026-12-15T09:00:00Z')];
    const todas = juntarPaginas([{ notificacoes: p1 }, { notificacoes: p2 }]);
    expect(todas.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(maisNova(todas)).toBe('2026-12-16T10:00:00Z');
    expect(maisNova([])).toBeNull();
  });
});
