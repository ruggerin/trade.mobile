import type { AvisoVisitaAvulsa } from './api/visitas';
import type { ModoCheckinOsNaoPendente } from './api/parametros';

/**
 * O aviso que o promotor vê na tela da visita. Pela situação da OS quando ela é conhecida; nos outros
 * casos (EM_ANDAMENTO por outra visita, servidor que não mandou a situação), a mensagem do servidor.
 */
export function mensagemVisitaAvulsa(aviso: AvisoVisitaAvulsa): string {
  const status = aviso.ordem_servico?.status;
  if (status === 'CONCLUIDA') return 'A OS desta visita já estava concluída; ela foi registrada como visita avulsa.';
  if (status === 'CANCELADA') return 'A OS desta visita foi cancelada; ela foi registrada como visita avulsa.';
  return aviso.mensagem || 'A OS desta visita já não estava pendente; ela foi registrada como visita avulsa.';
}

/**
 * O que o aviso "Esta visita já foi realizada." oferece (docs/128 P1 e P2) quando a OS tocada na
 * Agenda já está concluída ou cancelada.
 *
 * - VISITA_AVULSA (padrão): todo perfil ganha "Fazer visita avulsa". Quem só visita pela agenda (sem
 *   liberação do gestor) leva a OS encerrada no check-in, com a escolha do card: sem OS, a API
 *   recusaria com SO_PELA_AGENDA; com ela, a API grava a visita avulsa (a conversão não confere a
 *   sequência do dia; ela só aceita a OS desta loja e do dia do check-in). Os demais vão sem OS,
 *   como no P1: não precisam dela.
 *   O modo só é VISITA_AVULSA quando a chave vem no /parametros (servidor com o P2), ver
 *   buscarCheckinOsNaoPendente.
 * - RECUSAR: o P1 de antes — só quem pode visitar fora da agenda, e sem OS.
 */
export function saidaParaOsEncerrada(
  modo: ModoCheckinOsNaoPendente,
  perfil: { exigeAgenda: boolean; liberado: boolean },
): { podeAvulsa: boolean; levarOs: boolean } {
  const foraDaAgenda = !perfil.exigeAgenda || perfil.liberado;
  if (modo === 'VISITA_AVULSA') return { podeAvulsa: true, levarOs: !foraDaAgenda };
  return { podeAvulsa: foraDaAgenda, levarOs: false };
}
