import type { AutonomiaPromotor, Usuario } from '../../types/api';
import type { PoliticaFlex } from '../saldoFlex';
import { HORAS_OFFLINE_PADRAO } from '../auth/acessoOffline';
import { lerParametrosCache, salvarParametrosCache } from '../db/parametrosCache';
import { apiClient } from './client';
import { redeComPrazo } from '../redeComPrazo';

export interface ParametroApi {
  chave: string;
  valor: string;
  ativo: boolean;
}

const RAIO_CHECKIN_PADRAO_METROS = 200;
const NIVEIS_AUTONOMIA: AutonomiaPromotor[] = ['DESABILITADO', 'AUTONOMO', 'REQUER_APROVACAO'];
const VALORES_VERDADEIROS = ['1', 'true', 'sim', 'yes'];

// Só usado pra exibição (badge dentro/fora do raio) — quem decide de verdade se o check-in é
// permitido é sempre o backend, ver docs/02-API-BACKEND.md, regra de negócio 1.
//
// Retorna `Infinity` quando a empresa desativou o parâmetro de propósito — diferente do resto
// do catálogo de parâmetros (onde "desativar" só volta pro default do sistema), pra
// CHECKIN_RAIO_METROS "desativado" significa "sem limite de distância nenhum", mesmo
// comportamento de App\Support\RaioCheckin no backend. É por isso que buscamos todos os
// parâmetros (sem `?ativo=1`) — precisamos ver o estado `ativo` pra distinguir "nunca
// configurado" (cai no default) de "configurado e desativado" (sem limite).
//
// Cache local (SQLite, ver lib/db/database.ts): sem rede, cai pro último valor sincronizado em
// vez do default fixo — importante porque o raio é por empresa, o default genérico pode estar
// bem longe do valor real configurado.
export async function buscarRaioCheckinMetros(): Promise<number> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'CHECKIN_RAIO_METROS');

  if (!parametro) return RAIO_CHECKIN_PADRAO_METROS;
  if (!parametro.ativo) return Infinity;

  const valor = Number(parametro.valor);
  return Number.isFinite(valor) ? valor : RAIO_CHECKIN_PADRAO_METROS;
}

// Check-in em loja sem localização (docs/124 §2.4) — mesmo padrão de
// App\Support\CheckinSemCoordenada: ausente, inativo ou valor desconhecido = BLOQUEAR.
export type ModoCheckinSemCoordenada = 'BLOQUEAR' | 'LIBERAR' | 'CAPTURAR';

export async function buscarCheckinSemCoordenada(): Promise<ModoCheckinSemCoordenada> {
  const parametros = await buscarParametros();
  const valor = parametros.find((p) => p.chave === 'CHECKIN_LOJA_SEM_COORDENADA' && p.ativo)?.valor?.trim().toUpperCase();
  return valor === 'LIBERAR' || valor === 'CAPTURAR' ? valor : 'BLOQUEAR';
}

// Check-in em OS que já não está pendente (docs/128 P2) — mesmo padrão de
// App\Support\CheckinOsNaoPendente: inativo ou valor desconhecido = VISITA_AVULSA, decisão do PO em
// 07/12 (o importante é não perder o registro). RECUSAR = o 422 de antes.
//
// Diferente da API, a chave AUSENTE vale RECUSAR: o /parametros só devolve as linhas que existem, e
// sem a linha o app não distingue um servidor antigo (sem o P2, que recusa a OS encerrada com 422)
// de uma empresa sem o parâmetro. A migration do P2 (2026_12_07_000003) grava a linha em toda
// empresa, e empresa nova ganha pelo ParametrosPadrao::completar; então a chave presente = servidor
// que converte em visita avulsa. Assim um OTA que chegue antes da API não oferece "Fazer visita
// avulsa" com a OS a quem só visita pela agenda (o check-in seria recusado e os registros, perdidos).
export type ModoCheckinOsNaoPendente = 'VISITA_AVULSA' | 'RECUSAR';

export async function buscarCheckinOsNaoPendente(): Promise<ModoCheckinOsNaoPendente> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'CHECKIN_OS_NAO_PENDENTE');
  if (!parametro) return 'RECUSAR';
  return parametro.ativo && parametro.valor?.trim().toUpperCase() === 'RECUSAR' ? 'RECUSAR' : 'VISITA_AVULSA';
}

// Ordem do roteiro do dia (App\Support\RoteiroOrdem): ausente, inativo ou outro valor = por horário.
export async function buscarRoteiroPorSequencia(): Promise<boolean> {
  const parametros = await buscarParametros();
  return parametros.find((p) => p.chave === 'ROTEIRO_ORDEM' && p.ativo)?.valor?.trim().toUpperCase() === 'SEQUENCIA';
}

// Autonomia do promotor sobre vincular produto existente ao sortimento do PDV — ver
// docs/14-SORTIMENTO-PONTO-VENDA.md §9. Ausente/inativo/valor desconhecido cai no default.
export async function buscarAutonomiaSortimento(): Promise<AutonomiaPromotor> {
  return lerAutonomia('SORTIMENTO_AUTONOMIA_PROMOTOR', 'AUTONOMO');
}

// Autonomia do promotor sobre cadastrar produto novo no catálogo pela visita — default mais
// conservador de propósito (polui o catálogo da empresa inteira, não só a carteira de um PDV).
export async function buscarAutonomiaCatalogo(): Promise<AutonomiaPromotor> {
  return lerAutonomia('CATALOGO_AUTONOMIA_PROMOTOR', 'REQUER_APROVACAO');
}

// Se o cadastro de produto novo exige código de barras — mesmo parâmetro vale pro admin web e
// pro autocadastro rápido do promotor aqui (ver App\Support\CodigoBarrasProduto). Só serve pra
// mostrar o campo como obrigatório na hora; quem decide de verdade é sempre o backend.
export async function buscarCodigoBarrasObrigatorio(): Promise<boolean> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'CODIGO_BARRAS_OBRIGATORIO');
  if (!parametro || !parametro.ativo) return false;
  return VALORES_VERDADEIROS.includes(parametro.valor.toLowerCase());
}

// Se o promotor pode cancelar um registro que ele mesmo fez — ver
// App\Support\CancelamentoRegistro. Ausente/inativo = false (default conservador, a empresa liga
// quando quiser).
export async function buscarCancelamentoRegistroPermitido(): Promise<boolean> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'REGISTRO_CANCELAMENTO_PERMITIDO');
  if (!parametro || !parametro.ativo) return false;
  return VALORES_VERDADEIROS.includes(parametro.valor.toLowerCase());
}

// Se o promotor pode cancelar (anular) a própria visita em andamento — ver
// App\Support\CancelamentoVisita. Ausente/inativo = false (default conservador, mesmo
// raciocínio de buscarCancelamentoRegistroPermitido acima).
export async function buscarCancelamentoVisitaPermitido(): Promise<boolean> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'VISITA_CANCELAMENTO_PERMITIDO');
  if (!parametro || !parametro.ativo) return false;
  return VALORES_VERDADEIROS.includes(parametro.valor.toLowerCase());
}

// Se o vendedor pode emitir Pedido de Venda fora de uma visita — ver
// App\Support\PedidoVendaSemVisita. Ausente/inativo = false: pedido só dentro da visita em
// andamento. Só controla o que o app oferece; quem barra de verdade é o backend. O perfil sobrescreve
// a empresa: com pedidos_venda.sem_visita (ex.: representante autônomo) o vendedor emite fora de
// visita mesmo com o parâmetro desligado — mesma regra de PedidoVendaSemVisita::permitidoPara.
export async function buscarPedidoSemVisitaPermitido(usuario?: Usuario | null): Promise<boolean> {
  if (usuario?.perfil?.permissoes?.includes('pedidos_venda.sem_visita')) return true;
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'PEDIDO_VENDA_SEM_VISITA_PERMITIDO');
  if (!parametro || !parametro.ativo) return false;
  return VALORES_VERDADEIROS.includes(parametro.valor.toLowerCase());
}

// Pedido de venda sem internet (PEDIDO_VENDA_OFFLINE, docs/120): o app guarda o pedido no aparelho
// e a fila de envio manda quando a rede volta. Ausente/inativo = pedido só com internet. Vem do cache
// local sem sinal, como os demais.
export async function buscarPedidoVendaOffline(): Promise<boolean> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'PEDIDO_VENDA_OFFLINE');
  if (!parametro || !parametro.ativo) return false;
  return VALORES_VERDADEIROS.includes(parametro.valor.toLowerCase());
}

// Pedido por foto (PEDIDO_VENDA_POR_FOTO, docs/134): o vendedor fotografa o pedido escrito e a
// leitura monta os itens para conferir. Ausente/inativo = desligado (sem o botão, como antes). O
// servidor recusa o envio (403) de qualquer jeito com ele desligado.
export async function buscarPedidoPorFoto(): Promise<boolean> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'PEDIDO_VENDA_POR_FOTO');
  if (!parametro || !parametro.ativo) return false;
  return VALORES_VERDADEIROS.includes(parametro.valor.toLowerCase());
}

// Orçamento do pedido (docs/136, docs/140): PEDIDO_VENDA_ORCAMENTO liga o "Salvar como orçamento";
// PEDIDO_VENDA_ORCAMENTO_VALIDADE_DIAS é a validade padrão (1 a 90, 7 sem a linha). Lido dos
// parâmetros (e não do GET /pedidos-venda) porque vem do cache sem internet: o orçamento também é
// salvo sem sinal. O servidor recusa (422) se estiver desligado de qualquer jeito.
export async function buscarConfigOrcamento(): Promise<{ habilitado: boolean; validadeDias: number }> {
  const parametros = await buscarParametros();
  const ligado = parametros.find((p) => p.chave === 'PEDIDO_VENDA_ORCAMENTO');
  const validade = parametros.find((p) => p.chave === 'PEDIDO_VENDA_ORCAMENTO_VALIDADE_DIAS');
  const dias = validade?.ativo ? Number(validade.valor) : NaN;
  return {
    habilitado: !!ligado?.ativo && VALORES_VERDADEIROS.includes(ligado.valor.toLowerCase()),
    validadeDias: Number.isFinite(dias) ? Math.max(1, Math.min(90, Math.trunc(dias))) : 7,
  };
}

// Enviar por e-mail ao cliente (docs/176): PEDIDO_EMAIL_CLIENTE no pedido emitido e
// ORCAMENTO_EMAIL_CLIENTE no orçamento, independentes. Ausente/inativo = desligado (sem a opção, como
// antes). O servidor recusa (403) de qualquer jeito com o parâmetro desligado.
export async function buscarEmailCliente(): Promise<{ pedido: boolean; orcamento: boolean }> {
  const parametros = await buscarParametros();
  const ligado = (chave: string) => {
    const p = parametros.find((x) => x.chave === chave);
    return !!p?.ativo && VALORES_VERDADEIROS.includes(p.valor.toLowerCase());
  };
  return { pedido: ligado('PEDIDO_EMAIL_CLIENTE'), orcamento: ligado('ORCAMENTO_EMAIL_CLIENTE') };
}

// Se o pedido aprovado vai pra fila do ERP (App\Support\PedidoVendaIntegracaoErp, docs/118). Com
// ela ligada, produto sem código do ERP não entra no pedido — o app bloqueia na busca, como faz com
// produto sem preço; o backend recusa no envio de qualquer jeito.
export async function buscarPedidoIntegracaoErp(): Promise<boolean> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'PEDIDO_VENDA_INTEGRACAO_ERP');
  if (!parametro || !parametro.ativo) return false;
  return VALORES_VERDADEIROS.includes(parametro.valor.toLowerCase());
}

// Se o checkout é recusado com formulário obrigatório de Direcionamento pendente — mesma regra de
// App\Support\DirecionamentoParametros (ausente/inativo = só avisa). O app trava o botão antes,
// pro promotor responder ainda na loja em vez de descobrir a recusa depois; vem do cache local
// sem sinal, como os demais.
export async function buscarDirecionamentoBloqueiaCheckout(): Promise<boolean> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'DIRECIONAMENTO_BLOQUEIA_CHECKOUT');
  if (!parametro || !parametro.ativo) return false;
  return VALORES_VERDADEIROS.includes(parametro.valor.toLowerCase());
}

// Saldo flex (docs/153 §1, docs/160): PEDIDO_VENDA_SALDO_FLEX liga; os outros três ajustam. Mesmo
// padrão de App\Support\SaldoFlex (ausente/inativo = desligado; % 100, limite 0, AUTORIZA). Vem do
// cache sem internet: o pedido calcula o saldo no aparelho e o servidor confere no envio.
export async function buscarPoliticaSaldoFlex(): Promise<PoliticaFlex> {
  const parametros = await buscarParametros();
  const valor = (chave: string) => parametros.find((p) => p.chave === chave && p.ativo)?.valor?.trim();
  const ligado = valor('PEDIDO_VENDA_SALDO_FLEX');
  const pct = Number(valor('PEDIDO_VENDA_SALDO_FLEX_CREDITO_PCT'));
  const limite = Number(valor('PEDIDO_VENDA_SALDO_FLEX_LIMITE_NEGATIVO'));
  return {
    habilitado: !!ligado && VALORES_VERDADEIROS.includes(ligado.toLowerCase()),
    credito_pct: valor('PEDIDO_VENDA_SALDO_FLEX_CREDITO_PCT') !== undefined && Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 100,
    limite_negativo: valor('PEDIDO_VENDA_SALDO_FLEX_LIMITE_NEGATIVO') !== undefined && Number.isFinite(limite) ? Math.max(0, limite) : 0,
    sem_saldo: valor('PEDIDO_VENDA_SALDO_FLEX_SEM_SALDO')?.toUpperCase() === 'IMPEDE' ? 'IMPEDE' : 'AUTORIZA',
  };
}

// Campanhas de venda no pedido (PEDIDO_VENDA_CAMPANHAS, docs/153 §3). Ausente/inativo = desligado:
// o pedido fica como hoje (sem selo, faixa nem brinde).
export async function buscarCampanhasVendaLigadas(): Promise<boolean> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'PEDIDO_VENDA_CAMPANHAS');
  if (!parametro || !parametro.ativo) return false;
  return VALORES_VERDADEIROS.includes(parametro.valor.toLowerCase());
}

// Produtos similares (PEDIDO_VENDA_SIMILARES, docs/193 §4): "Ver similar" no produto sem estoque e
// "Emitir pedido com similares" depois de um corte. Ausente/inativo = desligado (nada muda). O
// servidor responde 403 com ele desligado de qualquer jeito.
export async function buscarPedidoVendaSimilares(): Promise<boolean> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'PEDIDO_VENDA_SIMILARES');
  if (!parametro || !parametro.ativo) return false;
  return VALORES_VERDADEIROS.includes(parametro.valor.toLowerCase());
}

async function lerAutonomia(chave: string, valorPadrao: AutonomiaPromotor): Promise<AutonomiaPromotor> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === chave);
  if (!parametro || !parametro.ativo) return valorPadrao;

  const valor = parametro.valor.toUpperCase();
  return (NIVEIS_AUTONOMIA as string[]).includes(valor) ? (valor as AutonomiaPromotor) : valorPadrao;
}

// Jornada do próprio promotor de hoje aos próximos 6 dias (docs/102), como vem do servidor.
export interface JornadaDoDiaApi {
  data: string;
  trabalha: boolean;
  inicio: string | null;
  fim: string | null;
  intervalo: { inicio: string; fim: string } | null;
  escala: string;
  feriado: string | null;
}

export interface RespostaParametros {
  parametros: ParametroApi[];
  // null/ausente = servidor anterior à doc 102 (ou usuário sem empresa).
  jornada_semana?: JornadaDoDiaApi[] | null;
}

// A jornada da semana vai no mesmo cache dos parâmetros, numa linha que nenhuma chave real usa —
// assim o app funciona offline sem tabela nova no SQLite.
const CHAVE_JORNADA_SEMANA = '__JORNADA_SEMANA';

/** Parâmetros + a jornada da semana numa linha só, pronto pra ir pro cache. */
export function parametrosParaCache(resposta: RespostaParametros): ParametroApi[] {
  return resposta.jornada_semana
    ? [...resposta.parametros, { chave: CHAVE_JORNADA_SEMANA, valor: JSON.stringify(resposta.jornada_semana), ativo: true }]
    : resposta.parametros;
}

function jornadaDeHoje(parametros: ParametroApi[], agora = new Date()): JornadaDoDiaApi | null {
  const linha = parametros.find((p) => p.chave === CHAVE_JORNADA_SEMANA);
  if (!linha) return null;
  const hoje = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
  try {
    return (JSON.parse(linha.valor) as JornadaDoDiaApi[]).find((d) => d.data === hoje) ?? null;
  } catch {
    return null;
  }
}

// Compras da loja no app do promotor (App\Support\PromotorComprasLoja): abas Mix e Pedidos no
// detalhe da loja. Ausente = ligado (servidor antigo ou empresa sem a linha); inativo ou falso =
// desligado, e os pedidos voltam para dentro do histórico.
export async function buscarPromotorVeComprasLoja(): Promise<boolean> {
  const parametro = (await buscarParametros()).find((p) => p.chave === 'PROMOTOR_VE_COMPRAS_LOJA');
  if (!parametro) return true;
  return parametro.ativo && VALORES_VERDADEIROS.includes(parametro.valor.toLowerCase());
}

// Agenda de outros dias (App\Support\PromotorAgendaOutrosDias, tarefa #600): faixa da semana da
// Agenda com os dias anteriores e o roteiro previsto. Ausente = ligado (servidor antigo ou empresa
// sem a linha); inativo ou falso = a Agenda mostra só hoje. Para a faixa não aparecer e sumir ao
// abrir, a tela começa pelo último valor lido nesta sessão (promotorVeAgendaOutrosDiasConhecido) ou
// pelo cache do aparelho (lerPromotorVeAgendaOutrosDiasDoCache) enquanto a rede responde.
let agendaOutrosDiasConhecido: boolean | undefined;

function agendaOutrosDiasDe(parametros: ParametroApi[]): boolean {
  const parametro = parametros.find((p) => p.chave === 'PROMOTOR_VE_AGENDA_OUTROS_DIAS');
  if (!parametro) return true;
  return parametro.ativo && VALORES_VERDADEIROS.includes(parametro.valor.trim().toLowerCase());
}

export function promotorVeAgendaOutrosDiasConhecido(): boolean | undefined {
  return agendaOutrosDiasConhecido;
}

export async function buscarPromotorVeAgendaOutrosDias(): Promise<boolean> {
  agendaOutrosDiasConhecido = agendaOutrosDiasDe(await buscarParametros());
  return agendaOutrosDiasConhecido;
}

/** Só o cache do aparelho, sem rede; `null` quando nunca sincronizou. */
export async function lerPromotorVeAgendaOutrosDiasDoCache(): Promise<boolean | null> {
  const parametros = await lerParametrosCache().catch((): ParametroApi[] => []);
  return parametros.length > 0 ? agendaOutrosDiasDe(parametros) : null;
}

export async function buscarParametros(): Promise<ParametroApi[]> {
  return redeComPrazo({
    rede: async () => parametrosParaCache((await apiClient.get<RespostaParametros>('/parametros')).data),
    salvar: salvarParametrosCache,
    lerCache: lerParametrosCache,
  });
}

// Login sem internet (docs/108): por quantas horas, desde o último contato online, a senha pode ser
// conferida no próprio aparelho. Ausente/inativo/inválido = padrão (24); 0 = a empresa exige internet.
export async function buscarLoginOfflineHoras(): Promise<number> {
  const parametros = await buscarParametros();
  const parametro = parametros.find((p) => p.chave === 'LOGIN_OFFLINE_HORAS');
  if (!parametro || !parametro.ativo) return HORAS_OFFLINE_PADRAO;
  const valor = Number(parametro.valor);
  return Number.isInteger(valor) && valor >= 0 ? valor : HORAS_OFFLINE_PADRAO;
}

// Rastreamento em tempo real (docs/11-RASTREAMENTO-TEMPO-REAL.md) — 0 (ausente/inativo/inválido)
// = a empresa não habilitou; >0 = intervalo pedido pela empresa, em segundos. Só o app aplica um
// piso próprio por cima (ver lib/rastreamento.ts), nunca deixa a empresa pedir algo agressivo
// demais pra bateria.
export async function buscarIntervaloRastreamentoSegundos(): Promise<number> {
  return (await buscarConfigRastreamento()).intervaloSegundos;
}

export type ExigenciaRastreamento = 'OPCIONAL' | 'AVISO' | 'OBRIGATORIO';

export interface ConfigRastreamento {
  intervaloSegundos: number;
  // docs/47-RASTREAMENTO-EXIGENCIA.md — quanto o app exige do promotor.
  exigencia: ExigenciaRastreamento;
  // A exigência só vale dentro da jornada (a escala do promotor no dia, docs/102)? `jornada` null = o dia inteiro.
  jornada: { inicio: string; fim: string } | null;
  // Folga (ou feriado) da escala hoje: nada é cobrado, nem com "o dia inteiro" (docs/102).
  folga: boolean;
  // Intervalo (almoço) que a empresa desconsidera (docs/95) — no intervalo nada é cobrado. null = não desconsidera.
  intervalo: { inicio: string; fim: string } | null;
  // docs/94: manda o nível da bateria junto da posição (RASTREAMENTO_BATERIA, desligado por padrão).
  coletarBateria: boolean;
  // docs/109: junta as leituras e sobe em lote a cada N minutos; 0 = manda a cada leitura (padrão).
  envioMinutos: number;
}

function inteiroOuZero(valor: string | undefined): number {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

// Mesmos defaults do backend (App\Support\Rastreamento / OperacaoDoDia): OPCIONAL, só na jornada,
// jornada 07:00–17:00.
export async function buscarConfigRastreamento(): Promise<ConfigRastreamento> {
  const parametros = await buscarParametros();
  const ativo = (chave: string) => parametros.find((p) => p.chave === chave && p.ativo)?.valor?.trim();

  const intervalo = Number(ativo('RASTREAMENTO_INTERVALO_SEGUNDOS'));
  const exigencia = (ativo('RASTREAMENTO_EXIGENCIA') ?? '').toUpperCase();
  const soNaJornada = ativo('RASTREAMENTO_SO_NA_JORNADA');
  const intervaloLigado = VALORES_VERDADEIROS.includes((ativo('JORNADA_INTERVALO_HABILITADO') ?? '').toLowerCase());
  const intervaloAlmoco = { inicio: ativo('JORNADA_INTERVALO_INICIO') ?? '12:00', fim: ativo('JORNADA_INTERVALO_FIM') ?? '13:30' };
  const limitaNaJornada = soNaJornada === undefined || ['1', 'true', 'sim', 'yes'].includes(soNaJornada.toLowerCase());
  // docs/102: a escala do promotor hoje, quando o servidor manda. Sem ela (servidor antigo ou
  // cache com mais de 7 dias), os parâmetros de antes — o mesmo horário pra todo mundo.
  const hoje = jornadaDeHoje(parametros);

  return {
    intervaloSegundos: Number.isFinite(intervalo) && intervalo > 0 ? intervalo : 0,
    exigencia: exigencia === 'AVISO' || exigencia === 'OBRIGATORIO' ? exigencia : 'OPCIONAL',
    jornada: !limitaNaJornada
      ? null
      : hoje
        ? hoje.trabalha && hoje.inicio && hoje.fim
          ? { inicio: hoje.inicio, fim: hoje.fim }
          : null
        : { inicio: ativo('JORNADA_INICIO') ?? '07:00', fim: ativo('JORNADA_FIM') ?? '17:00' },
    folga: hoje !== null && !hoje.trabalha,
    // Fim antes do início (cadastro errado) = sem intervalo, igual ao servidor. Com a escala, o
    // servidor já manda o intervalo só quando a empresa desconsidera.
    intervalo: hoje ? hoje.intervalo : intervaloLigado && intervaloAlmoco.inicio < intervaloAlmoco.fim ? intervaloAlmoco : null,
    coletarBateria: VALORES_VERDADEIROS.includes((ativo('RASTREAMENTO_BATERIA') ?? '').toLowerCase()),
    envioMinutos: inteiroOuZero(ativo('RASTREAMENTO_ENVIO_MINUTOS')),
  };
}

// Checkout pela saída detectada (docs/92). Mesma semântica do servidor (App\Support\CheckoutParametros):
// raio ausente/inativo/0 = sem raio; modo padrão REGISTRA; sugestão desligada por padrão.
export type ModoForaDoRaio = 'REGISTRA' | 'AVISA' | 'BLOQUEIA';

export interface ConfigCheckout {
  raioMetros: number | null;
  foraDoRaio: ModoForaDoRaio;
  sugerirSaida: boolean;
  // Minutos longe da loja até o servidor fechar a visita sozinho (0 = nunca).
  automaticoMinutos: number;
  // Cerca travada (docs/185 §2.6, CERCA_LOJA_CONFIRMADA): em loja confirmada o check-out fora do raio
  // é recusado, qualquer que seja CHECKOUT_FORA_DO_RAIO. Ausente = desligada.
  cercaLojaConfirmada?: boolean;
  // Raio da cerca no check-out: CHECKOUT_RAIO_METROS, ou o de check-in (com o "sem limite", o número
  // guardado; senão 200) — App\Support\LocalizacaoConfiavel::raioDaCercaNoCheckout.
  raioCercaMetros?: number;
}

export async function buscarConfigCheckout(): Promise<ConfigCheckout> {
  const parametros = await buscarParametros();
  const ativo = (chave: string) => parametros.find((p) => p.chave === chave && p.ativo)?.valor?.trim();

  const raio = Number(ativo('CHECKOUT_RAIO_METROS'));
  const modo = (ativo('CHECKOUT_FORA_DO_RAIO') ?? '').toUpperCase();
  const automatico = Number(ativo('CHECKOUT_AUTOMATICO_MINUTOS'));
  const linhaRaioCheckin = parametros.find((p) => p.chave === 'CHECKIN_RAIO_METROS');
  const raioCheckin = Number(linhaRaioCheckin?.valor);
  const raioCheckinDaCerca = linhaRaioCheckin && Number.isFinite(raioCheckin) && raioCheckin > 0 ? raioCheckin : RAIO_CHECKIN_PADRAO_METROS;
  const raioCheckout = Number.isFinite(raio) && raio > 0 ? raio : null;

  return {
    raioMetros: Number.isFinite(raio) && raio > 0 ? raio : null,
    foraDoRaio: modo === 'AVISA' || modo === 'BLOQUEIA' ? modo : 'REGISTRA',
    sugerirSaida: VALORES_VERDADEIROS.includes((ativo('CHECKOUT_SUGERIR_SAIDA') ?? '').toLowerCase()),
    automaticoMinutos: Number.isFinite(automatico) && automatico > 0 ? automatico : 0,
    cercaLojaConfirmada: VALORES_VERDADEIROS.includes((ativo('CERCA_LOJA_CONFIRMADA') ?? '').toLowerCase()),
    raioCercaMetros: raioCheckout ?? raioCheckinDaCerca,
  };
}
