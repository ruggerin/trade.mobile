// docs/192 — avisos entre vendedor e supervisor: o push abre Autorizações com o pedido do aviso em
// cima, "Falar com o vendedor" (WhatsApp ou ligar) só com telefone, e a justificativa no "Antes de enviar".

const mockNavegar = jest.fn();
let mockAutorizacoes: unknown[] = [];
let mockParams: unknown = undefined;

jest.mock('../../lib/api/equipeVendas', () => ({
  buscarAutorizacoes: jest.fn(async () => mockAutorizacoes),
  aprovarPedidoVenda: jest.fn(async () => ({})),
  recusarPedidoVenda: jest.fn(async () => ({})),
}));
jest.mock('../../lib/network', () => ({ useEstaOnline: () => true }));
// docs/203: a leitura do supervisor fica desligada aqui (o link "Ver leitura do cliente" tem teste próprio).
jest.mock('../../lib/api/leituraCliente', () => ({ CHAVE_LEITURA_SUPERVISOR: 'CLIENTE_LEITURA_COMERCIAL_SUPERVISOR', buscarLeituraSupervisorHabilitada: jest.fn(async () => false) }));
jest.mock('../../components/inicio/BlocoDoTrade', () => ({ lojaParaFicha: jest.fn(async () => null) }));
jest.mock('../../lib/useRecarregarAoFocar', () => ({ useRecarregarAoFocar: () => ({ atualizando: false, puxarParaAtualizar: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavegar, goBack: jest.fn(), setOptions: jest.fn() }),
  useRoute: () => ({ params: mockParams }),
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Alert, Linking, Text, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { FalarComVendedor } from '../../components/FalarComVendedor';
import type { AlertaPedido } from '../../lib/alertasPedido';
import { paraDiscar, paraWhatsapp } from '../../lib/contato';
import { PainelAlertas } from '../pedidoVenda/vendedor/PainelAlertas';
import { AutorizacoesScreen } from './AutorizacoesScreen';

jest.setTimeout(30_000);

function junta(c: unknown): string {
  return Array.isArray(c) ? c.map(junta).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '';
}

function textos(arvore: ReactTestRenderer): string[] {
  return arvore.root.findAllByType(Text).map((t) => junta(t.props.children));
}

function botoes(arvore: ReactTestRenderer, rotulo: string) {
  return arvore.root.findAll((n) => typeof n.props.onPress === 'function' && n.props.accessibilityRole === 'button' && n.findAllByType(Text).some((t) => junta(t.props.children) === rotulo));
}

async function esperar(n = 10) {
  for (let i = 0; i < n; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
  }
}

async function montar(tela: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let arvore!: ReactTestRenderer;
  await act(async () => {
    arvore = create(<QueryClientProvider client={qc}>{tela}</QueryClientProvider>);
  });
  await esperar();
  return arvore;
}

function autorizacao(id: string, cliente: string, telefone: string | null) {
  return {
    id, numero: 4858, total: 6212, itens: 14, solicitado_em: new Date(Date.now() - 12 * 60_000).toISOString(),
    cliente: { id: `c-${id}`, fantasia: cliente }, vendedor: { id: 'v1', nome: 'Carlos', telefone },
    justificativa: 'Concorrente deixou o arroz a R$ 27,90.',
    motivos: [{ tipo: 'PRECO_ABAIXO_MINIMO', descricao: 'Abaixo do preço mínimo', itens: [{ id: `i-${id}`, produto: 'Arroz 5 kg', quantidade: 40, preco: 28.4, preco_minimo: 29.2, preco_tabela: 30 }] }],
  };
}

beforeEach(() => {
  mockNavegar.mockClear();
  mockParams = undefined;
  jest.restoreAllMocks();
});

describe('contato', () => {
  it('WhatsApp com 55 + DDD e discador só com número que dá para ligar', () => {
    expect(paraWhatsapp('(92) 98888-7777')).toBe('5592988887777');
    expect(paraWhatsapp('55 92 98888-7777')).toBe('5592988887777');
    expect(paraWhatsapp('3333-4444')).toBeNull();
    expect(paraDiscar('(92) 3333-4444')).toBe('9233334444');
    expect(paraDiscar('12-34')).toBeNull();
  });
});

describe('Autorizações (docs/192)', () => {
  it('o toque no push abre com o pedido do aviso primeiro e destacado', async () => {
    mockAutorizacoes = [autorizacao('p1', 'Mercantil Compensa', null), autorizacao('p2', 'Atacarejo Flores', null)];
    mockParams = { pedidoId: 'p2' };
    const arvore = await montar(<AutorizacoesScreen />);
    const lista = textos(arvore).filter((t) => t === 'Mercantil Compensa' || t === 'Atacarejo Flores');
    expect(lista).toEqual(['Atacarejo Flores', 'Mercantil Compensa']);
  });

  it('sem aviso, a ordem do servidor', async () => {
    mockAutorizacoes = [autorizacao('p1', 'Mercantil Compensa', null), autorizacao('p2', 'Atacarejo Flores', null)];
    const arvore = await montar(<AutorizacoesScreen />);
    expect(textos(arvore).filter((t) => t === 'Mercantil Compensa' || t === 'Atacarejo Flores')).toEqual(['Mercantil Compensa', 'Atacarejo Flores']);
  });

  it('com telefone: "Falar com o vendedor" pergunta WhatsApp ou Ligar e abre o app', async () => {
    mockAutorizacoes = [autorizacao('p1', 'Mercantil Compensa', '(92) 98888-7777')];
    const alerta = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const abrir = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const arvore = await montar(<AutorizacoesScreen />);
    expect(textos(arvore)).toContain('Vendedor: Concorrente deixou o arroz a R$ 27,90.');

    const [falar] = botoes(arvore, 'Falar com o vendedor');
    expect(falar).toBeTruthy();
    await act(async () => falar.props.onPress());
    const [titulo, , opcoes] = alerta.mock.calls[0] as [string, string, { text: string; onPress?: () => void }[]];
    expect(titulo).toBe('Falar com Carlos');
    expect(opcoes.map((o) => o.text)).toEqual(['WhatsApp', 'Ligar', 'Voltar']);
    await act(async () => opcoes[0].onPress?.());
    expect(abrir).toHaveBeenCalledWith('https://wa.me/5592988887777');
    await act(async () => opcoes[1].onPress?.());
    expect(abrir).toHaveBeenCalledWith('tel:92988887777');
  });

  it('sem telefone o botão some', async () => {
    mockAutorizacoes = [autorizacao('p1', 'Mercantil Compensa', null)];
    const arvore = await montar(<AutorizacoesScreen />);
    expect(botoes(arvore, 'Falar com o vendedor')).toHaveLength(0);
  });

  it('telefone fixo sem WhatsApp: só Ligar', async () => {
    const alerta = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const arvore = await montar(<FalarComVendedor nome="Bia" telefone="3333-4444" />);
    const [falar] = botoes(arvore, 'Falar com o vendedor');
    await act(async () => falar.props.onPress());
    const opcoes = alerta.mock.calls[0][2] as { text: string }[];
    expect(opcoes.map((o) => o.text)).toEqual(['Ligar', 'Voltar']);
  });
});

describe('Justificativa no "Antes de enviar" (docs/192 §4)', () => {
  const vaiParaAutorizacao: AlertaPedido = {
    chave: 'abaixo:p1', grupo: 'autorizacao', rotulo: 'Abaixo do mínimo', texto: 'Arroz 5 kg abaixo do mínimo', destino: null, rotuloIr: null, rapida: null, rotuloRapida: null,
  };
  const atencao: AlertaPedido = { ...vaiParaAutorizacao, chave: 'estoque', grupo: 'atencao', rotulo: 'Estoque' };

  function painel(alertas: AlertaPedido[], onJustificativa?: (t: string) => void, onConfirmar: (() => void) | null = jest.fn()) {
    return (
      <PainelAlertas
        cliente="Mercado"
        total={100}
        itens={1}
        alertas={alertas}
        origem="servidor"
        resolvidos={[]}
        topo={0}
        base={0}
        onVoltar={jest.fn()}
        onIr={jest.fn()}
        onRapida={null}
        onCorrigir={jest.fn()}
        onConfirmar={onConfirmar}
        justificativa=""
        onJustificativa={onJustificativa}
      />
    );
  }

  it('com item para autorização, o campo aparece e devolve o texto', async () => {
    const onJustificativa = jest.fn();
    const arvore = await montar(painel([vaiParaAutorizacao], onJustificativa));
    const campo = arvore.root.findByProps({ accessibilityLabel: 'Justificativa para quem autoriza' });
    await act(async () => campo.props.onChangeText('Concorrente fez a R$ 8,40'));
    expect(onJustificativa).toHaveBeenCalledWith('Concorrente fez a R$ 8,40');
  });

  it('sem item para autorização, ou sem poder enviar daqui, não aparece', async () => {
    const semAutorizacao = await montar(painel([atencao], jest.fn()));
    expect(semAutorizacao.root.findAllByType(TextInput)).toHaveLength(0);
    const semEnvio = await montar(painel([vaiParaAutorizacao], jest.fn(), null));
    expect(semEnvio.root.findAllByType(TextInput)).toHaveLength(0);
    const semCampo = await montar(painel([vaiParaAutorizacao], undefined));
    expect(semCampo.root.findAllByType(TextInput)).toHaveLength(0);
  });
});
