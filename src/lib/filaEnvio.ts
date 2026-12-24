import { cienciasParaEnvio, desfechoParaEnvio } from './encerramentoVisita';
import { chaveDaFoto } from './fotosNomeadas';
import axios from 'axios';
import { type CheckinPayload, criarRegistro, enviarImagemRegistro, finalizarVisita, iniciarVisita, responderAcompanhamento } from './api/visitas';
import { mensagemVisitaAvulsa } from './visitaAvulsa';
import { listarRespostasDaVisita, marcarRespostaComErro, marcarRespostaEnviada } from './db/filaAcompanhamentos';
import { listarConferenciasDaVisita, marcarConferenciaEnviada } from './db/filaConferencias';
import { enviarConferencias } from './api/alertasAbertos';
import { ehErroDeRede, ehErroTransitorio } from './db/database';
import {
  descartarRegistrosDaVisita,
  listarRegistrosLocais,
  marcarImagemEnviada,
  marcarRegistroComErro,
  marcarRegistroCriadoNoServidor,
  type RegistroLocal,
} from './db/filaRegistros';
import { registrarEnvioFoto, reportarRecusaFila } from './sentry';
import {
  atualizarErroVisita,
  excluirVisitaLocalCompleta,
  lerVisitaLocal,
  listarVisitasLocaisPendentesOuRejeitadas,
  marcarCheckinEnviado,
  marcarVisitaAvulsa,
  marcarVisitaRejeitada,
  reabrirVisitaLocal,
  type VisitaLocal,
  vincularOsReaberta,
} from './db/filaVisitas';
import { contarNaoVendasLocaisPendentes } from './db/filaNaoVendas';
import { marcarOsConcluidaLocal } from './db/osConcluidasLocal';
import type { Visita } from '../types/api';
import { contarPedidosLocaisPendentes, listarPedidosLocais } from './db/filaPedidosVenda';
import { enviarNaoVendasPendentes } from './filaNaoVendas';
import { enviarAcoesPlanoPendentes } from './filaAcoesPlano';
import { contarMovimentosPendentes } from './db/filaAcoesPlano';
import { contarAcoesComunicadosPendentes, enviarAcoesComunicadosPendentes } from './filaComunicados';
import { contarNotificacoesPendentes, enviarNotificacoesPendentes } from './filaNotificacoes';
import { contarAcoesMaterialPendentes, enviarAcoesMaterialPendentes } from './filaMaterialApoio';
import { contarClientesNovosLocaisPendentes } from './db/filaClientesNovos';
import { enviarClientesNovosPendentes } from './filaClientesNovos';
import { enviarCorrecoesPendentes } from './filaCorrecoesLocalizacao';
import { contarCorrecoesLocaisPendentes } from './db/filaCorrecoesLocalizacao';
import { enviarPedidosVendaPendentes, pedidoEhDaVisita } from './filaPedidosVenda';
import { estaOnline } from './network';
import { enviarReposicoesPendentes } from './filaReposicoes';
import { contarReposicoesLocaisPendentes } from './db/filaReposicoes';

// Mesmo padrão de lib/api/client.ts (authEvents) — telas assinam isso pra saber quando reler
// suas queries locais (visita, registros, banner de "visita em andamento") sem precisar de
// polling. Disparado ao fim de toda passada, mesmo quando nada mudou (reler SQLite local é
// barato, mais simples que rastrear se algo de fato mudou).
export const filaEnvioEvents = new EventTarget();
export const FILA_ENVIO_ATUALIZADA_EVENT = 'fila-envio:atualizada';
/** Começou uma passada com rede — selo "Enviando ao servidor" (docs/110). */
export const FILA_ENVIO_INICIOU_EVENT = 'fila-envio:iniciou';
// Diferente do de cima (que dispara em toda passada): este só dispara quando a passada MUDOU algo no
// servidor (check-in, registro ou checkout confirmado) — é o gatilho pra recarregar Agenda/Histórico,
// que mostram dado do servidor e ficavam com "Em andamento" depois da visita já finalizada.
export const FILA_ENVIO_SERVIDOR_MUDOU_EVENT = 'fila-envio:servidor-mudou';

/**
 * Motor da fila de envio (offline-first de verdade — ver docs/04-APP-MOBILE.md "Fila offline de
 * envio"). Processa TODAS as visitas pendentes do usuário logado, mais antiga primeiro, cada
 * uma até onde der: check-in → registros (foto/ruptura/observação) → checkout, nessa ordem —
 * nunca manda um registro antes do check-in ter sido aceito pelo servidor (não existe visita
 * pra anexar) nem o checkout antes dos registros pendentes serem tentados.
 *
 * Cada passo que falha de forma TRANSITÓRIA (`ehErroTransitorio` — sem rede, ou 5xx passageiro
 * do servidor) para o processamento *daquela visita* na hora — não é culpa do que foi enviado,
 * tentar de novo agora ia falhar do mesmo jeito — mas segue tentando as outras visitas da fila
 * (podem ter passos diferentes pendentes) só pra não desperdiçar a verificação de rede já feita
 * no início; na prática, se a primeira chamada cair por rede, as seguintes tendem a cair também,
 * então o resultado prático costuma ser "tenta tudo, nada vai". O check-in manda
 * `idempotency_key` (uuid local da visita) em toda tentativa — se o servidor já tiver processado
 * uma tentativa anterior (app fechou entre a resposta e a gravação local), a próxima retentativa
 * automática recebe a MESMA visita de volta em vez de duplicar, ver
 * VisitaController::store.
 *
 * Falha PERMANENTE do servidor (validação de negócio, 4xx — não tem erro de rede nem 5xx nisso)
 * é tratada por camada, porque tentar de novo com o mesmo payload dá o mesmo resultado:
 *   - check-in rejeitado (ex.: fora do raio) → visita inteira vira REJEITADA, registros dela
 *     viram DESCARTADO (nunca vão ter pra onde ir) — ver docs/02-API-BACKEND.md regra 1.
 *   - registro individual rejeitado → só aquele registro vira ERRO (fica esperando o promotor
 *     notar/corrigir/reenviar na mão), os demais (e o checkout) seguem normalmente. Um registro
 *     rejeitado por falha TRANSITÓRIA (5xx/rede), ao contrário, nem chega a virar ERRO — continua
 *     PENDENTE e a própria fila tenta de novo sozinha na próxima passada, sem o promotor precisar
 *     notar nada.
 *   - checkout rejeitado → não deveria acontecer (raio só vale no check-in), mas se acontecer
 *     fica em FINALIZADA_LOCAL e tenta de novo depois, sem estado terminal pra isso.
 */

export interface ResultadoFilaEnvio {
  visitasEnviadas: number;
  visitasRejeitadas: number;
  registrosEnviados: number;
  registrosComErro: number;
  checkoutsConfirmados: number;
  // Pedido de venda fechado sem internet (docs/120, lib/filaPedidosVenda.ts).
  pedidosEnviados: number;
  pedidosComErro: number;
  // "Não vendeu" feito sem internet (lib/filaNaoVendas.ts).
  naoVendasEnviadas: number;
  naoVendasComErro: number;
  // Etapa de plano de ação movimentada no aparelho (docs/172, lib/filaAcoesPlano.ts).
  acoesPlanoEnviadas: number;
  acoesPlanoComErro: number;
}

const RESULTADO_VAZIO: ResultadoFilaEnvio = {
  visitasEnviadas: 0,
  visitasRejeitadas: 0,
  registrosEnviados: 0,
  registrosComErro: 0,
  checkoutsConfirmados: 0,
  pedidosEnviados: 0,
  pedidosComErro: 0,
  naoVendasEnviadas: 0,
  naoVendasComErro: 0,
  acoesPlanoEnviadas: 0,
  acoesPlanoComErro: 0,
};

// Uma passada por vez (ex.: reconexão e volta de background quase juntas) — evita duplicar upload
// em voo. Mas a chamada que chega no meio NÃO é mais perdida (docs/51 §3.1): ela liga
// `pedidoPendente` e a passada em curso roda outra na sequência — antes, o checkout tocado
// enquanto o check-in ainda subia ficava parado no celular até o próximo gatilho.
let emAndamento = false;
let pedidoPendente = false;
// Quando a passada em curso começou. Uma passada que nunca termina (chamada de rede pendurada, app
// voltando de background com socket morto) deixava `emAndamento` verdadeiro pra sempre e TODA
// tentativa seguinte era descartada em silêncio — a fila inteira parava até fechar o app. Passou
// do limite, a passada nova assume.
let inicioDaPassada = 0;
let enviandoAgora = false;

/** A fila está mandando coisas pro servidor neste momento (com rede). */
export function filaEnviandoAgora(): boolean {
  return enviandoAgora;
}
const LIMITE_PASSADA_MS = 3 * 60_000;

export async function processarFilaEnvio(usuarioId: string): Promise<ResultadoFilaEnvio> {
  if (emAndamento && Date.now() - inicioDaPassada < LIMITE_PASSADA_MS) {
    pedidoPendente = true;
    return { ...RESULTADO_VAZIO };
  }
  emAndamento = true;
  pedidoPendente = false;
  inicioDaPassada = Date.now();

  const resultado: ResultadoFilaEnvio = { ...RESULTADO_VAZIO };

  try {
    if (!(await estaOnline())) return resultado;

    // Selo "Enviando ao servidor" (docs/110): só durante uma passada que de fato vai à rede.
    enviandoAgora = true;
    filaEnvioEvents.dispatchEvent(new Event(FILA_ENVIO_INICIOU_EVENT));

    const visitas = await listarVisitasLocaisPendentesOuRejeitadas(usuarioId);
    const ordenadas = [...visitas].sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));

    // Check-in só sobe depois que a visita anterior fechou no servidor. Antes, uma foto da loja
    // anterior falhando (rede fraca) fazia a fila pular pro check-in da próxima com a anterior
    // ainda ABERTA lá — e o servidor recusava: "Você já está em uma visita em ...".
    let anteriorEmAberto = false;
    for (const visita of ordenadas) {
      await processarVisita(visita, resultado, anteriorEmAberto);
      if (visita.status === 'REJEITADA') continue;
      const depois = await lerVisitaLocal(visita.id);
      if (depois && depois.status !== 'REJEITADA') anteriorEmAberto = true;
    }

    // Depois das visitas: o pedido feito numa visita sem sinal precisa do check-in já aceito.
    const pedidos = await enviarPedidosVendaPendentes(usuarioId);
    resultado.pedidosEnviados += pedidos.enviados;
    resultado.pedidosComErro += pedidos.comErro;
    const naoVendas = await enviarNaoVendasPendentes(usuarioId);
    resultado.naoVendasEnviadas += naoVendas.enviadas;
    resultado.naoVendasComErro += naoVendas.comErro;
    // Etapa de plano de ação concluída/travada no aparelho (docs/172): depois das visitas e dos
    // pedidos, que ela referencia. Falha aqui não segura o resto da fila.
    // Conta no progresso: sem isso o SERVIDOR_MUDOU não saía numa passada que só mandou ações, e
    // "Minhas ações" relia a fila (já sem o movimento) sobre a resposta antiga do servidor, com a
    // etapa de volta em "Abertas".
    const acoesPlano = await enviarAcoesPlanoPendentes(usuarioId).catch(() => ({ enviadas: 0, comErro: 0 }));
    resultado.acoesPlanoEnviadas += acoesPlano.enviadas;
    resultado.acoesPlanoComErro += acoesPlano.comErro;
    // Cliente novo cadastrado sem internet (docs/147): falha aqui não segura o resto da fila.
    await enviarClientesNovosPendentes(usuarioId).catch(() => undefined);
    // Correção de localização feita sem internet (docs/151): não muda nada na visita, só vai ao gestor.
    await enviarCorrecoesPendentes(usuarioId);
    // Comunicado lido/confirmado sem internet (docs/159): falha aqui não segura o resto da fila.
    await enviarAcoesComunicadosPendentes(usuarioId).catch(() => undefined);
    // Central de notificações (Praxis #602): lida/não lida/marcar todas sem internet.
    await enviarNotificacoesPendentes(usuarioId).catch(() => undefined);
    // Material de apoio lido / "Li e entendi" sem internet (tarefa #604): idem.
    await enviarAcoesMaterialPendentes(usuarioId).catch(() => undefined);
    // Reposição depois da entrega concluída sem internet (docs/173 §2): depois das visitas, porque a
    // conclusão aponta a visita. Falha aqui não segura o resto da fila.
    await enviarReposicoesPendentes(usuarioId).catch(() => undefined);
  } catch (err) {
    // Rede/API já são tratadas passo a passo dentro de processarVisita (enviarCheckin/
    // enviarRegistro/enviarCheckout, cada um com seu próprio try/catch) — isso aqui é o piso de
    // segurança pra qualquer coisa INESPERADA que escape delas (ex.: leitura do SQLite local
    // falhando no meio da passada). Esta função roda solta, sem ninguém no chamador esperando
    // (`void processarFilaEnvio(...)` em MainTabs.tsx) — sem este catch, uma rejeição aqui vira
    // promise rejeitada sem handler, e é exatamente esse tipo de erro não tratado que fecha o
    // app sozinho num build de produção (Hermes não tem red box pra amortecer, só derruba).
    if (__DEV__) console.warn('[filaEnvio] falha inesperada processando a fila', err);
  } finally {
    emAndamento = false;
    enviandoAgora = false;
    ultimaPassadaEm = new Date().toISOString();
    filaEnvioEvents.dispatchEvent(new Event(FILA_ENVIO_ATUALIZADA_EVENT));
    if (houveProgresso(resultado)) {
      filaEnvioEvents.dispatchEvent(new Event(FILA_ENVIO_SERVIDOR_MUDOU_EVENT));
    }
  }

  // Alguém pediu envio enquanto esta passada rodava: roda de novo já (pega o que foi gravado depois
  // que a lista foi lida). Aguardado aqui pra quem chamou ver o resultado somado.
  if (pedidoPendente) {
    pedidoPendente = false;
    const extra = await processarFilaEnvio(usuarioId);
    for (const chave of Object.keys(resultado) as (keyof ResultadoFilaEnvio)[]) resultado[chave] += extra[chave];
    return resultado;
  }

  void agendarRetentativa(usuarioId, houveProgresso(resultado));
  return resultado;
}

function houveProgresso(resultado: ResultadoFilaEnvio): boolean {
  return (
    resultado.visitasEnviadas +
      resultado.registrosEnviados +
      resultado.checkoutsConfirmados +
      resultado.pedidosEnviados +
      resultado.naoVendasEnviadas +
      resultado.acoesPlanoEnviadas >
    0
  );
}

// ——— Retentativa periódica (docs/51 §3.2 / Fase 1) ———
//
// Sem isto, uma falha passageira (5xx, timeout, rede caindo no meio) deixava o item parado até o
// próximo gatilho (sair e voltar do app, reconectar) — com o app aberto e a rede estável, podia não
// vir nunca. Só existe com o app em primeiro plano (MainTabs liga/desliga) e algo pendente na
// fila; espera cresce sem progresso e volta pro começo quando algo passa. Fila vazia = sem timer.
export const ESPERAS_RETENTATIVA_MS = [15_000, 30_000, 60_000, 120_000];

let retentativa: { usuarioId: string; passo: number; timer: ReturnType<typeof setTimeout> | null } | null = null;
let ultimaPassadaEm: string | null = null;

/** Quando a última passada terminou (com ou sem sucesso) — a UI mostra "última tentativa". */
export function ultimaTentativaEnvioEm(): string | null {
  return ultimaPassadaEm;
}

/** App em primeiro plano: liga a retentativa e já faz uma passada. */
export function ligarRetentativaAutomatica(usuarioId: string): void {
  desligarRetentativaAutomatica();
  retentativa = { usuarioId, passo: 0, timer: null };
  void processarFilaEnvio(usuarioId).catch(() => {});
}

/** App em segundo plano / logout: nenhum timer fica vivo. */
export function desligarRetentativaAutomatica(): void {
  if (retentativa?.timer) clearTimeout(retentativa.timer);
  retentativa = null;
}

async function agendarRetentativa(usuarioId: string, progrediu: boolean): Promise<void> {
  if (!retentativa || retentativa.usuarioId !== usuarioId) return;
  if (retentativa.timer) clearTimeout(retentativa.timer);
  retentativa.timer = null;

  const pendente = await contarPendenciasEnvio(usuarioId).catch(() => 0);
  // Desligada (ou trocou de usuário) enquanto contava.
  if (!retentativa || retentativa.usuarioId !== usuarioId) return;
  if (pendente === 0) {
    retentativa.passo = 0;
    return;
  }

  if (progrediu) retentativa.passo = 0;
  const espera = ESPERAS_RETENTATIVA_MS[Math.min(retentativa.passo, ESPERAS_RETENTATIVA_MS.length - 1)];
  retentativa.passo += 1;
  retentativa.timer = setTimeout(() => {
    if (retentativa) retentativa.timer = null;
    void processarFilaEnvio(usuarioId).catch(() => {});
  }, espera);
}

/**
 * Quantas visitas ainda têm algo a mandar: check-in não aceito, registro pendente ou checkout não
 * confirmado (mais pedidos, não vendas, clientes novos, correções e lido/confirmado de comunicado,
 * docs/159: entra aqui para a retentativa automática reagendar quando o servidor dá 5xx). Visita aberta já com tudo enviado não conta (não há o que mandar até finalizar), nem
 * REJEITADA (espera o promotor descartar).
 */
export async function contarPendenciasEnvio(usuarioId: string): Promise<number> {
  const visitas = await listarVisitasLocaisPendentesOuRejeitadas(usuarioId);
  let total = 0;
  for (const visita of visitas) {
    if (visita.status === 'REJEITADA') continue;
    if (!visita.servidorId || visita.status === 'FINALIZADA_LOCAL') {
      total += 1;
      continue;
    }
    const registros = await listarRegistrosLocais(visita.id);
    if (registros.some((r) => r.status === 'PENDENTE')) total += 1;
  }
  return total + (await contarPedidosLocaisPendentes(usuarioId)) + (await contarNaoVendasLocaisPendentes(usuarioId)) + (await contarClientesNovosLocaisPendentes(usuarioId).catch(() => 0)) + (await contarCorrecoesLocaisPendentes(usuarioId)) + (await contarAcoesComunicadosPendentes(usuarioId).catch(() => 0)) + (await contarNotificacoesPendentes(usuarioId).catch(() => 0)) + (await contarAcoesMaterialPendentes(usuarioId).catch(() => 0)) + (await contarMovimentosPendentes(usuarioId).catch(() => 0)) + (await contarReposicoesLocaisPendentes(usuarioId).catch(() => 0));
}

async function processarVisita(
  visitaInicial: VisitaLocal,
  resultado: ResultadoFilaEnvio,
  anteriorEmAberto = false,
): Promise<void> {
  if (visitaInicial.status === 'REJEITADA') {
    return; // aguarda o promotor descartar manualmente (ver descartarVisitaRejeitada em visitaLocal.ts)
  }

  let visita = visitaInicial;

  if (!visita.servidorId) {
    if (anteriorEmAberto) return; // espera o check-out da anterior confirmar (ver processarFilaEnvio)
    const enviou = await enviarCheckin(visita, resultado);
    if (!enviou) return;

    const atualizada = await lerVisitaLocal(visita.id);
    if (!atualizada) return; // foi excluída por outro processo entre uma chamada e outra — nada a fazer
    visita = atualizada;
  }

  // Rede lenta: primeiro os DADOS de todos os registros (poucos bytes — a ruptura aparece no painel
  // em segundos), depois as fotos, uma por vez. Antes cada registro subia junto das suas fotos e
  // uma foto pesada segurava todos os registros de trás.
  const registros = await listarRegistrosLocais(visita.id);
  for (const registro of registros.filter((r) => r.status === 'PENDENTE' && !r.servidorId)) {
    const continuar = await enviarRegistro(visita, registro, resultado);
    if (!continuar) return;
  }

  // "Ainda está lá?" (docs/83): depois dos registros (a resposta pode apontar pro do formulário) e
  // antes do checkout (que apaga a visita do aparelho). Não espera as fotos.
  if (!(await enviarRespostasAcompanhamento(visita))) return;
  // Aba Pendências (docs/186): também antes do checkout, que apaga a visita do aparelho.
  if (!(await enviarConferenciasDaVisita(visita))) return;

  // Fotos antes do check-out: ele apaga a visita do aparelho, e as fotos junto.
  for (const registro of await listarRegistrosLocais(visita.id)) {
    if (registro.status !== 'PENDENTE' || !registro.servidorId) continue;
    const continuar = await enviarFotosDoRegistro(visita, registro);
    if (!continuar) return;
  }

  if (visita.status === 'FINALIZADA_LOCAL') {
    // Pedidos desta visita antes do checkout (docs/161): o check-in já foi aceito, e o servidor só
    // dá a ruptura por atendida (ciente com BLOQUEIA/AVISA) se o pedido já estiver gravado na
    // visita. Pedido ainda na fila (rede caiu no meio): o checkout espera a próxima passada.
    const daVisita = { id: visita.id, servidorId: visita.servidorId };
    const pedidos = await enviarPedidosVendaPendentes(visita.usuarioId, daVisita);
    resultado.pedidosEnviados += pedidos.enviados;
    resultado.pedidosComErro += pedidos.comErro;
    const aindaNaFila = (await listarPedidosLocais(visita.usuarioId)).some((p) => p.status === 'PENDENTE' && pedidoEhDaVisita(p, daVisita));
    if (aindaNaFila) return;

    if (await enviarCheckout(visita)) resultado.checkoutsConfirmados += 1;
  }
}

/** @returns false só com falha transitória — para a visita agora e tenta na próxima passada. */
async function enviarRespostasAcompanhamento(visita: VisitaLocal): Promise<boolean> {
  const respostas = (await listarRespostasDaVisita(visita.id)).filter((r) => r.status === 'PENDENTE');
  if (respostas.length === 0) return true;
  const registros = await listarRegistrosLocais(visita.id);

  for (const r of respostas) {
    const registro = r.registroLocalId ? registros.find((x) => x.id === r.registroLocalId) : undefined;
    // Registro do formulário ainda não foi: espera ele (volta na próxima passada).
    if (registro && registro.status === 'PENDENTE' && !registro.servidorId) return false;
    try {
      await responderAcompanhamento(visita.servidorId!, r.acompanhamentoUuid, {
        resposta: r.resposta,
        idempotency_key: r.id,
        criado_em: r.criadoEm,
        // Registro recusado pelo servidor (ERRO): a resposta vai sem ele.
        registro_uuid: registro?.servidorId ?? undefined,
      });
      await marcarRespostaEnviada(r.id);
    } catch (err) {
      if (ehFalhaPassageira(err)) return false;
      // Recusa permanente (acompanhamento sumiu, outra loja...): não trava a visita nem o checkout.
      reportarRecusaFila('registro', err);
      await marcarRespostaComErro(r.id, mensagemDeErroServidor(err) ?? 'Resposta recusada pelo servidor.');
      await marcarRespostaEnviada(r.id);
    }
  }
  return true;
}

/** Respostas da aba Pendências, num lote. @returns false só com falha transitória. */
async function enviarConferenciasDaVisita(visita: VisitaLocal): Promise<boolean> {
  const pendentes = (await listarConferenciasDaVisita(visita.id)).filter((c) => c.status === 'PENDENTE');
  if (pendentes.length === 0) return true;
  try {
    const resultado = await enviarConferencias(
      pendentes.map((c) => ({
        uuid: c.id,
        registro_id: c.registroUuid,
        visita_id: visita.servidorId!,
        resposta: c.resposta,
        pedido: c.pedido,
        respondido_em: c.criadoEm,
      })),
    );
    for (const c of pendentes) {
      const r = resultado.find((x) => x.uuid === c.id);
      // Recusa (alerta sumiu, parâmetro desligado...): não trava a visita nem o checkout.
      await marcarConferenciaEnviada(c.id, r?.situacao === 'IGNORADO' ? (r.motivo ?? 'Resposta recusada pelo servidor.') : null);
    }
  } catch (err) {
    if (ehFalhaPassageira(err)) return false;
    reportarRecusaFila('registro', err);
    for (const c of pendentes) await marcarConferenciaEnviada(c.id, mensagemDeErroServidor(err) ?? 'Resposta recusada pelo servidor.');
  }
  return true;
}

/** Token vencido ou derrubado (401): a API nem olhou o que foi enviado. */
function ehSessaoEncerrada(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 401;
}

/**
 * Falha que não é recusa do que foi enviado: rede, 5xx, 426 (`ehErroTransitorio`) e também a sessão
 * encerrada (401). Sem o 401 aqui, quem passava mais de 7 dias sem abrir o app voltava, a fila
 * mandava o check-in com o token vencido e a visita virava REJEITADA com os registros e fotos
 * DESCARTADOS (docs/57 #11, docs/207). Fica tudo guardado e sobe depois do novo login — as outras
 * filas (pedidos, não vendas, reposições...) já tratavam o 401 assim.
 */
function ehFalhaPassageira(err: unknown): boolean {
  return ehErroTransitorio(err) || ehSessaoEncerrada(err);
}

/** O check-in desta visita como a fila manda — reaproveitado pelo reenvio autorizado (docs/116). */
export function montarCheckinPayload(visita: VisitaLocal): CheckinPayload {
  return {
    ponto_venda_uuid: visita.pontoVenda.id,
    latitude: visita.latitudeInicio,
    longitude: visita.longitudeInicio,
    // docs/185: com a precisão, o check-in dentro do raio confirma a loja; simulada nunca confirma.
    ...(visita.precisaoInicio != null ? { precisao_metros: Math.round(visita.precisaoInicio * 10) / 10 } : {}),
    ...(visita.simuladaInicio ? { posicao_simulada: true } : {}),
    // Visita avulsa sem OS no aparelho pode levar a OS encerrada (docs/128 P2): a API grava a
    // visita sem ela, e a escolha do card é o que libera quem só visita pela agenda.
    ordem_servico_uuid: visita.ordemServicoId ?? visita.osEncerradaId ?? undefined,
    ordem_servico_escolhida: visita.ordemServicoEscolhida || undefined,
    liberacao_uuid: visita.liberacaoId ?? undefined,
    idempotency_key: visita.id,
    inicio_em: visita.inicioEm,
  };
}

/**
 * Qual OS o checkout confirmado concluiu no servidor (docs/128 P1). Vale, nesta ordem: a que a
 * resposta do checkout trouxer (só o reenvio de visita já encerrada traz); a que o servidor ligou no
 * check-in (pode não ser a que o app mandou — OrdemDoCheckin troca por outra da loja); e, só para
 * check-in confirmado por versão antiga do app, a da visita local. Visita cancelada pelo gestor não
 * concluiu nada: a OS volta a ficar pendente no servidor.
 */
export function osConcluidaPeloCheckout(visita: VisitaLocal, noServidor: Pick<Visita, 'status' | 'ordem_servico'> | null | undefined): string | null {
  if (noServidor?.status === 'CANCELADA') return null;
  if (noServidor && noServidor.ordem_servico !== undefined) return noServidor.ordem_servico?.id ?? null;
  if (visita.ordemServicoServidorId !== undefined) return visita.ordemServicoServidorId;
  return visita.ordemServicoId;
}

async function enviarCheckin(visita: VisitaLocal, resultado: ResultadoFilaEnvio): Promise<boolean> {
  try {
    // `idempotency_key` = o mesmo uuid local em toda tentativa desta visita — é o que torna seguro
    // reter e tentar de novo abaixo mesmo quando a falha foi transitória (o servidor pode até ter
    // processado a chamada anterior sem a resposta chegar até aqui). `inicio_em` = a hora em que o
    // promotor fez o check-in no campo (docs/51 Fase 2), não a hora em que o envio chegou.
    const servidor = await iniciarVisita(montarCheckinPayload(visita));
    // OS que já não estava pendente (docs/128 P2): o servidor gravou a visita avulsa em vez de
    // recusar. No aparelho ela deixa de ser da OS antes de marcar o check-in, e registros e checkout
    // seguem — nada de REJEITADA nem registro DESCARTADO.
    if (servidor.visita_avulsa) {
      await marcarVisitaAvulsa(visita.id, mensagemVisitaAvulsa(servidor.visita_avulsa));
      console.log(`[fila] check-in gravado como visita avulsa (visita ${visita.id}, OS ${servidor.visita_avulsa.ordem_servico?.id ?? '?'})`);
    } else if (!visita.ordemServicoId && visita.osEncerradaId && servidor.ordem_servico?.id === visita.osEncerradaId) {
      await vincularOsReaberta(visita.id, visita.osEncerradaId);
    }
    // Guarda a OS que o servidor ligou (docs/128 P1): é ela que o checkout conclui, e a resposta do
    // checkout normal não traz a OS de volta.
    await marcarCheckinEnviado(visita.id, servidor.id, servidor.ordem_servico === undefined ? undefined : (servidor.ordem_servico?.id ?? null));
    console.log(`[fila] check-in confirmado (visita ${visita.id} → servidor ${servidor.id})`);
    resultado.visitasEnviadas += 1;
    return true;
  } catch (err) {
    if (ehFalhaPassageira(err)) {
      const mensagem = ehErroDeRede(err)
        ? 'Sem conexão no momento do envio — tentando de novo automaticamente.'
        : ehSessaoEncerrada(err)
          ? 'Sessão encerrada — entre de novo no app para enviar. Nada do que você fez foi perdido.'
          : 'Servidor indisponível no momento — tentando de novo automaticamente.';
      await atualizarErroVisita(visita.id, mensagem);
      return false;
    }
    const mensagem = mensagemDeErroServidor(err) ?? 'Check-in recusado pelo servidor.';
    reportarRecusaFila('checkin', err);
    await marcarVisitaRejeitada(visita.id, mensagem);
    await descartarRegistrosDaVisita(visita.id);
    resultado.visitasRejeitadas += 1;
    return false;
  }
}

/** @returns false só quando o motivo foi transitório (`ehErroTransitorio`) — sinal pra `processarVisita` parar de tentar os próximos passos desta visita agora. */
async function enviarRegistro(visita: VisitaLocal, registro: RegistroLocal, resultado: ResultadoFilaEnvio): Promise<boolean> {
  try {
    const registroServidor = await criarRegistro({
      visitaId: visita.servidorId!,
      // Mesmo uuid local em toda tentativa deste registro (`registro.id`, estável entre
      // retentativas) — é o que torna seguro reenviar mesmo quando a falha anterior foi
      // transitória (o servidor pode ter processado a chamada sem a resposta chegar até aqui).
      idempotencyKey: registro.id,
      tipoRegistroUuid: registro.tipoRegistroUuid,
      // As fotos sobem depois, uma por vez (enviarFotosDoRegistro).
      imagensAEnviar: registro.imagensLocais.length || undefined,
      produtoAuditoriaUuid: registro.produtoAuditoriaUuid ?? undefined,
      tipoVinculo: registro.tipoVinculo ?? undefined,
      secaoUuid: registro.secaoUuid ?? undefined,
      departamentoUuid: registro.departamentoUuid ?? undefined,
      marcaUuid: registro.marcaUuid ?? undefined,
      valoresCampos: registro.valoresCampos ?? undefined,
      ruptura: registro.ruptura ?? undefined,
      observacao: registro.observacao ?? undefined,
      // Hora em que foi salvo no celular (docs/51 Fase 2).
      criadoEm: registro.criadoEm,
      acompanhamentoUuid: registro.acompanhamentoUuid ?? undefined,
      marcaNovaDescricao: registro.marcaNovaDescricao ?? undefined,
      embalagemQuantidade: registro.embalagemQuantidade ?? undefined,
      embalagemUnidade: registro.embalagemUnidade ?? undefined,
      imagensPorCampo: registro.imagensPorCampo ?? undefined,
      imagensHistorico: registro.imagensHistorico?.map((f) => ({ uuid: f.uuid, campoChave: f.campoChave })),
    });
    await marcarRegistroCriadoNoServidor(registro.id, registroServidor.id, registro.imagensLocais.length > 0);
    console.log(`[fila] registro enviado (visita ${visita.id}, ${registro.imagensLocais.length} foto(s) a seguir)`);
    resultado.registrosEnviados += 1;
    return true;
  } catch (err) {
    // Rede caída ou 5xx passageiro do servidor — fica PENDENTE (nunca vira ERRO), a própria
    // fila tenta de novo sozinha na próxima passada. Só uma falha PERMANENTE (4xx — validação
    // de negócio, tentar de novo com o mesmo payload dá o mesmo resultado) vira ERRO e espera o
    // promotor notar/corrigir/reenviar na mão.
    if (ehFalhaPassageira(err)) return false;
    reportarRecusaFila('registro', err);
    await marcarRegistroComErro(registro.id, mensagemDeErroServidor(err) ?? 'Registro recusado pelo servidor.');
    resultado.registrosComErro += 1;
    return true; // erro de validação de UM registro não trava os outros nem o checkout
  }
}

/**
 * Fotos de um registro que já está no servidor, uma por vez. A chave de cada foto é o id local do
 * registro + a posição dela: estável entre tentativas, então reenviar não duplica.
 * @returns false só com falha passageira — para a visita agora e tenta na próxima passada.
 */
async function enviarFotosDoRegistro(visita: VisitaLocal, registro: RegistroLocal): Promise<boolean> {
  for (const [indice, uri] of registro.imagensLocais.entries()) {
    if (registro.imagensEnviadas.includes(uri)) continue;
    const inicio = Date.now();
    try {
      // Foto reaproveitada desta visita leva a chave da original (docs/98): o servidor não duplica.
      const meta = registro.fotosMeta?.[uri];
      const { bytes } = await enviarImagemRegistro(visita.servidorId!, registro.servidorId!, uri, chaveDaFoto(registro.id, indice, meta), meta);
      registrarEnvioFoto({ bytes, duracaoMs: Date.now() - inicio, resultado: 'ok' });
      await marcarImagemEnviada(registro, uri);
    } catch (err) {
      if (ehFalhaPassageira(err)) {
        registrarEnvioFoto({ bytes: 0, duracaoMs: Date.now() - inicio, resultado: 'transitorio' });
        return false;
      }
      // Recusa permanente (arquivo inválido, registro cancelado...): os dados do registro já estão
      // no servidor — desiste só desta foto, sem travar as outras nem o check-out.
      registrarEnvioFoto({ bytes: 0, duracaoMs: Date.now() - inicio, resultado: 'recusado' });
      reportarRecusaFila('foto', err);
      await marcarImagemEnviada(registro, uri, mensagemDeErroServidor(err) ?? 'Uma foto não pôde ser enviada.');
    }
  }
  return true;
}

async function enviarCheckout(visita: VisitaLocal): Promise<boolean> {
  try {
    const obrigatorias =
      visita.obrigatoriasTotal !== null && visita.obrigatoriasTotal !== undefined
        ? { feitas: visita.obrigatoriasFeitas ?? 0, total: visita.obrigatoriasTotal }
        : null;
    // Ciente e desfecho da visita do vendedor (docs/161): só vão quando existem — o check-out do
    // promotor sai igual a antes.
    const encerramento = visita.encerramento
      ? { ciencias: cienciasParaEnvio(visita.encerramento.ciencias), desfecho: visita.encerramento.desfecho ? desfechoParaEnvio(visita.encerramento.desfecho) : null }
      : null;
    const noServidor = encerramento
      ? await finalizarVisita(visita.servidorId!, visita.latitudeFim!, visita.longitudeFim!, visita.fimEm, obrigatorias, visita.usarSaidaDetectada, encerramento)
      : await finalizarVisita(visita.servidorId!, visita.latitudeFim!, visita.longitudeFim!, visita.fimEm, obrigatorias, visita.usarSaidaDetectada);
    // docs/128 P1: a OS desta visita acabou. Fica guardada no aparelho (sobrevive a reiniciar o app)
    // pra o card da Agenda não oferecer outro check-in nela enquanto a lista do servidor não for
    // relida. Falhar aqui não pode desfazer um checkout que já foi aceito.
    const ordemServicoId = osConcluidaPeloCheckout(visita, noServidor);
    if (ordemServicoId) await marcarOsConcluidaLocal(visita.usuarioId, ordemServicoId, visita.pontoVenda.id).catch(() => {});
    // Servidor já tem tudo (check-in, registros e checkout confirmados) — a cópia local perdeu
    // utilidade, HistoricoScreen/VisitaDetalhe passam a mostrar essa visita vinda de lá.
    console.log(`[fila] checkout confirmado pelo servidor (visita ${visita.id})`);
    await excluirVisitaLocalCompleta(visita.id, 'checkout-confirmado');
    return true;
  } catch (err) {
    // Fora do raio com a empresa em BLOQUEIA (docs/92 peça A): reenviar não adianta — a visita
    // volta a ficar aberta no aparelho, com o motivo, pro promotor voltar à loja, finalizar pela
    // saída detectada ou pedir ao gestor. Sem isso ela ficaria tentando de novo pra sempre.
    if (checkoutForaDoRaio(err)) {
      reportarRecusaFila('checkout', err);
      await reabrirVisitaLocal(visita.id);
      await atualizarErroVisita(visita.id, mensagemDeErroServidor(err) ?? 'Você está longe da loja. Volte à loja para finalizar ou peça ao seu gestor.');
      return false;
    }
    // VISITA_CIENTE_OBRIGATORIO = BLOQUEIA (docs/154 §5): chegou ocorrência que o aparelho não tinha.
    // Reenviar igual não adianta — a visita volta a ficar aberta para o vendedor dar ciente e encerrar.
    if (checkoutComCienciasPendentes(err)) {
      reportarRecusaFila('checkout', err);
      await reabrirVisitaLocal(visita.id);
      await atualizarErroVisita(visita.id, mensagemDeErroServidor(err) ?? 'Há ocorrências da loja sem ciente. Encerre a visita de novo para dar ciente.');
      return false;
    }
    // Checkout não vira terminal (continua tentando), mas uma recusa 4xx merece rastro.
    if (!ehFalhaPassageira(err)) reportarRecusaFila('checkout', err);
    const mensagem = ehErroDeRede(err)
      ? 'Sem conexão no momento do envio — tentando de novo automaticamente.'
      : (mensagemDeErroServidor(err) ?? 'Não foi possível confirmar o checkout — tentando de novo automaticamente.');
    await atualizarErroVisita(visita.id, mensagem);
    return false;
  }
}

function checkoutComCienciasPendentes(err: unknown): boolean {
  return axios.isAxiosError<{ ciencias_pendentes?: unknown }>(err) && err.response?.status === 422 && !!err.response.data?.ciencias_pendentes;
}

function checkoutForaDoRaio(err: unknown): boolean {
  return axios.isAxiosError<{ fora_do_raio?: boolean }>(err) && err.response?.status === 422 && err.response.data?.fora_do_raio === true;
}

function mensagemDeErroServidor(err: unknown): string | null {
  if (axios.isAxiosError<{ message?: string }>(err) && err.response) {
    return err.response.data?.message ?? null;
  }
  return null;
}
