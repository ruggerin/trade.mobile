import type { AcaoAssistente, CartaoAssistente, EscopoAssistente, EstadoAssistente, EtapaAndamento, FalaHistorico, ItemRascunho, RespostaAssistente } from './api/assistente';
import type { UltimaCompra } from './api/pedidosVenda';

// Assistente do vendedor (docs/171): o que não depende de React Native. A conversa fica só no
// celular até o fim do dia (guardada por usuário e por assunto: Início ou um cliente); o histórico
// vai junto em cada pergunta para o modelo entender "e dele?"; as ações só abrem telas.

export interface MensagemConversa {
  id: string;
  papel: 'usuario' | 'assistente';
  texto: string;
  em: string;
  resposta?: RespostaAssistente;
  /** Resposta que não veio: o estado da tela (sem internet, teto...) no lugar do texto. */
  erro?: { estado: EstadoAssistente; mensagem: string };
}

export interface ConversaGuardada {
  dia: string;
  mensagens: MensagemConversa[];
}

/** Falas que vão ao servidor como histórico (o servidor corta de novo). */
const MAX_HISTORICO = 12;

export function chaveConversa(usuarioId: number | string, clienteId?: string | null, escopo: EscopoAssistente = 'carteira'): string {
  // A conversa do supervisor (equipe) é outra: não se mistura com a da carteira de quem também vende.
  return `assistente:conversa:${usuarioId}:${escopo === 'equipe' ? 'equipe' : (clienteId ?? 'inicio')}`;
}

/** A conversa guardada só vale no mesmo dia; no dia seguinte começa vazia. */
export function conversaDoDia(guardada: ConversaGuardada | null, dia: string): MensagemConversa[] {
  return guardada && guardada.dia === dia ? guardada.mensagens : [];
}

/** Histórico para a próxima pergunta: só falas de verdade (sem as que deram erro), as últimas. */
export function historicoParaEnvio(mensagens: MensagemConversa[]): FalaHistorico[] {
  return mensagens
    .filter((m) => !m.erro && m.texto.trim() !== '')
    .slice(-MAX_HISTORICO)
    .map((m) => ({ papel: m.papel, texto: m.texto }));
}

/**
 * O rascunho do pedido a partir do cartão "produtos": só os itens marcados, no formato do "Repetir
 * a última compra" (o PedidoVenda já sabe abrir), sem o "detalhe" (texto do assistente). A
 * quantidade vai como veio (o prompt pede para arredondar para cima); o vendedor confere no pedido.
 */
export function rascunhoDoCartao(itens: ItemRascunho[], marcados?: ReadonlySet<string>): UltimaCompra['itens'] {
  return itens
    .filter((i) => !marcados || marcados.has(i.produto.id))
    .filter((i) => Number.isFinite(i.quantidade) && i.quantidade > 0)
    .map((i) => ({ produto: { ...i.produto }, quantidade: Math.round(i.quantidade * 1000) / 1000 }));
}

export function textoQuantosItens(n: number): string {
  return n === 1 ? '1 item' : `${n} itens`;
}

export type DestinoAcao =
  | { tipo: 'tela'; tela: string }
  | { tipo: 'cliente' | 'visita' | 'limite'; clienteId: string };

/** Telas que o assistente pode abrir (as do VendasStack sem parâmetro). */
export const TELAS_DO_ASSISTENTE = [
  'Metas', 'Carteira', 'RelatorioPositivacao', 'RelatorioVendas', 'RelatorioCortes', 'ExtratoFlex', 'Comissao', 'DoTrade',
  // Supervisor (docs/198 §2): as telas do modo supervisor (docs/149).
  'Equipe', 'Autorizacoes', 'CortesEquipe',
] as const;

/** Para onde cada botão leva; tela desconhecida (servidor mais novo que o app) = nenhum botão. */
export function destinoDaAcao(acao: AcaoAssistente): DestinoAcao | null {
  switch (acao.tipo) {
    case 'abrir_tela':
      return (TELAS_DO_ASSISTENTE as readonly string[]).includes(acao.tela) ? { tipo: 'tela', tela: acao.tela } : null;
    case 'abrir_cliente':
      return { tipo: 'cliente', clienteId: acao.ponto_venda_id };
    case 'iniciar_visita':
      return { tipo: 'visita', clienteId: acao.ponto_venda_id };
    case 'pedir_limite':
      return { tipo: 'limite', clienteId: acao.ponto_venda_id };
    default:
      return null;
  }
}

/** Ações que o app sabe fazer, sem repetir botão. */
export function acoesValidas(acoes: AcaoAssistente[]): AcaoAssistente[] {
  const vistas = new Set<string>();
  return acoes.filter((a) => {
    const destino = destinoDaAcao(a);
    if (!destino) return false;
    const chave = JSON.stringify(destino);
    if (vistas.has(chave)) return false;
    vistas.add(chave);
    return true;
  });
}

/** Cartões que o app sabe desenhar (servidor mais novo pode mandar tipos que ainda não existem). */
export function cartoesConhecidos(cartoes: CartaoAssistente[]): CartaoAssistente[] {
  return cartoes.filter((c) => ['meta', 'numeros', 'clientes', 'produtos', 'trade', 'recusa'].includes(c.tipo));
}

/** "dados de 09:40", "dados de ontem, 18:10", "dados de 12/12, 09:40"; sem a hora, "dados do Horus". */
export function textoFonte(fonteEm: string | null | undefined, agora: Date = new Date()): string {
  if (!fonteEm) return 'dados do Horus';
  const em = new Date(fonteEm);
  if (Number.isNaN(em.getTime())) return 'dados do Horus';
  const hora = `${String(em.getHours()).padStart(2, '0')}:${String(em.getMinutes()).padStart(2, '0')}`;
  const dia = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const ontem = new Date(agora);
  ontem.setDate(ontem.getDate() - 1);
  if (dia(em) === dia(agora)) return `dados de ${hora}`;
  if (dia(em) === dia(ontem)) return `dados de ontem, ${hora}`;
  return `dados de ${String(em.getDate()).padStart(2, '0')}/${String(em.getMonth() + 1).padStart(2, '0')}, ${hora}`;
}

/** Rodapé "Fonte: ..." da resposta. */
export function textoRodapeFonte(resposta: Pick<RespostaAssistente, 'fontes' | 'fonte_em'>, agora: Date = new Date()): string | null {
  if (resposta.fontes.length === 0) return null;
  const lista = resposta.fontes.join(', ');
  return `Fonte: ${lista[0].toUpperCase()}${lista.slice(1)}, ${textoFonte(resposta.fonte_em, agora)}.`;
}

/** Trechos do texto com **negrito** (o único destaque que o assistente usa). */
export function partesDoTexto(texto: string): { texto: string; negrito: boolean }[] {
  const partes: { texto: string; negrito: boolean }[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let ultimo = 0;
  for (let m = re.exec(texto); m; m = re.exec(texto)) {
    if (m.index > ultimo) partes.push({ texto: texto.slice(ultimo, m.index), negrito: false });
    partes.push({ texto: m[1], negrito: true });
    ultimo = m.index + m[0].length;
  }
  if (ultimo < texto.length) partes.push({ texto: texto.slice(ultimo), negrito: false });
  return partes;
}

export interface TelaDoEstado {
  titulo: string;
  texto: string;
  /** Botão principal do estado. */
  botao: 'tentar' | 'avisar_gestor' | 'inicio' | 'carteira' | null;
  secundario?: 'inicio' | 'carteira' | null;
}

/** Textos dos estados do protótipo (sem internet, erro, teto, desligado, limite do dia). */
export function telaDoEstado(estado: EstadoAssistente, mensagem: string): TelaDoEstado {
  switch (estado) {
    case 'sem_internet':
      return { titulo: 'O assistente precisa de internet', texto: mensagem, botao: 'tentar', secundario: 'carteira' };
    case 'tentar_de_novo':
      return { titulo: 'Não consegui responder agora', texto: mensagem, botao: 'tentar' };
    case 'avisar_gestor':
      return { titulo: 'Não consegui responder agora', texto: mensagem, botao: 'avisar_gestor' };
    case 'teto':
      return { titulo: 'O limite de uso deste mês acabou', texto: mensagem, botao: 'avisar_gestor', secundario: 'inicio' };
    case 'desligado':
    case 'sem_acesso':
      return { titulo: 'O assistente não está ligado na sua empresa', texto: mensagem, botao: 'inicio' };
    case 'limite_dia':
      return { titulo: 'As perguntas de hoje acabaram', texto: mensagem, botao: 'inicio' };
    case 'fora_da_carteira':
      return { titulo: 'Fora do que posso ver', texto: mensagem, botao: null };
    case 'ocupado':
      return { titulo: 'Ainda respondendo', texto: mensagem, botao: null };
    default:
      return { titulo: 'Não consegui responder agora', texto: mensagem, botao: 'tentar' };
  }
}

export const SUGESTOES_INICIO = ['Quanto falta para minha meta?', 'Quais clientes da rota de hoje estão com título vencido?', 'Quem da carteira não comprou este mês?'];

export const SUGESTOES_CONVERSA = [
  'Quanto falta para minha meta?',
  'Quanto tenho de flex e de comissão prevista?',
  'Quem da carteira não compra há mais de 30 dias?',
  'Quais clientes estão com título vencido?',
  'Algum pedido meu teve corte esta semana?',
];

export const SUGESTOES_CLIENTE = ['O que ele costuma comprar e não comprou?', 'Ele tem título vencido?', 'Tem ruptura aberta na loja?', 'Que campanhas valem para ele hoje?', 'Monte um pedido igual ao último'];

export const SUGESTOES_INICIO_SUPERVISOR = ['Como está a equipe este mês?', 'Quem da equipe ainda não vendeu hoje?', 'O que está esperando a minha autorização?'];

export const SUGESTOES_SUPERVISOR = [
  'Como está a equipe este mês?',
  'Quem está abaixo da meta?',
  'Quem da equipe ainda não vendeu hoje?',
  'O que está esperando a minha autorização?',
  'Teve corte nos pedidos da equipe esta semana?',
];

export interface PassoNaTela {
  texto: string;
  feito: boolean;
}

/**
 * Passos da tela de carregamento (docs/198 §3), só os que o servidor informou: os já feitos com
 * o visto e o último em andamento. Antes do primeiro, um passo só, verdadeiro: a pergunta foi enviada.
 */
export function passosDaTela(etapas: EtapaAndamento[], max = 4): PassoNaTela[] {
  if (etapas.length === 0) return [{ texto: 'Pergunta enviada, esperando o servidor…', feito: false }];
  return etapas.slice(-max).map((e, i, lista) => ({ texto: e.texto, feito: i < lista.length - 1 }));
}

export function novoId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
