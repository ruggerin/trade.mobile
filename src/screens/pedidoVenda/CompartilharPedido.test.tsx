// docs/135 — "Enviar cópia ao cliente". No iOS, abrir o compartilhar/navegador enquanto o Modal da folha
// ainda está fechando faz o compartilhar não aparecer e a promessa não voltar; a folha ficava com os
// botões travados. Agora a ação só roda depois que a folha fecha (onDismiss ou, na falta dele, um
// tempo de espera), e o "carregando" não depende do compartilhar voltar.

jest.mock('../../lib/api/pedidosVenda', () => ({ gerarLinkEspelho: jest.fn(), buscarEmailPedido: jest.fn(), enviarEmailPedido: jest.fn() }));
// docs/176: parâmetros do envio por e-mail (padrão desligado, como antes).
jest.mock('../../lib/api/parametros', () => ({ buscarEmailCliente: jest.fn(async () => ({ pedido: false, orcamento: false })) }));
let mockOnline = true;
jest.mock('../../lib/network', () => ({ useEstaOnline: () => mockOnline }));
jest.mock('../../lib/uuid', () => ({ gerarUuidLocal: () => 'uuid-envio-1' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({ type: 'dismiss' })) }));

import * as WebBrowser from 'expo-web-browser';
import { Alert, Linking, Modal, Share, Text } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { buscarEmailCliente } from '../../lib/api/parametros';
import { buscarEmailPedido, enviarEmailPedido, gerarLinkEspelho } from '../../lib/api/pedidosVenda';
import { abrirEspelhoNoCelular, ajudaVerEspelho } from '../../lib/espelhoPedido';
import type { PedidoVenda } from '../../types/api';
import { CompartilharPedido, ESPERA_FECHAR_FOLHA_MS } from './CompartilharPedido';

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
  mockOnline = true;
  (buscarEmailCliente as jest.Mock).mockResolvedValue({ pedido: false, orcamento: false });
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
function montar(p: PedidoVenda = pedido) {
  const onFechar = jest.fn();
  let arvore!: ReactTestRenderer;
  const render = (visivel: boolean) => (
    <CompartilharPedido visivel={visivel} pedido={p} empresa="Boa Mesa" onFechar={onFechar} />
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

// docs/176 — "Enviar por e-mail" na mesma folha, só com o parâmetro ligado e com internet.
const TELA_EMAIL = {
  habilitado: true,
  motivo: null,
  tipo: 'PEDIDO',
  para_sugerido: 'compras@mercado.com.br',
  copia_para: 'vendedor@boamesa.com.br',
  limite_dia: 30,
  restantes_hoje: 30,
  envios: [],
};

function textos(arvore: ReactTestRenderer): string {
  return arvore.root
    .findAll((n) => n.type === Text)
    .map((n) => [n.props.children].flat().join(''))
    .join(' | ');
}

async function montarComEmail(p: PedidoVenda = pedido) {
  const t = montar(p);
  await act(async () => {}); // carrega os parâmetros
  return t;
}

describe('Enviar por e-mail (docs/176)', () => {
  beforeEach(() => {
    (buscarEmailPedido as jest.Mock).mockReset().mockResolvedValue(TELA_EMAIL);
    (enviarEmailPedido as jest.Mock).mockReset();
  });

  it('desligado (padrão): a opção não aparece', async () => {
    const t = await montarComEmail();
    expect(textos(t.arvore)).not.toContain('Enviar por e-mail');
  });

  it('pedido emitido com PEDIDO_EMAIL_CLIENTE: abre o formulário com o e-mail do cadastro e envia', async () => {
    (buscarEmailCliente as jest.Mock).mockResolvedValue({ pedido: true, orcamento: false });
    (enviarEmailPedido as jest.Mock).mockResolvedValue({ id: 'e1', para: 'compras@mercado.com.br', situacao: 'PENDENTE', erro: null });
    const t = await montarComEmail();

    await tocar(t.arvore, 'Enviar por e-mail');
    await act(async () => {});
    expect(buscarEmailPedido).toHaveBeenCalledWith('p1');
    const campo = t.arvore.root.find((n) => n.props.accessibilityLabel === 'E-mail do cliente' && n.props.onChangeText);
    expect(campo.props.value).toBe('compras@mercado.com.br');
    expect(textos(t.arvore)).toContain('Cópia para você: vendedor@boamesa.com.br.');

    await act(async () => {
      campo.props.onChangeText('dono@mercado.com.br');
    });
    await tocar(t.arvore, 'Enviar');
    expect(enviarEmailPedido).toHaveBeenCalledWith('p1', 'dono@mercado.com.br', 'uuid-envio-1');
    expect(textos(t.arvore)).toContain('sai em instantes');

    await tocar(t.arvore, 'Fechar');
    expect(t.onFechar).toHaveBeenCalledTimes(1);
    expect(share).not.toHaveBeenCalled();
  });

  it('e-mail com vírgula não deixa enviar; erro do servidor aparece na folha', async () => {
    (buscarEmailCliente as jest.Mock).mockResolvedValue({ pedido: true, orcamento: false });
    (buscarEmailPedido as jest.Mock).mockResolvedValue({ ...TELA_EMAIL, para_sugerido: null });
    const erro = Object.assign(new Error('422'), {
      isAxiosError: true,
      response: { status: 422, data: { message: 'x', errors: { para: ['Este e-mail é de outro cliente da empresa. Confira o endereço.'] } } },
    });
    (enviarEmailPedido as jest.Mock).mockRejectedValue(erro);
    const t = await montarComEmail();
    await tocar(t.arvore, 'Enviar por e-mail');
    await act(async () => {});
    expect(textos(t.arvore)).toContain('O cliente não tem e-mail no cadastro');

    const campo = () => t.arvore.root.find((n) => n.props.accessibilityLabel === 'E-mail do cliente' && n.props.onChangeText);
    await act(async () => {
      campo().props.onChangeText('a@b.com, c@d.com');
    });
    expect(botao(t.arvore, 'Enviar').props.disabled).toBe(true);

    await act(async () => {
      campo().props.onChangeText('outro@loja.com.br');
    });
    await tocar(t.arvore, 'Enviar');
    expect(textos(t.arvore)).toContain('Este e-mail é de outro cliente da empresa. Confira o endereço.');

    // "Voltar" volta para as opções.
    await tocar(t.arvore, 'Voltar');
    expect(textos(t.arvore)).toContain('Enviar resumo em texto');
  });

  it('sem internet: a opção avisa que precisa de conexão e não abre o formulário', async () => {
    (buscarEmailCliente as jest.Mock).mockResolvedValue({ pedido: true, orcamento: false });
    mockOnline = false;
    const t = await montarComEmail();
    expect(textos(t.arvore)).toContain('Precisa de internet.');
    await tocar(t.arvore, 'Enviar por e-mail');
    expect(buscarEmailPedido).not.toHaveBeenCalled();
    expect(textos(t.arvore)).toContain('o e-mail sai do servidor e precisa de conexão');
  });

  it('orçamento usa o parâmetro próprio e os rótulos de orçamento', async () => {
    const orcamento = { ...pedido, status: 'RASCUNHO', orcamento: true, orcamento_validade: '2026-12-23' } as unknown as PedidoVenda;
    (buscarEmailCliente as jest.Mock).mockResolvedValue({ pedido: true, orcamento: false });
    let t = await montarComEmail(orcamento);
    expect(textos(t.arvore)).toContain('Enviar orçamento em PDF');
    expect(textos(t.arvore)).toContain('Ver orçamento');
    expect(textos(t.arvore)).not.toContain('Enviar por e-mail');

    (buscarEmailCliente as jest.Mock).mockResolvedValue({ pedido: false, orcamento: true });
    t = await montarComEmail(orcamento);
    expect(textos(t.arvore)).toContain('Enviar por e-mail');
  });

  it('com mudanças não salvas não oferece o e-mail (o PDF sairia com a versão anterior)', async () => {
    (buscarEmailCliente as jest.Mock).mockResolvedValue({ pedido: true, orcamento: true });
    const onFechar = jest.fn();
    let arvore!: ReactTestRenderer;
    await act(async () => {
      arvore = create(<CompartilharPedido visivel pedido={pedido} empresa="Boa Mesa" semEspelhoMotivo="Salve antes." onFechar={onFechar} />);
    });
    expect(textos(arvore)).not.toContain('Enviar por e-mail');
  });
});
