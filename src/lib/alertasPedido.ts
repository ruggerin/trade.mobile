import type { AlvoConferencia, NivelConferencia, PontoConferencia } from './conferenciaPedido';

// Painel "Antes de enviar" do vendedor (docs/140, #442). Duas fontes, um só formato:
//
// - com internet e o pedido salvo sem mudança na tela: GET /pedidos-venda/{uuid}/alertas
//   (docs/136 §2.4), a conferência do próprio servidor;
// - sem internet, pedido novo ou com mudança ainda não salva: a conferência do aparelho
//   (lib/conferenciaPedido.ts, o espelho de RegrasComerciaisPedido).
//
// As duas passam por `montarAlerta`: nenhuma regra nova aqui, só o agrupamento, o rótulo e a ação.

export type GrupoAlerta = 'impede' | 'atencao' | 'autorizacao';

export type GravidadeServidor = 'bloqueia' | 'pede_autorizacao' | 'avisa';

export interface AlertaServidor {
  tipo: string;
  gravidade: GravidadeServidor;
  item: { id: string; produto_id: string | null; descricao: string | null } | null;
  mensagem: string;
}

export interface RespostaAlertas {
  alertas: AlertaServidor[];
  pode_enviar: boolean;
  requer_autorizacao: boolean;
}

export type AcaoRapida = { tipo: 'remover'; produtoId: string; descricao: string } | { tipo: 'usarPreco'; produtoId: string; descricao: string; preco: number };

export interface AlertaPedido {
  chave: string;
  grupo: GrupoAlerta;
  // Rótulo curto do tipo ("Sem estoque", "Crédito").
  rotulo: string;
  texto: string;
  destino: AlvoConferencia | null;
  // Texto do link que leva ao lugar de corrigir ("Ir ao item", "Trocar condição").
  rotuloIr: string | null;
  rapida: AcaoRapida | null;
  rotuloRapida: string | null;
}

/** O que o painel precisa saber de cada linha para oferecer a ação rápida. */
export interface LinhaDoAlerta {
  produtoId: string;
  descricao: string;
  piso: number;
  preco: number;
}

export const GRUPO_DA_GRAVIDADE: Record<GravidadeServidor, GrupoAlerta> = {
  bloqueia: 'impede',
  pede_autorizacao: 'autorizacao',
  avisa: 'atencao',
};

// No aparelho, 'info' é o que vai para autorização (preço abaixo do mínimo, tipo de venda).
export const GRUPO_DO_NIVEL: Record<NivelConferencia, GrupoAlerta> = {
  impede: 'impede',
  avisa: 'atencao',
  info: 'autorizacao',
};

export const TITULO_GRUPO: Record<GrupoAlerta, { titulo: string; sub: string; curto: string }> = {
  impede: { titulo: 'Impede o envio', sub: 'Precisa corrigir antes de enviar.', curto: 'Impede' },
  atencao: { titulo: 'Atenção', sub: 'Dá para enviar assim mesmo. Vai anotado no pedido.', curto: 'Atenção' },
  autorizacao: { titulo: 'Vai para autorização', sub: 'O gestor aprova antes de seguir para o ERP.', curto: 'Autorização' },
};

const ROTULO_TIPO: Record<string, string> = {
  cliente_bloqueado: 'Cliente bloqueado',
  limite_credito: 'Crédito',
  valor_minimo: 'Abaixo do mínimo',
  estoque: 'Estoque',
  multiplo: 'Múltiplo de venda',
  venda_bloqueada_filial: 'Venda bloqueada na filial',
  plano_obrigatorio: 'Plano de pagamento',
  plano_inativo: 'Plano de pagamento',
  cobranca_inativa: 'Cobrança',
  cobranca_nao_aceita_plano: 'Cobrança',
  bonificacao: 'Bonificação',
  produto_indisponivel: 'Produto fora de venda',
  dados_erp: 'Dados para o ERP',
  preco_abaixo_minimo: 'Preço abaixo do mínimo',
  tipo_venda_autorizacao: 'Tipo de venda',
  orcamento: 'Orçamento',
  orcamento_vencido: 'Orçamento vencido',
  coberto_flex: 'Coberto pelo saldo flex',
  saldo_flex_insuficiente: 'Saldo flex',
  campanha_encerrada: 'Campanha encerrada',
  ruptura_nao_incluida: 'Ruptura do trade',
};

// Onde se corrige cada tipo que não é de um item.
const NO_CABECALHO = new Set([
  'cliente_bloqueado',
  'limite_credito',
  'plano_obrigatorio',
  'plano_inativo',
  'cobranca_inativa',
  'cobranca_nao_aceita_plano',
  'bonificacao',
  'tipo_venda_autorizacao',
  'dados_erp',
]);
const TROCA_CONDICAO = new Set(['limite_credito', 'plano_obrigatorio', 'plano_inativo', 'cobranca_inativa', 'cobranca_nao_aceita_plano', 'bonificacao', 'tipo_venda_autorizacao']);
// Item que só sai do pedido para resolver.
const SAI_DO_PEDIDO = new Set(['estoque', 'venda_bloqueada_filial', 'produto_indisponivel']);

const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * O mapeamento único das duas fontes: grupo, tipo, texto e o produto (quando é de um item) viram
 * o alerta do painel, com o lugar de corrigir e a ação rápida.
 */
export function montarAlerta(
  entrada: { grupo: GrupoAlerta; tipo: string | null; texto: string; produtoId: string | null; alvo?: AlvoConferencia | null },
  linhas: Map<string, LinhaDoAlerta>,
  indice: number,
): AlertaPedido {
  const { grupo, tipo, texto, produtoId } = entrada;
  const linha = produtoId ? linhas.get(produtoId) : undefined;
  const destino: AlvoConferencia | null =
    entrada.alvo ?? (produtoId && linha ? { produtoId } : tipo === 'valor_minimo' ? 'produtos' : tipo && NO_CABECALHO.has(tipo) ? 'cabecalho' : null);

  let rotuloIr: string | null = null;
  if (destino && typeof destino === 'object') rotuloIr = 'Ir ao item';
  else if (destino === 'produtos') rotuloIr = tipo === 'saldo_flex_insuficiente' ? 'Ajustar preços' : 'Adicionar produtos';
  else if (destino === 'cabecalho') rotuloIr = tipo && TROCA_CONDICAO.has(tipo) ? 'Trocar condição' : 'Ver cabeçalho';
  else if (destino === 'fechar') rotuloIr = 'Ver as rupturas';

  let rapida: AcaoRapida | null = null;
  let rotuloRapida: string | null = null;
  if (linha && tipo && SAI_DO_PEDIDO.has(tipo) && grupo === 'impede') {
    rapida = { tipo: 'remover', produtoId: linha.produtoId, descricao: linha.descricao };
    rotuloRapida = 'Remover';
  } else if (linha && tipo === 'preco_abaixo_minimo' && linha.piso > 0 && linha.preco < linha.piso) {
    rapida = { tipo: 'usarPreco', produtoId: linha.produtoId, descricao: linha.descricao, preco: linha.piso };
    rotuloRapida = `Usar ${moeda(linha.piso)}`;
  }

  const rotulo = tipo === 'estoque' && /sem estoque/i.test(texto) ? 'Sem estoque' : ((tipo && ROTULO_TIPO[tipo]) ?? 'Ponto do pedido');
  return { chave: `${grupo}:${tipo ?? 'x'}:${produtoId ?? ''}:${indice}`, grupo, rotulo, texto, destino, rotuloIr, rapida, rotuloRapida };
}

const ORDEM: Record<GrupoAlerta, number> = { impede: 0, autorizacao: 1, atencao: 2 };
const ordenar = (a: AlertaPedido[]) => a.map((x, i) => [x, i] as const).sort((p, q) => ORDEM[p[0].grupo] - ORDEM[q[0].grupo] || p[1] - q[1]).map(([x]) => x);

const porProduto = (linhas: LinhaDoAlerta[]) => new Map(linhas.map((l) => [l.produtoId, l]));

/** Conferência do aparelho → alertas do painel. */
export function alertasDaConferencia(pontos: PontoConferencia[], linhas: LinhaDoAlerta[]): AlertaPedido[] {
  const mapa = porProduto(linhas);
  return ordenar(
    pontos.map((p, i) =>
      montarAlerta(
        { grupo: GRUPO_DO_NIVEL[p.nivel], tipo: p.tipo ?? null, texto: p.texto, produtoId: typeof p.alvo === 'object' ? p.alvo.produtoId : null, alvo: p.alvo },
        mapa,
        i,
      ),
    ),
  );
}

/** Resposta de GET /pedidos-venda/{uuid}/alertas → alertas do painel. */
export function alertasDoServidor(resposta: RespostaAlertas, linhas: LinhaDoAlerta[]): AlertaPedido[] {
  const mapa = porProduto(linhas);
  return ordenar(
    resposta.alertas.map((a, i) =>
      montarAlerta({ grupo: GRUPO_DA_GRAVIDADE[a.gravidade] ?? 'atencao', tipo: a.tipo, texto: a.mensagem, produtoId: a.item?.produto_id ?? null }, mapa, i),
    ),
  );
}

export interface ContagemAlertas {
  impede: number;
  atencao: number;
  autorizacao: number;
  total: number;
}

export function contarAlertas(alertas: AlertaPedido[]): ContagemAlertas {
  const c = { impede: 0, atencao: 0, autorizacao: 0, total: alertas.length };
  for (const a of alertas) c[a.grupo]++;
  return c;
}

/** "5 pontos para ver antes de enviar" / "1 ponto para ver antes de enviar". */
export function tituloContagem(c: ContagemAlertas): string {
  if (c.total === 0) return 'Nada para ver antes de enviar';
  return `${c.total} ${c.total === 1 ? 'ponto' : 'pontos'} para ver antes de enviar`;
}

/** "1 impede o envio · 3 de atenção · 1 vai para autorização". */
export function resumoContagem(c: ContagemAlertas): string {
  return [
    c.impede ? `${c.impede} impede${c.impede === 1 ? '' : 'm'} o envio` : null,
    c.atencao ? `${c.atencao} de atenção` : null,
    c.autorizacao ? `${c.autorizacao} ${c.autorizacao === 1 ? 'vai' : 'vão'} para autorização` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export type ModoRodape = 'corrigir' | 'autorizacao' | 'enviar' | 'livre';

/** O rodapé do painel muda sozinho com o que sobrou. */
export function rodapeDosAlertas(c: ContagemAlertas): { modo: ModoRodape; texto: string; botao: string | null } {
  const atencao = c.atencao ? ` ${c.atencao === 1 ? 'O ponto de atenção vai anotado' : `Os ${c.atencao} pontos de atenção vão anotados`}.` : '';
  if (c.impede) return { modo: 'corrigir', texto: `Ainda não dá para enviar: ${c.impede} ${c.impede === 1 ? 'ponto' : 'pontos'} em vermelho.`, botao: null };
  if (c.autorizacao) return { modo: 'autorizacao', texto: `O pedido fica Aguardando autorização.${atencao}`, botao: 'Pedir autorização' };
  if (c.atencao) return { modo: 'enviar', texto: `${c.atencao === 1 ? 'Resta 1 ponto' : `Restam ${c.atencao} pontos`} de atenção. ${c.atencao === 1 ? 'Ele vai anotado' : 'Eles vão anotados'} no pedido.`, botao: 'Enviar assim mesmo' };
  return { modo: 'livre', texto: 'Tudo certo para enviar.', botao: 'Enviar pedido' };
}
