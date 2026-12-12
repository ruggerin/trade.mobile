// Rupturas do trade no pedido do vendedor (docs/168, Praxis #462). Só regras puras aqui (testadas em
// rupturasPedido.test.ts); o bloco da aba Fechar fica em screens/pedidoVenda/vendedor/RupturasDoTrade.tsx.
//
// - As rupturas são as da aba Trade (GET /pontos-venda/{uuid}/alertas-abertos, docs/154), só as
//   vendáveis: ruptura de seção, marca ou concorrente não entra no pedido.
// - Produto no pedido = INCLUIDO, automático. Fora do pedido = o vendedor diz por quê (catálogo da
//   empresa ou, sem catálogo, a lista padrão).
// - Vão no corpo do pedido (`rupturas[]`, online e pela fila do aparelho). O servidor decide a
//   situação de novo pelo produto; o motivo de uma incluída é ignorado.
// - Conferência: com PEDIDO_RUPTURA_NAO_INCLUIDA ≠ NADA, ruptura fora sem motivo vira um ponto
//   (INFO, AVISA ou IMPEDE).

import type { PontoConferencia } from './conferenciaPedido';
import { MOTIVOS_RUPTURA, nomeAlerta, rupturaVendavel, type AlertaAberto } from './encerramentoVisita';

export type ModoRupturaNaoIncluida = 'NADA' | 'INFO' | 'AVISA' | 'IMPEDE';

const MODOS: ModoRupturaNaoIncluida[] = ['NADA', 'INFO', 'AVISA', 'IMPEDE'];

/** Motivo que o vendedor escolhe. `id` null = da lista padrão (vai só o texto). */
export interface MotivoRuptura {
  id: string | null;
  descricao: string;
}

/** Escolha do vendedor para uma ruptura fora do pedido, guardada até salvar ou enfileirar. */
export interface EscolhaRuptura {
  uuid: string;
  motivoId: string | null;
  motivo: string;
}

/**
 * Por produto: o `id` do alerta é o uuid do registro mais novo e muda quando o promotor registra a
 * mesma ruptura de novo (docs/154 §3); o produto não muda.
 */
export type EscolhasRuptura = Record<string, EscolhaRuptura>;

export type SituacaoRuptura = 'INCLUIDO' | 'NAO_INCLUIDO';

export interface RupturaNoPedido {
  registroId: string;
  produtoId: string;
  descricao: string;
  situacao: SituacaoRuptura;
  escolha: EscolhaRuptura | null;
  alerta: AlertaAberto;
}

/** Corpo de `rupturas[]` no POST/PUT /pedidos-venda (SalvarPedidoVendaRequest). */
export interface RupturaPedidoPayload {
  uuid: string;
  registro_id: string;
  motivo_id?: string;
  motivo?: string;
}

/** O que o servidor devolve no detalhe do pedido (RupturasDoPedido::paraResposta). */
export interface RupturaDoServidor {
  id: string;
  registro_id: string | null;
  produto: { id: string; descricao: string } | null;
  situacao: SituacaoRuptura;
  motivo_id: string | null;
  motivo: string | null;
  atendimento: 'ATENDIDA' | 'CORTADA' | null;
  resolveu_alerta?: boolean;
}

export function modoRupturaNaoIncluida(parametros: { chave: string; valor: string; ativo: boolean }[]): ModoRupturaNaoIncluida {
  const p = parametros.find((x) => x.chave === 'PEDIDO_RUPTURA_NAO_INCLUIDA' && x.ativo);
  const valor = (p?.valor ?? '').trim().toUpperCase() as ModoRupturaNaoIncluida;
  return MODOS.includes(valor) ? valor : 'NADA';
}

/** Motivos ativos do catálogo da empresa; sem nenhum, a lista padrão (a mesma do ciente, docs/161). */
export function motivosDisponiveis(catalogo: { id: string; descricao: string; ativo?: boolean }[] | null | undefined): MotivoRuptura[] {
  const ativos = (catalogo ?? []).filter((m) => m.ativo !== false).map((m) => ({ id: m.id, descricao: m.descricao }));
  return ativos.length ? ativos : MOTIVOS_RUPTURA.map((d) => ({ id: null, descricao: d }));
}

/** As rupturas vendáveis da loja, cada uma com a situação no pedido e o motivo escolhido. */
export function rupturasDoPedido(alertas: AlertaAberto[], noPedido: ReadonlySet<string>, escolhas: EscolhasRuptura): RupturaNoPedido[] {
  const vistos = new Set<string>();
  const out: RupturaNoPedido[] = [];
  for (const a of alertas) {
    if (!rupturaVendavel(a) || !a.produto || vistos.has(a.produto.id)) continue;
    vistos.add(a.produto.id);
    const incluido = noPedido.has(a.produto.id);
    out.push({
      registroId: a.id,
      produtoId: a.produto.id,
      descricao: nomeAlerta(a),
      situacao: incluido ? 'INCLUIDO' : 'NAO_INCLUIDO',
      escolha: incluido ? null : (escolhas[a.produto.id] ?? null),
      alerta: a,
    });
  }
  return out;
}

export interface ResumoRupturas {
  total: number;
  noPedido: number;
  fora: number;
  semMotivo: number;
}

export function resumoRupturas(lista: RupturaNoPedido[]): ResumoRupturas {
  const noPedido = lista.filter((r) => r.situacao === 'INCLUIDO').length;
  const semMotivo = lista.filter((r) => r.situacao === 'NAO_INCLUIDO' && !r.escolha).length;
  return { total: lista.length, noPedido, fora: lista.length - noPedido, semMotivo };
}

/** "Rupturas do trade · 2 de 3 no pedido" */
export function tituloRupturas(r: ResumoRupturas): string {
  return `Rupturas do trade · ${r.noPedido} de ${r.total} no pedido`;
}

/** Ruptura fora do pedido e sem motivo vira um ponto da conferência, conforme o parâmetro. */
export function pontoRupturas(modo: ModoRupturaNaoIncluida, r: ResumoRupturas): PontoConferencia | null {
  if (modo === 'NADA' || r.semMotivo === 0) return null;
  const n = r.semMotivo;
  const texto =
    n === 1
      ? '1 ruptura do trade ficou fora do pedido sem motivo: inclua o produto ou diga por quê.'
      : `${n} rupturas do trade ficaram fora do pedido sem motivo: inclua os produtos ou diga por quê.`;
  return { nivel: modo === 'IMPEDE' ? 'impede' : modo === 'AVISA' ? 'avisa' : 'info', texto, alvo: 'fechar', tipo: 'ruptura_nao_incluida' };
}

/** Escolhe (ou troca) o motivo; tocar no mesmo motivo de novo desmarca. */
export function comMotivo(escolhas: EscolhasRuptura, produtoId: string, motivo: MotivoRuptura, gerarUuid: () => string): EscolhasRuptura {
  const atual = escolhas[produtoId];
  if (atual && atual.motivo === motivo.descricao && atual.motivoId === motivo.id) {
    const resto = { ...escolhas };
    delete resto[produtoId];
    return resto;
  }
  return { ...escolhas, [produtoId]: { uuid: atual?.uuid ?? gerarUuid(), motivoId: motivo.id, motivo: motivo.descricao } };
}

/**
 * O que vai no corpo do pedido: a lista inteira das rupturas que o vendedor viu. A incluída vai sem
 * motivo (o servidor decide pelo produto). Sem nenhuma ruptura na tela, `undefined`: o campo não vai
 * e o servidor não mexe no que já tinha.
 */
export function rupturasParaEnvio(lista: RupturaNoPedido[], gerarUuid: () => string): RupturaPedidoPayload[] | undefined {
  if (lista.length === 0) return undefined;
  return lista.map((r) => {
    const e = r.situacao === 'NAO_INCLUIDO' ? r.escolha : null;
    return {
      uuid: e?.uuid ?? gerarUuid(),
      registro_id: r.registroId,
      ...(e?.motivoId ? { motivo_id: e.motivoId } : {}),
      ...(e ? { motivo: e.motivo } : {}),
    };
  });
}

/** Pedido já salvo: os motivos que o servidor guardou voltam para a tela. */
export function escolhasDoServidor(rupturas: RupturaDoServidor[] | null | undefined): EscolhasRuptura {
  const out: EscolhasRuptura = {};
  for (const r of rupturas ?? []) {
    if (r.produto && r.situacao === 'NAO_INCLUIDO' && r.motivo) {
      out[r.produto.id] = { uuid: r.id, motivoId: r.motivo_id, motivo: r.motivo };
    }
  }
  return out;
}

/**
 * Para onde vai o toque no aviso de ruptura (docs/168 §5): dentro da validade, o cliente na aba Trade
 * com o produto em destaque; depois dela, só o cliente.
 */
export function destinoRuptura(dados: { produto_id?: string; expira_em?: string }, agora = new Date()): { abrirAba?: 'trade'; produtoSugeridoId: string | null } {
  const valido = !dados.expira_em || Number.isNaN(Date.parse(dados.expira_em)) || Date.parse(dados.expira_em) > agora.getTime();
  return valido ? { abrirAba: 'trade', produtoSugeridoId: dados.produto_id ?? null } : { produtoSugeridoId: null };
}
