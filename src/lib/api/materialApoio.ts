import { limparArquivosAntigos } from '../arquivoMaterial';
import { consultaComCache } from '../db/consultasCache';
import type { MaterialApoio, RespostaMaterialApoio } from '../materialApoio';
import { apiClient } from './client';

// Material de apoio do app (tarefa #604). A lista inteira fica guardada no aparelho por usuário:
// abre sem internet, e o que já foi baixado abre também.

export function chaveListaMaterial(usuarioId: string): string {
  return `material-apoio:${usuarioId}`;
}

export function buscarListaMaterial(usuarioId: string): Promise<RespostaMaterialApoio> {
  return consultaComCache(chaveListaMaterial(usuarioId), async () => {
    const { data } = await apiClient.get<RespostaMaterialApoio>('/material-apoio/app');
    const resposta: RespostaMaterialApoio = { habilitado: Boolean(data.habilitado), pastas: data.pastas ?? [], materiais: data.materiais ?? [] };
    // Só com a lista que veio do servidor: apaga versões antigas e o que saiu do público.
    void limparArquivosAntigos(resposta.materiais).catch(() => {});
    return resposta;
  });
}

/** `em` = hora em que a pessoa leu no aparelho; `versao` = a do arquivo que ela abriu. */
export async function marcarMaterialLido(id: string, em: string, versao: number): Promise<MaterialApoio> {
  const { data } = await apiClient.post<{ material: MaterialApoio }>(`/material-apoio/app/${id}/lido`, { em, versao });
  return data.material;
}

export async function confirmarMaterial(id: string, em: string, versao: number): Promise<MaterialApoio> {
  const { data } = await apiClient.post<{ material: MaterialApoio }>(`/material-apoio/app/${id}/confirmar`, { em, versao });
  return data.material;
}
