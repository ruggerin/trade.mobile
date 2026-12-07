import { escrever, getDatabase } from './database';

/**
 * OS concluídas neste aparelho (docs/128 P1). O checkout confirmado tira a visita da fila, mas a
 * Agenda vem do servidor (e do cache dela no aparelho): até ser relida, a OS segue PENDENTE no card e
 * o promotor podia iniciar outra visita ligada a ela — o servidor recusava ("Esta ordem de serviço não
 * está mais pendente.") e a visita ficava presa no aparelho. O selo "✓ Enviada" da sessão
 * (`visitasConfirmadasNestaSessao`) some quando o app reinicia; esta lista fica no SQLite.
 *
 * Sai da lista depois de DIAS_OS_CONCLUIDA_LOCAL dias (não cresce sem fim) ou quando uma resposta
 * da rede pedida DEPOIS do checkout ainda traz a OS aberta: o servidor conclui a OS no checkout,
 * então aberta lá depois disso é OS reaberta (gestor anulou a visita) ou que nunca foi desta visita.
 * Encerrada no servidor NÃO tira da lista: o cache das outras janelas da Agenda e o das pendências
 * podem continuar com a OS PENDENTE, e a marca é o que protege essas telas sem internet.
 */
export const DIAS_OS_CONCLUIDA_LOCAL = 7;

export interface OsConcluidaLocal {
  ordemServicoId: string;
  pontoVendaId: string | null;
  /** Quando o servidor confirmou o checkout (ISO). */
  concluidaEm: string;
}

function vigentes(lista: OsConcluidaLocal[], agora: Date): OsConcluidaLocal[] {
  const limite = agora.getTime() - DIAS_OS_CONCLUIDA_LOCAL * 86_400_000;
  return lista.filter((e) => new Date(e.concluidaEm).getTime() >= limite);
}

async function ler(usuarioId: string): Promise<OsConcluidaLocal[]> {
  const db = await getDatabase();
  const linha = await db.getFirstAsync<{ dados: string }>('SELECT dados FROM os_concluidas_local WHERE usuario_id = ?', [usuarioId]);
  if (!linha) return [];
  try {
    const lista = JSON.parse(linha.dados) as unknown;
    return Array.isArray(lista) ? (lista as OsConcluidaLocal[]) : [];
  } catch {
    return [];
  }
}

async function gravar(usuarioId: string, lista: OsConcluidaLocal[]): Promise<void> {
  if (lista.length === 0) {
    await escrever('DELETE FROM os_concluidas_local WHERE usuario_id = ?', [usuarioId]);
    return;
  }
  await escrever('INSERT OR REPLACE INTO os_concluidas_local (usuario_id, dados) VALUES (?, ?)', [usuarioId, JSON.stringify(lista)]);
}

/** Checkout desta OS confirmado pelo servidor. Aproveita pra jogar fora as entradas vencidas. */
export async function marcarOsConcluidaLocal(
  usuarioId: string,
  ordemServicoId: string,
  pontoVendaId: string | null,
  agora: Date = new Date(),
): Promise<void> {
  const lista = vigentes(await ler(usuarioId), agora).filter((e) => e.ordemServicoId !== ordemServicoId);
  lista.push({ ordemServicoId, pontoVendaId, concluidaEm: agora.toISOString() });
  await gravar(usuarioId, lista);
}

/** As que ainda valem (até DIAS_OS_CONCLUIDA_LOCAL dias); as vencidas saem do aparelho aqui. */
export async function listarOsConcluidasLocal(usuarioId: string, agora: Date = new Date()): Promise<OsConcluidaLocal[]> {
  const todas = await ler(usuarioId);
  const validas = vigentes(todas, agora);
  if (validas.length !== todas.length) await gravar(usuarioId, validas).catch(() => {});
  return validas;
}

export async function osConcluidaLocalmente(usuarioId: string, ordemServicoId: string, agora: Date = new Date()): Promise<boolean> {
  return (await listarOsConcluidasLocal(usuarioId, agora)).some((e) => e.ordemServicoId === ordemServicoId);
}

/** O servidor disse que estas OS seguem abertas (conferência do check-in com internet). */
export async function esquecerOsConcluidasLocal(usuarioId: string, ordemServicoIds: string[]): Promise<void> {
  if (ordemServicoIds.length === 0) return;
  const lista = await ler(usuarioId);
  const resto = lista.filter((e) => !ordemServicoIds.includes(e.ordemServicoId));
  if (resto.length !== lista.length) await gravar(usuarioId, resto);
}

const ENCERRADA = ['CONCLUIDA', 'CANCELADA'];

/**
 * Resposta da rede (nunca a do cache) com OS do servidor: tira da lista, de todos os usuários do
 * aparelho, as OS que ela traz abertas, desde que o pedido tenha saído depois do checkout — senão
 * é foto de antes dele. O uuid da OS é único, então olhar as linhas de outro usuário é inofensivo.
 */
export async function esquecerReabertasNoServidor(ordens: { id: string; status: string }[], pedidaEm: Date): Promise<void> {
  const abertas = new Set(ordens.filter((os) => !ENCERRADA.includes(os.status)).map((os) => os.id));
  if (abertas.size === 0) return;
  const db = await getDatabase();
  const linhas = await db.getAllAsync<{ usuario_id: string }>('SELECT usuario_id FROM os_concluidas_local');
  for (const { usuario_id: usuarioId } of linhas) {
    const lista = await ler(usuarioId);
    const resto = lista.filter((e) => !(abertas.has(e.ordemServicoId) && pedidaEm.getTime() > new Date(e.concluidaEm).getTime()));
    if (resto.length !== lista.length) await gravar(usuarioId, resto);
  }
}
