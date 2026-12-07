// docs/150 — aba Financeiro da ficha do cliente e a tela "Pedir aumento de limite".

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockRotas: string[] = ['Cliente', 'PedidoVenda', 'PontoVendaCheckin', 'NaoVenda', 'LimiteAumento'];
const mockTitulos = jest.fn();
const mockPedidosLimite = jest.fn();
const mockPedir = jest.fn();
let mockOnline = true;

jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: mockNavigate, getState: () => ({ routeNames: mockRotas }) }),
    useFocusEffect: (efeito: () => void) => useEffect(efeito, [efeito]),
  };
});
jest.mock('../../lib/api/parametros', () => ({
  buscarPedidoSemVisitaPermitido: jest.fn(async () => true),
  buscarPedidoPorFoto: jest.fn(async () => false),
}));
jest.mock('../../lib/auth/AuthContext', () => ({
  useAuth: () => ({
    usuario: {
      id: 'v1',
      nome: 'Vendedor',
      user_type: 'PROMOTOR',
      empresa: { pedidos_venda_habilitado: true, trade_habilitado: false },
      perfil: { id: 'p', nome: 'Vendedor', permissoes: ['pedidos_venda.criar', 'pedidos_venda.modo_vendedor'] },
    },
  }),
}));
jest.mock('../../lib/api/sugestaoPedido', () => ({ buscarSugestaoPedidoLigada: jest.fn(async () => false) }));
jest.mock('../../lib/api/fichaCliente', () => ({
  buscarCarteiraDiasSemCompra: jest.fn(async () => 30),
  buscarMixCliente: jest.fn(async () => ({ sortimento_total: 0, comprando: 0, percentual: 0, dias_parou: 45, janela_dias: 365, compra_sempre: [], parou_de_comprar: [], nunca_comprou: [] })),
  buscarOcorrenciasTrade: jest.fn(async () => ({ ocorrencias: [], dias: 30, ciente_disponivel: false })),
}));
jest.mock('../../lib/api/condicoesPagamento', () => ({ buscarCondicoesPagamento: jest.fn(async () => ({ planos_pagamento: [], cobrancas: [], filiais: [] })) }));
jest.mock('../../lib/api/historicoLoja', () => ({ buscarPedidosLoja: jest.fn(async () => []) }));
jest.mock('../../lib/api/naoVendas', () => ({ listarMinhasNaoVendas: jest.fn(async () => []) }));
jest.mock('../../lib/api/pedidosVenda', () => ({ listarMeusPedidosVenda: jest.fn(async () => ({ pedidos_venda: [] })) }));
jest.mock('../../lib/api/pontosVenda', () => ({ buscarTitulosCliente: (...a: unknown[]) => mockTitulos(...a) }));
jest.mock('../../lib/api/limiteCredito', () => ({
  buscarPedidosLimite: (...a: unknown[]) => mockPedidosLimite(...a),
  pedirAumentoLimite: (...a: unknown[]) => mockPedir(...a),
}));
jest.mock('../../components/PedidosNaFila', () => ({ usePedidosNaFila: () => ({ pedidos: [], recarregar: () => undefined }) }));
jest.mock('../../lib/network', () => ({ estaOnline: jest.fn(async () => mockOnline), useEstaOnline: () => mockOnline }));
jest.mock('../../lib/uuid', () => ({ gerarUuidLocal: () => 'uuid-local' }));
jest.mock('../../lib/db/database', () => ({
  ehErroDeRede: (e: { isAxiosError?: boolean; response?: unknown }) => !!e?.isAxiosError && e.response === undefined,
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Share, Text, TextInput } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { dataLocal } from '../../lib/acompanhamentos';
import type { PontoVenda } from '../../types/api';
import { ClienteScreen } from '../ClienteScreen';
import { LimiteAumentoScreen } from './LimiteAumentoScreen';

jest.setTimeout(30_000);

const HOJE = dataLocal(new Date());
const diasAtras = (n: number) => dataLocal(new Date(Date.now() - n * 86_400_000));
const CLIENTE = {
  id: 'pdv-1',
  fantasia: 'Comercial Aleixo',
  razao_social: 'Comercial Aleixo Ltda',
  codigo_externo: '10217',
  contato_nome: 'Sr. Raimundo',
  telefone: null,
  latitude: null,
  longitude: null,
  credito: { limite: 15000, disponivel: -1230, titulos_vencidos: 1280, titulos_vencidos_qtd: 1, atualizado_em: '2026-12-07T08:00:00-04:00' },
  comercial: { bloqueado: false, motivo_bloqueio: null, filial_id: null, regiao_id: null, plano_pagamento_padrao_id: null, cobranca_padrao_id: null, planos_permitidos: [] },
} as unknown as PontoVenda;

const TITULOS = {
  titulos: [
    { codigo_externo: '58102-1', documento: '58102', parcela: '1', emissao: null, vencimento: diasAtras(17), valor: 1280, cobranca: 'Boleto', vencido: true },
    { codigo_externo: '58240-2', documento: '58240', parcela: '2', emissao: null, vencimento: HOJE, valor: 4120, cobranca: 'Boleto', vencido: false },
  ],
  resumo: { aberto: 5400, vencido: 1280, quantidade: 2 },
};
const RECUSADO = {
  id: 'p0',
  status: 'RECUSADO',
  status_rotulo: 'Recusado',
  limite_atual: 12000,
  credito_disponivel: 0,
  vencido: null,
  limite_solicitado: 20000,
  justificativa: 'x',
  limite_aprovado: null,
  observacao_decisao: 'Atraso recorrente em abril',
  solicitado_por: { id: 'v1', nome: 'Carlos' },
  decidido_por: { id: 'f', nome: 'Sônia' },
  decidido_em: '2026-05-02T10:00:00-04:00',
  created_at: '2026-05-01T10:00:00-04:00',
};

let tela: ReactTestRenderer;
let queryClient: QueryClient;

beforeEach(() => {
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  mockPedir.mockReset();
  mockOnline = true;
  mockTitulos.mockResolvedValue(TITULOS);
  mockPedidosLimite.mockResolvedValue({ habilitado: true, pode_pedir: true, pedidos: [RECUSADO] });
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});

afterEach(() => {
  act(() => tela?.unmount());
  queryClient.clear();
});

async function montar(no: ReactNode) {
  await act(async () => {
    tela = create(<QueryClientProvider client={queryClient}>{no}</QueryClientProvider>);
  });
  await esperar();
}

async function esperar() {
  for (let i = 0; i < 10; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

const textos = () => tela.root.findAllByType(Text).map((t) => [t.props.children].flat().join(''));
const tocar = async (rotulo: string) => {
  const alvo = tela.root.findAll((n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => [t.props.children].flat().join('') === rotulo))[0];
  if (!alvo) throw new Error(`sem botão "${rotulo}"`);
  await act(async () => {
    await alvo.props.onPress();
  });
  await esperar();
};
const navegacao = { navigate: mockNavigate, goBack: mockGoBack, setOptions: jest.fn(), getState: () => ({ routeNames: mockRotas }) } as never;

describe('aba Financeiro', () => {
  async function abrirFinanceiro(cliente: PontoVenda = CLIENTE) {
    await montar(<ClienteScreen navigation={navegacao} route={{ key: 'k', name: 'Cliente', params: { cliente } } as never} />);
    await tocar('Financeiro');
  }

  it('vencido em destaque, crédito, títulos com atraso e o histórico de limite', async () => {
    await abrirFinanceiro();
    const t = textos();
    expect(t).toEqual(expect.arrayContaining(['VENCIDO', '1 título · maior atraso 17 dias', 'Crédito', 'Pedir aumento de limite', '17 dias de atraso', 'vence hoje', 'Pedidos de aumento de limite', 'Recusado']));
    expect(t.some((x) => /^Títulos em aberto \(2\) · R\$\s5\.400,00$/.test(x))).toBe(true);
    expect(t.some((x) => x.includes('Sônia recusou em 02/05/2026: "Atraso recorrente em abril"'))).toBe(true);
    expect(t.filter((x) => x === 'Compartilhar título')).toHaveLength(2);
    // Sem linha digitável nem PDF no servidor: nunca "Compartilhar boleto".
    expect(t).not.toContain('Compartilhar boleto');
  });

  it('"Compartilhar título" manda o texto do título pelo compartilhar do celular', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    await abrirFinanceiro();
    await tocar('Compartilhar título');
    expect(share).toHaveBeenCalledTimes(1);
    const mensagem = (share.mock.calls[0][0] as { message: string }).message;
    expect(mensagem).toContain('Olá, Sr. Raimundo!');
    expect(mensagem).toContain('Documento 58102, parcela 1');
    expect(mensagem).toContain('(17 dias em atraso)');
    share.mockRestore();
  });

  it('"Pedir aumento de limite" abre a tela do pedido', async () => {
    await abrirFinanceiro();
    await tocar('Pedir aumento de limite');
    expect(mockNavigate).toHaveBeenCalledWith('LimiteAumento', { cliente: CLIENTE });
  });

  it('parâmetro desligado: sem o botão; pedido em análise: mostra o pedido no lugar do botão', async () => {
    mockPedidosLimite.mockResolvedValue({ habilitado: false, pode_pedir: false, pedidos: [] });
    await abrirFinanceiro();
    expect(textos()).not.toContain('Pedir aumento de limite');
    expect(textos()).not.toContain('Pedidos de aumento de limite');
    act(() => tela.unmount());
    queryClient.clear();

    mockPedidosLimite.mockResolvedValue({ habilitado: true, pode_pedir: true, pedidos: [{ ...RECUSADO, id: 'p1', status: 'PENDENTE', status_rotulo: 'Em análise', decidido_por: null, decidido_em: null, observacao_decisao: null }] });
    await abrirFinanceiro();
    expect(textos()).toContain('PEDIDO DE LIMITE EM ANÁLISE');
    expect(textos()).not.toContain('Pedir aumento de limite');
  });

  it('sem os títulos e sem conexão: avisa e oferece tentar de novo', async () => {
    mockTitulos.mockRejectedValue({ isAxiosError: true });
    await abrirFinanceiro();
    expect(textos()).toContain('Sem conexão: os títulos aparecem quando a rede voltar.');
    expect(textos()).toContain('Tentar de novo');
    // O vencido que veio com o crédito continua em destaque.
    expect(textos()).toContain('VENCIDO');
  });

  it('quem não vê o crédito não tem a aba', async () => {
    await montar(<ClienteScreen navigation={navegacao} route={{ key: 'k', name: 'Cliente', params: { cliente: { ...CLIENTE, credito: undefined } } } as never} />);
    expect(textos()).not.toContain('Financeiro');
  });
});

describe('Pedir aumento de limite', () => {
  async function abrir() {
    await montar(<LimiteAumentoScreen navigation={navegacao} route={{ key: 'l', name: 'LimiteAumento', params: { cliente: CLIENTE } } as never} />);
  }
  const campo = (rotulo: string) => tela.root.findAll((n: ReactTestInstance) => n.type === TextInput && n.props.accessibilityLabel === rotulo)[0];
  const digitar = async (rotulo: string, valor: string) => {
    await act(async () => campo(rotulo).props.onChangeText(valor));
  };
  const botaoEnviar = () => tela.root.findAll((n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => t.props.children === 'Enviar ao financeiro'))[0];

  it('situação de hoje, atalho que soma ao limite e justificativa obrigatória', async () => {
    await abrir();
    const t = textos();
    expect(t).toEqual(expect.arrayContaining(['Limite atual', 'Em aberto', 'Vencido agora', '17 dias de atraso', 'Novo limite', 'Histórico deste cliente']));
    expect(t.some((x) => /^R\$\s16\.230,00$/.test(x))).toBe(true);
    expect(botaoEnviar().props.disabled).toBe(true);

    await tocar(t.find((x) => /^\+R\$\s5\.000$/.test(x))!);
    expect(campo('Novo limite').props.value).toBe('20000,00');
    expect(botaoEnviar().props.disabled).toBe(true);
    expect(textos().some((x) => x.startsWith('Escreva a justificativa'))).toBe(true);

    await digitar('Justificativa', 'Abriu a segunda loja no Japiim.');
    expect(botaoEnviar().props.disabled).toBe(false);
  });

  it('não aceita limite menor ou igual ao atual', async () => {
    await abrir();
    await digitar('Novo limite', '15.000');
    await digitar('Justificativa', 'Justificativa longa o bastante');
    expect(textos()).toContain('O novo limite precisa ser maior que o limite atual.');
    expect(botaoEnviar().props.disabled).toBe(true);
  });

  it('envia ao financeiro e mostra "Com o financeiro"', async () => {
    mockPedir.mockResolvedValue({ ...RECUSADO, id: 'novo', status: 'PENDENTE', status_rotulo: 'Em análise', limite_atual: 15000, limite_solicitado: 22000, decidido_por: null, decidido_em: null, observacao_decisao: null });
    await abrir();
    await digitar('Novo limite', '22.000');
    await digitar('Justificativa', '  Abriu a segunda loja no Japiim.  ');
    await tocar('Enviar ao financeiro');
    expect(mockPedir).toHaveBeenCalledWith('pdv-1', { limite_solicitado: 22000, justificativa: 'Abriu a segunda loja no Japiim.' });
    expect(textos()).toContain('COM O FINANCEIRO');
    expect(textos()).toContain('Enviado agora. A decisão aparece na aba Financeiro do cliente.');
    await tocar('Voltar ao cliente');
    expect(mockGoBack).toHaveBeenCalled();
  });

  it('erro do servidor aparece na tela', async () => {
    mockPedir.mockRejectedValue({ isAxiosError: true, response: { status: 422, data: { errors: { limite_solicitado: ['Já existe um pedido de aumento de limite em análise para este cliente.'] } } } });
    await abrir();
    await digitar('Novo limite', '22000');
    await digitar('Justificativa', 'Justificativa longa o bastante');
    await tocar('Enviar ao financeiro');
    expect(textos()).toContain('Já existe um pedido de aumento de limite em análise para este cliente.');
  });

  it('sem internet: avisa e não envia', async () => {
    mockOnline = false;
    await abrir();
    await digitar('Novo limite', '22000');
    await digitar('Justificativa', 'Justificativa longa o bastante');
    expect(textos()).toContain('Sem internet agora: o pedido de limite precisa de conexão para chegar ao financeiro.');
    expect(botaoEnviar().props.disabled).toBe(true);
  });

  it('já tem pedido em análise: não mostra o formulário', async () => {
    mockPedidosLimite.mockResolvedValue({ habilitado: true, pode_pedir: true, pedidos: [{ ...RECUSADO, id: 'p1', status: 'PENDENTE', decidido_por: null, decidido_em: null }] });
    await abrir();
    expect(textos()).toContain('COM O FINANCEIRO');
    expect(textos()).not.toContain('Novo limite');
  });
});
