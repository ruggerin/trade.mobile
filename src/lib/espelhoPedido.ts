import axios from 'axios';
import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform } from 'react-native';
import type { PedidoVenda } from '../types/api';
import { formatarMoeda, mensagemErroPedido } from './pedidoVenda';

// Espelho do pedido em PDF (docs/135). O PDF é gerado no servidor; o app só pede um link assinado
// (para o cliente: válido por PEDIDO_VENDA_ESPELHO_VALIDADE_DIAS; "Ver espelho": minutos, fora do
// histórico) e manda pelo compartilhar do celular. Sem anexo:
// anexar arquivo exige expo-sharing (APK novo), e esta entrega vai por OTA.

/** "2026-12-13T15:00:00-03:00" → "13/12", no fuso do aparelho. Data inválida = null. */
export function dataCurta(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** "2026-12-23" → "23/12/2026" (data do orçamento, sem fuso). Inválida = null. */
export function dataLonga(data: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(data ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

/** Mensagem curta que acompanha o link do espelho (WhatsApp, e-mail, SMS). */
export function mensagemDoEspelho(
  pedido: PedidoVenda,
  empresa: string | null | undefined,
  link: { url: string; expira_em: string },
): string {
  const validoAte = dataCurta(link.expira_em);
  // Orçamento (docs/176): nunca foi ao ERP; vai o número do Horus e a validade do preço.
  const numero = pedido.orcamento ? pedido.numero : pedido.erp?.numero_pedido;
  const validade = pedido.orcamento ? dataLonga(pedido.orcamento_validade) : null;
  return [
    `${pedido.orcamento ? 'Orçamento' : 'Espelho do pedido'}${empresa ? ` ${empresa}` : ''}${numero ? ` nº ${numero}` : ''}`,
    validade ? `Orçamento válido até ${validade}. Não é pedido.` : null,
    pedido.ponto_venda?.fantasia ? `Cliente: ${pedido.ponto_venda.fantasia}` : null,
    pedido.total !== null ? `Total: ${formatarMoeda(pedido.total)}` : null,
    '',
    link.url,
    validoAte ? `Link válido até ${validoAte}.` : null,
  ]
    .filter((l) => l !== null)
    .join('\n');
}

/** Erro ao gerar o link: sem rede tem texto próprio (o do pedido fala em "salvar"). */
export function mensagemErroEspelho(err: unknown): string {
  if (axios.isAxiosError(err) && !err.response) {
    return 'Sem conexão — o espelho em PDF precisa de internet. Envie o resumo em texto ou tente de novo com rede.';
  }
  return mensagemErroPedido(err, 'Não foi possível gerar o espelho do pedido.');
}

/** Link ainda serve? Reaproveita na mesma folha para não gerar um link novo a cada toque. */
export function linkAindaValido(link: { expira_em: string } | null, agora: Date = new Date()): boolean {
  if (!link) return false;
  const fim = new Date(link.expira_em).getTime();
  // Margem de 1 h: o cliente pode abrir um pouco depois de receber.
  return !Number.isNaN(fim) && fim - agora.getTime() > 60 * 60 * 1000;
}

/**
 * "Ver espelho": no iOS o navegador do app (SFSafariViewController) mostra o PDF. No Android a aba do
 * navegador do app (Custom Tab) não mostra PDF — baixa o arquivo e fica em branco —, então entrega o
 * link ao sistema, que abre no navegador ou no leitor de PDF do aparelho.
 */
export async function abrirEspelhoNoCelular(url: string, so: string = Platform.OS): Promise<void> {
  if (so === 'android') {
    await Linking.openURL(url);
    return;
  }
  await WebBrowser.openBrowserAsync(url);
}

/** Texto de apoio do botão "Ver espelho", conforme o que acontece em cada plataforma. */
export function ajudaVerEspelho(so: string = Platform.OS): string {
  return so === 'android'
    ? 'Abre o PDF para conferir antes. Se o celular baixar o arquivo, toque no aviso de download para abrir.'
    : 'Abre o PDF no navegador para conferir antes.';
}
