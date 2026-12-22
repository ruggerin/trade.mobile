import type { ResumoReposicaoPedido } from './api/historicoLoja';
import type { MotivoReposicao, Reposicao, SituacaoItemReposicao } from './api/reposicoes';
import { modoVendas } from './pedidoVenda';
import type { Usuario } from '../types/api';

// Regras de tela da reposição depois da entrega (docs/173 §2, Praxis #429), fora dos componentes
// para serem testáveis: o que aparece na rota, no topo da visita e o que falta para concluir.

/**
 * Quem recebe a reposição: o promotor de empresa com trade. O vendedor também é PROMOTOR no banco,
 * mas usa o app do vendedor (modoVendas): a reposição é do trade, ele só vê o resultado no pedido
 * (a API também não devolve nem aceita a dele).
 */
export function usaReposicoes(usuario: Usuario | null | undefined): boolean {
  if (!usuario || usuario.user_type !== 'PROMOTOR' || usuario.empresa?.trade_habilitado === false) return false;
  return !modoVendas(usuario);
}

/** Reposição como a tela mostra: a do servidor, com a conclusão que ainda está na fila do celular. */
export type ReposicaoNaTela = Reposicao & { naFila?: boolean; erroEnvio?: string | null };

export interface MarcaItem {
  situacao: SituacaoItemReposicao;
  /** Código do motivo (só no "Não deu"). */
  motivo: string | null;
}

/** Conclusão guardada no aparelho (lib/db/filaReposicoes.ts), o bastante para a tela. */
export interface ConclusaoLocal {
  reposicaoId: string;
  itens: { id: string; situacao: SituacaoItemReposicao; motivo: string | null }[];
  concluidaEm: string;
  status: 'PENDENTE' | 'ERRO';
  erro: string | null;
}

/** Aplica as conclusões da fila: a reposição aparece feita ("Salva no celular") antes de subir. */
export function aplicarConclusoesLocais(lista: Reposicao[], locais: ConclusaoLocal[], usuarioNome?: string | null): ReposicaoNaTela[] {
  const porId = new Map(locais.map((l) => [l.reposicaoId, l]));
  return lista.map((r) => {
    const local = porId.get(r.id);
    if (!local || r.status === 'CONCLUIDA') return r;
    const marcas = new Map(local.itens.map((i) => [i.id, i]));
    return {
      ...r,
      status: 'CONCLUIDA',
      atrasada: false,
      concluida_em: local.concluidaEm,
      concluida_por: usuarioNome ? { id: '', nome: usuarioNome } : r.concluida_por,
      itens: r.itens.map((i) => ({ ...i, situacao: marcas.get(i.id)?.situacao ?? i.situacao, motivo: marcas.get(i.id)?.motivo ?? i.motivo })),
      naFila: true,
      erroEnvio: local.status === 'ERRO' ? local.erro : null,
    };
  });
}

/** Abertas primeiro (atrasadas no topo, depois pelo prazo); concluídas depois, mais novas antes. */
export function ordenar(lista: ReposicaoNaTela[]): ReposicaoNaTela[] {
  return [...lista].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'ABERTA' ? -1 : 1;
    if (a.status === 'ABERTA') return Number(b.atrasada) - Number(a.atrasada) || a.prazo.localeCompare(b.prazo);
    return (b.concluida_em ?? '').localeCompare(a.concluida_em ?? '');
  });
}

export function abertasDaLoja(lista: ReposicaoNaTela[], pontoVendaId: string): ReposicaoNaTela[] {
  return ordenar(lista.filter((r) => r.ponto_venda_id === pontoVendaId && r.status === 'ABERTA'));
}

/** As da loja que a visita mostra: as abertas e as concluídas hoje (o estado "Reposição feita"). */
export function daVisita(lista: ReposicaoNaTela[], pontoVendaId: string, agora = new Date()): ReposicaoNaTela[] {
  const hoje = diaLocal(agora);
  return ordenar(
    lista.filter((r) => r.ponto_venda_id === pontoVendaId && (r.status === 'ABERTA' || (r.concluida_em !== null && diaLocal(new Date(r.concluida_em)) === hoje))),
  );
}

/**
 * Cards do topo da rota: visita extra aberta cuja OS não está na lista de hoje, e reposição
 * atrasada de loja que não está na rota de hoje ("atrasada não some").
 */
export function destaquesDaRota(lista: ReposicaoNaTela[], lojasDeHoje: Set<string>, osDeHoje: Set<string>): ReposicaoNaTela[] {
  return ordenar(
    lista.filter(
      (r) =>
        r.status === 'ABERTA' &&
        !lojasDeHoje.has(r.ponto_venda_id) &&
        (r.atrasada || (r.modo === 'VISITA_EXTRA' && (!r.ordem_servico_id || !osDeHoje.has(r.ordem_servico_id)))),
    ),
  );
}

function diaLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function hora(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** "hoje às 07:40", "ontem às 16:05" ou "sex, 11/12". */
export function quandoEntregue(iso: string, agora = new Date()): string {
  const d = new Date(iso);
  const hoje = diaLocal(agora);
  const ontem = diaLocal(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1));
  if (diaLocal(d) === hoje) return `hoje às ${hora(d)}`;
  if (diaLocal(d) === ontem) return `ontem às ${hora(d)}`;
  return dataCurta(diaLocal(d));
}

/** "sex, 11/12" a partir de AAAA-MM-DD (dia local). */
export function dataCurta(dia: string): string {
  const [a, m, d] = dia.split('-').map(Number);
  const data = new Date(a, m - 1, d);
  return `${DIAS[data.getDay()]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

/** "até hoje", "até amanhã, 16/12", "prazo era ontem", "prazo era seg, 14/12". */
export function textoPrazo(r: Pick<Reposicao, 'prazo' | 'atrasada'>, agora = new Date()): string {
  const hoje = diaLocal(agora);
  const amanha = diaLocal(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1));
  const ontem = diaLocal(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1));
  const [, m, d] = r.prazo.split('-');
  if (r.atrasada || r.prazo < hoje) return r.prazo === ontem ? 'prazo era ontem' : `prazo era ${dataCurta(r.prazo)}`;
  if (r.prazo === hoje) return 'até hoje';
  if (r.prazo === amanha) return `até amanhã, ${d}/${m}`;
  return `até ${dataCurta(r.prazo)}`;
}

function produtos(n: number): string {
  return `${n} ${n === 1 ? 'produto' : 'produtos'}`;
}

/** Bloco no card da loja na rota: título e a linha do pedido. */
export function textoRota(r: ReposicaoNaTela, agora = new Date()): { titulo: string; texto: string } {
  const pedido = r.pedido ? `Pedido ${r.pedido.numero}` : 'Pedido';
  if (r.atrasada) {
    return { titulo: 'Repor o que chegou · atrasada', texto: `${pedido} entregue ${quandoEntregue(r.entregue_em, agora)} · ${textoPrazo(r, agora)}` };
  }
  const titulo = r.continuacao ? 'Repor o que ficou da última visita' : 'Repor o que chegou';
  return { titulo, texto: `${pedido} entregue ${quandoEntregue(r.entregue_em, agora)} · ${produtos(r.itens.length)}` };
}

/** Linha do cabeçalho da reposição dentro da visita. */
export function textoPedido(r: Reposicao, agora = new Date()): string {
  const partes = [
    r.pedido ? `Pedido ${r.pedido.numero}${r.pedido.vendedor ? ` de ${r.pedido.vendedor} (vendedor)` : ''}` : 'Pedido entregue',
    `entregue ${quandoEntregue(r.entregue_em, agora)}`,
  ];
  if (r.pedido?.numero_nf) partes.push(`NF ${r.pedido.numero_nf}`);
  return partes.join(' · ');
}

export function formatarQuantidade(q: number | null): string {
  if (q === null) return '';
  return `${q.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} un.`;
}

/** O que falta para concluir; pronto = todos os produtos marcados e a foto, se exigida. */
export function faltaParaConcluir(r: Pick<Reposicao, 'itens' | 'exige_foto'>, marcas: Record<string, MarcaItem | undefined>, temFoto: boolean): { pronto: boolean; texto: string } {
  const faltam = r.itens.filter((i) => !marcas[i.id]).length;
  const faltaFoto = r.exige_foto && !temFoto;
  if (faltam === 0 && !faltaFoto) return { pronto: true, texto: 'Concluir reposição' };
  const partes = [faltam > 0 ? `${faltam} ${faltam === 1 ? 'produto' : 'produtos'}` : null, faltaFoto ? 'a foto' : null].filter(Boolean);
  return { pronto: false, texto: `Falta: ${partes.join(' e ')}` };
}

/** Toque no "Reposto"/"Não deu": marca, ou desmarca se já estava. "Não deu" já vem com o 1º motivo. */
export function alternarMarca(atual: MarcaItem | undefined, situacao: SituacaoItemReposicao, motivos: MotivoReposicao[]): MarcaItem | undefined {
  if (atual?.situacao === situacao) return undefined;
  return { situacao, motivo: situacao === 'NAO_DEU' ? (motivos[0]?.codigo ?? null) : null };
}

/** Resumo da concluída: "Pedido 20517 · 2 de 3 repostos · 1 foto". */
export function resumoConcluida(r: Reposicao, temFoto: boolean): string {
  const repostos = r.itens.filter((i) => i.situacao === 'REPOSTO').length;
  const partes = [r.pedido ? `Pedido ${r.pedido.numero}` : null, `${repostos} de ${r.itens.length} repostos`, temFoto ? '1 foto' : 'sem foto'];
  return partes.filter(Boolean).join(' · ');
}

export function rotuloMotivo(codigo: string | null, motivos: MotivoReposicao[]): string {
  if (!codigo) return '';
  return motivos.find((m) => m.codigo === codigo)?.rotulo ?? codigo;
}

/** Reposição aberta da loja conta como 1 obrigatória da visita (decisão 5 do protótipo). */
export function obrigatoriasDaReposicao(lista: ReposicaoNaTela[]): { total: number; feitas: number } {
  return { total: lista.length, feitas: lista.filter((r) => r.status === 'CONCLUIDA').length };
}

/** Selo da reposição no pedido que o vendedor vê: "Reposto por Ana 10:02", "Reposição atrasada"... */
export function seloReposicaoDoPedido(r: ResumoReposicaoPedido): { nivel: 'ok' | 'avisa' | 'impede'; texto: string } {
  if (r.status === 'CONCLUIDA') {
    const quando = r.concluida_em ? ` ${hora(new Date(r.concluida_em))}` : '';
    const quem = r.concluida_por ? ` por ${r.concluida_por.split(' ')[0]}` : '';
    return { nivel: r.repostos < r.total ? 'avisa' : 'ok', texto: `Reposto${quem}${quando}` };
  }
  if (r.atrasada) return { nivel: 'impede', texto: 'Reposição atrasada' };
  return { nivel: 'avisa', texto: r.prazo ? `Repor até ${r.prazo.slice(8, 10)}/${r.prazo.slice(5, 7)}` : 'Reposição pendente' };
}

/**
 * Linha da sugestão de encaixe no card da visita extra (docs/189 §4, protótipo "Rota de hoje"):
 * "Fora da rota: o app sugere encaixar entre a 2ª e a 3ª loja · +1,8 km." Só sugestão; sem
 * encaixe (parâmetro desligado, sem coordenadas), nada muda no card.
 */
export function textoEncaixe(r: Pick<Reposicao, 'status' | 'encaixe'>): string | null {
  if (r.status !== 'ABERTA' || !r.encaixe?.texto) return null;
  return `Fora da rota: o app sugere encaixar ${r.encaixe.texto}.`;
}
