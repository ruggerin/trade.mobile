import type { AlertaAberto, RupturaAbertaDoAlerta, TipoAlerta } from './encerramentoVisita';

// Aba Pendências da visita do promotor (docs/186): os alertas abertos da loja agrupados para
// conferir. Funções puras, para teste.

export type GrupoPendencia = 'ENTREGUE' | TipoAlerta;

export interface Pendencia {
  alerta: AlertaAberto;
  titulo: string;
  /** Linha do problema: validade, quantidade, observação. */
  detalhe: string | null;
  /** "Registrado em 12/12 por Mikaely · há 9 dias". */
  quando: string;
  /** "Entregue 19/12 · pedido 48213 · 24 un" — só na ruptura com entrega do ERP. */
  entrega: string | null;
  pergunta: string;
  rotuloContinua: string;
  rotuloResolvido: string;
  /** Texto do cartão depois de "resolvido". */
  resolvidoTexto: string;
  /** Texto do cartão depois de "continua". */
  continuaTexto: string;
}

export interface GrupoDePendencias {
  grupo: GrupoPendencia;
  titulo: string;
  sub: string;
  itens: Pendencia[];
}

export const ROTULO_TIPO: Record<TipoAlerta, string> = {
  RUPTURA: 'Ruptura',
  VALIDADE: 'Validade',
  ESTOQUE_GONDOLA: 'Estoque baixo',
  ALERTA: 'Alerta',
};

const GRUPOS: { grupo: GrupoPendencia; titulo: string; sub: string }[] = [
  {
    grupo: 'ENTREGUE',
    titulo: 'Chegou mercadoria',
    sub: 'O ERP entregou depois da ruptura. Confira na gôndola.',
  },
  {
    grupo: 'RUPTURA',
    titulo: 'Rupturas',
    sub: 'Sem entrega registrada desde a ruptura.',
  },
  { grupo: 'VALIDADE', titulo: 'Validade', sub: 'Produto perto de vencer.' },
  {
    grupo: 'ESTOQUE_GONDOLA',
    titulo: 'Estoque baixo na gôndola',
    sub: 'Pouca quantidade na última coleta.',
  },
  {
    grupo: 'ALERTA',
    titulo: 'Outros alertas',
    sub: 'Preço, avaria, ponto extra…',
  },
];

/** "AAAA-MM-DD" ou ISO → "dd/mm" no fuso do aparelho (data pura não muda de dia). */
export function ddmm(valor: string | null | undefined): string {
  if (!valor) return '';
  const pura = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (pura) return `${pura[3]}/${pura[2]}`;
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function diasDesde(iso: string | null, hoje: Date): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const b = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

const quantidade = (n: number) => (Number.isInteger(n) ? String(n) : n.toLocaleString('pt-BR'));

export function tituloDoAlerta(a: AlertaAberto): string {
  if (a.produto) return a.produto.descricao;
  const v = a.vinculo;
  const recorte = v ? [v.secao, v.departamento, v.marca].filter(Boolean).join(' · ') : '';
  return recorte || a.tipo_registro?.descricao || ROTULO_TIPO[a.tipo];
}

export function paraPendencia(a: AlertaAberto, hoje: Date = new Date()): Pendencia {
  const dias = diasDesde(a.aberto_em ?? a.visita_em, hoje);
  const quem = a.promotor ? ` por ${a.promotor.split(' ')[0]}` : '';
  const ha = dias === null ? '' : dias === 0 ? ' · hoje' : dias === 1 ? ' · há 1 dia' : ` · há ${dias} dias`;
  const quando = `Registrado em ${ddmm(a.aberto_em ?? a.visita_em)}${quem}${ha}`;
  const entrega = a.entrega
    ? `Entregue ${ddmm(a.entrega.entregue_em)} · pedido ${a.entrega.pedido} · ${quantidade(a.entrega.quantidade)} un`
    : null;
  const formulario = a.tipo_registro?.descricao && a.produto && a.tipo === 'ALERTA' ? a.tipo_registro.descricao : null;

  switch (a.tipo) {
    case 'RUPTURA':
      // Ruptura aberta unificada (docs/190): a mesma ruptura segue aberta entre as visitas e o
      // promotor só confirma se continua. Com entrega do ERP, a pergunta da entrega vale.
      if (a.ruptura_aberta && !entrega) {
        return {
          alerta: a,
          titulo: tituloDoAlerta(a),
          detalhe: a.observacao,
          quando: quandoDaRupturaAberta(a.ruptura_aberta, hoje),
          entrega,
          pergunta: 'Ainda está em ruptura?',
          rotuloContinua: 'Sim, continua',
          rotuloResolvido: 'Não, já tem na gôndola',
          resolvidoTexto: 'Resolvido · já tem na gôndola',
          continuaTexto: 'Confirmada. Continua aberta até alguém resolver.',
        };
      }
      return {
        alerta: a,
        titulo: tituloDoAlerta(a),
        detalhe: a.observacao,
        quando: a.ruptura_aberta ? quandoDaRupturaAberta(a.ruptura_aberta, hoje) : quando,
        entrega,
        pergunta: entrega ? 'Já está na gôndola?' : 'Já tem o produto?',
        rotuloContinua: 'Ainda falta',
        rotuloResolvido: entrega ? 'Sim, resolvido' : 'Já tem',
        resolvidoTexto: entrega ? 'Resolvido · reposto após a entrega' : 'Resolvido · confirmado na loja',
        continuaTexto: entrega
          ? 'Chegou e não está na gôndola. Fica registrado para o gestor.'
          : 'Continua aberto. Volta na próxima visita.',
      };
    case 'VALIDADE': {
      const venc = a.validade
        ? a.dias_para_vencer != null && a.dias_para_vencer < 0
          ? `Venceu em ${ddmm(a.validade)}`
          : a.dias_para_vencer === 0
            ? `Vence hoje (${ddmm(a.validade)})`
            : a.dias_para_vencer === 1
              ? `Vence amanhã (${ddmm(a.validade)})`
              : `Vence em ${ddmm(a.validade)}${a.dias_para_vencer != null ? ` (em ${a.dias_para_vencer} dias)` : ''}`
        : null;
      const qtd = a.quantidade_risco != null ? `${quantidade(a.quantidade_risco)} un` : null;
      return {
        alerta: a,
        titulo: tituloDoAlerta(a),
        detalhe: [venc, qtd].filter(Boolean).join(' · ') || a.observacao,
        quando,
        entrega: null,
        pergunta: 'Ainda está na gôndola?',
        rotuloContinua: 'Ainda está',
        rotuloResolvido: 'Retirado',
        resolvidoTexto: 'Resolvido · retirado da gôndola',
        continuaTexto: 'Continua na gôndola. Volta na próxima visita.',
      };
    }
    case 'ESTOQUE_GONDOLA':
      return {
        alerta: a,
        titulo: tituloDoAlerta(a),
        detalhe: a.quantidade_gondola != null ? `${quantidade(a.quantidade_gondola)} un na gôndola` : a.observacao,
        quando,
        entrega: null,
        pergunta: 'Já foi reabastecido?',
        rotuloContinua: 'Ainda baixo',
        rotuloResolvido: 'Reabastecido',
        resolvidoTexto: 'Resolvido · reabastecido',
        continuaTexto: 'Continua baixo. Volta na próxima visita.',
      };
    default:
      return {
        alerta: a,
        titulo: formulario ? `${formulario} · ${tituloDoAlerta(a)}` : tituloDoAlerta(a),
        detalhe: a.observacao,
        quando,
        entrega: null,
        pergunta: 'Já foi resolvido?',
        rotuloContinua: 'Ainda não',
        rotuloResolvido: 'Resolvido',
        resolvidoTexto: 'Resolvido · confirmado na loja',
        continuaTexto: 'Continua aberto. Volta na próxima visita.',
      };
  }
}

/** "Aberta desde 12/12 · confirmada 2 vezes · última 20/12 por Ana" (docs/190). */
export function quandoDaRupturaAberta(r: RupturaAbertaDoAlerta, hoje: Date = new Date()): string {
  const dias = diasDesde(r.aberta_desde, hoje);
  const ha = dias === null || dias === 0 ? '' : dias === 1 ? ' (há 1 dia)' : ` (há ${dias} dias)`;
  const partes = [`Aberta desde ${ddmm(r.aberta_desde)}${ha}`];
  if (r.confirmacoes > 0) {
    partes.push(r.confirmacoes === 1 ? 'confirmada 1 vez' : `confirmada ${r.confirmacoes} vezes`);
    const quem = r.ultima_confirmacao_por ? ` por ${r.ultima_confirmacao_por.split(' ')[0]}` : '';
    partes.push(`última ${ddmm(r.ultima_confirmacao_em)}${quem}`);
  }
  return partes.join(' · ');
}

/**
 * Os grupos da aba, na ordem: entregues primeiro, depois por tipo. Fica de fora o alerta que já
 * aparece como "Ainda está lá?" (mesmo registro de origem) e o resolvido em outra visita do aparelho.
 */
export function montarPendencias(
  alertas: AlertaAberto[],
  opc: {
    origensAcompanhamento?: Set<string>;
    resolvidosEmOutrasVisitas?: Set<string>;
    hoje?: Date;
  } = {},
): GrupoDePendencias[] {
  const fora = (a: AlertaAberto) => opc.origensAcompanhamento?.has(a.id) || opc.resolvidosEmOutrasVisitas?.has(a.id);
  const porGrupo = new Map<GrupoPendencia, Pendencia[]>();
  for (const a of alertas) {
    if (fora(a)) continue;
    const grupo: GrupoPendencia = a.tipo === 'RUPTURA' && a.entrega ? 'ENTREGUE' : a.tipo;
    porGrupo.set(grupo, [...(porGrupo.get(grupo) ?? []), paraPendencia(a, opc.hoje)]);
  }
  return GRUPOS.filter((g) => porGrupo.has(g.grupo)).map((g) => ({
    ...g,
    itens: porGrupo.get(g.grupo)!,
  }));
}
