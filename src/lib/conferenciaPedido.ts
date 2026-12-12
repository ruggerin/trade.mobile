import type { ModoRegra, RegrasComerciais } from '../types/api';

// Conferência do pedido de venda no app (docs/120 §6, docs/121). Espelha
// App\Support\RegrasComerciaisPedido para o vendedor ver antes de enviar o que vai travar e o que
// só fica anotado. Quem decide de verdade é o servidor, no envio.
//
// Sem `regras` (API anterior) tudo vira aviso, como era antes.

export type NivelConferencia = 'impede' | 'avisa' | 'info';

// 'fechar': o bloco "Rupturas do trade" da aba Fechar (docs/168).
export type AlvoConferencia = 'cabecalho' | 'produtos' | 'fechar' | { produtoId: string };

export interface PontoConferencia {
  nivel: NivelConferencia;
  texto: string;
  alvo: AlvoConferencia;
  // Mesmas chaves do `tipo` de GET /pedidos-venda/{uuid}/alertas (docs/136 §2.4): o painel de alertas
  // do vendedor (lib/alertasPedido.ts) junta as duas fontes por elas. Só rótulo; não muda a regra.
  tipo?: TipoConferencia;
}

export type TipoConferencia =
  | 'cliente_bloqueado'
  | 'plano_obrigatorio'
  | 'limite_credito'
  | 'valor_minimo'
  | 'venda_bloqueada_filial'
  | 'multiplo'
  | 'estoque'
  | 'preco_abaixo_minimo'
  | 'tipo_venda_autorizacao'
  // Saldo flex (docs/153 §2.6, docs/160): os mesmos tipos do GET /pedidos-venda/{uuid}/alertas.
  | 'coberto_flex'
  | 'saldo_flex_insuficiente'
  // Ruptura do trade fora do pedido e sem motivo (PEDIDO_RUPTURA_NAO_INCLUIDA, docs/168).
  | 'ruptura_nao_incluida';

export interface LinhaParaConferir {
  produtoId: string;
  descricao: string;
  // Em unidade (quantidade da embalagem × fator).
  unidades: number;
  preco: number;
  piso: number;
  fator: number;
  multiplo: number | null;
  aceitaFracao: boolean | null;
  estoque: number | null;
  estoqueEm: string | null;
  bloqueado: boolean;
}

export interface ContextoConferencia {
  regras?: RegrasComerciais;
  total: number;
  // O maior mínimo entre plano e cobrança, e de quem é ("28 dias").
  valorMinimo: number | null;
  minimoDe: string | null;
  creditoDisponivel: number | null;
  usaCredito: boolean;
  clienteBloqueado: boolean;
  motivoBloqueio: string | null;
  filialNome: string | null;
  filialVendeSemEstoque: boolean;
  faltaPlano: boolean;
  tipoVenda: { descricao: string; exige_autorizacao: boolean } | null;
  agora?: Date;
  // Saldo flex ligado e o pedido participa (docs/160): com o saldo cobrindo, item abaixo do mínimo
  // não pede autorização (espelho de SaldoFlex no envio); sem cobrir, AUTORIZA pede e IMPEDE barra.
  // Ausente = como antes.
  // `saldoConhecido: false` = o aparelho ainda não tem o saldo: nada trava pelo flex, o servidor confere.
  flex?: { coberto: boolean; semSaldo: 'AUTORIZA' | 'IMPEDE'; liquido: number; disponivel: number; saldoConhecido?: boolean } | null;
  // Rupturas do trade fora do pedido sem motivo (docs/168): o ponto já montado por
  // lib/rupturasPedido.ts (pontoRupturas). Ausente ou null = como antes.
  rupturas?: PontoConferencia | null;
}

const ESTOQUE_VELHO_MS = 24 * 60 * 60 * 1000;
const inteiro = (v: number) => Math.abs(v - Math.round(v)) < 0.0005;
const numero = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

type ChaveRegra = 'cliente_bloqueado' | 'limite_credito' | 'valor_minimo' | 'estoque' | 'multiplo';

function modo(regras: RegrasComerciais | undefined, chave: ChaveRegra): ModoRegra {
  return regras ? regras[chave] : 'AVISA';
}

function nivelDe(m: ModoRegra): NivelConferencia | null {
  return m === 'IMPEDE' ? 'impede' : m === 'AVISA' ? 'avisa' : null;
}

const mdc = (a: number, b: number): number => (b ? mdc(b, a % b) : a);

/**
 * De quanto em quanto a quantidade anda, na embalagem: com PEDIDO_VENDA_MULTIPLO em IMPEDE, o
 * menor número de embalagens que fecha no múltiplo (caixa de 12 num múltiplo de 6 = 1; fardo de
 * 4 num múltiplo de 6 = 3). Sem a regra, 1.
 */
export function passoDaEmbalagem(l: Pick<LinhaParaConferir, 'multiplo' | 'aceitaFracao' | 'fator'>, regras: RegrasComerciais | undefined): number {
  if (regras?.multiplo !== 'IMPEDE' || !l.multiplo || l.aceitaFracao) return 1;
  const m = Math.round(l.multiplo);
  const f = Math.round(l.fator) || 1;
  if (!inteiro(l.multiplo) || !inteiro(l.fator)) return 1;
  return (m * f) / mdc(m, f) / f;
}

/** Sobe para o próximo passo (nunca abaixo de um passo). Passo 1 não mexe em fração. */
export function arredondarAoPasso(quantidade: number, passo: number): number {
  if (passo <= 1) return quantidade;
  return Math.max(passo, Math.ceil(quantidade / passo - 1e-9) * passo);
}

/** O que há com um item, do mais grave para o menos. */
export function avisosDaLinha(l: LinhaParaConferir, ctx: Pick<ContextoConferencia, 'regras' | 'filialNome' | 'filialVendeSemEstoque' | 'agora' | 'flex'>): PontoConferencia[] {
  const alvo = { produtoId: l.produtoId };
  const na = ctx.filialNome ? ` na ${ctx.filialNome}` : '';
  if (l.bloqueado) return [{ nivel: 'impede', texto: `Venda bloqueada${na}. Tire do pedido ou troque a filial.`, alvo, tipo: 'venda_bloqueada_filial' }];
  const out: PontoConferencia[] = [];
  if (l.unidades > 0) {
    const m = nivelDe(modo(ctx.regras, 'multiplo'));
    if (m) {
      if (l.aceitaFracao === false && !inteiro(l.unidades)) out.push({ nivel: m, texto: 'Vendido só em quantidade inteira.', alvo, tipo: 'multiplo' });
      else if (l.multiplo && !inteiro(l.unidades / l.multiplo)) out.push({ nivel: m, texto: `Vende de ${numero(l.multiplo)} em ${numero(l.multiplo)} unidades${na}.`, alvo, tipo: 'multiplo' });
    }
    const e = nivelDe(modo(ctx.regras, 'estoque'));
    if (e && l.estoque !== null && l.unidades > l.estoque) {
      const velho = l.estoqueEm ? (ctx.agora ?? new Date()).getTime() - new Date(l.estoqueEm).getTime() > ESTOQUE_VELHO_MS : false;
      // Impede só em filial que não vende sem estoque e com estoque de menos de 24 h (igual ao servidor).
      const nivel: NivelConferencia = e === 'impede' && !ctx.filialVendeSemEstoque && !velho ? 'impede' : 'avisa';
      const mostra = ctx.regras?.mostrar_estoque ?? true;
      out.push({
        nivel,
        texto: l.estoque <= 0 ? `Sem estoque${na}.` : mostra ? `Acima do estoque: ${numero(l.estoque)} un disponíveis.` : `Acima do estoque${na}.`,
        alvo,
        tipo: 'estoque',
      });
    }
  }
  if (l.preco > 0 && l.preco < l.piso - 1e-9) {
    if (ctx.flex && ctx.flex.saldoConhecido === false) {
      out.push({ nivel: 'info', texto: 'Abaixo do preço mínimo: o servidor confere com o saldo flex no envio; se não cobrir, vai para autorização.', alvo, tipo: 'preco_abaixo_minimo' });
    } else if (ctx.flex?.coberto) out.push({ nivel: 'avisa', texto: 'Abaixo do preço mínimo, coberto pelo saldo flex: não precisa de autorização.', alvo, tipo: 'coberto_flex' });
    else out.push({ nivel: 'info', texto: 'Abaixo do preço mínimo: vai para autorização.', alvo, tipo: 'preco_abaixo_minimo' });
  }
  return out;
}

const ORDEM: Record<NivelConferencia, number> = { impede: 0, avisa: 1, info: 2 };

/** O pedido inteiro: cliente, crédito, mínimo, plano, itens e tipo de venda. */
export function conferirPedido(linhas: LinhaParaConferir[], ctx: ContextoConferencia): PontoConferencia[] {
  const out: PontoConferencia[] = [];
  const bloq = nivelDe(modo(ctx.regras, 'cliente_bloqueado'));
  if (ctx.clienteBloqueado && bloq) {
    out.push({ nivel: bloq, texto: `Cliente bloqueado no ERP${ctx.motivoBloqueio ? `: ${ctx.motivoBloqueio}` : '.'}`, alvo: 'cabecalho', tipo: 'cliente_bloqueado' });
  }
  if (ctx.faltaPlano) out.push({ nivel: 'impede', texto: 'Escolha o plano de pagamento.', alvo: 'cabecalho', tipo: 'plano_obrigatorio' });
  const cred = nivelDe(modo(ctx.regras, 'limite_credito'));
  if (cred && ctx.usaCredito && ctx.creditoDisponivel !== null && ctx.total > ctx.creditoDisponivel) {
    out.push({ nivel: cred, texto: `Passa do crédito disponível do cliente (${moeda(ctx.creditoDisponivel)}).`, alvo: 'cabecalho', tipo: 'limite_credito' });
  }
  const min = nivelDe(modo(ctx.regras, 'valor_minimo'));
  if (min && ctx.valorMinimo && ctx.total > 0 && ctx.total < ctx.valorMinimo) {
    out.push({
      nivel: min,
      texto: `Faltam ${moeda(ctx.valorMinimo - ctx.total)} para o mínimo${ctx.minimoDe ? ` de ${ctx.minimoDe}` : ''} (${moeda(ctx.valorMinimo)}).`,
      alvo: 'produtos',
      tipo: 'valor_minimo',
    });
  }
  for (const l of linhas) {
    for (const a of avisosDaLinha(l, ctx)) out.push({ ...a, texto: `${l.descricao}: ${a.texto}` });
  }
  if (ctx.flex && ctx.flex.saldoConhecido === false) {
    // Saldo não carregado (sem internet e sem cache, ou ainda carregando): não barra nem manda para
    // autorização por conta de um saldo que o aparelho não sabe; o servidor confere ao receber.
    if (ctx.flex.liquido < 0) {
      out.push({ nivel: 'info', texto: `Saldo flex não carregado no aparelho: o pedido usa ${moeda(-ctx.flex.liquido)} e o servidor confere no envio.`, alvo: 'produtos' });
    }
  } else if (ctx.flex && !ctx.flex.coberto) {
    const texto = `Saldo flex insuficiente: o pedido usa ${moeda(-ctx.flex.liquido)} e o disponível é ${moeda(ctx.flex.disponivel)}.`;
    out.push(
      ctx.flex.semSaldo === 'IMPEDE'
        ? { nivel: 'impede', texto: `${texto} Reduza o desconto.`, alvo: 'produtos', tipo: 'saldo_flex_insuficiente' }
        : { nivel: 'info', texto: `${texto} Vai para autorização do gestor.`, alvo: 'produtos', tipo: 'saldo_flex_insuficiente' },
    );
  }
  if (ctx.tipoVenda?.exige_autorizacao) out.push({ nivel: 'info', texto: `${ctx.tipoVenda.descricao} vai para autorização do gestor.`, alvo: 'cabecalho', tipo: 'tipo_venda_autorizacao' });
  if (ctx.rupturas) out.push(ctx.rupturas);
  return out.sort((a, b) => ORDEM[a.nivel] - ORDEM[b.nivel]);
}
