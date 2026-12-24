import type { ResumoVisita } from './api/resumoVisitaIa';

// Resumo da visita pela IA (docs/198 §1): o que não depende de React Native.

/** O último resumo de cada cliente fica no aparelho, por usuário, para mostrar sem internet. */
export function chaveResumoVisita(usuarioId: number | string, pontoVendaId: string): string {
  return `resumo-visita-ia:${usuarioId}:${pontoVendaId}`;
}

export type ResumoGuardado = Pick<ResumoVisita, 'texto' | 'gerado_em' | 'ponto_venda_id'>;

/** "Gerado às 09:40", "Gerado ontem, 18:10", "Gerado em 12/12, 09:40". */
export function textoGeradoEm(iso: string, agora: Date = new Date()): string {
  const em = new Date(iso);
  if (Number.isNaN(em.getTime())) return 'Resumo guardado';
  const hora = `${String(em.getHours()).padStart(2, '0')}:${String(em.getMinutes()).padStart(2, '0')}`;
  const dia = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const ontem = new Date(agora);
  ontem.setDate(ontem.getDate() - 1);
  if (dia(em) === dia(agora)) return `Gerado às ${hora}`;
  if (dia(em) === dia(ontem)) return `Gerado ontem, ${hora}`;
  return `Gerado em ${String(em.getDate()).padStart(2, '0')}/${String(em.getMonth() + 1).padStart(2, '0')}, ${hora}`;
}

/** Linhas do resumo ("- ..." vira item; "Comece por:" é o destaque do fim). */
export function linhasDoResumo(texto: string): { texto: string; destaque: boolean }[] {
  return texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '')
    .map((l) => {
      const destaque = /^comece por:/i.test(l);
      return { texto: l.replace(/^[-•*]\s+/, ''), destaque };
    });
}

/** Resumo guardado só vale para o mesmo cliente (o cache é por cliente; a conferência é defesa). */
export function resumoDoCliente(guardado: ResumoGuardado | null, pontoVendaId: string): ResumoGuardado | null {
  return guardado && guardado.ponto_venda_id === pontoVendaId && typeof guardado.texto === 'string' ? guardado : null;
}
