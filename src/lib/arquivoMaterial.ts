import { useSyncExternalStore } from 'react';
import { abrirArquivoLocal, apagarArquivo, arquivoGuardado, baixarArquivo, listarArquivos, pastaDoApp } from './arquivoGuardado';
import { arquivosParaApagar, nomeArquivoMaterial, type MaterialApoio } from './materialApoio';

// Arquivo do Material de apoio no aparelho (tarefa #604): pasta `material-apoio/`, nome
// `{id}-v{versao}.{ext}` (nunca o nome original: arquivo trocado no admin é outro arquivo e o velho
// sai na limpeza). PDF abre no leitor do aparelho (ACTION_VIEW, mesmo caminho dos comunicados);
// imagem abre no visor do app. O progresso dos downloads fica aqui, fora das telas, para a lista e o
// detalhe mostrarem o mesmo número.

const PASTA = pastaDoApp('material-apoio');

type Material = Pick<MaterialApoio, 'id' | 'versao' | 'arquivo'>;

// ── progresso dos downloads (id do material → 0..1) ──
let progresso: ReadonlyMap<string, number> = new Map();
const ouvintes = new Set<() => void>();
const emAndamento = new Map<string, Promise<string>>();

function mudarProgresso(id: string, fracao: number | null): void {
  const novo = new Map(progresso);
  if (fracao === null) novo.delete(id);
  else novo.set(id, fracao);
  progresso = novo;
  ouvintes.forEach((o) => o());
}

function assinar(o: () => void): () => void {
  ouvintes.add(o);
  return () => ouvintes.delete(o);
}

/** Downloads em andamento (id → fração de 0 a 1). */
export function useProgressoDownloads(): ReadonlyMap<string, number> {
  return useSyncExternalStore(assinar, () => progresso, () => progresso);
}

/** Onde o arquivo desta versão fica (ou ficaria) no aparelho. */
export function caminhoMaterial(m: Material): string {
  return `${PASTA}${nomeArquivoMaterial(m)}`;
}

/** Caminho local se o arquivo desta versão já está no aparelho. */
export function materialNoCelular(m: Material): Promise<string | null> {
  return arquivoGuardado(PASTA, nomeArquivoMaterial(m));
}

/** Ids da lista que têm o arquivo da versão atual no aparelho. */
export async function idsNoCelular(lista: Material[]): Promise<string[]> {
  const nomes = new Set(await listarArquivos(PASTA));
  const presentes = lista.filter((m) => nomes.has(nomeArquivoMaterial(m)));
  // Confere o tamanho (arquivo vazio não conta) só dos que estão na pasta.
  const conferidos = await Promise.all(presentes.map(async (m) => ((await materialNoCelular(m)) ? m.id : null)));
  return conferidos.filter((id): id is string => id !== null);
}

/** Baixa (se ainda não tem) e devolve o caminho. Dois toques no mesmo material = um download só. */
export function baixarMaterial(m: Material): Promise<string> {
  const atual = emAndamento.get(m.id);
  if (atual) return atual;
  mudarProgresso(m.id, 0);
  const promessa = baixarArquivo(PASTA, nomeArquivoMaterial(m), m.arquivo.url, (f) => mudarProgresso(m.id, f)).finally(() => {
    emAndamento.delete(m.id);
    mudarProgresso(m.id, null);
  });
  emAndamento.set(m.id, promessa);
  return promessa;
}

/** "Baixar tudo": um por vez (rede do promotor costuma ser fraca). Devolve quantos falharam. */
export async function baixarVarios(lista: Material[]): Promise<number> {
  let falhas = 0;
  for (const m of lista) {
    try {
      await baixarMaterial(m);
    } catch {
      falhas++;
    }
  }
  return falhas;
}

/** "Tirar do celular". */
export async function removerMaterial(m: Material): Promise<void> {
  await apagarArquivo(PASTA, nomeArquivoMaterial(m));
}

/** Apaga versões antigas, materiais que saíram da lista e downloads que caíram no meio. */
export async function limparArquivosAntigos(lista: MaterialApoio[]): Promise<void> {
  const baixando = new Set(lista.filter((m) => emAndamento.has(m.id)).map(nomeArquivoMaterial));
  for (const nome of arquivosParaApagar(await listarArquivos(PASTA), lista, baixando)) {
    await apagarArquivo(PASTA, nome);
  }
}

export { abrirArquivoLocal };
