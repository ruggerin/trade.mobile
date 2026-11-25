import { cores } from '../theme';
import type { NaoVenda, OrdemServico, PedidoVenda, PontoVenda } from '../types/api';

// Carteira do dia do modo vendas (docs/120): os clientes da rota de hoje primeiro, depois o resto
// da carteira, cada um com o que já aconteceu hoje. "Positivado" = pedido enviado hoje.

export type SituacaoCliente = 'POSITIVADO' | 'NA_FILA' | 'RASCUNHO' | 'NAO_VENDEU' | 'A_VISITAR';

// Rótulo e cor do selo de cada situação (carteira e ficha do cliente).
export const SITUACAO_CLIENTE: Record<SituacaoCliente, { label: string; cor: string; fundo: string }> = {
  POSITIVADO: { label: 'Vendido', cor: cores.sucessoTexto, fundo: cores.sucessoFundo },
  NA_FILA: { label: 'Pedido na fila', cor: cores.acentoTexto, fundo: cores.acentoClaro },
  RASCUNHO: { label: 'Pedido em rascunho', cor: cores.acentoTexto, fundo: cores.acentoClaro },
  NAO_VENDEU: { label: 'Não vendeu', cor: cores.erroTexto, fundo: cores.erroFundo },
  A_VISITAR: { label: 'A visitar', cor: cores.textoSecundario, fundo: cores.divisor },
};

export interface ItemCarteira {
  cliente: PontoVenda;
  situacao: SituacaoCliente;
  // Só para quem está na rota de hoje ("HH:mm", informativo).
  horario: string | null;
  naRota: boolean;
  // A visita de hoje (a mais cedo) — o check-in abre nela.
  ordemServico: OrdemServico | null;
}

export interface CarteiraDoDia {
  rota: ItemCarteira[];
  outros: ItemCarteira[];
  resumo: { naRota: number; positivados: number; naoVendas: number };
}

// `naFila` = clientes com pedido fechado sem internet, ainda no aparelho.
export function situacaoDoCliente(
  clienteId: string,
  pedidosHoje: PedidoVenda[],
  naoVendasHoje: NaoVenda[],
  naFila: ReadonlySet<string> = new Set(),
): SituacaoCliente {
  const pedidos = pedidosHoje.filter((p) => p.ponto_venda?.id === clienteId && p.status !== 'CANCELADO');
  if (pedidos.some((p) => p.status !== 'RASCUNHO')) return 'POSITIVADO';
  if (naFila.has(clienteId)) return 'NA_FILA';
  if (pedidos.length > 0) return 'RASCUNHO';
  if (naoVendasHoje.some((n) => n.ponto_venda?.id === clienteId)) return 'NAO_VENDEU';
  return 'A_VISITAR';
}

export function montarCarteira(dados: {
  clientes: PontoVenda[];
  ordensHoje: OrdemServico[];
  pedidosHoje: PedidoVenda[];
  naoVendasHoje: NaoVenda[];
  naFila?: ReadonlySet<string>;
}): CarteiraDoDia {
  const { clientes, ordensHoje, pedidosHoje, naoVendasHoje, naFila } = dados;
  const porId = new Map(clientes.map((c) => [c.id, c]));

  // Uma linha por cliente, mesmo com duas visitas no dia; vale o horário mais cedo.
  const naRota = new Map<string, OrdemServico>();
  for (const os of ordensHoje) {
    if (os.status === 'CANCELAMENTO_SOLICITADO' || !porId.has(os.ponto_venda.id)) continue;
    const atual = naRota.get(os.ponto_venda.id);
    if (!atual || (os.horario_previsto && (!atual.horario_previsto || os.horario_previsto < atual.horario_previsto))) {
      naRota.set(os.ponto_venda.id, os);
    }
  }

  const item = (cliente: PontoVenda): ItemCarteira => ({
    cliente,
    situacao: situacaoDoCliente(cliente.id, pedidosHoje, naoVendasHoje, naFila),
    horario: naRota.get(cliente.id)?.horario_previsto ?? null,
    naRota: naRota.has(cliente.id),
    ordemServico: naRota.get(cliente.id) ?? null,
  });

  const rota = [...naRota.keys()]
    .map((id) => item(porId.get(id)!))
    .sort((a, b) => (a.horario ?? '99:99').localeCompare(b.horario ?? '99:99') || a.cliente.fantasia.localeCompare(b.cliente.fantasia));
  const outros = clientes
    .filter((c) => !naRota.has(c.id))
    .map(item)
    .sort((a, b) => a.cliente.fantasia.localeCompare(b.cliente.fantasia));

  const todos = [...rota, ...outros];
  return {
    rota,
    outros,
    resumo: {
      naRota: rota.length,
      positivados: todos.filter((i) => i.situacao === 'POSITIVADO').length,
      naoVendas: todos.filter((i) => i.situacao === 'NAO_VENDEU').length,
    },
  };
}
