import axios from 'axios';
import type { UltimaCompra } from './api/pedidosVenda';
import type { PedidoVenda, PedidoVendaErp, SituacaoErpPedidoVenda, StatusPedidoVenda, Usuario } from '../types/api';
import { cores } from '../theme';

// Utilitários do Pedido de Venda no app — ver docs/38-PEDIDO-VENDEDOR.md.

// "Modo Vendedor" = perfil com pedidos_venda.criar (§4), numa empresa que contratou o módulo
// (§12 — sem ele a permissão não vale no backend). Sem UserType novo.
export function podeTirarPedido(usuario: Usuario | null): boolean {
  if (!usuario?.empresa?.pedidos_venda_habilitado) return false;
  return usuario.perfil?.permissoes?.includes('pedidos_venda.criar') ?? false;
}

// Modo vendas (docs/120): vendedor numa empresa só de vendas (trade desligado pelo superadmin). O
// app abre na carteira de clientes e esconde lojas, planogramas e o histórico de visitas. Empresa
// com trade e vendas segue no app de hoje, com a aba Pedidos a mais.
export function modoVendas(usuario: Usuario | null): boolean {
  return podeTirarPedido(usuario) && usuario?.empresa?.trade_habilitado === false;
}

// Mesma fórmula do backend (PedidoVendaItem::precoMinimo) — só pra avisar enquanto digita; quem
// decide de verdade se precisa de autorização é o servidor.
export function precoMinimo(precoTabela: number, descontoMaximoPct: number | null | undefined): number {
  return Math.round(precoTabela * (1 - (descontoMaximoPct ?? 0) / 100) * 100) / 100;
}

// Teclado do celular manda vírgula ("10,50"); ponto só é separador de milhar quando há vírgula.
export function numeroDigitado(v: string): number {
  const t = v.trim();
  if (t === '') return Number.NaN;
  return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
}

// Número → texto de campo em pt-BR, sem zeros à toa ("2", "2,5", "10,50" com casas=2 fixas).
export function paraCampo(valor: number, casasFixas?: number): string {
  const texto = casasFixas !== undefined ? valor.toFixed(casasFixas) : String(valor);
  return texto.replace('.', ',');
}

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatarMoeda(valor: number | null | undefined): string {
  return valor === null || valor === undefined || Number.isNaN(valor) ? '—' : moeda.format(valor);
}

export const STATUS_PEDIDO_VENDA: Record<StatusPedidoVenda, { label: string; cor: string; fundo: string }> = {
  RASCUNHO: { label: 'Rascunho', cor: cores.textoSecundario, fundo: cores.divisor },
  PENDENTE_AUTORIZACAO: { label: 'Aguardando autorização', cor: cores.acentoTexto, fundo: cores.acentoClaro },
  APROVADO: { label: 'Aprovado', cor: cores.primaria, fundo: cores.primariaClara },
  CONCLUIDO: { label: 'Concluído', cor: cores.sucesso, fundo: cores.sucessoFundo },
  CANCELADO: { label: 'Cancelado', cor: cores.textoTerciario, fundo: cores.divisor },
};

// docs/118 — situação na fila do ERP. "Importado nº 554120 · Bloqueado" quando houver número e posição.
export const SITUACAO_ERP: Record<SituacaoErpPedidoVenda, { label: string; cor: string; fundo: string }> = {
  AGUARDANDO: { label: 'Aguardando o ERP', cor: cores.primaria, fundo: cores.primariaClara },
  RECEBIDO: { label: 'Recebido pelo ERP', cor: cores.primaria, fundo: cores.primariaClara },
  IMPORTADO: { label: 'No ERP', cor: cores.sucesso, fundo: cores.sucessoFundo },
  ERRO: { label: 'Erro no ERP', cor: cores.erroTexto, fundo: cores.erroFundo },
  CANCELADO_NO_ERP: { label: 'Cancelado no ERP', cor: cores.textoTerciario, fundo: cores.divisor },
};

export function seloErp(erp: PedidoVendaErp | undefined): { label: string; cor: string; fundo: string } | null {
  if (!erp?.situacao) return null;
  const base = SITUACAO_ERP[erp.situacao];
  if (erp.situacao !== 'IMPORTADO') return base;
  const partes = [erp.numero_pedido ? `${base.label} nº ${erp.numero_pedido}` : base.label];
  if (erp.posicao) partes.push(erp.posicao);
  return { ...base, label: partes.join(' · ') };
}

// Primeira mensagem de validação (422) ou `message` do servidor.
export function mensagemErroPedido(err: unknown, padrao: string): string {
  if (axios.isAxiosError<{ message?: string; errors?: Record<string, string[]> }>(err)) {
    if (!err.response) return 'Sem conexão — o pedido precisa de internet para ser salvo.';
    const erros = err.response.data?.errors;
    if (erros) return Object.values(erros)[0]?.[0] ?? padrao;
    return err.response.data?.message ?? padrao;
  }
  return padrao;
}

// "há 5 min", "há 3 h", "há 2 dias" — idade do catálogo salvo no aparelho (pedido sem internet).
export function haQuantoTempo(iso: string, agora: Date = new Date()): string {
  const min = Math.max(0, Math.floor((agora.getTime() - new Date(iso).getTime()) / 60_000));
  if (min < 60) return `há ${min} min`;
  const horas = Math.floor(min / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return `há ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
}

// Itens da última compra que entram no pedido novo. Com a fila do ERP ligada, produto sem código do
// ERP fica de fora (a mesma trava da busca de produto, docs/118 §7).
export function itensParaRepetir(ultima: UltimaCompra, exigeCodigoErp: boolean): UltimaCompra['itens'] {
  return ultima.itens.filter((i) => !exigeCodigoErp || !!i.produto.codigo_externo);
}

// Cópia do pedido para o cliente (docs/120): texto simples, pelo compartilhar do celular
// (WhatsApp, e-mail, SMS). Sem preço mínimo nem desconto — só o que o cliente comprou.
export function textoDoPedidoParaCliente(pedido: PedidoVenda, empresa: string | null | undefined): string {
  const qtd = (q: number) => q.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  const itens = (pedido.itens ?? []).map(
    (i) => `• ${qtd(i.quantidade)} × ${i.produto?.descricao ?? 'Produto'} — ${formatarMoeda(i.preco)} = ${formatarMoeda(i.subtotal)}`,
  );
  return [
    `Pedido${empresa ? ` ${empresa}` : ''}${pedido.erp?.numero_pedido ? ` nº ${pedido.erp.numero_pedido}` : ''}`,
    pedido.ponto_venda?.fantasia ? `Cliente: ${pedido.ponto_venda.fantasia}` : null,
    `Data: ${new Date(pedido.created_at).toLocaleDateString('pt-BR')}`,
    '',
    ...itens,
    '',
    `Total: ${formatarMoeda(pedido.total)}`,
    pedido.observacao ? `Obs.: ${pedido.observacao}` : null,
    pedido.vendedor?.nome ? `Vendedor: ${pedido.vendedor.nome}` : null,
  ]
    .filter((l) => l !== null)
    .join('\n');
}
