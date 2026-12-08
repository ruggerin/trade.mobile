// Campanhas de venda no aparelho (docs/153 §3, docs/160; Praxis #445). Espelho de
// App\Support\CampanhasVenda::aplicar no servidor: o app calcula sem internet o preço da faixa e o
// brinde, e o servidor confere de novo ao receber o pedido. As duas pontas são testadas com os
// MESMOS casos (campanhasVenda.paridade.json aqui e tests/Fixtures/campanhas-venda-paridade.json na
// API): mudou a regra de um lado, muda do outro e no arquivo de casos.
//
// Regras (iguais às do servidor):
// - vale a campanha ativa com hoje entre início e fim e, com clientes, só para eles;
// - a quantidade que conta é a soma, em unidade, das linhas do pedido que a campanha cobre;
// - PROGRESSIVO: a maior faixa alcançada dá o %; o preço da campanha é tabela × (1 − %), com 6
//   casas, e o item fica com o menor entre o preço informado e o da campanha;
// - BRINDE: a cada X comprados ganha Y do produto brinde, até o teto por pedido;
// - uma campanha por item, a de maior benefício em reais (empate: a mais antiga); a campanha que não
//   fecha só com os itens que ficaram com ela solta esses itens, que escolhem de novo (gulosa).
//
// Desconto de campanha NÃO sai do saldo flex: o flex mede o preço contra o preço da campanha.

export type TipoCampanhaVenda = 'PROGRESSIVO' | 'BRINDE';

export interface FaixaCampanhaVenda {
  quantidade_minima: number;
  desconto_pct: number;
}

/** Campanha como vem de GET /campanhas-venda/sincronizar (cache do aparelho). */
export interface CampanhaVendaApp {
  id: string;
  nome: string;
  tipo: TipoCampanhaVenda;
  // Ordem de cadastro (a mais antiga ganha o empate, como no servidor).
  ordem: number;
  inicio: string;
  fim: string;
  faixas: FaixaCampanhaVenda[] | null;
  compra_quantidade: number | null;
  brinde_quantidade: number | null;
  brinde_maximo: number | null;
  brinde_produto: { id: string; descricao: string; codigo_externo: string | null; ativo: boolean } | null;
  // Produtos que contam na compra (o servidor já resolveu departamento, seção e marca).
  produtos: string[];
  // Clientes onde vale; null = todos.
  clientes: string[] | null;
}

/** Linha do pedido para a campanha: quantidade em unidade, preços por unidade. */
export interface LinhaParaCampanha {
  produtoId: string;
  quantidade: number;
  precoInformado: number;
  precoTabela: number;
}

export interface CampanhaDaLinha {
  produtoId: string;
  campanhaId: string | null;
  nome: string | null;
  tipo: TipoCampanhaVenda | null;
  descontoPct: number | null;
  // Preço da faixa (só PROGRESSIVO); null sem campanha ou com brinde.
  precoCampanha: number | null;
  // O que o item cobra: min(informado, campanha).
  precoAplicado: number;
  motivo: string | null;
}

export interface BrindeDaCampanha {
  campanhaId: string;
  nome: string;
  produtoId: string;
  descricao: string;
  quantidade: number;
  precoTabela: number;
  motivo: string;
}

export interface ResultadoCampanhas {
  linhas: CampanhaDaLinha[];
  brindes: BrindeDaCampanha[];
}

/** Arredonda como o round() do PHP para valores positivos (meio para cima, na casa decimal). */
export function arredondar(v: number, casas: number): number {
  if (!Number.isFinite(v)) return v;
  const sinal = v < 0 ? -1 : 1;
  const r = Number(`${Math.round(Number(`${Math.abs(v)}e${casas}`))}e-${casas}`);
  return sinal * r;
}

/** "12" / "1,5" — o número do motivo, como CampanhasVenda::numero. */
export function numeroCampanha(v: number): string {
  const s = arredondar(v, 3).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  const [int, dec] = s.split('.');
  const milhar = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return dec ? `${milhar},${dec}` : milhar;
}

/** Hoje no aparelho, AAAA-MM-DD (o servidor usa o fuso da empresa; a diferença só pesa na virada). */
export function hojeLocal(agora = new Date()): string {
  const m = `${agora.getMonth() + 1}`.padStart(2, '0');
  const d = `${agora.getDate()}`.padStart(2, '0');
  return `${agora.getFullYear()}-${m}-${d}`;
}

/** Campanhas que valem hoje para o cliente, na ordem de cadastro. */
export function campanhasVigentes(campanhas: CampanhaVendaApp[], clienteId: string | null, hoje: string): CampanhaVendaApp[] {
  return campanhas
    .filter((c) => c.inicio <= hoje && c.fim >= hoje)
    .filter((c) => c.clientes === null || (clienteId !== null && c.clientes.includes(clienteId)))
    .sort((a, b) => a.ordem - b.ordem);
}

/** A maior faixa alcançada pela quantidade; null se não chegou na primeira. */
export function faixaDaCampanha(c: Pick<CampanhaVendaApp, 'faixas'>, quantidade: number): FaixaCampanhaVenda | null {
  let escolhida: FaixaCampanhaVenda | null = null;
  for (const f of c.faixas ?? []) {
    if (quantidade + 1e-9 >= f.quantidade_minima && (escolhida === null || f.quantidade_minima > escolhida.quantidade_minima)) escolhida = f;
  }
  return escolhida;
}

/** Unidades de brinde para a quantidade comprada, com o teto. */
export function unidadesBrinde(c: Pick<CampanhaVendaApp, 'compra_quantidade' | 'brinde_quantidade' | 'brinde_maximo'>, quantidade: number): number {
  const x = c.compra_quantidade ?? 0;
  if (x <= 0) return 0;
  let unidades = Math.floor(arredondar(quantidade / x, 6)) * (c.brinde_quantidade ?? 0);
  if (c.brinde_maximo !== null && c.brinde_maximo !== undefined) unidades = Math.min(unidades, c.brinde_maximo);
  return Math.max(0, arredondar(unidades, 3));
}

const cobre = (c: CampanhaVendaApp, produtoId: string) => c.produtos.includes(produtoId);

function beneficio(
  c: CampanhaVendaApp,
  linhas: LinhaParaCampanha[],
  cobertas: number[],
  i: number,
  precoBrinde: (produtoId: string) => number | null,
): number | null {
  const quantidade = cobertas.reduce((s, j) => s + linhas[j].quantidade, 0);
  const qItem = linhas[i].quantidade;
  if (c.tipo === 'PROGRESSIVO') {
    const f = faixaDaCampanha(c, quantidade);
    return f ? (linhas[i].precoTabela * f.desconto_pct) / 100 * qItem : null;
  }
  const unidades = unidadesBrinde(c, quantidade);
  if (unidades <= 0 || !c.brinde_produto || !c.brinde_produto.ativo) return null;
  const preco = precoBrinde(c.brinde_produto.id) ?? 0;
  return quantidade > 0 ? (unidades * preco * qItem) / quantidade : 0;
}

function semCampanha(l: LinhaParaCampanha): CampanhaDaLinha {
  return { produtoId: l.produtoId, campanhaId: null, nome: null, tipo: null, descontoPct: null, precoCampanha: null, precoAplicado: l.precoInformado, motivo: null };
}

/**
 * Aplica as campanhas (já filtradas por vigência e cliente) às linhas do pedido. `precoBrinde` é o
 * preço de tabela do produto brinde para o cliente (null = sem preço, conta 0, como no servidor).
 */
export function aplicarCampanhas(
  linhas: LinhaParaCampanha[],
  campanhas: CampanhaVendaApp[],
  precoBrinde: (produtoId: string) => number | null = () => null,
): ResultadoCampanhas {
  const resultado = linhas.map(semCampanha);
  const lista = [...campanhas].sort((a, b) => a.ordem - b.ordem);
  if (!lista.length || !linhas.length) return { linhas: resultado, brindes: [] };

  const cobertas = new Map<string, number[]>();
  for (const c of lista) cobertas.set(c.id, linhas.map((l, i) => (cobre(c, l.produtoId) ? i : -1)).filter((i) => i >= 0));

  const excluidas = new Map<number, Set<string>>();
  const excluida = (i: number, id: string) => excluidas.get(i)?.has(id) ?? false;
  let escolha = new Map<number, CampanhaVendaApp>();
  let mudou: boolean;
  do {
    escolha = new Map();
    linhas.forEach((_, i) => {
      let melhor: [CampanhaVendaApp, number] | null = null;
      for (const c of lista) {
        const possiveis = (cobertas.get(c.id) ?? []).filter((j) => !excluida(j, c.id));
        if (!possiveis.includes(i)) continue;
        const b = beneficio(c, linhas, possiveis, i, precoBrinde);
        if (b === null) continue;
        if (melhor === null || b > melhor[1] + 1e-9) melhor = [c, b];
      }
      if (melhor) escolha.set(i, melhor[0]);
    });
    mudou = false;
    for (const c of lista) {
      const minhas = [...escolha.entries()].filter(([, e]) => e.id === c.id).map(([i]) => i);
      if (!minhas.length) continue;
      const quantidade = minhas.reduce((s, i) => s + linhas[i].quantidade, 0);
      const fecha = c.tipo === 'PROGRESSIVO' ? faixaDaCampanha(c, quantidade) !== null : unidadesBrinde(c, quantidade) > 0;
      if (!fecha) {
        for (const i of minhas) {
          if (!excluidas.has(i)) excluidas.set(i, new Set());
          excluidas.get(i)!.add(c.id);
        }
        mudou = true;
      }
    }
  } while (mudou);

  const brindes: BrindeDaCampanha[] = [];
  for (const c of lista) {
    const minhas = [...escolha.entries()].filter(([, e]) => e.id === c.id).map(([i]) => i);
    if (!minhas.length) continue;
    const quantidade = minhas.reduce((s, i) => s + linhas[i].quantidade, 0);
    if (c.tipo === 'PROGRESSIVO') {
      const f = faixaDaCampanha(c, quantidade);
      if (!f) continue;
      const pct = f.desconto_pct;
      for (const i of minhas) {
        const l = linhas[i];
        const precoCampanha = arredondar(l.precoTabela * (1 - pct / 100), 6);
        resultado[i] = {
          produtoId: l.produtoId,
          campanhaId: c.id,
          nome: c.nome,
          tipo: c.tipo,
          descontoPct: pct,
          precoCampanha,
          precoAplicado: Math.min(l.precoInformado, precoCampanha),
          motivo: `${c.nome}: ${numeroCampanha(quantidade)} un. na faixa a partir de ${numeroCampanha(f.quantidade_minima)} → ${numeroCampanha(pct)}% de desconto.`.slice(0, 255),
        };
      }
      continue;
    }
    const unidades = unidadesBrinde(c, quantidade);
    const b = c.brinde_produto;
    if (unidades <= 0 || !b || !b.ativo) continue;
    const motivo = `${c.nome}: a cada ${numeroCampanha(c.compra_quantidade ?? 0)} comprados ganha ${numeroCampanha(c.brinde_quantidade ?? 0)} de "${b.descricao}"${
      c.brinde_maximo !== null ? ` (até ${numeroCampanha(c.brinde_maximo)})` : ''
    } — ${numeroCampanha(unidades)} un. no pedido.`.slice(0, 255);
    for (const i of minhas) resultado[i] = { ...resultado[i], campanhaId: c.id, nome: c.nome, tipo: c.tipo, motivo };
    brindes.push({ campanhaId: c.id, nome: c.nome, produtoId: b.id, descricao: b.descricao, quantidade: unidades, precoTabela: precoBrinde(b.id) ?? 0, motivo });
  }
  return { linhas: resultado, brindes };
}

// ——— Para a tela: faixas, próxima faixa e selos ———

export interface ProximaFaixa {
  // Unidades que faltam.
  falta: number;
  // "−5%" / "1 fardo de Feijão de brinde".
  ganho: string;
}

/** Quantidade (em unidade) que a campanha soma no pedido: as linhas que ela cobre. */
export function quantidadeNaCampanha(c: CampanhaVendaApp, linhas: Pick<LinhaParaCampanha, 'produtoId' | 'quantidade'>[]): number {
  return linhas.filter((l) => cobre(c, l.produtoId)).reduce((s, l) => s + (l.quantidade > 0 ? l.quantidade : 0), 0);
}

/** O que falta para a próxima faixa (ou o próximo brinde); null quando já está no máximo. */
export function proximaFaixa(c: CampanhaVendaApp, quantidade: number): ProximaFaixa | null {
  if (c.tipo === 'PROGRESSIVO') {
    const proxima = [...(c.faixas ?? [])].sort((a, b) => a.quantidade_minima - b.quantidade_minima).find((f) => f.quantidade_minima > quantidade + 1e-9);
    return proxima ? { falta: arredondar(proxima.quantidade_minima - quantidade, 3), ganho: `−${numeroCampanha(proxima.desconto_pct)}%` } : null;
  }
  const x = c.compra_quantidade ?? 0;
  if (x <= 0 || !c.brinde_produto?.ativo) return null;
  const atual = unidadesBrinde(c, quantidade);
  if (c.brinde_maximo !== null && atual >= c.brinde_maximo - 1e-9) return null;
  const alvo = (Math.floor(arredondar(quantidade / x, 6)) + 1) * x;
  return { falta: arredondar(alvo - quantidade, 3), ganho: `${numeroCampanha(c.brinde_quantidade ?? 0)} un. de ${c.brinde_produto.descricao} de brinde` };
}

/** Campanhas vigentes que cobrem o produto (para o selo do card), na ordem de cadastro. */
export function campanhasDoProduto(campanhas: CampanhaVendaApp[], produtoId: string): CampanhaVendaApp[] {
  return campanhas.filter((c) => cobre(c, produtoId));
}

/** "5 a 9 un" / "10 un ou mais" — rótulo das faixas, já na embalagem quando o fator > 1. */
export function faixasParaTela(
  c: CampanhaVendaApp,
  fator: number,
  unidade: string,
): { rotulo: string; desconto: string; minimo: number }[] {
  const f = fator > 0 ? fator : 1;
  const faixas = [...(c.faixas ?? [])].sort((a, b) => a.quantidade_minima - b.quantidade_minima);
  const fmt = (v: number) => numeroCampanha(v / f);
  const out: { rotulo: string; desconto: string; minimo: number }[] = [];
  if (faixas.length && faixas[0].quantidade_minima > f + 1e-9) {
    out.push({ rotulo: `até ${numeroCampanha(Math.max(0, faixas[0].quantidade_minima - f) / f)} ${unidade}`, desconto: 'Tabela', minimo: 0 });
  }
  faixas.forEach((x, i) => {
    const prox = faixas[i + 1];
    const rotulo = prox ? `${fmt(x.quantidade_minima)} a ${numeroCampanha((prox.quantidade_minima - f) / f)} ${unidade}` : `${fmt(x.quantidade_minima)} ${unidade} ou mais`;
    out.push({ rotulo, desconto: `−${numeroCampanha(x.desconto_pct)}%`, minimo: x.quantidade_minima });
  });
  return out;
}
