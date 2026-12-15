import axios from 'axios';
import { dataLocal } from '../acompanhamentos';
import { lerConsultaCache, salvarConsultaCache } from '../db/consultasCache';
import { listarNaoVendasLocais } from '../db/filaNaoVendas';
import { listarPedidosLocais } from '../db/filaPedidosVenda';
import type { AtendimentoNaFila, MarcaLocal, MarcasLocais, RespostaPrioridades } from '../prioridades';
import { redeComPrazo } from '../redeComPrazo';
import { apiClient } from './client';

// Prioridades de hoje (docs/172 §2): GET /carteira/prioridade (docs/144). A lista é calculada no
// servidor com o histórico de compras; o aparelho guarda a última resposta (por usuário) e, sem
// internet, mostra ela com a hora em que foi calculada (decisão 5 do protótipo).

/** O app pede tudo de uma vez (docs/144 §6: limite 200, pagina pouco). */
export const LIMITE_PRIORIDADES = 200;

function chave(usuarioId: string): string {
  return `prioridades:${usuarioId}`;
}

function chaveMarcas(usuarioId: string, dia: string): string {
  return `prioridades-marcas:${usuarioId}:${dia}`;
}

export type ResultadoPrioridades = { ligada: true; dados: RespostaPrioridades | null } | { ligada: false; dados: null };

/**
 * Rede com prazo e cache. `ligada: false` quando o servidor diz que o recurso está desligado
 * (CARTEIRA_PRIORIZADA_DESLIGADA): o bloco some. Sem rede e sem lista guardada: `dados: null`.
 */
export async function buscarPrioridades(usuarioId: string): Promise<ResultadoPrioridades> {
  const lerCache = () => lerConsultaCache<RespostaPrioridades>(chave(usuarioId));
  try {
    const dados = await redeComPrazo({
      rede: async () => (await apiClient.get<RespostaPrioridades>('/carteira/prioridade', { params: { limite: LIMITE_PRIORIDADES } })).data,
      // Guardada já marcada: quem ler o cache sabe que é a lista do aparelho.
      salvar: (d) => salvarConsultaCache(chave(usuarioId), { ...d, do_aparelho: true }),
      lerCache,
    });
    return { ligada: true, dados };
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 403 && (err.response.data as { codigo?: string } | undefined)?.codigo === 'CARTEIRA_PRIORIZADA_DESLIGADA') {
      return { ligada: false, dados: null };
    }
    if (axios.isAxiosError(err) && err.response) throw err;
    return { ligada: true, dados: await lerCache().catch(() => null) };
  }
}

export async function lerMarcas(usuarioId: string, dia = dataLocal(new Date())): Promise<MarcasLocais> {
  return (await lerConsultaCache<MarcasLocais>(chaveMarcas(usuarioId, dia)).catch(() => null)) ?? {};
}

/** "Não atendeu", "Ligar mais tarde" ou "Encaixar na rota": só no aparelho, só hoje. null = desfaz. */
export async function marcarCliente(usuarioId: string, clienteId: string, marca: MarcaLocal['tipo'] | null): Promise<MarcasLocais> {
  const dia = dataLocal(new Date());
  const marcas = await lerMarcas(usuarioId, dia);
  if (marca) marcas[clienteId] = { tipo: marca, em: new Date().toISOString() };
  else delete marcas[clienteId];
  await salvarConsultaCache(chaveMarcas(usuarioId, dia), marcas);
  return marcas;
}

/** Pedido e não venda feitos hoje no aparelho e ainda na fila: o cliente já foi atendido. */
export async function atendimentosNaFila(usuarioId: string, dia = dataLocal(new Date())): Promise<Record<string, AtendimentoNaFila>> {
  const out: Record<string, AtendimentoNaFila> = {};
  const [pedidos, naoVendas] = await Promise.all([listarPedidosLocais(usuarioId).catch(() => []), listarNaoVendasLocais(usuarioId).catch(() => [])]);
  for (const n of naoVendas) if (n.status === 'PENDENTE' && dataLocal(new Date(n.payload.registrado_em)) === dia) out[n.cliente.id] = 'NAO_VENDA';
  for (const p of pedidos) if (p.status === 'PENDENTE' && dataLocal(new Date(p.criadoEm)) === dia) out[p.pontoVenda.id] = 'PEDIDO';
  return out;
}
