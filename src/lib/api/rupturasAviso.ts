import { consultaComCache } from '../db/consultasCache';
import { CARTOES_RUPTURA_VAZIO, type RespostaCartoesRuptura } from '../cartoesRuptura';
import { apiClient } from './client';

// Cartões de ruptura do Início do vendedor (docs/177 §D): GET /rupturas/avisos-vendedor. Sem
// internet, a última lista guardada no aparelho (por usuário).

export function buscarCartoesRuptura(usuarioId: string): Promise<RespostaCartoesRuptura> {
  return consultaComCache(`rupturas-avisos:${usuarioId}`, async () => (await apiClient.get<RespostaCartoesRuptura>('/rupturas/avisos-vendedor')).data).catch(
    () => CARTOES_RUPTURA_VAZIO,
  );
}
