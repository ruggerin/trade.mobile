import type { PaginatedMeta, PontoVenda } from '../../types/api';
import { lerPontosVendaCache, salvarPontosVendaCache } from '../db/pontosVendaCache';
import { consultaComCache } from '../db/consultasCache';
import { apiClient } from './client';
import { redeComPrazo } from '../redeComPrazo';

export interface PontosVendaListResponse {
  pontos_venda: PontoVenda[];
  meta: PaginatedMeta;
}

// A API pagina (15 por página se ninguém pedir outro tamanho) e o app precisa da carteira
// INTEIRA — a Agenda monta o mapa de PDVs a partir daqui, e só com a 1ª página qualquer loja
// depois da 15ª (em ordem alfabética) dava "PDV não encontrado". Pede no tamanho máximo que a
// API aceita (`por_pagina` até 200, ver PontoVendaController::index) e segue as páginas até o
// fim.
const POR_PAGINA = 200;

async function buscarTodasAsPaginas(busca?: string): Promise<PontosVendaListResponse> {
  const pontosVenda: PontoVenda[] = [];
  let pagina = 1;
  let meta: PaginatedMeta;
  do {
    const { data } = await apiClient.get<PontosVendaListResponse>('/pontos-venda', {
      params: { ativo: 1, busca: busca || undefined, por_pagina: POR_PAGINA, page: pagina },
    });
    pontosVenda.push(...data.pontos_venda);
    meta = data.meta;
    pagina++;
  } while (pagina <= meta.last_page);

  return {
    pontos_venda: pontosVenda,
    meta: { current_page: 1, last_page: 1, per_page: pontosVenda.length, total: pontosVenda.length },
  };
}

// Cache local (SQLite): sem rede, cai pra última lista sincronizada da carteira do promotor —
// filtra localmente por `busca` pra manter o mesmo comportamento da tela. Guarda tudo, sem página.
export async function listarPontosVenda(busca?: string): Promise<PontosVendaListResponse> {
  return redeComPrazo({
    rede: () => buscarTodasAsPaginas(busca),
    // Só a lista sem filtro é a carteira inteira — salvar o resultado de uma busca sobrescreveria
    // o cache offline com um recorte dele.
    salvar: async (data) => {
      if (!busca) await salvarPontosVendaCache(data.pontos_venda);
    },
    lerCache: async () => {
      const cache = await lerPontosVendaCache();
      const filtrados = busca ? filtrarLocalmente(cache, busca) : cache;
      return {
        pontos_venda: filtrados,
        meta: { current_page: 1, last_page: 1, per_page: filtrados.length, total: filtrados.length },
      };
    },
  });
}

function filtrarLocalmente(pontosVenda: PontoVenda[], busca: string): PontoVenda[] {
  const termo = busca.toLowerCase();
  return pontosVenda.filter(
    (pdv) =>
      pdv.razao_social.toLowerCase().includes(termo) ||
      pdv.fantasia.toLowerCase().includes(termo) ||
      (pdv.bairro?.toLowerCase().includes(termo) ?? false),
  );
}

// Detalhe de uma loja (traz `contratos_ativos` e a fachada mais recente) — online, sem cache próprio:
// a aba Dados cadastrais parte do que a lista já tinha e só complementa quando há rede.
export async function buscarPontoVenda(uuid: string): Promise<PontoVenda> {
  const { data } = await apiClient.get<{ ponto_venda: PontoVenda }>(`/pontos-venda/${uuid}`);
  return data.ponto_venda;
}

// Dias da semana com atendimento (0=domingo…6=sábado) — destaque no check-in
// (docs/45-CHECKIN-ATENDIMENTO-SEMANAL.md). Online-only, sem cache: mesmo raciocínio do
// HistoricoLojaCard, é um dado secundário que pode simplesmente não aparecer offline, sem
// atrapalhar o check-in em si.
export async function buscarAgendaSemanal(uuid: string): Promise<number[]> {
  const { data } = await apiClient.get<{ dias_atendimento: number[] }>(`/pontos-venda/${uuid}/agenda-semanal`);
  return data.dias_atendimento;
}

// O promotor manda a foto da fachada quando a loja ainda não tem uma — o backend recusa (422) se já
// existir, então nunca sobrescreve a foto do admin.
export async function enviarFachadaPromotor(uuid: string, imagemUri: string): Promise<PontoVenda> {
  const nome = imagemUri.split('/').pop() ?? 'fachada.jpg';
  const extensao = /\.(\w+)$/.exec(nome)?.[1]?.toLowerCase();
  const form = new FormData();
  form.append('imagem', {
    uri: imagemUri,
    name: nome,
    type: `image/${extensao === 'jpg' || !extensao ? 'jpeg' : extensao}`,
  } as unknown as Blob);

  const { data } = await apiClient.post<{ ponto_venda: PontoVenda }>(`/pontos-venda/${uuid}/fachada-promotor`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 90_000,
  });
  return data.ponto_venda;
}

// Títulos em aberto do cliente (docs/120 §4.2) — ficha do cliente, aba Financeiro. Só para quem vê
// o crédito; a API devolve 403 para os demais.
export interface TituloCliente {
  codigo_externo: string;
  documento: string | null;
  parcela: string | null;
  emissao: string | null;
  vencimento: string;
  valor: number;
  cobranca: string | null;
  vencido: boolean;
  // docs/150. Opcionais: resposta antiga guardada no cache do aparelho não tem.
  dias_atraso?: number;
  dias_para_vencer?: number;
}

export interface ResumoTitulos {
  aberto: number;
  vencido: number;
  quantidade: number;
  // docs/150, opcionais pelo mesmo motivo.
  vencidos_qtd?: number;
  maior_atraso_dias?: number;
}

export async function buscarTitulosCliente(uuid: string): Promise<{ titulos: TituloCliente[]; resumo: ResumoTitulos }> {
  return consultaComCache(`titulos:${uuid}`, async () =>
    (await apiClient.get<{ titulos: TituloCliente[]; resumo: ResumoTitulos }>(`/pontos-venda/${uuid}/titulos`)).data,
  );
}
