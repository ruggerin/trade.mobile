import { useCallback, useEffect, useMemo, useState } from 'react';
import type { OrdemServico, StatusOrdemServico } from '../types/api';
import type { ModoCheckinOsNaoPendente } from './api/parametros';
import { buscarStatusOrdemServicoNaRede } from './api/ordensServico';
import {
  esquecerOsConcluidasLocal,
  listarOsConcluidasLocal,
  osConcluidaLocalmente,
  type OsConcluidaLocal,
} from './db/osConcluidasLocal';
import { semRedeUtil } from './network';
import { useAoAtualizarFilaEnvio } from './useFilaEnvioAtualizada';

/**
 * Check-in em OS que já acabou (docs/128 P1). Com a Agenda em cache mostrando a OS como PENDENTE, o
 * promotor iniciava outra visita ligada a ela; o servidor recusava e a visita ficava presa no
 * aparelho. Aqui: a conferência antes do check-in e o que a Agenda mostra enquanto o servidor não
 * reflete a conclusão. Não muda regra do servidor — só evita mandar o que ele vai recusar.
 */

/** Por que a visita ligada à OS não pode começar. */
export type MotivoOsJaRealizada = 'CONCLUIDA' | 'CANCELADA' | 'CONCLUIDA_NO_APARELHO';

export class OsJaRealizadaError extends Error {
  /** `modo`: CHECKIN_OS_NAO_PENDENTE da empresa (docs/128 P2), decide o que o aviso oferece. */
  constructor(
    public readonly motivo: MotivoOsJaRealizada,
    public readonly modo: ModoCheckinOsNaoPendente = 'VISITA_AVULSA',
  ) {
    super(motivo === 'CANCELADA' ? 'Esta visita foi cancelada.' : 'Esta visita já foi realizada.');
    this.name = 'OsJaRealizadaError';
  }
}

const ENCERRADA: StatusOrdemServico[] = ['CONCLUIDA', 'CANCELADA'];

/**
 * Antes do check-in ligado a uma OS. Com rede, o servidor decide: concluída ou cancelada lá, não
 * inicia; aberta lá, inicia (e a marca do aparelho, se houver, sai — o servidor pode ter ligado a
 * visita a outra OS ou o gestor reabriu esta). Sem rede ou se a consulta falhar, segue como hoje,
 * mas respeitando a lista do aparelho e o status que o card já mostrava.
 * @returns null = pode iniciar.
 */
export async function conferirOsAntesDoCheckin(
  usuarioId: string,
  ordemServicoId: string,
  statusNoCard?: StatusOrdemServico,
): Promise<MotivoOsJaRealizada | null> {
  if (!(await semRedeUtil().catch(() => true))) {
    try {
      const status = await buscarStatusOrdemServicoNaRede(ordemServicoId);
      if (status === 'CONCLUIDA' || status === 'CANCELADA') return status;
      await esquecerOsConcluidasLocal(usuarioId, [ordemServicoId]).catch(() => {});
      return null;
    } catch {
      // Rede lenta, 5xx, OS fora do alcance: segue pelo que o aparelho sabe, como antes.
    }
  }
  if (await osConcluidaLocalmente(usuarioId, ordemServicoId).catch(() => false)) return 'CONCLUIDA_NO_APARELHO';
  if (statusNoCard && ENCERRADA.includes(statusNoCard)) return statusNoCard as MotivoOsJaRealizada;
  return null;
}

/**
 * A Agenda como o promotor deve ver: OS com checkout confirmado neste aparelho aparece como
 * Realizada mesmo que a lista (do cache, de qualquer janela) ainda diga PENDENTE/EM_ANDAMENTO. A
 * resposta da rede que a traz aberta já tirou a marca antes de chegar aqui (OS reaberta no servidor).
 */
export function aplicarConclusoesLocais(ordens: OrdemServico[], concluidas: ReadonlySet<string>): OrdemServico[] {
  if (concluidas.size === 0) return ordens;
  return ordens.map((os) =>
    concluidas.has(os.id) && (os.status === 'PENDENTE' || os.status === 'EM_ANDAMENTO') ? { ...os, status: 'CONCLUIDA' } : os,
  );
}

/** Lista do aparelho, relida a cada passada da fila (é a fila que acrescenta nela). */
export function useOsConcluidasLocal(usuarioId: string | undefined): { lista: OsConcluidaLocal[]; ids: ReadonlySet<string>; reler: () => void } {
  const [lista, setLista] = useState<OsConcluidaLocal[]>([]);
  const reler = useCallback(() => {
    if (!usuarioId) return;
    void listarOsConcluidasLocal(usuarioId)
      .then(setLista)
      .catch(() => {});
  }, [usuarioId]);
  useEffect(() => {
    reler();
  }, [reler]);
  useAoAtualizarFilaEnvio(reler);
  const ids = useMemo(() => new Set(lista.map((e) => e.ordemServicoId)), [lista]);
  return { lista, ids, reler };
}
