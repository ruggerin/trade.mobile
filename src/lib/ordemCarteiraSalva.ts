import * as SecureStore from 'expo-secure-store';
import { ehOrdemCarteira, ORDEM_CARTEIRA_PADRAO, type OrdemCarteira } from './carteiraVendedor';

// A ordem escolhida na carteira fica no aparelho (docs/193 §1): vale na próxima vez que o vendedor
// abrir a carteira, com ou sem internet. Valor desconhecido ou falha de leitura = a ordem de sempre.
const CHAVE = 'carteira_ordem';

export async function lerOrdemCarteira(): Promise<OrdemCarteira> {
  try {
    const v = await SecureStore.getItemAsync(CHAVE);
    return ehOrdemCarteira(v) ? v : ORDEM_CARTEIRA_PADRAO;
  } catch {
    return ORDEM_CARTEIRA_PADRAO;
  }
}

export async function salvarOrdemCarteira(ordem: OrdemCarteira): Promise<void> {
  try {
    await SecureStore.setItemAsync(CHAVE, ordem);
  } catch {
    // Sem gravar, só não lembra na próxima abertura.
  }
}
