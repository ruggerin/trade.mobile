import type { LinhaMixComprado, MixCliente, OcorrenciaTrade, ProdutoFicha } from './api/fichaCliente';
import type { CompradoNoAno, ExecucaoTrade, ItemParecido, MesCompras, ParecidosCompram } from './api/leituraCliente';
import { formatarMoeda } from './pedidoVenda';

// Textos e contas da leitura comercial na ficha do cliente (docs/188). Funções puras: a tela só
// desenha. Valores do faturamento do ERP do próprio cliente; das parecidas, só contagens.

export type Tom = 'alta' | 'queda' | 'neutro';

/** "−18% vs. ano passado", "+R$ 1.300,00 vs. ano passado" (base pequena) ou o motivo de não comparar. */
export function textoVariacaoAno(ano: CompradoNoAno): { texto: string; tom: Tom } {
  if (ano.atual === null) return { texto: 'o ERP ainda não mandou as compras', tom: 'neutro' };
  if (ano.parcial_desde) return { texto: 'início dos dados do ERP, sem o ano inteiro', tom: 'neutro' };
  if (ano.anterior === null || ano.variacao === null) return { texto: 'sem o ano passado inteiro para comparar', tom: 'neutro' };
  const v = ano.variacao;
  const tom: Tom = v.valor > 0 ? 'alta' : v.valor < 0 ? 'queda' : 'neutro';
  if (v.tipo === 'pct') {
    const r = Math.round(v.valor);
    const pct = r > 0 ? `+${r}%` : r < 0 ? `−${Math.abs(r)}%` : '0%';
    return { texto: `${pct} vs. ano passado`, tom: r === 0 ? 'neutro' : tom };
  }
  const sinal = v.valor > 0 ? '+' : v.valor < 0 ? '−' : '';
  return { texto: `${sinal}${formatarMoeda(Math.abs(v.valor))} vs. ano passado`, tom };
}

/**
 * Linha do topo da ficha na leitura do supervisor (docs/203): "Carteira de Ana Souza", "Carteira de
 * Ana Souza e Beto Alves", "Carteira de Ana Souza, Beto Alves e mais 2". null = leitura do vendedor.
 */
export function textoResponsaveis(nomes: string[] | undefined | null): string | null {
  const n = (nomes ?? []).map((x) => x.trim()).filter(Boolean);
  if (n.length === 0) return null;
  if (n.length === 1) return `Carteira de ${n[0]}`;
  if (n.length === 2) return `Carteira de ${n[0]} e ${n[1]}`;
  return `Carteira de ${n[0]}, ${n[1]} e mais ${n.length - 2}`;
}

/** Motivo do 404 da leitura para quem só aprova (docs/206): o cliente não é de um RCA ativo da equipe. */
export const MOTIVO_FORA_DA_EQUIPE = 'fora_da_carteira_da_equipe';

/**
 * A leitura voltou 404 com o motivo "fora da carteira da equipe" (docs/206). Distingue do erro de
 * rede (sem resposta) e de outro 404/403 (cliente que não existe, servidor antigo): só este vira o
 * aviso no lugar da leitura.
 */
export function foraDaCarteiraDaEquipe(erro: unknown): boolean {
  const resposta = (erro as { response?: { status?: number; data?: { motivo?: unknown } } } | null)?.response;
  return resposta?.status === 404 && resposta.data?.motivo === MOTIVO_FORA_DA_EQUIPE;
}

const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Rótulo do indicador: "Comprado no ano (2026)"; quando o ERP começou a mandar dados dentro do ano,
 * "Comprado desde 10/06", para o valor não parecer o ano inteiro.
 */
export function rotuloCompradoNoAno(ano: CompradoNoAno): string {
  return ano.parcial_desde ? `Comprado desde ${diaMes(ano.parcial_desde)}` : `Comprado no ano (${ano.ano})`;
}

/** "de 01/01 a 17/12, contra o mesmo período de 2025" (ou desde o primeiro dado do ERP). */
export function textoPeriodoAno(ano: CompradoNoAno): string {
  if (ano.parcial_desde) return `de ${diaMes(ano.parcial_desde)} a ${diaMes(ano.ate)}: o ERP só manda as compras desde ${diaMes(ano.parcial_desde)}/${ano.parcial_desde.slice(0, 4)}`;
  return `de 01/01 a ${diaMes(ano.ate)}, contra o mesmo período de ${ano.ano - 1}`;
}

const MESES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/**
 * Nota do gráfico quando o mês do primeiro dado do ERP aparece só em parte: "jun/26 só tem as compras
 * a partir de 10/06 (início dos dados do ERP)". null quando nenhum mês do gráfico é parcial.
 */
export function notaDoMesParcial(meses: MesCompras[], desde: string | null): string | null {
  if (!desde || !meses.some((m) => m.parcial || m.ano_anterior_parcial)) return null;
  const mes = `${MESES_ABREV[Number(desde.slice(5, 7)) - 1]}/${desde.slice(2, 4)}`;
  return `${mes} só tem as compras a partir de ${diaMes(desde)} (início dos dados do ERP)`;
}

const ROTULO_CURTO = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

/** Rótulo do eixo: inicial do mês (12 colunas no celular não cabem "jan/26"). */
export function rotuloCurtoDoMes(mes: string): string {
  return ROTULO_CURTO[Number.parseInt(mes.slice(5, 7), 10) - 1] ?? '';
}

/** Alturas das barras (atual e ano anterior), na mesma escala. Sem dado (null) = sem barra. */
export function barrasDaEvolucao(meses: MesCompras[], alturaMax: number): { atual: number; anterior: number }[] {
  const maior = Math.max(1, ...meses.map((m) => Math.max(m.valor ?? 0, m.ano_anterior ?? 0)));
  const h = (v: number | null) => (v !== null && v > 0 ? Math.max(3, Math.round((v / maior) * alturaMax)) : 0);
  return meses.map((m) => ({ atual: h(m.valor), anterior: h(m.ano_anterior) }));
}

/** Gráfico só quando há algum mês com dado; sem nada, a tela não desenha barras vazias. */
export function temEvolucao(meses: MesCompras[]): boolean {
  return meses.some((m) => m.valor !== null || m.ano_anterior !== null);
}

/** Valor curto para a descrição de acessibilidade e o destaque do mês: "R$ 3,4 mil". */
export function valorCurto(v: number | null): string {
  if (v === null) return 'sem dado';
  if (Math.abs(v) >= 1000) return `R$ ${(v / 1000).toFixed(1).replace('.', ',')} mil`;
  return formatarMoeda(v);
}

export function descricaoDaEvolucao(meses: MesCompras[]): string {
  return `Evolução das compras: ${meses.map((m) => `${m.rotulo} ${valorCurto(m.valor)}${m.ano_anterior !== null ? `, ano anterior ${valorCurto(m.ano_anterior)}` : ''}`).join('; ')}`;
}

/** "4 de 5 lojas parecidas compram". */
export function motivoDoParecido(item: ItemParecido, parecidos: ParecidosCompram): string {
  const lojas = parecidos.total_parecidas === 1 ? 'loja parecida' : 'lojas parecidas';
  const verbo = item.lojas === 1 ? 'compra' : 'compram';
  return `${item.lojas} de ${parecidos.total_parecidas} ${lojas} ${verbo}`;
}

const SITUACAO: Record<ItemParecido['situacao'], string> = {
  parou: 'parou de comprar',
  nunca: 'nunca comprou · está no mix',
  fora_do_mix: 'nunca comprou',
};

export function situacaoDoParecido(item: ItemParecido): string {
  return SITUACAO[item.situacao] ?? '';
}

/** Sub do grupo: de onde vêm as parecidas, em uma linha. */
export function subDosParecidos(p: ParecidosCompram): string {
  const base = p.criterio === 'classe_ramo' ? 'mesma classe e ramo' : p.criterio === 'classe' ? 'mesma classe' : 'clientes ativos da empresa';
  return `Lojas parecidas (${base}) compram nos últimos 3 meses e este cliente não`;
}

/** Linha "Execução do trade nesta loja": "Promotor esteve há 3 dias · 2 rupturas abertas". */
export function textoExecucaoTrade(t: ExecucaoTrade): string {
  const visita =
    t.ultima_visita === null
      ? 'Sem visita do promotor registrada'
      : t.ultima_visita.dias === 0
        ? 'Promotor esteve hoje'
        : t.ultima_visita.dias === 1
          ? 'Promotor esteve ontem'
          : `Promotor esteve há ${t.ultima_visita.dias} dias`;
  const rupturas = t.rupturas_abertas === 0 ? 'nenhuma ruptura aberta' : t.rupturas_abertas === 1 ? '1 ruptura aberta' : `${t.rupturas_abertas} rupturas abertas`;
  const partes = [visita, rupturas];
  if (t.presenca_mix_pct !== null) partes.push(`${Math.round(t.presenca_mix_pct)}% do mix presente`);
  return partes.join(' · ');
}

/** "Leitura de 21/12 às 18:40" — a data da leitura guardada, quando a tela abre sem internet. */
export function textoDataDaLeitura(geradoEm: string): string {
  const d = new Date(geradoEm);
  if (Number.isNaN(d.getTime())) return 'Leitura guardada no aparelho';
  const dois = (n: number) => String(n).padStart(2, '0');
  return `Leitura de ${dois(d.getDate())}/${dois(d.getMonth() + 1)} às ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

// ——— Oportunidades neste cliente (Resumo, protótipo V1) ———

export type TipoOportunidade = 'parou' | 'parecidos' | 'ruptura';

export interface Oportunidade {
  tipo: TipoOportunidade;
  /** Etiqueta do protótipo: PAROU, PARECIDOS, RUPTURA. */
  etiqueta: string;
  titulo: string;
  sub: string;
  /** Quantos itens desse tipo existem (o cartão mostra o primeiro; o resto está na aba). */
  total: number;
}

const DIA_MS = 24 * 60 * 60 * 1000;

function quandoFoi(iso: string | null, agora: Date): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const inicio = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((inicio(agora) - inicio(d)) / DIA_MS);
  return dias <= 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias`;
}

function subDoParou(l: LinhaMixComprado): string {
  const ultima = l.dias_desde_ultima === 1 ? 'última há 1 dia' : `última há ${l.dias_desde_ultima} dias`;
  return l.frequencia_dias ? `comprava a cada ${l.frequencia_dias} dias · ${ultima}` : `parou de comprar · ${ultima}`;
}

const rupturasComProduto = (ocorrencias: OcorrenciaTrade[] | undefined) =>
  (ocorrencias ?? []).filter((o): o is OcorrenciaTrade & { produto: ProdutoFicha } => o.tipo === 'RUPTURA' && !!o.produto);

/**
 * "Oportunidades neste cliente" do Resumo: o primeiro item de cada leitura que já existe na ficha —
 * PAROU (Mix, parou de comprar), PARECIDOS (docs/188, lojas parecidas compram) e RUPTURA (trade,
 * ruptura aberta apontada pelo promotor). Sem dado de uma fonte, aquela linha não aparece.
 */
export function oportunidadesDoCliente(
  fontes: { mix?: MixCliente; parecidos?: ParecidosCompram | null; ocorrencias?: OcorrenciaTrade[] },
  agora: Date = new Date(),
): Oportunidade[] {
  const saida: Oportunidade[] = [];
  const parou = fontes.mix?.parou_de_comprar ?? [];
  if (parou.length > 0) {
    saida.push({ tipo: 'parou', etiqueta: 'PAROU', titulo: parou[0].produto.descricao, sub: subDoParou(parou[0]), total: fontes.mix?.parou_total ?? parou.length });
  }
  const p = fontes.parecidos;
  if (p && p.total_parecidas > 0 && p.itens.length > 0) {
    saida.push({ tipo: 'parecidos', etiqueta: 'PARECIDOS', titulo: p.itens[0].descricao, sub: motivoDoParecido(p.itens[0], p), total: p.total_produtos });
  }
  const rupturas = rupturasComProduto(fontes.ocorrencias);
  if (rupturas.length > 0) {
    const r = rupturas[0];
    const quando = quandoFoi(r.visita_em ?? r.ocorrido_em, agora);
    const quem = r.promotor ? `apontado por ${r.promotor}` : 'apontado pelo promotor';
    saida.push({ tipo: 'ruptura', etiqueta: 'RUPTURA', titulo: `${r.produto.descricao} em falta na gôndola`, sub: quando ? `${quem} ${quando}` : quem, total: rupturas.length });
  }
  return saida;
}

/**
 * Produtos do "Montar pedido sugerido": os que pararam de comprar, os que as parecidas compram e os
 * em ruptura aberta, sem repetir (1 de cada; o vendedor acerta as quantidades no pedido). Só entra
 * produto do cadastro, ativo e com preço — o mesmo filtro do "+" (podeIncluir).
 */
export function produtosDasOportunidades(
  fontes: { mix?: MixCliente; parecidos?: ParecidosCompram | null; ocorrencias?: OcorrenciaTrade[] },
  podeIncluir: (p: ProdutoFicha | null) => boolean,
): ProdutoFicha[] {
  const candidatos: (ProdutoFicha | null)[] = [
    ...(fontes.mix?.parou_de_comprar ?? []).map((l) => l.produto),
    ...(fontes.parecidos && fontes.parecidos.total_parecidas > 0 ? fontes.parecidos.itens.map((i) => i.produto) : []),
    ...rupturasComProduto(fontes.ocorrencias).map((o) => o.produto),
  ];
  const vistos = new Set<string>();
  const saida: ProdutoFicha[] = [];
  for (const c of candidatos) {
    if (!c || !podeIncluir(c) || vistos.has(c.id)) continue;
    vistos.add(c.id);
    saida.push(c);
  }
  return saida;
}
