import { cores } from '../theme';

// "Minhas ações" (docs/172 §3, Praxis #463, protótipo da Entrega 3 telas 5 a 8): as etapas de plano
// de ação em que o usuário é o responsável. Aqui só regra de tela: grupos por prazo, rótulos, o que
// cada etapa pede para concluir e o que já foi feito no aparelho e está na fila.

export type ProvaEtapa = 'NENHUMA' | 'OBSERVACAO' | 'FOTO' | 'PEDIDO';
export type StatusEtapa = 'PENDENTE' | 'EM_ANDAMENTO' | 'FEITA' | 'CANCELADA' | 'BLOQUEADA';
export type AcaoEtapa = 'CONCLUIR' | 'TRAVAR' | 'NAO_SE_APLICA';

export interface EtapaDoPlano {
  id: string;
  ordem: number;
  titulo: string;
  status: StatusEtapa;
  prazo: string | null;
  atrasada: boolean;
  responsavel: string | null;
  minha: boolean;
  feita_em: string | null;
}

export interface MinhaAcao {
  id: string;
  ordem: number;
  total_etapas: number;
  titulo: string;
  descricao: string | null;
  prazo: string | null;
  status: StatusEtapa;
  atrasada: boolean;
  prova: ProvaEtapa;
  evidencia_obrigatoria: boolean;
  motivo: string | null;
  /** BLOQUEADA pelo gestor no admin (não por este usuário): só ele destrava. Lista guardada antiga não tem. */
  travada_pelo_gestor?: boolean;
  feita_em: string | null;
  atualizada_em: string | null;
  evidencia_texto: string | null;
  fotos_qtd: number;
  pedido_ligado: { id: string; numero: number | null } | null;
  plano: { id: string; titulo: string; status: string; criado_em: string | null; criado_por: string | null } | null;
  ponto_venda: { id: string; fantasia: string | null; codigo_externo: string | null; endereco: string | null; bairro: string | null; cidade: string | null; telefone: string | null } | null;
  origem: { tipo_registro: string | null; produto: string | null; observacao: string | null; promotor: string | null; registrado_em: string | null } | null;
  etapas: EtapaDoPlano[];
  /**
   * Etapa que veio da sugestão da IA aprovada pelo gestor (docs/175): selo e "Por que". O celular
   * nunca chama a IA; só mostra o que o gestor aprovou. Ausente (API antiga) ou null = sem selo.
   */
  ia?: { aprovado_por: string | null; aprovado_em: string | null; porque: string | null } | null;
}

function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}

function diaMes(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Selo do cartão: "Sugerido pela IA, aprovado por Carla". Null quando a etapa não veio da IA. */
export function seloIa(acao: Pick<MinhaAcao, 'ia'>): string | null {
  if (!acao.ia) return null;
  return acao.ia.aprovado_por ? `Sugerido pela IA, aprovado por ${primeiroNome(acao.ia.aprovado_por)}` : 'Sugerido pela IA';
}

/** Cabeçalho do "Por que" no detalhe: "Por que · sugerido pela IA, aprovado por Carla Mendes em 15/12". */
export function tituloPorQue(acao: Pick<MinhaAcao, 'ia'>): string | null {
  if (!acao.ia) return null;
  const quem = acao.ia.aprovado_por ? `, aprovado por ${acao.ia.aprovado_por}` : '';
  const quando = acao.ia.aprovado_em ? ` em ${diaMes(acao.ia.aprovado_em)}` : '';
  return `Por que · sugerido pela IA${quem}${quando}`;
}

export interface RespostaMinhasAcoes {
  habilitado: boolean;
  hoje: string;
  gerado_em: string;
  resumo: { abertas: number; atrasadas: number; hoje: number; concluidas: number };
  abertas: MinhaAcao[];
  concluidas: MinhaAcao[];
}

/** Movimentação feita no aparelho, esperando a fila de envio (lib/db/filaAcoesPlano.ts). */
export interface MovimentoLocal {
  /** uuid_aparelho: reenviar não movimenta de novo. */
  id: string;
  etapaId: string;
  acao: AcaoEtapa;
  observacao: string | null;
  motivo: string | null;
  fotos: string[];
  pedido: { uuid: string | null; uuidAparelho: string | null; numero: number | null } | null;
  visitaLocalId: string | null;
  em: string;
  status: 'PENDENTE' | 'ERRO';
  erro: string | null;
}

/** Ação aberta com o que o aparelho já fez por cima (concluída/travada e ainda na fila). */
export interface AcaoNaTela extends MinhaAcao {
  local: MovimentoLocal | null;
}

/**
 * Junta a resposta do servidor (ou a guardada) com a fila do aparelho: concluir ou "não se aplica"
 * na fila tira a etapa das abertas e põe nas concluídas; travar na fila deixa aberta, já travada.
 */
export function aplicarFila(dados: RespostaMinhasAcoes | null, fila: MovimentoLocal[]): { abertas: AcaoNaTela[]; concluidas: AcaoNaTela[] } {
  if (!dados) return { abertas: [], concluidas: [] };
  const ultimo = new Map<string, MovimentoLocal>();
  for (const m of fila) ultimo.set(m.etapaId, m);
  const abertas: AcaoNaTela[] = [];
  const concluidasLocais: AcaoNaTela[] = [];
  for (const a of dados.abertas) {
    const local = ultimo.get(a.id) ?? null;
    if (local && local.status === 'PENDENTE' && local.acao !== 'TRAVAR') {
      concluidasLocais.push({
        ...a,
        local,
        status: local.acao === 'CONCLUIR' ? 'FEITA' : 'CANCELADA',
        feita_em: local.em,
        motivo: local.motivo,
        evidencia_texto: local.observacao,
        fotos_qtd: local.fotos.length,
        atrasada: false,
      });
    } else if (local && local.status === 'PENDENTE' && local.acao === 'TRAVAR') {
      abertas.push({ ...a, local, status: 'BLOQUEADA', motivo: local.motivo });
    } else {
      abertas.push({ ...a, local });
    }
  }
  const idsLocais = new Set(concluidasLocais.map((c) => c.id));
  return {
    abertas,
    concluidas: [...concluidasLocais, ...dados.concluidas.filter((c) => !idsLocais.has(c.id)).map((c) => ({ ...c, local: null }))],
  };
}

export type GrupoPrazo = 'atrasadas' | 'hoje' | 'proximos';

export function grupoDoPrazo(a: Pick<MinhaAcao, 'prazo' | 'atrasada'>, hoje: string): GrupoPrazo {
  if (a.atrasada || (a.prazo !== null && a.prazo < hoje)) return 'atrasadas';
  if (a.prazo === hoje) return 'hoje';
  return 'proximos';
}

export function agruparPorPrazo<T extends Pick<MinhaAcao, 'prazo' | 'atrasada'>>(acoes: T[], hoje: string): { grupo: GrupoPrazo; titulo: string; itens: T[] }[] {
  const titulos: Record<GrupoPrazo, string> = { atrasadas: 'Atrasadas', hoje: 'Hoje', proximos: 'Próximos dias' };
  return (['atrasadas', 'hoje', 'proximos'] as GrupoPrazo[])
    .map((g) => ({ grupo: g, itens: acoes.filter((a) => grupoDoPrazo(a, hoje) === g) }))
    .filter((g) => g.itens.length > 0)
    .map((g) => ({ ...g, titulo: `${titulos[g.grupo]} · ${g.itens.length}` }));
}

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function dataDe(iso: string): Date {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(a, m - 1, d);
}

export function diasEntre(de: string, ate: string): number {
  return Math.round((dataDe(ate).getTime() - dataDe(de).getTime()) / 86_400_000);
}

function ddmm(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** Selo do prazo: "Venceu 12/12 · há 3 dias", "Venceu ontem", "Hoje", "Qui, 17/12", "Sem prazo". */
export function rotuloPrazo(a: Pick<MinhaAcao, 'prazo'>, hoje: string): string {
  if (!a.prazo) return 'Sem prazo';
  const d = diasEntre(a.prazo, hoje);
  if (d === 1) return 'Venceu ontem';
  if (d > 1) return `Venceu ${ddmm(a.prazo)} · há ${d} dias`;
  if (d === 0) return 'Hoje';
  if (d === -1) return 'Amanhã';
  return `${DIAS[dataDe(a.prazo).getDay()]}, ${ddmm(a.prazo)}`;
}

/** "Atrasada há 3 dias" do detalhe. */
export function rotuloAtraso(a: Pick<MinhaAcao, 'prazo'>, hoje: string): string | null {
  if (!a.prazo) return null;
  const d = diasEntre(a.prazo, hoje);
  if (d <= 0) return null;
  return d === 1 ? 'Atrasada há 1 dia' : `Atrasada há ${d} dias`;
}

export function corDoPrazo(grupo: GrupoPrazo | 'feita' | 'cancelada'): { fundo: string; texto: string; borda: string } {
  if (grupo === 'atrasadas') return { fundo: cores.erroFundo, texto: cores.erroTexto, borda: cores.erroBorda };
  if (grupo === 'hoje') return { fundo: cores.acentoMedio, texto: cores.acentoTexto, borda: cores.borda };
  if (grupo === 'feita') return { fundo: cores.sucessoFundo, texto: cores.sucessoTexto, borda: cores.borda };
  return { fundo: cores.divisor, texto: cores.texto, borda: cores.borda };
}

/** O que a etapa pede, na linha de baixo do cartão (protótipo tela 5). */
export function textoProva(a: Pick<MinhaAcao, 'prova' | 'evidencia_obrigatoria'>): string {
  if (a.prova === 'FOTO') return 'Concluir com foto';
  if (a.prova === 'PEDIDO') return 'Concluir ligando o pedido emitido';
  if (a.prova === 'OBSERVACAO' || a.evidencia_obrigatoria) return 'Concluir com observação';
  return 'Concluir quando fizer';
}

/** "Para concluir" do detalhe. */
export function paraConcluir(a: Pick<MinhaAcao, 'prova' | 'evidencia_obrigatoria'>): string {
  if (a.prova === 'FOTO') return 'Foto na loja, dentro da visita';
  if (a.prova === 'PEDIDO') return 'O pedido emitido na visita';
  if (a.prova === 'OBSERVACAO') return 'Uma observação';
  if (a.evidencia_obrigatoria) return 'Uma observação ou uma foto';
  return 'Marcar como feita';
}

/** Foto e pedido só dentro da visita (decisão 1 do protótipo); observação e "nenhuma", de qualquer lugar. */
export function concluiForaDaVisita(a: Pick<MinhaAcao, 'prova'>): boolean {
  return a.prova !== 'FOTO' && a.prova !== 'PEDIDO';
}

export interface Rascunho {
  observacao: string;
  fotos: string[];
  pedido: MovimentoLocal['pedido'];
}

/** O que falta para o "Concluir etapa" ficar ativo; null = pode concluir. */
export function faltaParaConcluir(a: Pick<MinhaAcao, 'prova' | 'evidencia_obrigatoria'>, r: Rascunho): string | null {
  const obs = r.observacao.trim();
  if (a.prova === 'FOTO' && r.fotos.length === 0) return 'Tire a foto para concluir.';
  if (a.prova === 'OBSERVACAO' && !obs) return 'Escreva a observação para concluir.';
  if (a.prova === 'PEDIDO' && !r.pedido) return 'Ligue o pedido emitido para concluir.';
  if (a.evidencia_obrigatoria && !obs && r.fotos.length === 0) return 'Escreva uma observação ou tire uma foto.';
  return null;
}

/** Linha da prova das concluídas: "Pedido 20481 ligado", "Com foto e observação", motivo do "não se aplica". */
export function resumoConclusao(a: AcaoNaTela): string {
  if (a.status === 'CANCELADA') return `Não se aplica${a.motivo ? `: ${a.motivo}` : ''}`;
  if (a.local?.pedido || a.pedido_ligado) {
    const numero = a.local?.pedido?.numero ?? a.pedido_ligado?.numero ?? null;
    return numero ? `Pedido ${numero} ligado` : 'Pedido ligado';
  }
  const foto = a.fotos_qtd > 0;
  const obs = !!a.evidencia_texto;
  if (foto && obs) return 'Com foto e observação';
  if (foto) return 'Com foto';
  if (obs) return 'Com observação';
  return 'Feita';
}

/** Travada pelo gestor: o app mostra o motivo e não oferece concluir, travar nem "não se aplica". */
export function travadaPeloGestor(a: Pick<MinhaAcao, 'status' | 'travada_pelo_gestor'>): boolean {
  return a.status === 'BLOQUEADA' && a.travada_pelo_gestor === true;
}

/** Etapas abertas com o usuário nesta loja ("Ações nesta loja" da visita). */
export function acoesNaLoja<T extends Pick<MinhaAcao, 'ponto_venda'>>(acoes: T[], lojaId: string | null | undefined): T[] {
  if (!lojaId) return [];
  return acoes.filter((a) => a.ponto_venda?.id === lojaId);
}

// ------------------------------------------------------------------ "Sua semana" (docs/189 §3)

/** Filtro da faixa "Sua semana": cada número, tocado, filtra a lista. */
export type FiltroSemana = 'atrasadas' | 'hoje' | 'ate_sexta' | 'feitas';

function isoDe(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Segunda-feira da semana de `hoje` (AAAA-MM-DD). */
export function segundaDaSemana(hoje: string): string {
  const d = dataDe(hoje);
  const desde = (d.getDay() + 6) % 7; // seg = 0 ... dom = 6
  return isoDe(new Date(d.getFullYear(), d.getMonth(), d.getDate() - desde));
}

/** A sexta que vem (ou hoje, se for sexta). No sábado e no domingo, a sexta da semana seguinte. */
export function proximaSexta(hoje: string): string {
  const d = dataDe(hoje);
  const faltam = (5 - d.getDay() + 7) % 7;
  return isoDe(new Date(d.getFullYear(), d.getMonth(), d.getDate() + faltam));
}

/** Dia local (AAAA-MM-DD) de um instante ISO, no fuso do aparelho. */
function diaLocalDe(iso: string): string {
  return isoDe(new Date(iso));
}

/** A etapa entra no filtro? `feitas` olha as concluídas; o resto, as abertas. */
export function noFiltroSemana(a: Pick<MinhaAcao, 'prazo' | 'atrasada' | 'status' | 'feita_em'>, filtro: FiltroSemana, hoje: string): boolean {
  if (filtro === 'feitas') return a.status === 'FEITA' && !!a.feita_em && diaLocalDe(a.feita_em) >= segundaDaSemana(hoje);
  if (a.status === 'FEITA' || a.status === 'CANCELADA') return false;
  const grupo = grupoDoPrazo(a, hoje);
  if (filtro === 'atrasadas') return grupo === 'atrasadas';
  if (filtro === 'hoje') return grupo === 'hoje';
  return grupo === 'proximos' && a.prazo !== null && a.prazo <= proximaSexta(hoje);
}

/**
 * Os quatro números do topo de Minhas ações (protótipo #470, "Sua semana"): atrasadas, hoje, até
 * sexta (depois de hoje, até a sexta) e feitas na semana (de segunda até agora). Só contagem, sem IA,
 * com o que está no aparelho: funciona sem internet.
 */
/**
 * Faixa "Sua semana" só com PLANO_ACAO_SUA_SEMANA ligado na empresa (vem no /auth/me, cache sem
 * internet; a API já exige PLANO_ACAO_NO_APP). Ausente (API antiga) ou desligado: como antes.
 */
export function suaSemanaLigada(usuario: { empresa?: { plano_acao_sua_semana?: boolean } | null } | null | undefined): boolean {
  return usuario?.empresa?.plano_acao_sua_semana === true;
}

export function resumoSemana(
  abertas: Pick<MinhaAcao, 'prazo' | 'atrasada' | 'status' | 'feita_em'>[],
  concluidas: Pick<MinhaAcao, 'prazo' | 'atrasada' | 'status' | 'feita_em'>[],
  hoje: string,
): { filtro: FiltroSemana; valor: number; rotulo: string }[] {
  const conta = (lista: typeof abertas, f: FiltroSemana) => lista.filter((a) => noFiltroSemana(a, f, hoje)).length;
  const atrasadas = conta(abertas, 'atrasadas');
  return [
    { filtro: 'atrasadas', valor: atrasadas, rotulo: atrasadas === 1 ? 'atrasada' : 'atrasadas' },
    { filtro: 'hoje', valor: conta(abertas, 'hoje'), rotulo: 'hoje' },
    { filtro: 'ate_sexta', valor: conta(abertas, 'ate_sexta'), rotulo: 'até sexta' },
    { filtro: 'feitas', valor: conta(concluidas, 'feitas'), rotulo: 'feitas' },
  ];
}

/** Título do filtro ativo, acima da lista: "Atrasadas · 1". */
export function tituloFiltroSemana(filtro: FiltroSemana, n: number): string {
  const t: Record<FiltroSemana, string> = { atrasadas: 'Atrasadas', hoje: 'Hoje', ate_sexta: 'Até sexta', feitas: 'Feitas nesta semana' };
  return `${t[filtro]} · ${n}`;
}
