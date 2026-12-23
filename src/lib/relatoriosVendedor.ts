import type { ResultadoIndicador } from './api/metas';
import type { AgrupamentoCurva, ClasseAbc, FiltroPeriodo, NumerosVisitas, PeriodoRelatorio, ResumoRelatorios } from './api/relatoriosVendedor';
import { valorCurto } from './painelVendedor';

// Regras de tela dos relatórios do vendedor (docs/148). Os números vêm prontos da API; aqui só se
// decide o que aparece na lista, como se escreve a variação e a altura das barras do gráfico.

export const PERIODOS: { id: PeriodoRelatorio; nome: string }[] = [
  { id: 'hoje', nome: 'Hoje' },
  { id: 'semana', nome: 'Semana' },
  { id: 'mes', nome: 'Mês' },
  { id: 'mes_anterior', nome: 'Mês anterior' },
  { id: 'datas', nome: 'Escolher datas' },
];

/** Positivação e cortes não têm "hoje" nem "semana" na tela: abrem no mês. */
export const PERIODOS_DO_MES = PERIODOS.filter((p) => p.id === 'mes' || p.id === 'mes_anterior' || p.id === 'datas');

/** Curva ABC (docs/194): mês, mês anterior e os últimos 3 meses. */
export const PERIODOS_CURVA: { id: PeriodoRelatorio; nome: string }[] = [
  { id: 'mes', nome: 'Mês' },
  { id: 'mes_anterior', nome: 'Mês anterior' },
  { id: 'tres_meses', nome: '3 meses' },
];

export type DestinoRelatorio = 'RelatorioVendas' | 'RelatorioCurvaAbc' | 'Metas' | 'RelatorioPositivacao' | 'RelatorioNaoVendas' | 'RelatorioVisitas' | 'Desempenho' | 'RelatorioCortes';
export type IconeRelatorio = 'chart-bar' | 'cube-outline' | 'bullseye-arrow' | 'account-check-outline' | 'cancel' | 'map-marker-check-outline' | 'chart-box-outline' | 'content-cut';
export type TomPrevia = 'normal' | 'atencao' | 'erro';

export interface ItemRelatorio {
  destino: DestinoRelatorio;
  icone: IconeRelatorio;
  nome: string;
  descricao: string;
  /** Prévia à direita; null quando não há número (sem rede e sem cache). */
  valor: string | null;
  sub: string | null;
  tom: TomPrevia;
}

export interface GrupoRelatorios {
  titulo: string;
  itens: ItemRelatorio[];
}

const mesCurto = (de: string) => ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(de.slice(5, 7)) - 1];

/** "+4%", "−6%", "0%"; null sem base de comparação. */
export function textoVariacao(pct: number | null | undefined): string | null {
  if (pct === null || pct === undefined) return null;
  const r = Math.round(pct);
  return r > 0 ? `+${r}%` : r < 0 ? `−${Math.abs(r)}%` : '0%';
}

export function tomVariacao(pct: number | null | undefined): 'alta' | 'queda' | 'neutro' {
  if (pct === null || pct === undefined || Math.round(pct) === 0) return 'neutro';
  return pct > 0 ? 'alta' : 'queda';
}

/**
 * Lista da tela Relatórios. Só entra o que abre: Metas só com meta no mês; Cortes e faltas só
 * quando o ERP já manda o acompanhamento (senão o "nenhum corte" seria falso). Desempenho no mês
 * continua aqui (era atalho do Início antes do botão Relatórios).
 */
export function gruposDeRelatorios(resumo: ResumoRelatorios | null | undefined, metaValor: ResultadoIndicador | null | undefined, temMeta: boolean): GrupoRelatorios[] {
  const venda = resumo?.venda;
  const pos = resumo?.positivacao;
  const vendas: ItemRelatorio[] = [
    {
      destino: 'RelatorioVendas',
      icone: 'chart-bar',
      nome: 'Venda por período',
      descricao: 'Hoje, semana ou mês × período anterior, e por cliente',
      valor: venda ? valorCurto(venda.valor) : null,
      sub: venda ? (textoVariacao(venda.variacao_pct) ? `${textoVariacao(venda.variacao_pct)} vs ${mesCurto(anteriorDe(resumo!.periodo.de))}` : 'no mês') : null,
      tom: 'normal',
    },
  ];
  // docs/194: só com VENDEDOR_RELATORIO_CURVA_ABC ligado (a prévia vem null desligado).
  if (resumo?.curva_abc) {
    vendas.push({
      destino: 'RelatorioCurvaAbc',
      icone: 'cube-outline',
      nome: 'Venda por produto',
      descricao: 'Curva ABC por produto, marca e seção',
      valor: plural(resumo.curva_abc.produtos, 'item', 'itens'),
      sub: resumo.curva_abc.produtos > 0 ? `${resumo.curva_abc.produtos_a} ${resumo.curva_abc.produtos_a === 1 ? 'faz' : 'fazem'} 80%` : 'no mês',
      tom: 'normal',
    });
  }
  if (temMeta) {
    vendas.push({
      destino: 'Metas',
      icone: 'bullseye-arrow',
      nome: 'Metas',
      descricao: 'Meta do mês × realizado, por indicador',
      valor: metaValor?.percentual !== null && metaValor?.percentual !== undefined ? `${Math.round(metaValor.percentual)}%` : null,
      sub: metaValor?.percentual !== null && metaValor?.percentual !== undefined ? 'da meta de valor' : null,
      tom: 'normal',
    });
  }
  vendas.push({
    destino: 'Desempenho',
    icone: 'chart-box-outline',
    nome: 'Desempenho no mês',
    descricao: 'Vendido, não vendas por motivo e quem não comprou',
    valor: null,
    sub: null,
    tom: 'normal',
  });

  const grupos: GrupoRelatorios[] = [
    { titulo: 'VENDAS', itens: vendas },
    {
      titulo: 'CLIENTES',
      itens: [
        {
          destino: 'RelatorioPositivacao',
          icone: 'account-check-outline',
          nome: 'Positivação',
          descricao: 'Quem da carteira comprou e quem ainda não comprou',
          valor: pos ? `${pos.positivados} de ${pos.carteira}` : null,
          sub: pos ? `${pos.carteira - pos.positivados} sem pedido` : null,
          tom: 'normal',
        },
        // docs/197: só com VENDEDOR_RELATORIO_NAO_VENDA ligado.
        ...(resumo?.nao_venda
          ? [
              {
                destino: 'RelatorioNaoVendas' as const,
                icone: 'cancel' as const,
                nome: 'Não vendas por motivo',
                descricao: resumo.nao_venda.principal ? `Mais comum: ${resumo.nao_venda.principal}` : 'Por que o cliente não comprou, e quem',
                valor: String(resumo.nao_venda.nao_vendas),
                sub: 'no mês',
                tom: 'normal' as const,
              },
            ]
          : []),
        // docs/194: só com VENDEDOR_RELATORIO_CONVERSAO ligado.
        ...(resumo?.conversao
          ? [
              {
                destino: 'RelatorioVisitas' as const,
                icone: 'map-marker-check-outline' as const,
                nome: 'Visitas × pedidos',
                descricao: 'Visitas, pedidos, não vendas e coletas por dia',
                valor: `${resumo.conversao.visitas} / ${resumo.conversao.com_pedido}`,
                sub: 'visitas / com pedido',
                tom: 'normal' as const,
              },
            ]
          : []),
      ],
    },
  ];
  if (resumo?.cortes.disponivel) {
    grupos.push({
      titulo: 'PEDIDOS',
      itens: [
        {
          destino: 'RelatorioCortes',
          icone: 'content-cut',
          nome: 'Cortes e faltas',
          descricao: 'O que o ERP tirou dos pedidos, e por quê',
          valor: valorCurto(resumo.cortes.valor ?? 0),
          sub: 'fora dos pedidos no mês',
          tom: (resumo.cortes.valor ?? 0) > 0 ? 'erro' : 'normal',
        },
      ],
    });
  }
  return grupos;
}

/** Primeiro dia do mês anterior a `de` (AAAA-MM-DD). */
function anteriorDe(de: string): string {
  const ano = Number(de.slice(0, 4));
  const mes = Number(de.slice(5, 7));
  return mes === 1 ? `${ano - 1}-12-01` : `${ano}-${String(mes - 1).padStart(2, '0')}-01`;
}

/** Alturas das barras (px) na mesma escala para atual e anterior; barra com valor tem ao menos 3 px. */
export function alturasDasBarras(serie: { valor: number; valor_anterior: number | null }[], alturaMax: number) {
  const maior = Math.max(1, ...serie.map((s) => Math.max(s.valor, s.valor_anterior ?? 0)));
  const h = (v: number) => (v > 0 ? Math.max(3, Math.round((v / maior) * alturaMax)) : 0);
  return serie.map((s) => ({ atual: h(s.valor), anterior: s.valor_anterior === null ? 0 : h(s.valor_anterior) }));
}

/** Máscara DD/MM/AAAA enquanto digita. */
export function mascararData(texto: string): string {
  const d = texto.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter(Boolean).join('/');
}

/** "07/12/2026" → "2026-12-07"; null se não for uma data válida. */
export function dataDoTexto(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!m) return null;
  const [, dd, mm, aaaa] = m;
  const d = new Date(Number(aaaa), Number(mm) - 1, Number(dd));
  if (d.getFullYear() !== Number(aaaa) || d.getMonth() !== Number(mm) - 1 || d.getDate() !== Number(dd)) return null;
  return `${aaaa}-${mm}-${dd}`;
}

/** Confere as datas escolhidas antes de ir à API; devolve o filtro ou a mensagem do problema. */
export function filtroDasDatas(deTexto: string, ateTexto: string): { filtro: FiltroPeriodo } | { erro: string } {
  const de = dataDoTexto(deTexto);
  const ate = dataDoTexto(ateTexto);
  if (!de || !ate) return { erro: 'Digite as duas datas no formato DD/MM/AAAA.' };
  if (ate < de) return { erro: 'A data final é antes da inicial.' };
  const dias = (new Date(`${ate}T12:00:00`).getTime() - new Date(`${de}T12:00:00`).getTime()) / 86_400_000 + 1;
  if (dias > 366) return { erro: 'Escolha no máximo um ano.' };
  return { filtro: { periodo: 'datas', de, ate } };
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Selo de cada classe da curva ABC: A forte, B média, C fraca (só tons do tema na tela). */
export const NOME_CLASSE: Record<ClasseAbc, string> = { A: 'Classe A', B: 'Classe B', C: 'Classe C' };
export const FAIXA_CLASSE: Record<ClasseAbc, string> = { A: 'até 80% da venda', B: 'os 15% seguintes', C: 'os 5% finais' };

/** Seletor da curva ABC (docs/197 §1): a mesma curva por produto, marca ou seção. */
export const AGRUPAMENTOS_CURVA: { id: AgrupamentoCurva; nome: string; titulo: string; um: string; varios: string; vazio: string }[] = [
  { id: 'produto', nome: 'Produto', titulo: 'Produtos, do maior para o menor', um: 'produto', varios: 'produtos', vazio: 'Nenhum produto nesta classe.' },
  { id: 'marca', nome: 'Marca', titulo: 'Marcas, da maior para a menor', um: 'marca', varios: 'marcas', vazio: 'Nenhuma marca nesta classe.' },
  { id: 'secao', nome: 'Seção', titulo: 'Seções, da maior para a menor', um: 'seção', varios: 'seções', vazio: 'Nenhuma seção nesta classe.' },
];

/** Linhas de uma classe da curva (marcas/seções em `itens`; API antiga só manda `produtos`). */
export const linhasDaClasse = (c: { itens?: number; produtos: number }) => c.itens ?? c.produtos;

/** Quantidade sem casas quando é inteira: "12", "2,5". */
export function textoQuantidade(q: number): string {
  return Number.isInteger(q) ? String(q) : q.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
}

/** "%" com uma casa: "42,9%"; "—" sem número. */
export function textoPct(pct: number | null | undefined): string {
  if (pct === null || pct === undefined) return '—';
  return `${pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
}

/** Partes da barra empilhada de um dia de visitas, em % das visitas (somam 100; vazia sem visitas). */
export function partesDoDia(n: Pick<NumerosVisitas, 'visitas' | 'com_pedido' | 'nao_venda' | 'coleta' | 'sem_desfecho'>) {
  if (n.visitas <= 0) return [];
  return (
    [
      ['com_pedido', n.com_pedido],
      ['nao_venda', n.nao_venda],
      ['coleta', n.coleta],
      ['sem_desfecho', n.sem_desfecho],
    ] as const
  )
    .filter(([, v]) => v > 0)
    .map(([chave, v]) => ({ chave, pct: (v * 100) / n.visitas }));
}

/** "Seg, 07/12" de "2026-12-07". */
export function diaDaSemana(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number);
  const dia = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][new Date(a, m - 1, d).getDay()];
  return `${dia}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** "07/12" de "2026-12-07". */
export const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
