import type { MaterialCommunityIcons } from '@expo/vector-icons';
import { cores } from '../theme';
import type { PontoVenda } from '../types/api';
import { SITUACAO_CLIENTE, type ItemCarteira } from './carteira';

// Carteira rica do vendedor (docs/138, #435): chips de situação, filtros e o resumo comercial de
// cada cliente. Tudo sai do que a carteira já guarda no aparelho (lista de clientes com crédito,
// bloqueio e última compra do ERP, docs/120) mais a situação do dia — funciona sem internet.

export type FiltroCarteira = 'todos' | 'hoje' | 'bloqueado' | 'credito' | 'sem_compra' | 'ativo';
export type ChaveChip = 'hoje' | 'ativo' | 'bloqueado' | 'credito' | 'sem_compra' | 'vendido' | 'na_fila' | 'rascunho' | 'nao_vendeu';
type Icone = keyof typeof MaterialCommunityIcons.glyphMap;

export interface Chip {
  chave: ChaveChip;
  label: string;
  icone: Icone;
  cor: string;
  fundo: string;
}

export const DIAS_SEM_COMPRA_PADRAO = 30;

/** Dias entre duas datas puras (AAAA-MM-DD), sem fuso. */
export function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(ate.slice(0, 10)) - Date.parse(de.slice(0, 10))) / 86_400_000);
}

export interface ResumoComercial {
  bloqueado: boolean;
  motivoBloqueio: string | null;
  // null = o ERP não mandou o crédito.
  creditoDisponivel: number | null;
  limite: number | null;
  creditoEstourado: boolean;
  // null = sem data de última compra (o ERP não mandou e não há pedido hoje).
  diasSemCompra: number | null;
  semCompra: boolean;
  ativo: boolean;
}

export function resumoComercial(item: Pick<ItemCarteira, 'cliente' | 'situacao'>, hoje: string, limiteDias: number): ResumoComercial {
  const { cliente } = item;
  const bloqueado = !!cliente.comercial?.bloqueado;
  const creditoDisponivel = cliente.credito?.disponivel ?? null;
  const creditoEstourado = creditoDisponivel !== null && creditoDisponivel < 0;
  // Pedido emitido hoje conta como compra de hoje; senão vale a última compra do ERP.
  const diasErp = cliente.ultima_compra_em ? Math.max(0, diasEntre(cliente.ultima_compra_em, hoje)) : null;
  const diasSemCompra = item.situacao === 'POSITIVADO' ? 0 : diasErp;
  const semCompra = diasSemCompra !== null && diasSemCompra > limiteDias;
  return {
    bloqueado,
    motivoBloqueio: cliente.comercial?.motivo_bloqueio ?? null,
    creditoDisponivel,
    limite: cliente.credito?.limite ?? null,
    creditoEstourado,
    diasSemCompra,
    semCompra,
    // "Ativo" afirma que está liberado: só com o bloqueio e o crédito vindos do ERP. Sem crédito do
    // ERP (extrator que não manda, #437) ou sem permissão de ver crédito, o app não sabe, e não marca.
    ativo: cliente.comercial != null && !bloqueado && creditoDisponivel !== null && !creditoEstourado,
  };
}

export function chipDe(chave: ChaveChip, limiteDias = DIAS_SEM_COMPRA_PADRAO): Chip {
  switch (chave) {
    case 'hoje':
      return { chave, label: 'Visitar hoje', icone: 'map-marker-radius-outline', cor: cores.primariaTexto, fundo: cores.primariaMedia };
    case 'ativo':
      return { chave, label: 'Ativo', icone: 'check', cor: cores.textoSecundario, fundo: cores.divisor };
    case 'bloqueado':
      return { chave, label: 'Bloqueado', icone: 'cancel', cor: cores.erroTexto, fundo: cores.erroFundo };
    case 'credito':
      return { chave, label: 'Crédito estourado', icone: 'alert-circle-outline', cor: cores.erroForte, fundo: cores.erroMedio };
    case 'sem_compra':
      return { chave, label: `Sem compra +${limiteDias} dias`, icone: 'clock-outline', cor: cores.acentoTexto, fundo: cores.acentoMedio };
    case 'vendido':
      return { chave, label: SITUACAO_CLIENTE.POSITIVADO.label + ' hoje', icone: 'check-circle-outline', cor: SITUACAO_CLIENTE.POSITIVADO.cor, fundo: SITUACAO_CLIENTE.POSITIVADO.fundo };
    case 'na_fila':
      return { chave, label: SITUACAO_CLIENTE.NA_FILA.label, icone: 'cloud-upload-outline', cor: SITUACAO_CLIENTE.NA_FILA.cor, fundo: SITUACAO_CLIENTE.NA_FILA.fundo };
    case 'rascunho':
      return { chave, label: SITUACAO_CLIENTE.RASCUNHO.label, icone: 'file-document-edit-outline', cor: SITUACAO_CLIENTE.RASCUNHO.cor, fundo: SITUACAO_CLIENTE.RASCUNHO.fundo };
    case 'nao_vendeu':
      return { chave, label: SITUACAO_CLIENTE.NAO_VENDEU.label + ' hoje', icone: 'close-circle-outline', cor: SITUACAO_CLIENTE.NAO_VENDEU.cor, fundo: SITUACAO_CLIENTE.NAO_VENDEU.fundo };
  }
}

const CHIP_DA_SITUACAO: Partial<Record<ItemCarteira['situacao'], ChaveChip>> = {
  POSITIVADO: 'vendido',
  NA_FILA: 'na_fila',
  RASCUNHO: 'rascunho',
  NAO_VENDEU: 'nao_vendeu',
};

/** Chips do cliente, na ordem: rota de hoje, pendências, situação do dia, ativo. */
export function chipsDoCliente(item: Pick<ItemCarteira, 'cliente' | 'situacao' | 'naRota'>, hoje: string, limiteDias: number): Chip[] {
  const r = resumoComercial(item, hoje, limiteDias);
  const chaves: ChaveChip[] = [];
  if (item.naRota) chaves.push('hoje');
  if (r.bloqueado) chaves.push('bloqueado');
  if (r.creditoEstourado) chaves.push('credito');
  if (r.semCompra) chaves.push('sem_compra');
  const doDia = CHIP_DA_SITUACAO[item.situacao];
  if (doDia) chaves.push(doDia);
  if (r.ativo && !item.naRota && !doDia && !r.semCompra) chaves.push('ativo');
  return chaves.map((c) => chipDe(c, limiteDias));
}

export function passaNoFiltro(item: Pick<ItemCarteira, 'cliente' | 'situacao' | 'naRota'>, filtro: FiltroCarteira, hoje: string, limiteDias: number): boolean {
  if (filtro === 'todos') return true;
  if (filtro === 'hoje') return item.naRota;
  const r = resumoComercial(item, hoje, limiteDias);
  if (filtro === 'bloqueado') return r.bloqueado;
  if (filtro === 'credito') return r.creditoEstourado;
  if (filtro === 'sem_compra') return r.semCompra;
  return r.ativo;
}

export function filtrosDaCarteira(limiteDias: number): [FiltroCarteira, string][] {
  return [
    ['todos', 'Todos'],
    ['hoje', 'Visitar hoje'],
    ['bloqueado', 'Bloqueado'],
    ['credito', 'Crédito estourado'],
    ['sem_compra', `Sem compra +${limiteDias} dias`],
    ['ativo', 'Ativo'],
  ];
}

/** Busca por nome (fantasia ou razão), código do ERP, CNPJ (com ou sem pontuação) ou bairro. */
export function buscaCliente(cliente: PontoVenda, termo: string): boolean {
  const t = termo.trim().toLowerCase();
  if (!t) return true;
  const digitos = t.replace(/\D/g, '');
  return (
    cliente.fantasia.toLowerCase().includes(t) ||
    cliente.razao_social.toLowerCase().includes(t) ||
    (cliente.codigo_externo?.toLowerCase().includes(t) ?? false) ||
    (cliente.bairro?.toLowerCase().includes(t) ?? false) ||
    (cliente.cnpj?.toLowerCase().includes(t) ?? false) ||
    (digitos.length >= 3 && (cliente.cnpj?.replace(/\D/g, '').includes(digitos) ?? false))
  );
}

/** "Comprou hoje", "há 1 dia", "há 12 dias"; sem data = "sem data". */
export function textoUltimaCompra(dias: number | null): string {
  if (dias === null) return 'sem data';
  if (dias === 0) return 'Comprou hoje';
  return `há ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
}

export interface ItemLegenda {
  chip: Chip;
  texto: string;
}

export function legendaDaCarteira(limiteDias: number): ItemLegenda[] {
  return [
    { chip: chipDe('hoje'), texto: 'Está na sua rota de hoje.' },
    { chip: chipDe('ativo'), texto: 'Liberado para comprar: sem bloqueio e com o crédito do ERP não estourado. Sem crédito vindo do ERP, o chip não aparece.' },
    { chip: chipDe('vendido'), texto: 'Já tem pedido emitido hoje.' },
    { chip: chipDe('bloqueado'), texto: 'Bloqueado no ERP. A empresa decide se o pedido pode ser emitido.' },
    { chip: chipDe('credito'), texto: 'O crédito disponível que o ERP mandou está negativo.' },
    { chip: chipDe('sem_compra', limiteDias), texto: `Última compra no ERP há mais de ${limiteDias} dias (prazo definido pela empresa).` },
  ];
}

/** Aviso da folha rápida e da ficha: bloqueio primeiro, depois o crédito. null = nada a avisar. */
export function avisoDoCliente(r: ResumoComercial, formatarMoeda: (v: number) => string): string | null {
  if (r.bloqueado) return `Bloqueado no ERP${r.motivoBloqueio ? `: ${r.motivoBloqueio}` : ''}. Confira com o financeiro antes de emitir o pedido.`;
  if (r.creditoEstourado && r.creditoDisponivel !== null) {
    return `Crédito estourado em ${formatarMoeda(Math.abs(r.creditoDisponivel))}. O pedido pode cair nos alertas antes de enviar.`;
  }
  return null;
}
