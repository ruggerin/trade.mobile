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

// Os mesmos "em andamento" do servidor (CORRECAO_PEDIDA: devolvido ao vendedor, docs/147).
const EM_ANDAMENTO = ['PENDENTE_APROVACAO', 'CORRECAO_PEDIDA', 'APROVADO', 'ENVIADO_ERP', 'ERRO_ERP'];

interface ClientePendenteApi {
  id: string;
  status: string;
  status_rotulo: string;
  fantasia: string | null;
  razao_social: string;
  bairro: string | null;
  latitude: number | null;
  longitude: number | null;
  // Loja provisória criada pelo cadastro (docs/147): ela já está na carteira e vira pino de cliente.
  loja?: { id: string } | null;
  loja_criada_no_cadastro?: boolean;
}

export async function listarCadastrosNoMapa(): Promise<CadastroNoMapa[]> {
  try {
    const { data } = await apiClient.get<{ clientes_pendentes: ClientePendenteApi[] }>('/clientes-pendentes');
    return data.clientes_pendentes
      .filter((c) => EM_ANDAMENTO.includes(c.status) && !(c.loja_criada_no_cadastro && c.loja) && c.latitude != null && c.longitude != null)
      .map((c) => ({ id: c.id, fantasia: c.fantasia || c.razao_social, bairro: c.bairro, latitude: c.latitude!, longitude: c.longitude!, status_rotulo: c.status_rotulo }));
  } catch {
    return [];
  }
}
