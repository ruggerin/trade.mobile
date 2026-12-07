import { apiClient } from './client';

// Clientes novos que o vendedor pediu e ainda não viraram loja (docs/143) aparecem no mapa com o pino
// "Aguardando aprovação" (protótipo V2). Sem o cadastro ligado na empresa a API responde 403: o mapa
// segue sem eles.

export interface CadastroNoMapa {
  id: string;
  fantasia: string;
  bairro: string | null;
  latitude: number;
  longitude: number;
  status_rotulo: string;
}

const EM_ANDAMENTO = ['PENDENTE_APROVACAO', 'APROVADO', 'ENVIADO_ERP', 'ERRO_ERP'];

interface ClientePendenteApi {
  id: string;
  status: string;
  status_rotulo: string;
  fantasia: string | null;
  razao_social: string;
  bairro: string | null;
  latitude: number | null;
  longitude: number | null;
}

export async function listarCadastrosNoMapa(): Promise<CadastroNoMapa[]> {
  try {
    const { data } = await apiClient.get<{ clientes_pendentes: ClientePendenteApi[] }>('/clientes-pendentes');
    return data.clientes_pendentes
      .filter((c) => EM_ANDAMENTO.includes(c.status) && c.latitude != null && c.longitude != null)
      .map((c) => ({ id: c.id, fantasia: c.fantasia || c.razao_social, bairro: c.bairro, latitude: c.latitude!, longitude: c.longitude!, status_rotulo: c.status_rotulo }));
  } catch {
    return [];
  }
}
