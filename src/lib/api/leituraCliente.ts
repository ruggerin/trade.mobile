import { lerConsultaCache, salvarConsultaCache } from '../db/consultasCache';
import { redeComPrazo } from '../redeComPrazo';
import { apiClient } from './client';
import type { ProdutoFicha } from './fichaCliente';
import { buscarParametros } from './parametros';

// Leitura comercial do cliente na ficha do vendedor (docs/188): comprado no ano × ano passado,
// evolução das compras em 12 meses, "Clientes parecidos compram" e a execução do trade na loja.
// GET /pontos-venda/{uuid}/leitura-cliente, atrás de CLIENTE_LEITURA_COMERCIAL_APP. Sem internet, a
// ficha mostra a última leitura guardada no aparelho com a data em que ela foi feita.

export const CHAVE_LEITURA_CLIENTE = 'CLIENTE_LEITURA_COMERCIAL_APP';
/** O supervisor também vê a leitura dos clientes da equipe (docs/203); só vale com a do app ligada. */
export const CHAVE_LEITURA_SUPERVISOR = 'CLIENTE_LEITURA_COMERCIAL_SUPERVISOR';

/** Variação do docs/183: % só quando a base passa do mínimo; abaixo, diferença em R$. */
export type Variacao = { tipo: 'pct' | 'diferenca'; valor: number } | null;

export interface CompradoNoAno {
  ano: number;
  de: string;
  ate: string;
  anterior_de: string;
  anterior_ate: string;
  /** null = o ERP ainda não manda dados (nunca zero inventado). */
  atual: number | null;
  /** O ERP começou a mandar dados depois de 1º/jan: `atual` só soma desta data (AAAA-MM-DD) em diante. */
  parcial_desde?: string | null;
  /** null = o ERP não mandava dados no começo da janela do ano passado. */
  anterior: number | null;
  minimo_pct: number;
  variacao: Variacao;
}

export interface MesCompras {
  mes: string;
  rotulo: string;
  valor: number | null;
  ano_anterior: number | null;
  /** O mês do primeiro dado do ERP, que não começa no dia 1º: só parte do mês. Opcionais: cache antigo não tem. */
  parcial?: boolean;
  ano_anterior_parcial?: boolean;
}

export interface ItemParecido {
  descricao: string;
  lojas: number;
  parecidas_pct: number;
  situacao: 'parou' | 'nunca' | 'fora_do_mix';
  /** Sem produto no cadastro (só o código do ERP): sem "+". */
  produto: (ProdutoFicha & { vendavel?: boolean }) | null;
}

export interface ParecidosCompram {
  criterio: 'classe_ramo' | 'classe' | 'empresa';
  total_parecidas: number;
  abaixo_do_minimo: boolean;
  rede_compra_pct: number;
  total_produtos: number;
  itens: ItemParecido[];
}

export interface ExecucaoTrade {
  ultima_visita: { em: string; dias: number; promotor: string | null } | null;
  rupturas_abertas: number;
  outros_alertas_abertos: number;
  dias: number;
  presenca_mix_pct: number | null;
}

export interface LeituraCliente {
  gerado_em: string;
  fuso: string;
  faturamento_desde: string | null;
  ano: CompradoNoAno;
  meses: MesCompras[];
  parecidos: ParecidosCompram;
  /** null = empresa sem trade. */
  trade: ExecucaoTrade | null;
  /**
   * Só na leitura do supervisor (docs/203): os RCAs ativos da equipe que atendem o cliente (nome do
   * usuário do app ou, sem ele, o do ERP). Ausente = a leitura é do próprio vendedor.
   */
  vendedores_responsaveis?: string[];
  /** Só no app: veio do aparelho (sem rede ou rede lenta), não do servidor agora. */
  doCache?: boolean;
}

export async function buscarLeituraCliente(pontoVendaUuid: string): Promise<LeituraCliente> {
  const chave = `leitura-cliente:${pontoVendaUuid}`;
  return redeComPrazo<LeituraCliente>({
    rede: async () => (await apiClient.get<{ leitura: LeituraCliente }>(`/pontos-venda/${pontoVendaUuid}/leitura-cliente`)).data.leitura,
    salvar: (dados) => salvarConsultaCache(chave, dados),
    lerCache: async () => {
      const cache = await lerConsultaCache<LeituraCliente>(chave);
      return cache && { ...cache, doCache: true };
    },
  });
}

const VERDADEIROS = ['1', 'true', 'sim', 'yes'];

export const CHAVE_ATALHO_FINANCEIRO = 'CLIENTE_ATALHO_FINANCEIRO';

/** Atalho Financeiro na ficha (docs/195). Padrão desligado: ausente (servidor antigo), inativo ou falso = sem o cartão. */
export async function buscarAtalhoFinanceiroHabilitado(): Promise<boolean> {
  const parametro = (await buscarParametros()).find((p) => p.chave === CHAVE_ATALHO_FINANCEIRO);
  return !!parametro && parametro.ativo && VERDADEIROS.includes(parametro.valor.trim().toLowerCase());
}

function ligado(parametros: Awaited<ReturnType<typeof buscarParametros>>, chave: string): boolean {
  const parametro = parametros.find((p) => p.chave === chave);
  return !!parametro && parametro.ativo && VERDADEIROS.includes(parametro.valor.trim().toLowerCase());
}

/** Padrão desligado: ausente (servidor antigo), inativo ou falso = a ficha fica como antes. */
export async function buscarLeituraClienteHabilitada(): Promise<boolean> {
  return ligado(await buscarParametros(), CHAVE_LEITURA_CLIENTE);
}

/**
 * Leitura do supervisor (docs/203): os dois parâmetros ligados. Padrão desligado: ausente (servidor
 * antigo), inativo ou falso = como antes.
 */
export async function buscarLeituraSupervisorHabilitada(): Promise<boolean> {
  const parametros = await buscarParametros();
  return ligado(parametros, CHAVE_LEITURA_CLIENTE) && ligado(parametros, CHAVE_LEITURA_SUPERVISOR);
}
