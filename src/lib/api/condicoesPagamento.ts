import type { Cobranca, Filial, PlanoPagamento, RegrasComerciais, TipoVenda } from '../../types/api';
import { getDatabase, escrever } from '../db/database';
import { redeComPrazo } from '../redeComPrazo';
import { apiClient } from './client';

// Planos de pagamento e cobranças para escolher no pedido (docs/120). Rede quando há, a última
// lista salva no aparelho quando não há (pedido sem internet).

export interface CondicoesPagamento {
  planos_pagamento: PlanoPagamento[];
  cobrancas: Cobranca[];
  // docs/121 — ausentes na API anterior (e no cache salvo antes dela).
  filiais?: Filial[];
  tipos_venda?: TipoVenda[];
  regras?: RegrasComerciais;
}

async function lerCache(): Promise<CondicoesPagamento | null> {
  const db = await getDatabase();
  const linha = await db.getFirstAsync<{ dados: string }>("SELECT dados FROM condicoes_pagamento WHERE id = 'unico'");
  return linha ? (JSON.parse(linha.dados) as CondicoesPagamento) : null;
}

async function salvar(dados: CondicoesPagamento): Promise<void> {
  await escrever('INSERT OR REPLACE INTO condicoes_pagamento (id, dados, atualizado_em) VALUES (?, ?, ?)', [
    'unico',
    JSON.stringify(dados),
    new Date().toISOString(),
  ]);
}

export async function buscarCondicoesPagamento(): Promise<CondicoesPagamento> {
  return redeComPrazo({
    rede: async () => (await apiClient.get<CondicoesPagamento>('/condicoes-pagamento')).data,
    salvar,
    lerCache,
  });
}
