import { cores } from '../theme';

// Prioridades de hoje (docs/172 §2, Praxis #453, protótipo da Entrega 3 telas 1 a 4): a carteira
// priorizada que a API calcula (GET /carteira/prioridade, docs/144) virada em lista acionável. Aqui
// só regra de tela, sem rede nem SQLite: o que entra na lista, os filtros, as cores dos motivos e o
// que o vendedor marcou no aparelho ("Não atendeu", "Ligar mais tarde", "Encaixar na rota").

export type AcaoPrioridade = 'VISITAR' | 'LIGAR' | 'NENHUMA';
export type GrupoMotivo = 'RISCO' | 'OPORTUNIDADE' | 'PENDENCIA' | 'MELHOR_DIA' | 'AGENDA' | 'CAMPO';

export interface MotivoPrioridade {
  codigo: string;
  grupo: GrupoMotivo;
  texto: string;
  pontos: number;
}

export interface ClientePrioridade {
  posicao: number;
  ponto_venda: {
    id: string;
    codigo_externo: string | null;
    fantasia: string | null;
    razao_social: string | null;
    bairro: string | null;
    cidade: string | null;
    telefone: string | null;
    contato_nome?: string | null;
    bloqueado: boolean;
  };
  score: number;
  acao: AcaoPrioridade;
  acao_motivo: string | null;
  na_agenda_hoje: boolean;
  atendido_hoje: boolean;
  atendimento_hoje: 'COMPROU' | 'NAO_VENDA' | 'VISITOU' | null;
  motivos: MotivoPrioridade[];
  indicadores: {
    ultima_compra: string | null;
    dias_sem_compra: number | null;
    ticket_medio: number | null;
    mix: { comprando: number; sortimento: number } | null;
    titulos_vencidos_valor: number | null;
    dias_sem_visita: number | null;
  };
}

export interface RespostaPrioridades {
  hoje: string;
  gerado_em: string;
  resumo: { clientes: number; visitar: number; ligar: number; na_agenda_hoje: number; atendidos_hoje: number };
  clientes: ClientePrioridade[];
  meta: { total: number };
  /** Marcado ao guardar no aparelho: a tela sabe que está mostrando a lista guardada. */
  do_aparelho?: boolean;
}

/** O que o vendedor marcou neste aparelho hoje, por cliente (decisão 3 do protótipo: só no celular). */
export type MarcaLocal = { tipo: 'NAO_ATENDEU' | 'LIGAR_MAIS_TARDE' | 'ENCAIXADO'; em: string };
export type MarcasLocais = Record<string, MarcaLocal>;

/** Atendimento feito no aparelho e ainda na fila (pedido ou não venda sem internet). */
export type AtendimentoNaFila = 'PEDIDO' | 'NAO_VENDA';

export type FiltroPrioridade = 'todos' | 'visitar' | 'ligar' | 'atendido';

/** Mesmo limiar da API (CarteiraPriorizada::LIMIAR_ACAO, docs/144 §3.4): abaixo disso, sem motivo para hoje. */
export const LIMIAR_ACAO = 20;

export type TipoPrioridade = 'visitar' | 'ligar' | 'atendido';

export interface ItemPrioridade {
  cliente: ClientePrioridade;
  tipo: TipoPrioridade;
  /** Fora da rota e sem telefone: o botão é "Encaixar na rota". */
  encaixar: boolean;
  marca: MarcaLocal | null;
  naFila: AtendimentoNaFila | null;
}

/** A lista guardada só vale no dia em que foi calculada. */
export function listaDeHoje(dados: RespostaPrioridades | null | undefined, hoje: string): RespostaPrioridades | null {
  return dados && dados.hoje === hoje ? dados : null;
}

function ehForaDaRotaSemTelefone(c: ClientePrioridade): boolean {
  return c.acao === 'VISITAR' && !c.na_agenda_hoje && !(c.ponto_venda.telefone ?? '').trim();
}

/**
 * O que entra em "Prioridades de hoje": quem tem ação sugerida e quem já foi atendido hoje tendo
 * motivo para isso (nota no limiar ou rota de hoje). O resto da carteira fica só na carteira.
 * Ordem: a da API, com o que o vendedor marcou ("Não atendeu", "Ligar mais tarde") no fim dos que
 * têm ação e o que ele encaixou na rota no topo.
 */
export function montarLista(dados: RespostaPrioridades | null, marcas: MarcasLocais = {}, naFila: Record<string, AtendimentoNaFila> = {}): ItemPrioridade[] {
  if (!dados) return [];
  const itens: ItemPrioridade[] = [];
  for (const c of dados.clientes) {
    const atendido = c.atendido_hoje;
    const relevante = c.acao !== 'NENHUMA' || (atendido && (c.score >= LIMIAR_ACAO || c.na_agenda_hoje));
    if (!relevante) continue;
    const tipo: TipoPrioridade = atendido ? 'atendido' : c.acao === 'LIGAR' ? 'ligar' : 'visitar';
    itens.push({
      cliente: c,
      tipo,
      encaixar: !atendido && ehForaDaRotaSemTelefone(c),
      marca: atendido ? null : (marcas[c.ponto_venda.id] ?? null),
      naFila: atendido ? null : (naFila[c.ponto_venda.id] ?? null),
    });
  }
  const peso = (i: ItemPrioridade) => (i.tipo === 'atendido' ? 3 : i.marca?.tipo === 'ENCAIXADO' ? 0 : i.marca ? 2 : 1);
  // sort estável: dentro do mesmo peso fica a ordem da API.
  return itens.map((i, n) => ({ i, n })).sort((a, b) => peso(a.i) - peso(b.i) || a.n - b.n).map((x) => x.i);
}

export function contar(itens: ItemPrioridade[]): Record<FiltroPrioridade, number> {
  const c = { todos: itens.length, visitar: 0, ligar: 0, atendido: 0 };
  for (const i of itens) c[i.tipo]++;
  return c;
}

export function filtrar(itens: ItemPrioridade[], filtro: FiltroPrioridade): ItemPrioridade[] {
  return filtro === 'todos' ? itens : itens.filter((i) => i.tipo === filtro);
}

/** Itens com ação (não atendidos) — o "Ver as N prioridades" do Início. */
export function comAcao(itens: ItemPrioridade[]): ItemPrioridade[] {
  return itens.filter((i) => i.tipo !== 'atendido');
}

/** Cor da bolinha e do selo de cada grupo de motivo (tokens: vermelho risco, verde oportunidade, âmbar pendência). */
export function corDoGrupo(grupo: GrupoMotivo): { cor: string; fundo: string; texto: string; rotulo: string } {
  switch (grupo) {
    case 'RISCO':
      return { cor: cores.erro, fundo: cores.erroFundo, texto: cores.erroTexto, rotulo: 'Risco' };
    case 'OPORTUNIDADE':
      return { cor: cores.sucesso, fundo: cores.sucessoFundo, texto: cores.sucessoTexto, rotulo: 'Oportunidade' };
    case 'PENDENCIA':
      return { cor: cores.acentoEscuro, fundo: cores.acentoMedio, texto: cores.acentoTexto, rotulo: 'Pendência' };
    case 'MELHOR_DIA':
      return { cor: cores.primaria, fundo: cores.primariaClara, texto: cores.primariaTexto, rotulo: 'Melhor dia' };
    case 'AGENDA':
      return { cor: cores.primaria, fundo: cores.primariaClara, texto: cores.primariaTexto, rotulo: 'Rota' };
    default:
      return { cor: cores.textoSecundario, fundo: cores.divisor, texto: cores.texto, rotulo: 'Campo' };
  }
}

/** Selo da ação no cartão. */
export function seloDaAcao(tipo: TipoPrioridade): { rotulo: string; fundo: string; texto: string } {
  if (tipo === 'ligar') return { rotulo: 'Ligar', fundo: cores.acentoMedio, texto: cores.acentoTexto };
  if (tipo === 'atendido') return { rotulo: 'Atendido', fundo: cores.sucessoFundo, texto: cores.sucessoTexto };
  return { rotulo: 'Visitar', fundo: cores.primariaClara, texto: cores.primariaTexto };
}

/** Linha de apoio abaixo dos botões (protótipo tela 2). */
export function textoDaAcao(i: ItemPrioridade): string {
  const c = i.cliente;
  if (i.tipo === 'atendido') {
    if (c.atendimento_hoje === 'COMPROU') return 'Já comprou hoje';
    if (c.atendimento_hoje === 'NAO_VENDA') return 'Não venda registrada hoje';
    return 'Já visitado hoje';
  }
  if (i.naFila === 'PEDIDO') return 'Pedido na fila: sai quando conectar';
  if (i.naFila === 'NAO_VENDA') return 'Não venda na fila: sai quando conectar';
  if (i.marca) return `${rotuloMarca(i.marca)} às ${hora(i.marca.em)}`;
  if (c.na_agenda_hoje) return 'Está na rota de hoje';
  if (i.encaixar) return 'Fora da rota e sem telefone cadastrado';
  if (i.tipo === 'ligar') return 'Fora da rota de hoje: uma ligação resolve';
  return c.acao_motivo ?? 'Fora da rota de hoje';
}

export function rotuloMarca(m: MarcaLocal): string {
  if (m.tipo === 'NAO_ATENDEU') return 'Não atendeu';
  if (m.tipo === 'LIGAR_MAIS_TARDE') return 'Ligar mais tarde';
  return 'Encaixado na rota de hoje';
}

/** HH:MM local de um instante ISO. */
export function hora(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** "Terça, 15/12 · atualizada às 07:42" ou, guardada sem internet, "Lista guardada às 07:42". */
export function subtituloDaLista(dados: RespostaPrioridades | null, agora: Date): string {
  const dia = agora.toLocaleDateString('pt-BR', { weekday: 'long' });
  const data = `${dia.charAt(0).toUpperCase()}${dia.slice(1).replace('-feira', '')}, ${String(agora.getDate()).padStart(2, '0')}/${String(agora.getMonth() + 1).padStart(2, '0')}`;
  if (!dados) return data;
  if (dados.do_aparelho) return `Lista guardada às ${hora(dados.gerado_em)}`;
  return `${data} · atualizada às ${hora(dados.gerado_em)}`;
}

/** Só os dígitos, para o discador (tel:). */
export function telefoneParaDiscar(telefone: string | null | undefined): string | null {
  const digitos = (telefone ?? '').replace(/\D/g, '');
  return digitos.length >= 8 ? digitos : null;
}

/** "(92) 98123-4410" a partir do que vier cadastrado. */
export function formatarTelefone(telefone: string | null | undefined): string {
  const d = (telefone ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return (telefone ?? '').trim();
}

/** Texto do "Carteira em dia" (protótipo tela 4). */
export function resumoEmDia(itens: ItemPrioridade[]): string {
  const atendidos = itens.filter((i) => i.tipo === 'atendido');
  if (atendidos.length === 0) return 'Nenhum cliente com motivo para hoje.';
  const n = (x: number, um: string, varios: string) => `${x} ${x === 1 ? um : varios}`;
  const compraram = atendidos.filter((i) => i.cliente.atendimento_hoje === 'COMPROU').length;
  const naoCompraram = atendidos.filter((i) => i.cliente.atendimento_hoje === 'NAO_VENDA').length;
  const visitados = atendidos.length - compraram - naoCompraram;
  const partes = [
    compraram ? n(compraram, 'comprou', 'compraram') : null,
    naoCompraram ? n(naoCompraram, 'não comprou', 'não compraram') : null,
    visitados ? n(visitados, 'foi visitado', 'foram visitados') : null,
  ].filter(Boolean);
  const juntas = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}` : partes[0];
  return `${atendidos.length === 1 ? 'O cliente com motivo para hoje já foi atendido' : `Os ${atendidos.length} clientes com motivo para hoje já foram atendidos`}: ${juntas}.`;
}
