import type { EncerramentoVisita } from '../encerramentoVisita';
import * as FileSystem from 'expo-file-system/legacy';
import type { PontoVenda } from '../../types/api';
import { gerarUuidLocal } from '../uuid';
import { avisarPerdaDeFoto, registrarEvento } from '../diario';
import { getDatabase, escrever } from './database';
import { excluirRegistrosDaVisita, listarRegistrosLocais } from './filaRegistros';
import { excluirRespostasDaVisita } from './filaAcompanhamentos';
import { excluirConferenciasDaVisita } from './filaConferencias';
import { apagarRascunhosDaVisita } from './rascunhosColeta';
import { apagarRascunhosRegistroDaVisita } from './rascunhosRegistro';

/**
 * Ver docs/04-APP-MOBILE.md "Fila offline de envio" e o comentário no topo de `database.ts`.
 *
 * RASCUNHO         check-in ainda não foi tentado, ou tentou e caiu por falta de rede.
 * CHECKIN_ENVIADO  servidor aceitou o check-in.
 * FINALIZADA_LOCAL promotor tocou "finalizar" localmente; falta confirmar o checkout.
 * REJEITADA        servidor recusou o check-in (ex.: fora do raio) — terminal, promotor
 *                   precisa ver e descartar.
 *
 * Não existe status "SINCRONIZADA" visível: assim que o checkout é confirmado, a linha (e seus
 * registros) é apagada — o dado definitivo já mora no servidor, HistoricoScreen/VisitaDetalhe
 * mostram a visita de lá normalmente.
 */
export type StatusVisitaLocal = 'RASCUNHO' | 'CHECKIN_ENVIADO' | 'FINALIZADA_LOCAL' | 'REJEITADA';

export interface VisitaLocal {
  id: string;
  usuarioId: string;
  servidorId: string | null;
  status: StatusVisitaLocal;
  pontoVenda: PontoVenda;
  ordemServicoId: string | null;
  // O promotor escolheu esta OS (tocou no card dela na Agenda) — vai como `ordem_servico_escolhida`
  // no check-in e a API não troca. false = sugestão do app (aba Lojas).
  ordemServicoEscolhida: boolean;
  // Liberação do gestor pra visita fora da agenda (docs/74) — vai como `liberacao_uuid`.
  liberacaoId: string | null;
  /**
   * OS que o servidor ligou à visita no check-in (docs/128 P1) — é a que o checkout conclui. Pode
   * diferir de `ordemServicoId` (OrdemDoCheckin troca por outra da loja). undefined = não se sabe
   * (check-in não confirmado ou confirmado por versão antiga do app); null = visita sem OS lá.
   */
  ordemServicoServidorId?: string | null;
  /**
   * Visita avulsa por OS que já não estava pendente (docs/128 P2). Com `ordemServicoId` nulo: a OS
   * encerrada que o promotor tocou na Agenda, que vai no check-in só para a API gravar a visita
   * avulsa (perfil obrigado a seguir a agenda); depois da conversão no servidor, a OS que saiu da
   * visita. Para o aparelho, a visita não tem OS: sem formulários dela, sem selo no card dela.
   */
  osEncerradaId?: string | null;
  /** Mensagem do servidor quando ele gravou a visita como avulsa (docs/128 P2). */
  avisoAvulsa?: string | null;
  latitudeInicio: number;
  longitudeInicio: number;
  /** Precisão da leitura do check-in e se ela era simulada (docs/185). Nulos em visita antiga. */
  precisaoInicio?: number | null;
  simuladaInicio?: boolean;
  inicioEm: string;
  latitudeFim: number | null;
  longitudeFim: number | null;
  fimEm: string | null;
  /** "N de M obrigatórias" que o promotor viu ao finalizar — vai no check-out (régua de XP, docs/88 §5.1). */
  obrigatoriasFeitas: number | null;
  obrigatoriasTotal: number | null;
  /** Finalizar no horário em que saiu da loja (docs/92) — o servidor calcula a hora. */
  usarSaidaDetectada: boolean;
  /** Ciente nas ocorrências e desfecho da visita do vendedor (docs/161) — vão no check-out. */
  encerramento?: EncerramentoVisita | null;
  erro: string | null;
  criadoEm: string;
  atualizadoEm: string;
}

interface LinhaFilaVisita {
  id: string;
  usuario_id: string;
  servidor_id: string | null;
  status: string;
  ponto_venda_id: string;
  ponto_venda_json: string;
  ordem_servico_id: string | null;
  ordem_servico_escolhida: number | null;
  liberacao_id: string | null;
  ordem_servico_servidor_id?: string | null;
  os_encerrada_id?: string | null;
  aviso_avulsa?: string | null;
  latitude_inicio: number;
  longitude_inicio: number;
  precisao_inicio?: number | null;
  simulada_inicio?: number | null;
  inicio_em: string;
  latitude_fim: number | null;
  longitude_fim: number | null;
  fim_em: string | null;
  obrigatorias_feitas?: number | null;
  obrigatorias_total?: number | null;
  usar_saida_detectada?: number | null;
  encerramento_json?: string | null;
  erro: string | null;
  criado_em: string;
  atualizado_em: string;
}

// JSON ruim (aparelho com versão antiga mexida à mão) não derruba a fila: o check-out vai sem ele.
function lerEncerramento(json: string | null | undefined): EncerramentoVisita | null {
  if (!json) return null;
  try {
    const e = JSON.parse(json) as EncerramentoVisita;
    return { ciencias: Array.isArray(e.ciencias) ? e.ciencias : [], desfecho: e.desfecho ?? null };
  } catch {
    return null;
  }
}

function paraVisitaLocal(linha: LinhaFilaVisita): VisitaLocal {
  return {
    id: linha.id,
    usuarioId: linha.usuario_id,
    servidorId: linha.servidor_id,
    status: linha.status as StatusVisitaLocal,
    pontoVenda: JSON.parse(linha.ponto_venda_json) as PontoVenda,
    ordemServicoId: linha.ordem_servico_id,
    ordemServicoEscolhida: Boolean(linha.ordem_servico_escolhida),
    liberacaoId: linha.liberacao_id ?? null,
    ordemServicoServidorId: linha.ordem_servico_servidor_id == null ? undefined : linha.ordem_servico_servidor_id || null,
    osEncerradaId: linha.os_encerrada_id ?? null,
    avisoAvulsa: linha.aviso_avulsa ?? null,
    latitudeInicio: linha.latitude_inicio,
    longitudeInicio: linha.longitude_inicio,
    precisaoInicio: linha.precisao_inicio ?? null,
    simuladaInicio: Boolean(linha.simulada_inicio),
    inicioEm: linha.inicio_em,
    latitudeFim: linha.latitude_fim,
    longitudeFim: linha.longitude_fim,
    fimEm: linha.fim_em,
    obrigatoriasFeitas: linha.obrigatorias_feitas ?? null,
    obrigatoriasTotal: linha.obrigatorias_total ?? null,
    usarSaidaDetectada: Boolean(linha.usar_saida_detectada),
    encerramento: lerEncerramento(linha.encerramento_json),
    erro: linha.erro,
    criadoEm: linha.criado_em,
    atualizadoEm: linha.atualizado_em,
  };
}

export interface NovaVisitaLocal {
  usuarioId: string;
  pontoVenda: PontoVenda;
  ordemServicoId?: string | null;
  ordemServicoEscolhida?: boolean;
  // OS encerrada que vai no check-in para a API gravar a visita avulsa (docs/128 P2).
  osEncerradaId?: string | null;
  liberacaoId?: string | null;
  latitude: number;
  longitude: number;
  precisaoMetros?: number | null;
  simulada?: boolean;
}

/** Chamado no instante em que o promotor toca "Iniciar visita" — sempre síncrono/local, nunca depende de rede. */
export async function criarVisitaLocal(dados: NovaVisitaLocal): Promise<VisitaLocal> {
  const db = await getDatabase();
  const agora = new Date().toISOString();
  const id = gerarUuidLocal();
  const osEncerradaId = dados.ordemServicoId ? null : (dados.osEncerradaId ?? null);
  const escolhida = Boolean((dados.ordemServicoId || osEncerradaId) && dados.ordemServicoEscolhida);

  await escrever(
    `INSERT INTO fila_visitas (
      id, usuario_id, servidor_id, status, ponto_venda_id, ponto_venda_json, ordem_servico_id,
      ordem_servico_escolhida, liberacao_id, os_encerrada_id, latitude_inicio, longitude_inicio, precisao_inicio, simulada_inicio,
      inicio_em, latitude_fim, longitude_fim, fim_em, erro, criado_em, atualizado_em
    ) VALUES (?, ?, NULL, 'RASCUNHO', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, ?)`,
    [
      id,
      dados.usuarioId,
      dados.pontoVenda.id,
      JSON.stringify(dados.pontoVenda),
      dados.ordemServicoId ?? null,
      escolhida ? 1 : 0,
      dados.liberacaoId ?? null,
      osEncerradaId,
      dados.latitude,
      dados.longitude,
      dados.precisaoMetros ?? null,
      dados.simulada ? 1 : 0,
      agora,
      agora,
      agora,
    ],
  );

  return {
    id,
    usuarioId: dados.usuarioId,
    servidorId: null,
    status: 'RASCUNHO',
    pontoVenda: dados.pontoVenda,
    ordemServicoId: dados.ordemServicoId ?? null,
    ordemServicoEscolhida: escolhida,
    liberacaoId: dados.liberacaoId ?? null,
    osEncerradaId,
    avisoAvulsa: null,
    latitudeInicio: dados.latitude,
    longitudeInicio: dados.longitude,
    precisaoInicio: dados.precisaoMetros ?? null,
    simuladaInicio: Boolean(dados.simulada),
    inicioEm: agora,
    latitudeFim: null,
    longitudeFim: null,
    fimEm: null,
    obrigatoriasFeitas: null,
    obrigatoriasTotal: null,
    usarSaidaDetectada: false,
    encerramento: null,
    erro: null,
    criadoEm: agora,
    atualizadoEm: agora,
  };
}

export async function lerVisitaLocal(id: string): Promise<VisitaLocal | null> {
  const db = await getDatabase();
  const linha = await db.getFirstAsync<LinhaFilaVisita>('SELECT * FROM fila_visitas WHERE id = ?', [id]);
  return linha ? paraVisitaLocal(linha) : null;
}

/** Visita deste aparelho pelo id do servidor — o push só leva o id de lá (docs/92). */
export async function lerVisitaLocalPorServidorId(servidorId: string): Promise<VisitaLocal | null> {
  const db = await getDatabase();
  const linha = await db.getFirstAsync<LinhaFilaVisita>('SELECT * FROM fila_visitas WHERE servidor_id = ?', [servidorId]);
  return linha ? paraVisitaLocal(linha) : null;
}

/** Pro banner "visita em andamento" (PontosVendaListScreen) — só do promotor logado agora, nunca de quem usou o aparelho antes. */
export async function listarVisitasLocaisAbertas(usuarioId: string): Promise<VisitaLocal[]> {
  const db = await getDatabase();
  const linhas = await db.getAllAsync<LinhaFilaVisita>(
    `SELECT * FROM fila_visitas
     WHERE usuario_id = ? AND status IN ('RASCUNHO', 'CHECKIN_ENVIADO', 'FINALIZADA_LOCAL')
     ORDER BY criado_em DESC`,
    [usuarioId],
  );
  return linhas.map(paraVisitaLocal);
}

/** Pro card de "aguardando envio"/"rejeitada" no topo do Histórico. */
export async function listarVisitasLocaisPendentesOuRejeitadas(usuarioId: string): Promise<VisitaLocal[]> {
  const db = await getDatabase();
  const linhas = await db.getAllAsync<LinhaFilaVisita>(
    'SELECT * FROM fila_visitas WHERE usuario_id = ? ORDER BY criado_em DESC',
    [usuarioId],
  );
  return linhas.map(paraVisitaLocal);
}

/**
 * `servidor_id` é sempre gravado — precisa existir independente de qualquer coisa, é ele que
 * permite mandar registros/checkout depois. Já o `status` só avança de RASCUNHO pra
 * CHECKIN_ENVIADO — nunca sobrescreve um status mais adiantado. Sem essa guarda, uma corrida
 * real acontece: o promotor toca "Finalizar visita" (grava FINALIZADA_LOCAL + coordenadas)
 * enquanto a resposta do check-in ainda está voltando da rede; quando ela chega, um UPDATE
 * incondicional aqui reescrevia o status de volta pra CHECKIN_ENVIADO — o checkout já gravado
 * ficava com os dados prontos mas o status nunca mais batia com `FINALIZADA_LOCAL` (nem nesta
 * passada da fila, nem em nenhuma futura), então o checkout nunca era enviado e a visita ficava
 * "aberta" pro sempre no servidor.
 */
export async function marcarCheckinEnviado(id: string, servidorId: string, ordemServicoServidorId?: string | null): Promise<void> {
  const db = await getDatabase();
  await escrever(
    `UPDATE fila_visitas
     SET status = CASE WHEN status = 'RASCUNHO' THEN 'CHECKIN_ENVIADO' ELSE status END,
         servidor_id = ?, ordem_servico_servidor_id = ?, erro = NULL, atualizado_em = ?
     WHERE id = ?`,
    // undefined = a resposta não disse (fica NULL, como antes); null = o servidor não ligou OS.
    [servidorId, ordemServicoServidorId === undefined ? null : (ordemServicoServidorId ?? ''), new Date().toISOString(), id],
  );
}

/**
 * O servidor gravou a visita como avulsa porque a OS já não estava pendente (docs/128 P2): no
 * aparelho ela deixa de ser da OS (sem formulários dela, sem selo no card dela, o checkout não marca
 * a OS como concluída aqui) e guarda o aviso para a tela. Registros e checkout seguem normalmente.
 */
export async function marcarVisitaAvulsa(id: string, aviso: string): Promise<void> {
  await escrever(
    `UPDATE fila_visitas
     SET os_encerrada_id = COALESCE(ordem_servico_id, os_encerrada_id), ordem_servico_id = NULL,
         aviso_avulsa = ?, atualizado_em = ?
     WHERE id = ?`,
    [aviso, new Date().toISOString(), id],
  );
}

/**
 * A visita avulsa mandou a OS encerrada e o servidor a ligou (o gestor reabriu a OS antes do envio,
 * docs/128 P2): a visita volta a ser da OS no aparelho, com os formulários dela.
 */
export async function vincularOsReaberta(id: string, ordemServicoId: string): Promise<void> {
  await escrever(
    `UPDATE fila_visitas SET ordem_servico_id = ?, os_encerrada_id = NULL, atualizado_em = ?
     WHERE id = ? AND ordem_servico_id IS NULL AND os_encerrada_id = ?`,
    [ordemServicoId, new Date().toISOString(), id, ordemServicoId],
  );
}

export async function marcarVisitaRejeitada(id: string, erro: string): Promise<void> {
  const db = await getDatabase();
  await escrever(`UPDATE fila_visitas SET status = 'REJEITADA', erro = ?, atualizado_em = ? WHERE id = ?`, [
    erro,
    new Date().toISOString(),
    id,
  ]);
}

/**
 * Guarda a última mensagem de erro sem mudar o status — usado tanto pro check-in que caiu por
 * falta de rede (continua RASCUNHO, tenta de novo sozinho) quanto pro checkout que falhou
 * (continua FINALIZADA_LOCAL — não existe "checkout rejeitado" terminal, a regra de raio só
 * vale no check-in, ver docs/02-API-BACKEND.md regra de negócio 1). Só pra exibição na UI.
 */
export async function atualizarErroVisita(id: string, erro: string): Promise<void> {
  const db = await getDatabase();
  await escrever(`UPDATE fila_visitas SET erro = ?, atualizado_em = ? WHERE id = ?`, [
    erro,
    new Date().toISOString(),
    id,
  ]);
}

/**
 * Desfaz o "finalizar" local: FINALIZADA_LOCAL volta a CHECKIN_ENVIADO (ou RASCUNHO, se o check-in
 * nunca chegou no servidor) e limpa o checkout gravado. É a saída quando o servidor recusa o
 * checkout de forma permanente (ex.: formulário obrigatório de Direcionamento pendente) — sem
 * isso a visita ficava presa em FINALIZADA_LOCAL reenviando o mesmo checkout recusado pra sempre.
 */
export async function reabrirVisitaLocal(id: string): Promise<void> {
  const db = await getDatabase();
  await escrever(
    `UPDATE fila_visitas
     SET status = CASE WHEN servidor_id IS NULL THEN 'RASCUNHO' ELSE 'CHECKIN_ENVIADO' END,
         latitude_fim = NULL, longitude_fim = NULL, fim_em = NULL, usar_saida_detectada = 0, erro = NULL, atualizado_em = ?
     WHERE id = ? AND status = 'FINALIZADA_LOCAL'`,
    [new Date().toISOString(), id],
  );
}

export async function finalizarVisitaLocal(
  id: string,
  latitude: number,
  longitude: number,
  obrigatorias?: { feitas: number; total: number },
  usarSaidaDetectada = false,
  encerramento: EncerramentoVisita | null = null,
): Promise<void> {
  const db = await getDatabase();
  const agora = new Date().toISOString();
  await escrever(
    `UPDATE fila_visitas SET status = 'FINALIZADA_LOCAL', latitude_fim = ?, longitude_fim = ?, fim_em = ?,
       obrigatorias_feitas = ?, obrigatorias_total = ?, usar_saida_detectada = ?, encerramento_json = ?, atualizado_em = ? WHERE id = ?`,
    [latitude, longitude, agora, obrigatorias?.feitas ?? null, obrigatorias?.total ?? null, usarSaidaDetectada ? 1 : 0, encerramento ? JSON.stringify(encerramento) : null, agora, id],
  );
}

/**
 * Chamado em dois momentos: (1) checkout confirmado pelo servidor — a visita já existe lá,
 * essa cópia local perdeu utilidade; (2) promotor descarta uma visita REJEITADA de propósito.
 * Remove a linha, os registros filhos e qualquer imagem copiada pro disco (ver
 * `lib/db/filaRegistros.ts`) — nunca deixa arquivo órfão ocupando espaço no aparelho.
 */
export type MotivoExclusaoVisita =
  | 'checkout-confirmado'
  | 'descarte-rejeitada'
  | 'descarte-forcado'
  | 'cancelamento-pelo-promotor';

// Por que cada visita saiu do aparelho nesta sessão do app — a tela da visita usa pra dizer
// "finalizada com sucesso" em vez de "saiu sem ser finalizada" quando o checkout confirmou tão
// rápido que ela nem chegou a ver o status FINALIZADA_LOCAL. Só memória: depois de reabrir o app
// a tela não existe mais pra perguntar.
const motivosExclusao = new Map<string, MotivoExclusaoVisita>();

export function motivoExclusaoVisita(id: string): MotivoExclusaoVisita | null {
  return motivosExclusao.get(id) ?? null;
}

/**
 * Visitas confirmadas pelo servidor nesta sessão (docs/110): a linha sai da fila no checkout, mas o
 * card da Agenda só vira "Realizada" quando a lista da API for relida — até lá mostra "✓ Enviada"
 * em vez de voltar pra "Pendente"/"Atrasada". Só memória.
 */
export interface VisitaConfirmada {
  ordemServicoId: string | null;
  pontoVendaId: string;
  confirmadaEm: string;
}
const confirmadas = new Map<string, VisitaConfirmada>();

export function visitasConfirmadasNestaSessao(): VisitaConfirmada[] {
  return [...confirmadas.values()];
}

export async function excluirVisitaLocalCompleta(id: string, motivo: MotivoExclusaoVisita): Promise<void> {
  // Log pra rastrear "a visita sumiu": sempre diz QUEM apagou a visita do aparelho.
  console.log(`[fila] visita ${id} removida do aparelho — motivo: ${motivo}`);
  motivosExclusao.set(id, motivo);
  if (motivo === 'checkout-confirmado') {
    const visita = await lerVisitaLocal(id).catch(() => null);
    if (visita) {
      confirmadas.set(id, { ordemServicoId: visita.ordemServicoId, pontoVendaId: visita.pontoVenda.id, confirmadaEm: new Date().toISOString() });
    }
  }
  const registros = await listarRegistrosLocais(id);
  // docs/112: visita saindo do aparelho. Confirmada = fotos já no servidor; qualquer outro motivo
  // com foto de registro ainda não enviado é perda e vira evento no Sentry.
  const fotosNaoEnviadas = registros.filter((r) => r.status !== 'ENVIADO').reduce((n, r) => n + r.imagensLocais.length, 0);
  registrarEvento('visita_removida', { motivo, registros: registros.length, fotosNaoEnviadas }, id);
  if (motivo !== 'checkout-confirmado') avisarPerdaDeFoto(`rascunho_apagado_com_visita:${motivo}`, fotosNaoEnviadas, id);
  for (const registro of registros) {
    for (const uri of registro.imagensLocais) {
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
  await excluirRegistrosDaVisita(id);
  // Respostas ao "ainda está lá?" desta visita (docs/83) — já foram ou não vão mais.
  await excluirRespostasDaVisita(id);
  // Respostas da aba Pendências (docs/186), idem.
  await excluirConferenciasDaVisita(id);
  // Coleta guiada não salva (rascunho) — sem a visita, não tem mais pra onde ir.
  await apagarRascunhosDaVisita(id, motivo);
  // Formulário em andamento (docs/99) — pertence à visita, some com ela.
  await apagarRascunhosRegistroDaVisita(id, motivo);

  const db = await getDatabase();
  await escrever('DELETE FROM fila_visitas WHERE id = ?', [id]);
}

/**
 * Reenvio autorizado de check-in recusado (docs/116): o servidor aceitou a visita, então ela volta
 * pra fila no passo em que estava — FINALIZADA_LOCAL se o promotor já tinha finalizado (manda
 * registros e checkout), senão CHECKIN_ENVIADO (visita em andamento).
 */
export async function restaurarVisitaRejeitada(id: string, servidorId: string): Promise<void> {
  await escrever(
    `UPDATE fila_visitas
     SET status = CASE WHEN fim_em IS NOT NULL THEN 'FINALIZADA_LOCAL' ELSE 'CHECKIN_ENVIADO' END,
         servidor_id = ?, erro = NULL, atualizado_em = ?
     WHERE id = ? AND status = 'REJEITADA'`,
    [servidorId, new Date().toISOString(), id],
  );
}
