import type { CompradoNoAno, ExecucaoTrade, ItemParecido, MesCompras, ParecidosCompram } from './api/leituraCliente';
import { formatarMoeda } from './pedidoVenda';

// Textos e contas da leitura comercial na ficha do cliente (docs/188). Funções puras: a tela só
// desenha. Valores do faturamento do ERP do próprio cliente; das parecidas, só contagens.

export type Tom = 'alta' | 'queda' | 'neutro';

/** "−18% vs. ano passado", "+R$ 1.300,00 vs. ano passado" (base pequena) ou o motivo de não comparar. */
export function textoVariacaoAno(ano: CompradoNoAno): { texto: string; tom: Tom } {
  if (ano.atual === null) return { texto: 'o ERP ainda não mandou as compras', tom: 'neutro' };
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

/** "1º/jan a 17/dez" do período comparado. */
export function textoPeriodoAno(ano: CompradoNoAno): string {
  return `de 01/01 a ${ano.ate.slice(8, 10)}/${ano.ate.slice(5, 7)}, contra o mesmo período de ${ano.ano - 1}`;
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
