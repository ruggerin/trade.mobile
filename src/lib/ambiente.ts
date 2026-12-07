import { useSyncExternalStore } from 'react';

// Ambiente da API (chamado #42), para o selo de HOMOLOGAÇÃO. A fonte da verdade é a API: o
// cabeçalho X-Ambiente de cada resposta (gravado pelo apiClient). Antes da primeira resposta (app
// abrindo sem sinal), vale o build: o Horus HML só compila apontando para a homologação (#43).

const PELO_BUILD = (process.env.EXPO_PUBLIC_API_URL ?? '').includes('homolog') ? 'homologacao' : null;

let atual: string | null = PELO_BUILD;
const ouvintes = new Set<() => void>();

export function registrarAmbienteApi(valor: string | undefined | null): void {
  if (!valor || valor === atual) return;
  atual = valor;
  ouvintes.forEach((ouvinte) => ouvinte());
}

function assinar(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
}

export function useAmbienteApi(): string | null {
  return useSyncExternalStore(assinar, () => atual);
}

/** Texto do selo, ou null em produção (e enquanto não se sabe): aí nenhuma tela muda. */
export function textoSeloAmbiente(ambiente: string | null): string | null {
  if (!ambiente || ambiente === 'producao') return null;
  if (ambiente === 'homologacao') return 'HOMOLOGAÇÃO';
  return ambiente.toUpperCase();
}
