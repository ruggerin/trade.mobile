import { useQuery } from '@tanstack/react-query';
import { consultaComCache } from '../db/consultasCache';
import { leituraParaEnvio, type ConsultaCnpj, type LeituraCartaoCnpj, type StatusClienteNovo } from '../clienteNovo';
import { buscarParametros } from './parametros';
import { apiClient } from './client';

// Cadastro de cliente novo pelo vendedor (docs/147 sobre o contrato do docs/143 §3).

export interface HistoricoClienteNovo {
  status: StatusClienteNovo;
  status_rotulo: string;
  texto: string | null;
  usuario: { id: string; nome: string } | null;
  em: string;
}

export interface ClienteNovo {
  id: string;
  uuid_aparelho: string | null;
  status: StatusClienteNovo;
  status_rotulo: string;
  cnpj: string;
  cnpj_formatado: string;
  razao_social: string;
  fantasia: string | null;
  inscricao_estadual: string | null;
  situacao_cadastral: string | null;
  endereco: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  cep: string | null;
  ponto_referencia: string | null;
  telefone: string | null;
  email: string | null;
  contato_nome: string | null;
  contato_telefone: string | null;
  latitude: number | null;
  longitude: number | null;
  observacao: string | null;
  fachada_url: string | null;
  plano_pagamento: { id: string; descricao: string } | null;
  cobranca: { id: string; descricao: string } | null;
  ramo_atividade: { id: string; descricao: string } | null;
  solicitado_em: string | null;
  decidido_por: { id: string; nome: string } | null;
  decidido_em: string | null;
  motivo_recusa: string | null;
  erp: { codigo_cliente: string | null; mensagem: string | null };
  loja: { id: string; fantasia: string; codigo_externo: string | null } | null;
  // docs/147 — ausentes num servidor sem a migration 2026_12_07_100001.
  recebimento?: { dias?: string[]; das?: string | null; ate?: string | null } | null;
  limite_credito_desejado?: number | null;
  precisao_gps?: number | null;
  motivo_correcao?: string | null;
  loja_criada_no_cadastro?: boolean;
  pedido_liberado?: boolean;
  pode_corrigir?: boolean;
  historico?: HistoricoClienteNovo[];
  // docs/195 — ausentes num servidor sem a migration 2026_12_23_195001.
  rede_loja?: { id: string; descricao: string } | null;
  cartao_cnpj_url?: string | null;
  created_at: string | null;
}

const VERDADEIROS = ['1', 'true', 'sim', 'yes'];

async function parametroLigado(chave: string): Promise<boolean> {
  const p = (await buscarParametros()).find((x) => x.chave === chave);
  return !!p?.ativo && VERDADEIROS.includes(String(p.valor).toLowerCase());
}

/** PEDIDO_VENDA_CADASTRO_CLIENTE (docs/143 §5): ausente/inativo = sem o atalho "Cliente novo". */
export function buscarCadastroClienteLigado(): Promise<boolean> {
  return parametroLigado('PEDIDO_VENDA_CADASTRO_CLIENTE');
}

/** PEDIDO_VENDA_CADASTRO_CLIENTE_ORCAMENTO (docs/147): o cadastro cria a loja para o orçamento. */
export function buscarOrcamentoParaPendente(): Promise<boolean> {
  return parametroLigado('PEDIDO_VENDA_CADASTRO_CLIENTE_ORCAMENTO');
}

/** PEDIDO_VENDA_CADASTRO_REDE (docs/195): o passo Contato pede a rede do cliente. */
export function buscarCadastroRedeLigado(): Promise<boolean> {
  return parametroLigado('PEDIDO_VENDA_CADASTRO_REDE');
}

/** PEDIDO_VENDA_CADASTRO_FOTO_CNPJ (docs/195): "Fotografar cartão CNPJ" no passo CNPJ. */
export function buscarCadastroFotoCnpjLigado(): Promise<boolean> {
  return parametroLigado('PEDIDO_VENDA_CADASTRO_FOTO_CNPJ');
}

/** Redes da empresa para o passo Contato (até 200, só as ativas). Sem internet, a última lista. */
export function listarRedesClienteNovo(): Promise<{ id: string; descricao: string }[]> {
  return consultaComCache('clientes-novos:redes', async () => {
    const { data } = await apiClient.get<{ redes_lojas: { id: string; descricao: string }[] }>('/redes-lojas', { params: { ativo: 1, por_pagina: 200 } });
    return data.redes_lojas.map((r) => ({ id: r.id, descricao: r.descricao }));
  });
}

export async function consultarCnpj(cnpj: string): Promise<ConsultaCnpj> {
  const { data } = await apiClient.get<ConsultaCnpj>(`/clientes-pendentes/cnpj/${cnpj}`, { timeout: 15_000 });
  return data;
}

export async function criarClienteNovo(payload: Record<string, unknown>): Promise<ClienteNovo> {
  const { data } = await apiClient.post<{ cliente_pendente: ClienteNovo }>('/clientes-pendentes', payload, { timeout: 30_000 });
  return data.cliente_pendente;
}

function formFoto(uri: string, campo = 'fachada'): FormData {
  const nome = uri.split('/').pop() ?? `${campo}.jpg`;
  const extensao = /\.(\w+)$/.exec(nome)?.[1]?.toLowerCase();
  const form = new FormData();
  form.append(campo, { uri, name: nome, type: `image/${extensao === 'jpg' || !extensao ? 'jpeg' : extensao}` } as unknown as Blob);
  return form;
}

/**
 * Lê a foto do cartão CNPJ com a IA da empresa (docs/195), antes de preencher. Sem IA no servidor
 * a resposta é `lida: false` e a foto segue só como anexo. Só com internet.
 */
export async function lerCartaoCnpj(uri: string): Promise<LeituraCartaoCnpj> {
  const { data } = await apiClient.post<{ leitura: LeituraCartaoCnpj }>('/clientes-pendentes/ler-cartao-cnpj', formFoto(uri, 'cartao_cnpj'), {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60_000,
  });
  return data.leitura;
}

/** Foto do cartão CNPJ anexada ao cadastro (mesmo fluxo da fachada), com o que a IA leu. */
export async function enviarCartaoCnpjClienteNovo(id: string, uri: string, leitura?: LeituraCartaoCnpj | null): Promise<ClienteNovo> {
  const form = formFoto(uri, 'cartao_cnpj');
  for (const [chave, valor] of Object.entries(leituraParaEnvio(leitura) ?? {})) form.append(`cartao_cnpj_leitura[${chave}]`, valor);
  const { data } = await apiClient.post<{ cliente_pendente: ClienteNovo }>(`/clientes-pendentes/${id}/cartao-cnpj`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 90_000,
  });
  return data.cliente_pendente;
}

export async function enviarFachadaClienteNovo(id: string, uri: string): Promise<ClienteNovo> {
  const { data } = await apiClient.post<{ cliente_pendente: ClienteNovo }>(`/clientes-pendentes/${id}/fachada`, formFoto(uri), {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 90_000,
  });
  return data.cliente_pendente;
}

/** Correção pedida pelo escritório (docs/147): só com internet. A foto nova, se houver, vai junto. */
export async function corrigirClienteNovo(id: string, payload: Record<string, unknown>, fotoUri?: string | null): Promise<ClienteNovo> {
  const { data } = await apiClient.post<{ cliente_pendente: ClienteNovo }>(`/clientes-pendentes/${id}/corrigir`, payload, { timeout: 30_000 });
  if (fotoUri) return enviarFachadaClienteNovo(id, fotoUri);
  return data.cliente_pendente;
}

/** Meus cadastros (o vendedor só vê os seus). Sem internet, a última lista guardada. */
export function listarMeusClientesNovos(): Promise<ClienteNovo[]> {
  return consultaComCache('clientes-novos:meus', async () => {
    const { data } = await apiClient.get<{ clientes_pendentes: ClienteNovo[] }>('/clientes-pendentes');
    return data.clientes_pendentes;
  });
}

export function buscarClienteNovo(id: string): Promise<ClienteNovo> {
  return consultaComCache(`clientes-novos:${id}`, async () => {
    const { data } = await apiClient.get<{ cliente_pendente: ClienteNovo }>(`/clientes-pendentes/${id}`);
    return data.cliente_pendente;
  });
}

/** Ramos de atividade da empresa (vêm do ERP), para o passo Contato. Até 5 páginas. */
export function listarRamosAtividade(): Promise<{ id: string; descricao: string }[]> {
  return consultaComCache('clientes-novos:ramos', async () => {
    const ramos: { id: string; descricao: string }[] = [];
    for (let pagina = 1; pagina <= 5; pagina++) {
      const { data } = await apiClient.get<{ ramos_atividade: { id: string; descricao: string }[]; meta?: { last_page?: number } }>('/ramos-atividade', {
        params: { ativo: 1, page: pagina },
      });
      ramos.push(...data.ramos_atividade.map((r) => ({ id: r.id, descricao: r.descricao })));
      if (!data.meta?.last_page || pagina >= data.meta.last_page) break;
    }
    return ramos;
  });
}

/**
 * O cadastro ainda não aprovado que criou esta loja (decisão 1: só orçamento até aprovar), da
 * lista "meus cadastros" guardada no aparelho. null = loja normal.
 */
export function useCadastroPendenteDaLoja(lojaId: string | undefined, habilitado: boolean): ClienteNovo | null {
  const query = useQuery({
    queryKey: ['clientes-novos', 'meus'],
    queryFn: listarMeusClientesNovos,
    enabled: !!lojaId && habilitado,
    retry: false,
  });
  if (!lojaId) return null;
  return query.data?.find((c) => c.loja?.id === lojaId && c.pedido_liberado === false) ?? null;
}
