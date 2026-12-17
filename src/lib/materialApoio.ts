import type { Usuario } from '../types/api';
import { planogramaLigado } from './planograma';

// Material de apoio no app do promotor (tarefa #604, protótipo aprovado "App do promotor"). Regras
// puras (sem React Native): onde a entrada aparece, busca, filtros, agrupamento por pasta e selos.
// O servidor é a fonte (já filtra público, validade e empresa); o que a pessoa fez sem internet fica
// na fila local (db/filaMaterialApoio.ts) e é aplicado por cima da última lista guardada.

export interface ArquivoMaterial {
  nome: string;
  mime: string;
  tamanho: number | null;
  url: string;
}

export interface MaterialApoio {
  id: string;
  titulo: string;
  descricao: string | null;
  pasta_id: string | null;
  versao: number;
  exige_leitura: boolean;
  validade_fim: string | null;
  vencido: boolean;
  publicado_em: string | null;
  atualizado_em: string | null;
  arquivo: ArquivoMaterial;
  lido_em: string | null;
  confirmado_em: string | null;
  novo: boolean;
}

export interface PastaMaterial {
  id: string;
  nome: string;
  ordem: number;
}

export interface RespostaMaterialApoio {
  habilitado: boolean;
  pastas: PastaMaterial[];
  materiais: MaterialApoio[];
}

/** Lista que a tela usa: a do servidor (ou a guardada) com as ações locais por cima. */
export interface ListaMaterialApoio extends RespostaMaterialApoio {
  /** Ids com lido/confirmado feito no aparelho que o servidor ainda não recebeu. */
  naFila: string[];
}

export type AcaoMaterial = 'LIDO' | 'CONFIRMAR';

/** Ação feita no aparelho, ainda não confirmada pelo servidor. `versao` = a que a pessoa abriu. */
export interface AcaoMaterialLocal {
  materialId: string;
  acao: AcaoMaterial;
  em: string;
  versao: number;
}

/** O parâmetro MATERIAL_APOIO_HABILITADO da empresa: ausente (API antiga) = desligado. */
export function materialApoioLigado(usuario: Pick<Usuario, 'empresa'> | null | undefined): boolean {
  return usuario?.empresa?.material_apoio_habilitado === true;
}

export type EntradaMaterial = 'aba' | 'dentro_planogramas' | 'nenhuma';

/**
 * Onde o material aparece (protótipo): planograma desligado → a 3ª aba vira "Material"; os dois
 * ligados → a aba Planogramas continua e o material entra como uma linha no topo dela; material
 * desligado → nada muda. No modo vendas (sem barra de abas) não aparece (fora do escopo).
 */
export function entradaMaterial(usuario: Pick<Usuario, 'empresa'> | null | undefined, vendas = false): EntradaMaterial {
  if (vendas || !materialApoioLigado(usuario)) return 'nenhuma';
  return planogramaLigado(usuario) ? 'dentro_planogramas' : 'aba';
}

/** Aplica as ações locais por cima da lista. Ação de outra versão (arquivo trocado) não vale. */
export function aplicarAcoesLocais(lista: MaterialApoio[], acoes: AcaoMaterialLocal[]): MaterialApoio[] {
  if (acoes.length === 0) return lista;
  return lista.map((m) => {
    const minhas = acoes.filter((a) => a.materialId === m.id && a.versao === m.versao);
    if (minhas.length === 0) return m;
    let lido = m.lido_em;
    let confirmado = m.confirmado_em;
    for (const a of minhas) {
      lido = lido ?? a.em;
      if (a.acao === 'CONFIRMAR' && m.exige_leitura) confirmado = confirmado ?? a.em;
    }
    return { ...m, lido_em: lido, confirmado_em: confirmado, novo: false };
  });
}

/** Ids com ação local da versão atual (selo "Leitura vai quando tiver internet"). */
export function idsNaFila(lista: MaterialApoio[], acoes: AcaoMaterialLocal[]): string[] {
  return lista.filter((m) => acoes.some((a) => a.materialId === m.id && a.versao === m.versao)).map((m) => m.id);
}

/** Troca na lista guardada a linha que o servidor devolveu. */
export function trocarNaLista<T extends RespostaMaterialApoio>(lista: T, material: MaterialApoio): T {
  return { ...lista, materiais: (lista.materiais ?? []).map((m) => (m.id === material.id ? material : m)) };
}

/** Obrigatória = "Li e entendi"; senão basta ter aberto ou marcado como lido. */
export function lidoPorMim(m: MaterialApoio): boolean {
  return m.exige_leitura ? m.confirmado_em !== null : m.lido_em !== null;
}

/** Obrigatórias ainda sem "Li e entendi" (vencidas não cobram). */
export function pendentesObrigatorios(lista: MaterialApoio[]): MaterialApoio[] {
  return lista.filter((m) => m.exige_leitura && m.confirmado_em === null && !m.vencido);
}

/** Número do selo da aba/atalho: novos + obrigatórios pendentes (sem contar duas vezes). */
export function contagemSelo(lista: MaterialApoio[]): number {
  return lista.filter((m) => !m.vencido && (m.novo || (m.exige_leitura && m.confirmado_em === null))).length;
}

/** Dias até a validade (data local do aparelho); null sem validade. */
export function diasAte(validade: string | null, agora: Date = new Date()): number | null {
  if (!validade) return null;
  const [a, mes, d] = validade.slice(0, 10).split('-').map(Number);
  if (!a || !mes || !d) return null;
  const alvo = Date.UTC(a, mes - 1, d);
  const hoje = Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate());
  return Math.round((alvo - hoje) / 86_400_000);
}

/** "Vence em 3 dias" / "Vence hoje" quando faltam 7 dias ou menos; null fora disso ou vencido. */
export function seloVencimento(m: MaterialApoio, agora: Date = new Date()): string | null {
  if (m.vencido) return null;
  const dias = diasAte(m.validade_fim, agora);
  if (dias === null || dias < 0 || dias > 7) return null;
  if (dias === 0) return 'Vence hoje';
  return `Vence em ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
}

export type FiltroMaterial = 'TODOS' | 'PARA_LER' | 'NO_CELULAR';

/** Texto sem acento e em minúscula, para a busca. */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** Busca (título, descrição e nome da pasta) e filtro. `noCelular` = ids com arquivo no aparelho. */
export function filtrarMateriais(
  lista: MaterialApoio[],
  pastas: PastaMaterial[],
  busca: string,
  filtro: FiltroMaterial,
  noCelular: ReadonlySet<string>,
): MaterialApoio[] {
  const termo = normalizar(busca);
  const nomePasta = new Map(pastas.map((p) => [p.id, p.nome]));
  return lista.filter((m) => {
    if (termo) {
      const texto = normalizar(`${m.titulo} ${m.descricao ?? ''} ${m.pasta_id ? (nomePasta.get(m.pasta_id) ?? '') : ''}`);
      if (!termo.split(/\s+/).every((p) => texto.includes(p))) return false;
    }
    if (filtro === 'PARA_LER') return !lidoPorMim(m) && !m.vencido;
    if (filtro === 'NO_CELULAR') return noCelular.has(m.id);
    return true;
  });
}

/** Contagem dos filtros (Todos / Para ler / No celular). */
export function contagemFiltros(lista: MaterialApoio[], noCelular: ReadonlySet<string>): Record<FiltroMaterial, number> {
  return {
    TODOS: lista.length,
    PARA_LER: lista.filter((m) => !lidoPorMim(m) && !m.vencido).length,
    NO_CELULAR: lista.filter((m) => noCelular.has(m.id)).length,
  };
}

export interface GrupoPasta {
  /** null = sem pasta. */
  pastaId: string | null;
  nome: string;
  itens: MaterialApoio[];
}

/** Vencidos no fim, novos primeiro, depois o mais recente. */
export function ordenarMateriais(lista: MaterialApoio[]): MaterialApoio[] {
  const quando = (m: MaterialApoio) => m.atualizado_em ?? m.publicado_em ?? '';
  return [...lista].sort(
    (a, b) => Number(a.vencido) - Number(b.vencido) || Number(b.novo) - Number(a.novo) || quando(b).localeCompare(quando(a)) || a.titulo.localeCompare(b.titulo),
  );
}

/** Agrupa na ordem das pastas (a do admin); sem pasta (ou pasta que sumiu) por último. */
export function agruparPorPasta(lista: MaterialApoio[], pastas: PastaMaterial[]): GrupoPasta[] {
  const ordenadas = [...pastas].sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome));
  const conhecidas = new Set(ordenadas.map((p) => p.id));
  const grupos: GrupoPasta[] = ordenadas
    .map((p) => ({ pastaId: p.id, nome: p.nome, itens: ordenarMateriais(lista.filter((m) => m.pasta_id === p.id)) }))
    .filter((g) => g.itens.length > 0);
  const soltos = lista.filter((m) => m.pasta_id === null || !conhecidas.has(m.pasta_id));
  if (soltos.length > 0) grupos.push({ pastaId: null, nome: 'Outros', itens: ordenarMateriais(soltos) });
  return grupos;
}

/** "PDF" ou "Imagem". */
export function tipoDoMaterial(m: Pick<MaterialApoio, 'arquivo'>): 'PDF' | 'Imagem' {
  return m.arquivo.mime === 'application/pdf' ? 'PDF' : 'Imagem';
}

/** "1,2 MB" ou "350 KB"; vazio sem tamanho. */
export function tamanhoLegivel(bytes: number | null | undefined): string {
  if (!bytes) return '';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** "PDF · 1,2 MB · 15/12" (protótipo). */
export function metaDoMaterial(m: MaterialApoio): string {
  const partes = [tipoDoMaterial(m), tamanhoLegivel(m.arquivo.tamanho), dataCurta(m.atualizado_em ?? m.publicado_em)];
  return partes.filter(Boolean).join(' · ');
}

function doisDigitos(n: number): string {
  return String(n).padStart(2, '0');
}

/** "15/12" no fuso do aparelho (aceita ISO ou YYYY-MM-DD). */
export function dataCurta(iso: string | null | undefined): string {
  const d = paraData(iso);
  return d ? `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}` : '';
}

/** "15/12/2026". */
export function dataLonga(iso: string | null | undefined): string {
  const d = paraData(iso);
  return d ? `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}/${d.getFullYear()}` : '';
}

/** "15/12/2026 às 08:41". */
export function dataHora(iso: string | null | undefined): string {
  const d = paraData(iso);
  return d ? `${dataLonga(iso)} às ${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}` : '';
}

function paraData(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  // Só data (validade): meio-dia local, para o fuso não puxar para o dia anterior.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "Confirmada em ...", "Aberto em ..." ou "Ainda não abriu". */
export function textoSuaLeitura(m: MaterialApoio): string {
  if (m.confirmado_em) return `Confirmada em ${dataHora(m.confirmado_em)}`;
  if (m.lido_em) return `Aberto em ${dataHora(m.lido_em)}`;
  return 'Ainda não abriu';
}

/** Nome do arquivo no aparelho: id + versão (nunca o nome original), extensão pelo tipo. */
export function nomeArquivoMaterial(m: Pick<MaterialApoio, 'id' | 'versao' | 'arquivo'>): string {
  const mime = m.arquivo.mime;
  const extensao = mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return `${m.id.replace(/[^a-zA-Z0-9-]/g, '')}-v${Math.max(1, Math.trunc(m.versao) || 1)}.${extensao}`;
}

/**
 * Arquivos da pasta que já não servem (versão antiga, material que saiu da lista, download que
 * caiu no meio). `emAndamento` = nomes sendo baixados agora (o `.parcial` deles fica).
 */
export function arquivosParaApagar(arquivos: string[], lista: MaterialApoio[], emAndamento: ReadonlySet<string> = new Set()): string[] {
  const validos = new Set(lista.map(nomeArquivoMaterial));
  return arquivos.filter((a) => {
    if (a.endsWith('.parcial')) return !emAndamento.has(a.slice(0, -'.parcial'.length));
    return !validos.has(a);
  });
}
