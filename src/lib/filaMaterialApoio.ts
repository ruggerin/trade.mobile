import axios from 'axios';
import { buscarListaMaterial, chaveListaMaterial, confirmarMaterial, marcarMaterialLido } from './api/materialApoio';
import { destinoDaFalha } from './comunicados';
import { lerConsultaCache, salvarConsultaCache } from './db/consultasCache';
import { excluirAcaoMaterial, guardarAcaoMaterial, listarAcoesMaterial } from './db/filaMaterialApoio';
import {
  aplicarAcoesLocais,
  idsNaFila,
  trocarNaLista,
  type AcaoMaterial,
  type AcaoMaterialLocal,
  type ListaMaterialApoio,
  type MaterialApoio,
  type RespostaMaterialApoio,
} from './materialApoio';

// Lido e "Li e entendi" do Material de apoio offline-first (tarefa #604, molde de
// lib/filaComunicados.ts): grava no aparelho primeiro (a tela já muda), tenta mandar na hora e, sem
// internet, a passada da fila de envio (lib/filaEnvio.ts) manda quando o sinal voltar, com a hora em
// que a pessoa fez. Recusa de vez (404 = saiu do público, 403 = módulo desligado) descarta.

export interface ResultadoMaterialApoio {
  enviadas: number;
}

function mandar(a: AcaoMaterialLocal): Promise<MaterialApoio> {
  return a.acao === 'CONFIRMAR' ? confirmarMaterial(a.materialId, a.em, a.versao) : marcarMaterialLido(a.materialId, a.em, a.versao);
}

/** Grava o material que o servidor devolveu por cima da lista guardada no aparelho. */
async function gravarNaListaGuardada(usuarioId: string, material: MaterialApoio): Promise<void> {
  const chave = chaveListaMaterial(usuarioId);
  const lista = await lerConsultaCache<RespostaMaterialApoio>(chave);
  if (!lista) return;
  await salvarConsultaCache(chave, trocarNaLista(lista, material));
}

/** Uma ação: true = o servidor já tem (ou recusou de vez); false = ficou na fila. */
async function tentar(usuarioId: string, a: AcaoMaterialLocal): Promise<boolean> {
  try {
    const atualizado = await mandar(a);
    // Versão diferente (arquivo trocado no meio): o servidor responde 200 sem gravar. A ação era de
    // um arquivo que já não existe, sai da fila do mesmo jeito.
    if (atualizado?.id === a.materialId) await gravarNaListaGuardada(usuarioId, atualizado);
    await excluirAcaoMaterial(usuarioId, a);
    return true;
  } catch (err) {
    const status = axios.isAxiosError(err) ? (err.response?.status ?? null) : null;
    if (destinoDaFalha(status) === 'DESCARTAR') {
      await excluirAcaoMaterial(usuarioId, a);
      return true;
    }
    return false;
  }
}

export async function registrarAcaoMaterial(
  usuarioId: string,
  material: Pick<MaterialApoio, 'id' | 'versao'>,
  acao: AcaoMaterial,
  em: string = new Date().toISOString(),
): Promise<{ enviada: Promise<boolean> }> {
  const a: AcaoMaterialLocal = { materialId: material.id, acao, em, versao: material.versao };
  await guardarAcaoMaterial(usuarioId, a);
  // Best-effort: sem rede fica guardado e a fila manda depois. `enviada` = o servidor já tem.
  return { enviada: tentar(usuarioId, a).catch(() => false) };
}

export async function enviarAcoesMaterialPendentes(usuarioId: string): Promise<ResultadoMaterialApoio> {
  const resultado: ResultadoMaterialApoio = { enviadas: 0 };
  for (const a of await listarAcoesMaterial(usuarioId)) {
    if (await tentar(usuarioId, a)) resultado.enviadas++;
  }
  return resultado;
}

/** Leituras feitas no aparelho que o servidor ainda não recebeu (entra no "falta enviar"). */
export async function contarAcoesMaterialPendentes(usuarioId: string): Promise<number> {
  return (await listarAcoesMaterial(usuarioId).catch(() => [])).length;
}

function comAcoes(lista: RespostaMaterialApoio, acoes: AcaoMaterialLocal[]): ListaMaterialApoio {
  const materiais = lista.materiais ?? [];
  return { ...lista, pastas: lista.pastas ?? [], materiais: aplicarAcoesLocais(materiais, acoes), naFila: idsNaFila(materiais, acoes) };
}

/** Lista do servidor (ou a guardada, sem internet) com o que a pessoa fez no aparelho por cima. */
export async function listaComAcoesLocais(usuarioId: string): Promise<ListaMaterialApoio> {
  const [lista, acoes] = await Promise.all([buscarListaMaterial(usuarioId), listarAcoesMaterial(usuarioId).catch(() => [])]);
  return comAcoes(lista, acoes);
}

/** Só o que está guardado no aparelho (sem rede nenhuma), já com as ações locais. */
export async function listaGuardada(usuarioId: string): Promise<ListaMaterialApoio | null> {
  const lista = await lerConsultaCache<RespostaMaterialApoio>(chaveListaMaterial(usuarioId));
  if (!lista) return null;
  return comAcoes(lista, await listarAcoesMaterial(usuarioId).catch(() => []));
}
