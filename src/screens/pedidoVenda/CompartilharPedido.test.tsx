// docs/135 — "Enviar cópia ao cliente". No iOS, abrir o compartilhar/navegador enquanto o Modal da folha
// ainda está fechando faz o compartilhar não aparecer e a promessa não voltar; a folha ficava com os
// botões travados. Agora a ação só roda depois que a folha fecha (onDismiss ou, na falta dele, um
// tempo de espera), e o "carregando" não depende do compartilhar voltar.

jest.mock('../../lib/api/pedidosVenda', () => ({ gerarLinkEspelho: jest.fn() }));
jest.mock('../../lib/network', () => ({ useEstaOnline: () => true }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({ type: 'dismiss' })) }));
// #585: parâmetro do anexo e o módulo nativo do compartilhar (expo-sharing) sob controle do teste.
const mockPdfAnexo = jest.fn(async () => false);
jest.mock('../../lib/api/parametros', () => ({ buscarPedidoPdfAnexo: () => mockPdfAnexo() }));
const mockModulo = { disponivel: false };
const mockSharing = { shareAsync: jest.fn(async () => {}) };
const mockBaixar = jest.fn(async (_url: string, _nome: string): Promise<string | null> => 'file:///cache/pdf-compartilhar/Pedido-554120-Mercado-Bom-Preco.pdf');
jest.mock('../../lib/anexoPdf', () => {
  const real = jest.requireActual('../../lib/anexoPdf');
  return {
    ...real,
    compartilharArquivoDisponivel: () => mockModulo.disponivel,
    carregarSharing: () => (mockModulo.disponivel ? mockSharing : null),
    baixarPdfParaCompartilhar: (url: string, nome: string) => mockBaixar(url, nome),
  };
});

import * as WebBrowser from 'expo-web-browser';
import { Alert, Linking, Modal, Share, Text } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { gerarLinkEspelho } from '../../lib/api/pedidosVenda';
import { abrirEspelhoNoCelular, ajudaVerEspelho } from '../../lib/espelhoPedido';
import type { PedidoVenda } from '../../types/api';
import { _esquecerAnexoParaTeste, AVISO_FALHA_ANEXO, CompartilharPedido, ESPERA_FECHAR_FOLHA_MS } from './CompartilharPedido';

const gerar = gerarLinkEspelho as jest.Mock;
const LINK = { url: 'https://api.exemplo.com.br/api/espelhos/pedido/p1?expires=1&signature=x', expira_em: '2099-12-13T15:00:00-03:00', validade_dias: 7, nome_arquivo: 'pedido-554120.pdf' };

const pedido = {
  id: 'p1',
  status: 'APROVADO',
  erp: { situacao: 'IMPORTADO', numero_pedido: '554120', mensagem: null, posicao: null, pedido: null },
  ponto_venda: { id: 'l', fantasia: 'Mercado Bom Preço', razao_social: null, cnpj: null },
  total: 1234.5,
  itens: [],
  observacao: null,
  created_at: '2026-12-06T10:00:00-03:00',
} as unknown as PedidoVenda;

let share: jest.SpyInstance;
let alerta: jest.SpyInstance;

beforeEach(() => {
  jest.useRealTimers();
  gerar.mockReset().mockResolvedValue(LINK);
  share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
  alerta = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  (WebBrowser.openBrowserAsync as jest.Mock).mockClear();
});

afterEach(() => {
  share.mockRestore();
  alerta.mockRestore();
});

// A tela: abre e fecha a folha como o PedidoVendaScreen (estado "compartilhando").
function montar(doc: PedidoVenda = pedido) {
  const onFechar = jest.fn();
  let arvore!: ReactTestRenderer;
  const render = (visivel: boolean) => (
    <CompartilharPedido visivel={visivel} pedido={doc} empresa="Boa Mesa" onFechar={onFechar} />
  );
  act(() => {
    arvore = create(render(true));
  });
  return {
    onFechar,
    arvore,
    setVisivel: (v: boolean) => act(() => arvore.update(render(v))),
  };
}

function botao(arvore: ReactTestRenderer, rotulo: string): ReactTestInstance {
  const texto = arvore.root.findAll((n) => n.type === Text && n.props.children === rotulo)[0];
  if (!texto) throw new Error(`sem o botão ${rotulo}`);
  let n: ReactTestInstance | null = texto;
  while (n && !(n.props.onPress && n.props.accessibilityRole === 'button')) n = n.parent;
  if (!n) throw new Error(`sem o botão ${rotulo}`);
  return n;
}

async function tocar(arvore: ReactTestRenderer, rotulo: string) {
  await act(async () => {
    botao(arvore, rotulo).props.onPress();
  });
}

const terminarDeFechar = (arvore: ReactTestRenderer) => act(() => arvore.root.findByType(Modal).props.onDismiss());

describe('Enviar cópia ao cliente (docs/135)', () => {
  it('iOS: só abre o compartilhar depois que a folha terminou de fechar', async () => {
    const t = montar();
    await tocar(t.arvore, 'Enviar espelho em PDF');

    expect(gerar).toHaveBeenCalledWith('p1', 'compartilhar');
    expect(t.onFechar).toHaveBeenCalledTimes(1);
    expect(share).not.toHaveBeenCalled(); // folha ainda descendo

    t.setVisivel(false);
    expect(share).not.toHaveBeenCalled();

    terminarDeFechar(t.arvore);
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0][0].message).toContain(LINK.url);

    terminarDeFechar(t.arvore); // um segundo aviso não compartilha de novo
    expect(share).toHaveBeenCalledTimes(1);
  });

  it('iOS: se o Modal não avisar o fim do fechamento, abre depois da animação', async () => {
    jest.useFakeTimers();
    const t = montar();
    await tocar(t.arvore, 'Enviar resumo em texto');
    t.setVisivel(false);
    expect(share).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(ESPERA_FECHAR_FOLHA_MS);
    });
    expect(share).toHaveBeenCalledTimes(1);
    terminarDeFechar(t.arvore); // aviso atrasado não repete
    expect(share).toHaveBeenCalledTimes(1);
  });

  it('compartilhar que nunca volta não deixa a folha travada ao reabrir', async () => {
    share.mockReturnValue(new Promise(() => {})); // o iOS não chamou o retorno
    const t = montar();
    await tocar(t.arvore, 'Enviar espelho em PDF');
    t.setVisivel(false);
    terminarDeFechar(t.arvore);
    expect(share).toHaveBeenCalledTimes(1);

    t.setVisivel(true);
    const b = botao(t.arvore, 'Enviar espelho em PDF');
    expect(b.props.disabled).toBe(false);
    await tocar(t.arvore, 'Enviar espelho em PDF');
    expect(t.onFechar).toHaveBeenCalledTimes(2);
    expect(gerar).toHaveBeenCalledTimes(1); // reaproveita o link ainda válido
  });

  it('erro do compartilhar depois de fechar aparece num alerta (a folha já fechou)', async () => {
    share.mockRejectedValue(new Error('falhou'));
    const t = montar();
    await tocar(t.arvore, 'Enviar espelho em PDF');
    t.setVisivel(false);
    await act(async () => {
      t.arvore.root.findByType(Modal).props.onDismiss();
    });
    expect(alerta).toHaveBeenCalledTimes(1);
    expect(alerta.mock.calls[0][0]).toBe('Enviar cópia ao cliente');
    expect(alerta.mock.calls[0][1]).toBe('Não foi possível gerar o espelho do pedido.');
  });

  it('erro ao gerar o link fica na folha aberta e não abre nada', async () => {
    gerar.mockRejectedValue(new Error('500'));
    const t = montar();
    await tocar(t.arvore, 'Enviar espelho em PDF');
    expect(t.onFechar).not.toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();
    expect(t.arvore.root.findAll((n) => n.type === Text && n.props.children === 'Não foi possível gerar o espelho do pedido.').length).toBeGreaterThan(0);
    expect(botao(t.arvore, 'Enviar espelho em PDF').props.disabled).toBe(false);
  });

  it('"Ver espelho" abre o navegador só depois de fechar a folha', async () => {
    const t = montar();
    await tocar(t.arvore, 'Ver espelho');
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
    t.setVisivel(false);
    terminarDeFechar(t.arvore);
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(LINK.url);
  });

  it('"Ver espelho" pede o link com finalidade "ver" (não registra envio no histórico)', async () => {
    const t = montar();
    await tocar(t.arvore, 'Ver espelho');
    expect(gerar).toHaveBeenCalledTimes(1);
    expect(gerar).toHaveBeenCalledWith('p1', 'ver');
  });

  it('o link de "Ver espelho" não é reaproveitado para enviar ao cliente', async () => {
    const t = montar();
    await tocar(t.arvore, 'Ver espelho');
    t.setVisivel(false);
    terminarDeFechar(t.arvore);
    t.setVisivel(true);
    await tocar(t.arvore, 'Enviar espelho em PDF');
    expect(gerar.mock.calls).toEqual([['p1', 'ver'], ['p1', 'compartilhar']]);
  });

  it('depois de enviar, "Ver espelho" usa o mesmo link (já está no histórico)', async () => {
    const t = montar();
    await tocar(t.arvore, 'Enviar espelho em PDF');
    t.setVisivel(false);
    terminarDeFechar(t.arvore);
    t.setVisivel(true);
    await tocar(t.arvore, 'Ver espelho');
    expect(gerar.mock.calls).toEqual([['p1', 'compartilhar']]);
    t.setVisivel(false);
    terminarDeFechar(t.arvore);
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(LINK.url);
  });
});

describe('"Ver espelho" por plataforma', () => {
  it('Android entrega o link ao sistema (a aba do navegador do app baixa o PDF e fica em branco)', async () => {
    const abrir = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await abrirEspelhoNoCelular(LINK.url, 'android');
    expect(abrir).toHaveBeenCalledWith(LINK.url);
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
    abrir.mockRestore();
  });

  it('iOS abre no navegador do app, que mostra o PDF', async () => {
    const abrir = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await abrirEspelhoNoCelular(LINK.url, 'ios');
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(LINK.url);
    expect(abrir).not.toHaveBeenCalled();
    abrir.mockRestore();
  });

  it('texto de apoio avisa no Android que o arquivo pode ser baixado', () => {
    expect(ajudaVerEspelho('android')).toContain('aviso de download');
    expect(ajudaVerEspelho('ios')).toBe('Abre o PDF no navegador para conferir antes.');
  });
});

describe('Anexo do PDF no compartilhar (#585, PEDIDO_VENDA_PDF_ANEXO)', () => {
  const ARQUIVO = 'file:///cache/pdf-compartilhar/Pedido-554120-Mercado-Bom-Preco.pdf';

  beforeEach(() => {
    _esquecerAnexoParaTeste();
    mockPdfAnexo.mockReset().mockResolvedValue(true);
    mockModulo.disponivel = true;
    mockSharing.shareAsync.mockClear();
    mockBaixar.mockReset().mockResolvedValue(ARQUIVO);
  });

  async function montarComParametro(doc: PedidoVenda = pedido) {
    const t = montar(doc);
    await act(async () => {}); // parâmetro lido do cache/servidor
    return t;
  }

  function textos(arvore: ReactTestRenderer): string[] {
    return arvore.root.findAllByType(Text).map((n) => String(n.props.children));
  }

  it('ligado: baixa o PDF com nome legível e abre o compartilhar com o arquivo depois que a folha fecha', async () => {
    const t = await montarComParametro();
    expect(textos(t.arvore)).toContain('Manda o arquivo PDF pelo WhatsApp, e-mail ou outro aplicativo.');

    await tocar(t.arvore, 'Enviar espelho em PDF');
    expect(gerar).toHaveBeenCalledWith('p1', 'compartilhar');
    expect(mockBaixar).toHaveBeenCalledWith(LINK.url, 'Pedido-554120-Mercado-Bom-Preco.pdf');
    expect(mockSharing.shareAsync).not.toHaveBeenCalled();

    t.setVisivel(false);
    terminarDeFechar(t.arvore);
    await act(async () => {});
    expect(mockSharing.shareAsync).toHaveBeenCalledWith(ARQUIVO, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Enviar espelho do pedido' });
    expect(share).not.toHaveBeenCalled();
  });

  it('falha no download: avisa e manda o link como hoje', async () => {
    mockBaixar.mockResolvedValue(null);
    alerta.mockImplementation((_t, _m, botoes) => botoes?.[0]?.onPress?.());
    const t = await montarComParametro();
    await tocar(t.arvore, 'Enviar espelho em PDF');
    t.setVisivel(false);
    terminarDeFechar(t.arvore);
    await act(async () => {});

    expect(alerta).toHaveBeenCalledWith('Enviar cópia ao cliente', AVISO_FALHA_ANEXO, expect.any(Array), { cancelable: false });
    expect(mockSharing.shareAsync).not.toHaveBeenCalled();
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0][0].message).toContain(LINK.url);
  });

  it('o compartilhar do sistema falha com o arquivo: cai no link', async () => {
    mockSharing.shareAsync.mockRejectedValueOnce(new Error('nativo'));
    const t = await montarComParametro();
    await tocar(t.arvore, 'Enviar espelho em PDF');
    t.setVisivel(false);
    terminarDeFechar(t.arvore);
    await act(async () => {});
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0][0].message).toContain(LINK.url);
  });

  it('parâmetro desligado (padrão): só o link, sem baixar', async () => {
    mockPdfAnexo.mockResolvedValue(false);
    const t = await montarComParametro();
    expect(textos(t.arvore)).toContain('Manda um link do PDF pelo WhatsApp, e-mail ou SMS.');
    await tocar(t.arvore, 'Enviar espelho em PDF');
    t.setVisivel(false);
    terminarDeFechar(t.arvore);
    expect(mockBaixar).not.toHaveBeenCalled();
    expect(share).toHaveBeenCalledTimes(1);
  });

  it('APK antigo sem o módulo nativo: ligado mas manda o link, sem aviso', async () => {
    mockModulo.disponivel = false;
    const t = await montarComParametro();
    expect(textos(t.arvore)).toContain('Manda um link do PDF pelo WhatsApp, e-mail ou SMS.');
    await tocar(t.arvore, 'Enviar espelho em PDF');
    t.setVisivel(false);
    terminarDeFechar(t.arvore);
    expect(mockBaixar).not.toHaveBeenCalled();
    expect(alerta).not.toHaveBeenCalled();
    expect(share).toHaveBeenCalledTimes(1);
  });

  it('"Ver espelho" não baixa nada', async () => {
    const t = await montarComParametro();
    await tocar(t.arvore, 'Ver espelho');
    expect(mockBaixar).not.toHaveBeenCalled();
  });
  it('orçamento: arquivo "Orcamento-<número na empresa>-…" e título de orçamento, como o PDF da API', async () => {
    const orcamento = { ...pedido, numero: 1234, orcamento: true, orcamento_validade: '2026-12-20', erp: null } as unknown as PedidoVenda;
    const t = await montarComParametro(orcamento);
    await tocar(t.arvore, 'Enviar espelho em PDF');
    expect(mockBaixar).toHaveBeenCalledWith(LINK.url, 'Orcamento-1234-Mercado-Bom-Preco.pdf');
    t.setVisivel(false);
    terminarDeFechar(t.arvore);
    await act(async () => {});
    expect(mockSharing.shareAsync).toHaveBeenCalledWith(ARQUIVO, expect.objectContaining({ dialogTitle: 'Enviar espelho do orçamento' }));
  });

  it('desistiu durante o download: fechar não manda nada; a folha reaberta não fica travada nem fecha sozinha', async () => {
    let terminar!: (v: string | null) => void;
    mockBaixar.mockImplementation(() => new Promise((ok) => (terminar = ok)));
    const t = await montarComParametro();
    await tocar(t.arvore, 'Enviar espelho em PDF');
    expect(botao(t.arvore, 'Enviar resumo em texto').props.disabled).toBe(true);

    t.setVisivel(false); // Voltar durante o "Baixando…"
    terminarDeFechar(t.arvore);
    await act(async () => {});
    expect(share).not.toHaveBeenCalled();

    t.setVisivel(true); // reabre para mandar o resumo
    expect(botao(t.arvore, 'Enviar resumo em texto').props.disabled).toBe(false);

    await act(async () => terminar(ARQUIVO)); // o download abandonado termina
    expect(t.onFechar).not.toHaveBeenCalled();
    t.setVisivel(false);
    terminarDeFechar(t.arvore);
    await act(async () => {});
    expect(mockSharing.shareAsync).not.toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();
  });

  it('folha reaberta já começa com o último valor do parâmetro (toque antes da leitura manda o arquivo)', async () => {
    const primeira = await montarComParametro();
    act(() => primeira.arvore.unmount());
    mockPdfAnexo.mockImplementation(() => new Promise(() => {})); // leitura lenta, ainda sem resposta
    const t = montar();
    await tocar(t.arvore, 'Enviar espelho em PDF');
    expect(mockBaixar).toHaveBeenCalledTimes(1);
  });
});
