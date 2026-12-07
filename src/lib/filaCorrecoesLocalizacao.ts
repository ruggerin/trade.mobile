import axios from 'axios';
import { pedirCorrecaoLocalizacao } from './api/correcoesLocalizacao';
import { ehErroTransitorio } from './db/database';
import { excluirCorrecaoLocal, listarCorrecoesLocais, marcarCorrecaoLocalComErro } from './db/filaCorrecoesLocalizacao';
import { mensagemErroPedido } from './pedidoVenda';

// Envio das correções de localização feitas sem internet (docs/151), na passada da fila de envio
// (lib/filaEnvio.ts). POST com o uuid_aparelho: repetir devolve o que já existe. Rede caída, 5xx
// ou sessão expirada: fica para a próxima passada. Recusa (4xx, inclusive 409 = a loja já tem uma
// correção aguardando): ERRO, com a mensagem do servidor na ficha do cliente.

export interface ResultadoCorrecoes {
  enviadas: number;
  comErro: number;
}

export async function enviarCorrecoesPendentes(usuarioId: string): Promise<ResultadoCorrecoes> {
  const resultado: ResultadoCorrecoes = { enviadas: 0, comErro: 0 };
  for (const c of (await listarCorrecoesLocais(usuarioId)).filter((x) => x.status === 'PENDENTE')) {
    try {
      await pedirCorrecaoLocalizacao(c.pontoVendaId, c.payload);
      await excluirCorrecaoLocal(c.id);
      resultado.enviadas++;
    } catch (err) {
      if (ehErroTransitorio(err) || (axios.isAxiosError(err) && err.response?.status === 401)) continue;
      await marcarCorrecaoLocalComErro(c.id, mensagemErroPedido(err, 'O servidor recusou a correção.'));
      resultado.comErro++;
    }
  }
  return resultado;
}
