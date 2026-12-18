import axios from 'axios';
import { concluirReposicao } from './api/reposicoes';
import { ehErroTransitorio } from './db/database';
import { apagarImagemPersistente } from './db/filaRegistros';
import { lerVisitaLocal } from './db/filaVisitas';
import { excluirReposicaoLocal, listarReposicoesLocais, marcarReposicaoLocalComErro } from './db/filaReposicoes';
import { mensagemErroPedido } from './pedidoVenda';

// Envio das reposições concluídas no aparelho (docs/173 §2), na passada da fila de envio
// (lib/filaEnvio.ts), depois das visitas: a visita da reposição já precisa estar no servidor.
// POST /reposicoes/{id}/concluir com o uuid_aparelho: repetir devolve a que já foi gravada.
// Rede caída, 5xx ou sessão expirada: fica para a próxima passada. Recusa de regra (4xx): ERRO.

export interface ResultadoReposicoes {
  enviadas: number;
  comErro: number;
}

export async function enviarReposicoesPendentes(usuarioId: string): Promise<ResultadoReposicoes> {
  const resultado: ResultadoReposicoes = { enviadas: 0, comErro: 0 };
  for (const r of (await listarReposicoesLocais(usuarioId)).filter((x) => x.status === 'PENDENTE')) {
    // A visita ainda não subiu: espera o check-in dela (a conclusão aponta a visita do servidor).
    let visitaId = r.payload.visita_id;
    if (!visitaId && r.visitaLocalId) {
      const visita = await lerVisitaLocal(r.visitaLocalId).catch(() => null);
      if (visita && !visita.servidorId && visita.status !== 'REJEITADA') continue;
      visitaId = visita?.servidorId ?? null;
    }
    try {
      await concluirReposicao(r.reposicaoId, { ...r.payload, visita_id: visitaId }, r.fotoUri);
      await excluirReposicaoLocal(r.id);
      if (r.fotoUri) await apagarImagemPersistente(r.fotoUri, 'enviada_ao_servidor');
      resultado.enviadas++;
    } catch (err) {
      if (ehErroTransitorio(err) || (axios.isAxiosError(err) && err.response?.status === 401)) continue;
      // A reposição sumiu do servidor (pedido apagado no ERP): não há o que repor, sai da fila.
      if (reposicaoSumiuDoServidor(err)) {
        await excluirReposicaoLocal(r.id);
        if (r.fotoUri) await apagarImagemPersistente(r.fotoUri, 'reposicao_removida_no_servidor');
        continue;
      }
      // 404 sem ser do registro (rota que a API ainda não tem, proxy): fica para a próxima passada.
      if (axios.isAxiosError(err) && err.response?.status === 404) continue;
      await marcarReposicaoLocalComErro(r.id, mensagemErroPedido(err, 'O servidor recusou a reposição.'));
      resultado.comErro++;
    }
  }
  return resultado;
}

/**
 * 404 de "a reposição não existe": o Laravel responde "No query results for model [...]" (binding
 * da rota) ou "Recurso não encontrado." (uuid inválido, bootstrap/app.php). Outro 404 (a API ainda
 * não tem a rota /reposicoes — ordem de deploy entre os repositórios —, proxy, página HTML) não pode
 * apagar a reposição concluída nem a foto do aparelho.
 */
export function reposicaoSumiuDoServidor(err: unknown): boolean {
  if (!axios.isAxiosError(err) || err.response?.status !== 404) return false;
  const dados = err.response.data as { message?: unknown } | undefined;
  const mensagem = typeof dados?.message === 'string' ? dados.message : '';
  return mensagem.startsWith('No query results for model') || mensagem === 'Recurso não encontrado.';
}
