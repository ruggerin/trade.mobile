import type { DesafioVendedor, PontuacaoVendedor, SituacaoPontoVisita, Usuario, VisitaHojeVendedor } from '../types/api';
import { formatarXp } from './xp';

// Regras de tela dos pontos do vendedor (docs/162). O cálculo é do servidor; aqui só o que mostrar.

export type PeriodoPontos = 'hoje' | 'semana' | 'mes';

/**
 * O vendedor vê os pontos? Controle de XP do plano e XP_VENDEDOR = LIGADO (em PREVIA só o gestor
 * vê). Vem com a empresa do usuário logado: funciona sem internet.
 */
export function pontosVendedorVisivel(usuario: Usuario | null | undefined): boolean {
  return Boolean(usuario?.empresa?.controle_xp_habilitado && usuario.empresa.xp?.vendedor === 'LIGADO');
}

/**
 * Liga dos vendedores: parâmetro próprio XP_VENDEDOR_RANKING (empresa.xp.vendedor_ranking),
 * independente da liga dos promotores. API antiga sem o campo: segue a liga dos promotores.
 */
export function ligaVendedorVisivel(usuario: Usuario | null | undefined): boolean {
  const xp = usuario?.empresa?.xp;
  return pontosVendedorVisivel(usuario) && Boolean(xp?.vendedor_ranking ?? xp?.ranking_habilitado);
}

/** Quando a liga fecha, como no protótipo e na tela do promotor (nunca o instante cru do servidor). */
export function textoFechamento(periodo: 'semana' | 'mes'): string {
  return periodo === 'mes' ? 'Fecha no dia 1º, 00h.' : 'Fecha segunda, 00h.';
}

/** "1.240 pts" */
export const formatarPontos = (n: number) => `${formatarXp(n)} pts`;

/** Placar da tela "Minha pontuação": total do período e a frase de baixo. */
export function placar(p: PontuacaoVendedor, periodo: PeriodoPontos): { total: string; detalhe: string | null; posicao: string | null } {
  const total = formatarPontos(p.totais[periodo]);
  const liga = periodo === 'mes' ? p.liga?.mes : p.liga?.semana;
  if (!liga) {
    return { total, detalhe: periodo === 'hoje' ? textoPedidosHoje(p.pedidos_hoje.length) : null, posicao: null };
  }
  const posicao = `${liga.posicao}º de ${liga.participantes}`;
  if (periodo === 'hoje') return { total, detalhe: textoPedidosHoje(p.pedidos_hoje.length), posicao };
  if (liga.posicao === 1) return { total, detalhe: periodo === 'mes' ? 'você lidera o mês' : 'você lidera a semana', posicao };
  const detalhe =
    liga.faltam_para_subir !== null && liga.nome_acima
      ? `faltam ${formatarXp(liga.faltam_para_subir)} pts para passar ${liga.nome_acima}`
      : null;
  return { total, detalhe, posicao };
}

function textoPedidosHoje(n: number): string {
  if (n === 0) return 'nenhum pedido emitido hoje';
  return n === 1 ? '1 pedido emitido hoje' : `${n} pedidos emitidos hoje`;
}

/** Linha do cartão do Início: "1.240 pts na semana · 3º de 9". */
export function cartaoInicio(p: PontuacaoVendedor): { titulo: string; desafio: string | null } {
  const liga = p.liga?.semana;
  const titulo = `${formatarPontos(p.totais.semana)} na semana${liga ? ` · ${liga.posicao}º de ${liga.participantes}` : ''}`;
  const d = p.desafios.find((x) => !x.concluido) ?? p.desafios[0];
  return { titulo, desafio: d ? `Desafio: ${primeiraMinuscula(d.titulo)} · ${Math.min(d.feito, d.meta)} de ${d.meta}` : null };
}

function primeiraMinuscula(t: string): string {
  return t ? t.charAt(0).toLowerCase() + t.slice(1) : t;
}

/** Progresso do desafio: "13 de 20 · termina domingo" e a barra (0–100). */
export function progressoDesafio(d: DesafioVendedor): { texto: string; pct: number; premio: string | null } {
  const feito = Math.min(d.feito, d.meta);
  const pct = d.meta > 0 ? Math.min(100, Math.round((feito / d.meta) * 100)) : 0;
  const contou = d.contou === undefined ? '' : d.contou ? ' · esta visita contou' : ' · esta visita não contou';
  const premio = [d.pontos > 0 ? `+${formatarXp(d.pontos)} pts` : null, d.premio].filter(Boolean).join(' · ') || null;
  return { texto: `${feito} de ${d.meta}${d.concluido ? ' · batido!' : ''}${contou} · ${d.prazo}`, pct, premio };
}

/** Valor à direita de cada linha de "Pontos desta visita". */
export function valorDaLinha(l: { pontos: number; situacao: SituacaoPontoVisita }): { texto: string; ganhou: boolean } {
  if (l.situacao === 'ok' && l.pontos > 0) return { texto: `+${formatarXp(l.pontos)}`, ganhou: true };
  const textos: Record<SituacaoPontoVisita, string> = {
    ok: 'não se aplica',
    aguarda: 'aguarda faturar',
    cortado: 'teve corte',
    nao_se_aplica: 'não se aplica',
    desligado: 'não se aplica',
    sem_pedido: 'sem pedido',
  };
  return { texto: textos[l.situacao], ganhou: false };
}

/**
 * Linha de "Visitas de hoje" (docs/205, protótipo V3): a frase de baixo e o valor à direita.
 * Só o que já rendeu ponto ganha destaque; o que falta visitar diz "a visitar".
 */
export function linhaVisitaHoje(v: VisitaHojeVendedor): { sub: string; valor: string; ganhou: boolean } {
  const hora = v.hora ? ` · ${v.hora}` : '';
  switch (v.situacao) {
    case 'PEDIDO': {
      const pedidos = v.pedidos > 1 ? `${v.pedidos} pedidos emitidos` : 'pedido emitido';
      return { sub: `${pedidos}${hora}`, valor: v.pontos > 0 ? `+${formatarPontos(v.pontos)}` : '0 pts', ganhou: v.pontos > 0 };
    }
    case 'VISITADA':
      return { sub: `visitada${hora} · sem pedido`, valor: '0 pts', ganhou: false };
    case 'EM_VISITA':
      return { sub: v.hora ? `em visita desde ${v.hora}` : 'em visita agora', valor: 'em visita', ganhou: false };
    default:
      return { sub: v.hora ? `previsto ${v.hora}` : 'na rota de hoje', valor: 'a visitar', ganhou: false };
  }
}

/** "3 de 5 visitados": cabeçalho do bloco. */
export function resumoVisitasHoje(visitas: VisitaHojeVendedor[]): string {
  const feitas = visitas.filter((v) => v.situacao !== 'A_VISITAR').length;
  return `${feitas} de ${visitas.length} ${visitas.length === 1 ? 'visitado' : 'visitados'}`;
}
