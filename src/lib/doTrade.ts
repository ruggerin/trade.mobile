// "Do trade na sua carteira" no Início do vendedor (docs/159, protótipo V3 "Inicio"): as ocorrências
// abertas que os promotores registraram nas lojas da carteira (regra única do docs/154, servidor em
// GET /alertas/carteira). Aqui só o texto de cada linha, sem React Native.

export type TipoAlerta = 'RUPTURA' | 'VALIDADE' | 'ESTOQUE_GONDOLA' | 'ALERTA';

export interface AlertaDaCarteira {
  id: string;
  tipo: TipoAlerta;
  tipo_registro: { id: string; descricao: string; icone: string | null } | null;
  produto: { id: string; descricao: string } | null;
  vinculo: { tipo: string | null; secao: string | null; departamento: string | null; marca: string | null } | null;
  observacao: string | null;
  promotor: string | null;
  visita_em: string | null;
  aberto_em: string | null;
  validade: string | null;
  dias_para_vencer: number | null;
  quantidade_gondola: number | null;
  quantidade_risco: number | null;
  cliente: { id: string; fantasia: string | null; codigo_externo: string | null };
}

export interface RespostaDoTrade {
  habilitado: boolean;
  vendedor?: boolean;
  versao?: string;
  gerado_em?: string;
  janela_dias?: number;
  alterado?: boolean;
  total?: number;
  lojas_com_alerta?: number;
  por_tipo?: Partial<Record<TipoAlerta, number>>;
  alertas?: AlertaDaCarteira[];
}

/** O que o Início mostra (a última lista do servidor, guardada no aparelho). */
export interface DoTrade {
  habilitado: boolean;
  total: number;
  alertas: AlertaDaCarteira[];
  versao: string | null;
  gerado_em: string | null;
}

export const DO_TRADE_VAZIO: DoTrade = { habilitado: false, total: 0, alertas: [], versao: null, gerado_em: null };

/**
 * Junta a resposta com a lista guardada: `alterado: false` = nada mudou desde a `versao` guardada,
 * vale a guardada. Desligado = vazio (o bloco some).
 */
export function juntarDoTrade(resposta: RespostaDoTrade, guardado: DoTrade | null): DoTrade {
  if (!resposta.habilitado) return DO_TRADE_VAZIO;
  if (resposta.alterado === false && guardado && guardado.versao === resposta.versao) {
    return { ...guardado, habilitado: true, gerado_em: resposta.gerado_em ?? guardado.gerado_em };
  }
  return {
    habilitado: true,
    total: resposta.total ?? resposta.alertas?.length ?? 0,
    alertas: resposta.alertas ?? [],
    versao: resposta.versao ?? null,
    gerado_em: resposta.gerado_em ?? null,
  };
}

export const ROTULO_TIPO: Record<TipoAlerta, string> = {
  RUPTURA: 'Ruptura',
  VALIDADE: 'Validade',
  ESTOQUE_GONDOLA: 'Estoque baixo',
  ALERTA: 'Alerta',
};

/** Tom do selo: ruptura é a mais grave (erro); o resto é atenção (acento). */
export function tomDoTipo(tipo: TipoAlerta): 'erro' | 'atencao' {
  return tipo === 'RUPTURA' ? 'erro' : 'atencao';
}

function dataCurta(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function primeiroNome(nome: string | null): string | null {
  return nome ? (nome.trim().split(/\s+/)[0] ?? null) : null;
}

/** Do que é o alerta: o produto, ou o vínculo (seção, departamento, marca), ou o formulário. */
export function assuntoDoAlerta(a: AlertaDaCarteira): string {
  if (a.produto) return a.produto.descricao;
  const v = a.vinculo;
  const vinculo = v ? (v.marca ?? v.secao ?? v.departamento) : null;
  if (vinculo) return vinculo;
  return a.tipo_registro?.descricao ?? ROTULO_TIPO[a.tipo];
}

/**
 * Segunda linha do protótipo:
 * - "Óleo de Soja 900 ml · por Ana, 05/12" (o protótipo dizia "promotora Ana": o app não sabe o gênero)
 * - "Iogurte Natural 170 g vence em 4 dias · 18 un."
 * - "Feijão Carioca 1 kg · 3 na gôndola"
 */
export function textoDoAlerta(a: AlertaDaCarteira): string {
  const assunto = assuntoDoAlerta(a);
  if (a.tipo === 'VALIDADE' && a.dias_para_vencer !== null) {
    const d = a.dias_para_vencer;
    const quando = d < 0 ? `venceu há ${-d} ${-d === 1 ? 'dia' : 'dias'}` : d === 0 ? 'vence hoje' : `vence em ${d} ${d === 1 ? 'dia' : 'dias'}`;
    return [`${assunto} ${quando}`, a.quantidade_risco !== null ? `${a.quantidade_risco} un.` : null].filter(Boolean).join(' · ');
  }
  if (a.tipo === 'ESTOQUE_GONDOLA' && a.quantidade_gondola !== null) {
    return `${assunto} · ${a.quantidade_gondola} na gôndola`;
  }
  const quem = primeiroNome(a.promotor);
  const quando = dataCurta(a.visita_em ?? a.aberto_em);
  const origem = quem ? `por ${quem}${quando ? `, ${quando}` : ''}` : quando;
  return origem ? `${assunto} · ${origem}` : assunto;
}

/** "7 abertas" (ou "1 aberta"). */
export function rotuloAbertas(total: number): string {
  return `${total} ${total === 1 ? 'aberta' : 'abertas'}`;
}
