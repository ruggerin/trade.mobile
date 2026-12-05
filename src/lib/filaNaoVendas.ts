import axios from 'axios';
import { registrarNaoVenda } from './api/naoVendas';
import { ehErroTransitorio } from './db/database';
import { excluirNaoVendaLocal, listarNaoVendasLocais, marcarNaoVendaLocalComErro } from './db/filaNaoVendas';
import { mensagemErroPedido } from './pedidoVenda';

// Envio dos "não vendeu" feitos sem internet (docs/120), na passada da fila de envio
// (lib/filaEnvio.ts). POST /nao-vendas com o uuid_aparelho: repetir devolve o que já existe.
// Rede caída, 5xx ou sessão expirada: fica para a próxima passada. Recusa de regra (4xx): ERRO.

export interface ResultadoNaoVendas {
  enviadas: number;
  comErro: number;
}

export async function enviarNaoVendasPendentes(usuarioId: string): Promise<ResultadoNaoVendas> {
  const resultado: ResultadoNaoVendas = { enviadas: 0, comErro: 0 };
  for (const n of (await listarNaoVendasLocais(usuarioId)).filter((x) => x.status === 'PENDENTE')) {
    try {
      await registrarNaoVenda(n.payload);
      await excluirNaoVendaLocal(n.id);
      resultado.enviadas++;
    } catch (err) {
      if (ehErroTransitorio(err) || (axios.isAxiosError(err) && err.response?.status === 401)) continue;
      await marcarNaoVendaLocalComErro(n.id, mensagemErroPedido(err, 'O servidor recusou o registro.'));
      resultado.comErro++;
    }
  }
  return resultado;
}
