import type { Notificacao } from './api/notificacoes';

// Regras puras da central de notificações (Praxis #602): o que a pessoa fez no aparelho por cima do
// que veio do servidor, agrupamento por dia e o número do sino.

/**
 * - LIDA / NAO_LIDA: `alvo` = id da notificação;
 * - LER_TODAS: `alvo` = `ate` (a mais nova que a pessoa viu): marca as que chegaram até ali.
 */
export interface AcaoNotificacao {
  acao: 'LIDA' | 'NAO_LIDA' | 'LER_TODAS';
  alvo: string;
  em: string;
}

/** Aplica, na ordem, as ações que o servidor ainda não recebeu. */
export function aplicarAcoesLocais(notificacoes: Notificacao[], acoes: AcaoNotificacao[]): Notificacao[] {
  if (!acoes.length) return notificacoes;
  return notificacoes.map((n) => {
    let lida = n.lida;
    let lidaEm = n.lida_em;
    for (const a of acoes) {
      if (a.acao === 'LER_TODAS') {
        if (!lida && Date.parse(n.em) <= Date.parse(a.alvo)) {
          lida = true;
          lidaEm = a.em;
        }
      } else if (a.alvo === n.id) {
        lida = a.acao === 'LIDA';
        lidaEm = lida ? a.em : null;
      }
    }
    return lida === n.lida ? n : { ...n, lida, lida_em: lidaEm };
  });
}

/** Quantas mudaram de não lida para lida (positivo) ou o contrário (negativo) — ajusta o contador. */
export function diferencaDeLidas(antes: Notificacao[], depois: Notificacao[]): number {
  let d = 0;
  const porId = new Map(antes.map((n) => [n.id, n.lida]));
  for (const n of depois) {
    const era = porId.get(n.id);
    if (era === undefined || era === n.lida) continue;
    d += n.lida ? 1 : -1;
  }
  return d;
}

/** Número do sino: só as não lidas, com teto. */
export function rotuloBadge(n: number): string {
  return n > 99 ? '99+' : String(n);
}

/** Bucketiza em "Hoje"/"Ontem"/dd/mm, com a lista já ordenada da mais nova para a mais antiga. */
export function agruparPorDia<T extends { em: string }>(itens: T[], agora = new Date()): { titulo: string; data: T[] }[] {
  const hoje = new Date(agora);
  hoje.setHours(0, 0, 0, 0);
  const ontem = new Date(hoje);
  ontem.setDate(ontem.getDate() - 1);

  const grupos: { titulo: string; data: T[] }[] = [];
  for (const item of itens) {
    const dia = new Date(item.em);
    dia.setHours(0, 0, 0, 0);

    const titulo =
      dia.getTime() === hoje.getTime()
        ? 'Hoje'
        : dia.getTime() === ontem.getTime()
          ? 'Ontem'
          : `${String(dia.getDate()).padStart(2, '0')}/${String(dia.getMonth() + 1).padStart(2, '0')}`;

    const ultimoGrupo = grupos.at(-1);
    if (ultimoGrupo?.titulo === titulo) {
      ultimoGrupo.data.push(item);
    } else {
      grupos.push({ titulo, data: [item] });
    }
  }

  return grupos;
}

/** Junta as páginas do "Carregar mais" sem repetir (a mesma notificação pode vir em duas páginas). */
export function juntarPaginas(paginas: { notificacoes: Notificacao[] }[]): Notificacao[] {
  const vistos = new Set<string>();
  const todas: Notificacao[] = [];
  for (const p of paginas) {
    for (const n of p.notificacoes) {
      if (vistos.has(n.id)) continue;
      vistos.add(n.id);
      todas.push(n);
    }
  }
  return todas;
}

/** A mais nova da lista: o `ate` do "marcar todas" (o que chegou depois continua não lido). */
export function maisNova(notificacoes: Notificacao[]): string | null {
  let ate: string | null = null;
  for (const n of notificacoes) {
    if (ate === null || Date.parse(n.em) > Date.parse(ate)) ate = n.em;
  }
  return ate;
}
