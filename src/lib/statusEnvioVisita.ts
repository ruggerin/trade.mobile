import { useCallback, useEffect, useState } from 'react';
import { listarRegistrosLocais, type RegistroLocal } from './db/filaRegistros';
import { listarOsConcluidasLocal } from './db/osConcluidasLocal';
import {
  listarVisitasLocaisPendentesOuRejeitadas,
  visitasConfirmadasNestaSessao,
  type VisitaConfirmada,
  type VisitaLocal,
} from './db/filaVisitas';
import { FILA_ENVIO_INICIOU_EVENT, filaEnviandoAgora, filaEnvioEvents } from './filaEnvio';
import { useEstaOnline } from './network';
import { useAoAtualizarFilaEnvio } from './useFilaEnvioAtualizada';

/**
 * Selo de envio da visita (docs/110). O card da Agenda e da lista de lojas mostrava só o status do
 * servidor: com internet ruim a OS seguia "Pendente" (sem selo) ou "Atrasada" mesmo com a visita
 * salva no celular, e o promotor não tinha certeza de que o registro foi feito. Aqui o estado da
 * fila local é traduzido num selo que vale mais que o do servidor enquanto existir.
 */
export type TipoSeloEnvio = 'SALVA' | 'ENVIANDO' | 'ENVIADA' | 'NAO_ENVIADA' | 'EM_ANDAMENTO';

export interface SeloEnvio {
  tipo: TipoSeloEnvio;
  rotulo: string;
  detalhe: string | null;
}

interface Entrada {
  visita: VisitaLocal;
  registros: Pick<RegistroLocal, 'status'>[];
  online: boolean;
  enviando: boolean;
}

function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

/** Função pura — testável sem SQLite nem React. */
export function seloDaVisitaLocal({ visita, registros, online, enviando }: Entrada): SeloEnvio {
  const validos = registros.filter((r) => r.status !== 'DESCARTADO');
  const enviados = validos.filter((r) => r.status === 'ENVIADO').length;
  const progresso = validos.length > 0 ? `${enviados} de ${validos.length} registros enviados` : null;

  if (visita.status === 'REJEITADA') {
    return { tipo: 'NAO_ENVIADA', rotulo: 'Não enviada', detalhe: visita.erro ? `${visita.erro} Toque para ver.` : 'O servidor recusou. Toque para ver.' };
  }

  // Visita ainda aberta: o selo de "em andamento" já existe; só acrescenta onde o check-in está.
  if (visita.status === 'RASCUNHO' || visita.status === 'CHECKIN_ENVIADO') {
    if (visita.servidorId) return { tipo: 'EM_ANDAMENTO', rotulo: 'Em andamento', detalhe: null };
    return {
      tipo: 'EM_ANDAMENTO',
      rotulo: 'Em andamento · salva no celular',
      detalhe: online ? 'Enviando o check-in…' : 'O check-in sobe quando houver sinal.',
    };
  }

  // FINALIZADA_LOCAL: finalizada aqui, falta o servidor confirmar.
  const comErro = !!visita.erro || validos.some((r) => r.status === 'ERRO');
  if (comErro && !enviando) {
    return { tipo: 'NAO_ENVIADA', rotulo: 'Não enviada', detalhe: `${visita.erro ?? 'Um registro foi recusado.'} Toque para ver.` };
  }
  if (online && enviando) {
    return { tipo: 'ENVIANDO', rotulo: 'Enviando ao servidor', detalhe: progresso };
  }
  return {
    tipo: 'SALVA',
    rotulo: 'Salva no celular',
    detalhe: online ? 'Aguardando a próxima tentativa de envio.' : 'Sem internet. Envia sozinha quando o sinal voltar.',
  };
}

export function seloDaConfirmada(c: VisitaConfirmada): SeloEnvio {
  return { tipo: 'ENVIADA', rotulo: '✓ Enviada', detalhe: `Confirmada às ${hora(c.confirmadaEm)}.` };
}

export interface MapaSelos {
  porOrdemServico: Map<string, SeloEnvio>;
  porPontoVenda: Map<string, SeloEnvio>;
  /** Visita local de cada loja — pra o toque no selo "Não enviada" abrir a visita. */
  visitaPorPontoVenda: Map<string, string>;
  /** Visita local de cada OS — o card da Agenda abre a visita DAQUELA OS, nunca outra da mesma loja. */
  visitaPorOrdemServico: Map<string, string>;
}

const VAZIO: MapaSelos = { porOrdemServico: new Map(), porPontoVenda: new Map(), visitaPorPontoVenda: new Map(), visitaPorOrdemServico: new Map() };

export interface VisitaComSelo {
  visita: Pick<VisitaLocal, 'id' | 'status' | 'ordemServicoId' | 'pontoVenda' | 'criadoEm'>;
  selo: SeloEnvio;
}

/**
 * Indexa a fila local por OS e por loja (ordena sozinha, mais nova primeiro — não depende da ordem
 * em que a fila chega). Com duas visitas na mesma loja, vale a mais nova — e uma recusada nunca toma o
 * lugar de uma que não foi. Antes a última do laço (a MAIS ANTIGA) sobrescrevia: uma visita recusada
 * de dias atrás abria no lugar da visita do dia e o promotor não conseguia finalizá-la (docs/128).
 */
export function indexarVisitasLocais(locais: VisitaComSelo[], mapa: MapaSelos): void {
  const recusadaPorLoja = new Set<string>();
  const maisNovasPrimeiro = [...locais].sort((a, b) => b.visita.criadoEm.localeCompare(a.visita.criadoEm));
  for (const { visita, selo } of maisNovasPrimeiro) {
    const recusada = visita.status === 'REJEITADA';
    if (visita.ordemServicoId && !mapa.visitaPorOrdemServico.has(visita.ordemServicoId)) {
      mapa.porOrdemServico.set(visita.ordemServicoId, selo);
      mapa.visitaPorOrdemServico.set(visita.ordemServicoId, visita.id);
    }
    const loja = visita.pontoVenda.id;
    const jaTem = mapa.visitaPorPontoVenda.has(loja);
    if (!jaTem || (recusadaPorLoja.has(loja) && !recusada)) {
      mapa.porPontoVenda.set(loja, selo);
      mapa.visitaPorPontoVenda.set(loja, visita.id);
      if (recusada) recusadaPorLoja.add(loja);
      else recusadaPorLoja.delete(loja);
    }
  }
}

/** Selos de todas as visitas na fila do usuário + as confirmadas (nesta sessão ou guardadas no aparelho). Relê a cada passada da fila. */
export function useSelosEnvio(usuarioId: string | undefined): MapaSelos {
  const online = useEstaOnline();
  const [mapa, setMapa] = useState<MapaSelos>(VAZIO);

  const reler = useCallback(() => {
    if (!usuarioId) return;
    void (async () => {
      const novo: MapaSelos = { porOrdemServico: new Map(), porPontoVenda: new Map(), visitaPorPontoVenda: new Map(), visitaPorOrdemServico: new Map() };
      // Confirmadas primeiro: uma visita nova na fila pra mesma loja tem prioridade.
      for (const c of visitasConfirmadasNestaSessao()) {
        const selo = seloDaConfirmada(c);
        if (c.ordemServicoId) novo.porOrdemServico.set(c.ordemServicoId, selo);
        novo.porPontoVenda.set(c.pontoVendaId, selo);
      }
      // Confirmadas antes de o app reiniciar (docs/128 P1): a lista guardada no aparelho mantém o
      // "✓ Enviada" no card da OS até a Agenda do servidor mostrar a conclusão.
      for (const os of await listarOsConcluidasLocal(usuarioId).catch(() => [])) {
        if (novo.porOrdemServico.has(os.ordemServicoId)) continue;
        novo.porOrdemServico.set(os.ordemServicoId, seloDaConfirmada({ ordemServicoId: os.ordemServicoId, pontoVendaId: os.pontoVendaId ?? '', confirmadaEm: os.concluidaEm }));
      }
      const enviando = filaEnviandoAgora();
      const locais: VisitaComSelo[] = [];
      for (const visita of await listarVisitasLocaisPendentesOuRejeitadas(usuarioId)) {
        const registros = await listarRegistrosLocais(visita.id).catch(() => []);
        locais.push({ visita, selo: seloDaVisitaLocal({ visita, registros, online, enviando }) });
      }
      indexarVisitasLocais(locais, novo);
      setMapa(novo);
    })().catch(() => {});
  }, [usuarioId, online]);

  useEffect(() => {
    reler();
  }, [reler]);
  useAoAtualizarFilaEnvio(reler);
  useEffect(() => {
    filaEnvioEvents.addEventListener(FILA_ENVIO_INICIOU_EVENT, reler);
    return () => filaEnvioEvents.removeEventListener(FILA_ENVIO_INICIOU_EVENT, reler);
  }, [reler]);

  return mapa;
}

/**
 * Toque no card de um compromisso (OS) da Agenda: a visita local DESTA OS, se houver — nunca outra
 * visita da mesma loja (docs/128). undefined = segue o fluxo normal (em andamento / check-in).
 */
export function visitaParaAbrirDoCompromisso(selos: MapaSelos, ordemServicoId: string): string | undefined {
  return selos.visitaPorOrdemServico.get(ordemServicoId);
}

/**
 * Toque no card da loja (aba Lojas): abre a visita da fila desta loja quando ela já não está em
 * andamento (finalizada aguardando envio ou recusada). Em andamento segue pro check-in, que retoma.
 */
export function visitaParaAbrirDaLoja(selos: MapaSelos, pontoVendaId: string): string | undefined {
  const visitaId = selos.visitaPorPontoVenda.get(pontoVendaId);
  const selo = selos.porPontoVenda.get(pontoVendaId);
  return visitaId && selo && selo.tipo !== 'EM_ANDAMENTO' ? visitaId : undefined;
}
