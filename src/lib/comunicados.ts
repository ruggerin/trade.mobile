// Comunicados do gestor no app (docs/155, docs/159, protótipo V3 "Comunicados" e "ComunicadoImportante").
// Regras puras (sem React Native) para a caixa, o sino e o comunicado que pede confirmação antes do
// Início. O servidor é a fonte; o que a pessoa fez sem internet fica na fila local
// (db/filaComunicados.ts) e é aplicado por cima da última lista guardada.

export interface AnexoComunicado {
  nome: string;
  mime: string;
  tamanho: number | null;
  url: string;
}

export interface Comunicado {
  id: string;
  titulo: string;
  texto: string;
  prioridade: 'NORMAL' | 'IMPORTANTE';
  exige_confirmacao: boolean;
  vigente: boolean;
  vigencia_inicio: string | null;
  vigencia_fim: string | null;
  publicado_em: string | null;
  autor: { nome: string } | null;
  anexo: AnexoComunicado | null;
  lido_em: string | null;
  confirmado_em: string | null;
  pendente: boolean;
}

export interface CaixaComunicados {
  habilitado: boolean;
  comunicados: Comunicado[];
}

export type AcaoComunicado = 'LIDO' | 'CONFIRMAR';

/** Ação feita no aparelho, ainda não confirmada pelo servidor. */
export interface AcaoLocal {
  comunicadoId: string;
  acao: AcaoComunicado;
  em: string;
}

/** Aplica as ações locais (lido/confirmado sem internet) por cima da lista do servidor. */
export function aplicarAcoesLocais(lista: Comunicado[], acoes: AcaoLocal[]): Comunicado[] {
  if (acoes.length === 0) return lista;
  return lista.map((c) => {
    const minhas = acoes.filter((a) => a.comunicadoId === c.id);
    if (minhas.length === 0) return c;
    let lido = c.lido_em;
    let confirmado = c.confirmado_em;
    for (const a of minhas) {
      lido = lido ?? a.em;
      if (a.acao === 'CONFIRMAR' && c.exige_confirmacao) confirmado = confirmado ?? a.em;
    }
    return { ...c, lido_em: lido, confirmado_em: confirmado, pendente: lido === null || (c.exige_confirmacao && confirmado === null) };
  });
}

/** Troca na caixa guardada a linha que o servidor devolveu (lido/confirmado já gravados lá). */
export function trocarNaCaixa(caixa: CaixaComunicados, comunicado: Comunicado): CaixaComunicados {
  return { ...caixa, comunicados: (caixa.comunicados ?? []).map((c) => (c.id === comunicado.id ? comunicado : c)) };
}

/** Número do sino: vigentes ainda não lidos (mesma conta do GET /comunicados/caixa/contador). */
export function contarNaoLidos(lista: Comunicado[]): number {
  return lista.filter((c) => c.vigente && c.lido_em === null).length;
}

/**
 * Os que aparecem ao abrir o app, antes do Início, até a pessoa confirmar: vigentes que exigem
 * confirmação e ainda não foram confirmados. Importantes primeiro, depois os mais antigos (a ordem
 * em que o gestor publicou).
 */
export function aConfirmarAoAbrir(lista: Comunicado[]): Comunicado[] {
  return lista
    .filter((c) => c.vigente && c.exige_confirmacao && c.confirmado_em === null)
    .sort((a, b) => {
      if (a.prioridade !== b.prioridade) return a.prioridade === 'IMPORTANTE' ? -1 : 1;
      return (a.publicado_em ?? '').localeCompare(b.publicado_em ?? '');
    });
}

export type FiltroCaixa = 'NAO_LIDOS' | 'TODOS';

/**
 * "Não lidos": vigentes ainda não lidos, a mesma conta do sino e do contador do servidor (protótipo
 * V3 filtra por !lido). O lido que ainda falta confirmar fica em "Todos" com o selo "Falta confirmar"
 * e volta a aparecer antes do Início na próxima entrada. "Todos": tudo o que chegou, inclusive
 * vencidos e encerrados (histórico). Não lidos primeiro, depois importantes, depois os mais novos.
 */
export function filtrarCaixa(lista: Comunicado[], filtro: FiltroCaixa): Comunicado[] {
  const base = filtro === 'NAO_LIDOS' ? lista.filter((c) => c.vigente && c.lido_em === null) : lista;
  return [...base].sort((a, b) => {
    const la = a.lido_em === null ? 0 : 1;
    const lb = b.lido_em === null ? 0 : 1;
    if (la !== lb) return la - lb;
    const pa = a.prioridade === 'IMPORTANTE' ? 0 : 1;
    const pb = b.prioridade === 'IMPORTANTE' ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return (b.publicado_em ?? '').localeCompare(a.publicado_em ?? '');
  });
}

function doisDigitos(n: number): string {
  return String(n).padStart(2, '0');
}

function mesmoDia(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "hoje 07:30", "ontem" ou "03/12" (protótipo), no fuso do aparelho. */
export function quandoCurto(iso: string | null | undefined, agora: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (mesmoDia(d, agora)) return `hoje ${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
  const ontem = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1);
  if (mesmoDia(d, ontem)) return 'ontem';
  return `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}`;
}

/** "hoje às 08:02" ou "03/12 às 08:02". */
export function quandoComHora(iso: string | null | undefined, agora: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hora = `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
  return mesmoDia(d, agora) ? `hoje às ${hora}` : `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)} às ${hora}`;
}

export type TomSelo = 'pendente' | 'feito' | 'neutro';

/** Selo do cartão da caixa: "Não lido", "Falta confirmar", "Confirmado 01/12", "Lido 03/12" ou "Vencido". */
export function seloDoComunicado(c: Comunicado, agora: Date = new Date()): { texto: string; tom: TomSelo } {
  if (c.lido_em === null) return { texto: 'Não lido', tom: 'pendente' };
  if (c.exige_confirmacao && c.confirmado_em === null) return { texto: c.vigente ? 'Falta confirmar' : 'Vencido sem confirmar', tom: c.vigente ? 'pendente' : 'neutro' };
  if (c.exige_confirmacao) return { texto: `Confirmado ${dataCurtaOuHoje(c.confirmado_em, agora)}`, tom: 'feito' };
  return { texto: `Lido ${dataCurtaOuHoje(c.lido_em, agora)}`, tom: 'feito' };
}

function dataCurtaOuHoje(iso: string | null, agora: Date): string {
  const q = quandoCurto(iso, agora);
  return q.startsWith('hoje') ? 'hoje' : q;
}

/** Primeira linha do texto, para o resumo do cartão. */
export function resumoDoTexto(texto: string, max = 120): string {
  const linha = texto.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 0) ?? '';
  return linha.length > max ? `${linha.slice(0, max - 1).trimEnd()}…` : linha;
}

/** "PDF" ou "Imagem" (o servidor aceita PDF, JPG, PNG e WEBP). */
export function tipoDoAnexo(anexo: AnexoComunicado | null): 'PDF' | 'Imagem' | null {
  if (!anexo) return null;
  return anexo.mime === 'application/pdf' ? 'PDF' : anexo.mime.startsWith('image/') ? 'Imagem' : null;
}

/** "PDF · 1,2 MB". */
export function descricaoDoAnexo(anexo: AnexoComunicado): string {
  const tipo = tipoDoAnexo(anexo) ?? 'Arquivo';
  if (!anexo.tamanho) return tipo;
  const mb = anexo.tamanho / (1024 * 1024);
  const tamanho = mb >= 1 ? `${mb.toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(anexo.tamanho / 1024))} KB`;
  return `${tipo} · ${tamanho}`;
}

/** Nome do arquivo guardado no aparelho: um por comunicado, sem caractere estranho. */
export function nomeArquivoLocal(comunicadoId: string, anexo: AnexoComunicado): string {
  const extensao = anexo.mime === 'application/pdf' ? 'pdf' : anexo.mime === 'image/png' ? 'png' : anexo.mime === 'image/webp' ? 'webp' : 'jpg';
  return `${comunicadoId.replace(/[^a-zA-Z0-9-]/g, '')}.${extensao}`;
}

/**
 * Resposta do servidor ao mandar uma ação da fila: rede/5xx/401/426 = tenta de novo; 404 (não é mais
 * meu, recurso desligado) ou 422 (não pede confirmação) = descarta, não adianta repetir.
 */
export function destinoDaFalha(status: number | null): 'TENTAR_DE_NOVO' | 'DESCARTAR' {
  // 426: app abaixo da versão mínima (docs/201) — guarda e manda depois de atualizar.
  if (status === null || status >= 500 || status === 401 || status === 408 || status === 426 || status === 429) return 'TENTAR_DE_NOVO';
  return 'DESCARTAR';
}
