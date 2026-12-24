// docs/149 — modo supervisor: Início com contadores e "Esperando você", Autorizações com recusa de
// motivo obrigatório e "Desfazer" antes de ir ao servidor, estado vazio sem equipe.

const mockNavegar = jest.fn();
const mockVoltar = jest.fn();
const mockAprovar = jest.fn(async (_id: string) => ({}));
const mockRecusar = jest.fn(async (_id: string, _motivo: string) => ({}));
let mockInicio: unknown;
let mockAutorizacoes: unknown[] = [];
let mockUsuario: unknown;
let mockSituacaoAssistente: unknown = { disponivel: false, estado: 'desligado', mensagem: null };
const mockBuscarSituacao = jest.fn(async (_escopo?: string) => mockSituacaoAssistente);

jest.mock('../../lib/api/equipeVendas', () => ({
  DIAS_CORTES: [7, 15, 30],
  buscarInicioSupervisor: jest.fn(async () => mockInicio),
  buscarAutorizacoes: jest.fn(async () => mockAutorizacoes),
  aprovarPedidoVenda: (id: string) => mockAprovar(id),
  recusarPedidoVenda: (id: string, motivo: string) => mockRecusar(id, motivo),
}));
// docs/198 §2: o cartão do assistente da equipe consulta a situação com escopo "equipe".
jest.mock('../../lib/api/assistente', () => ({ buscarSituacaoAssistente: (escopo?: string) => mockBuscarSituacao(escopo) }));
jest.mock('../../lib/network', () => ({ useEstaOnline: () => true }));
// docs/203: a leitura do supervisor fica desligada aqui (o link "Ver leitura do cliente" tem teste próprio).
jest.mock('../../lib/api/leituraCliente', () => ({ CHAVE_LEITURA_SUPERVISOR: 'CLIENTE_LEITURA_COMERCIAL_SUPERVISOR', buscarLeituraSupervisorHabilitada: jest.fn(async () => false) }));
jest.mock('../../components/inicio/BlocoDoTrade', () => ({ lojaParaFicha: jest.fn(async () => null) }));
jest.mock('../../lib/api/notificacoes', () => ({ buscarContadorNotificacoes: jest.fn(async () => 3), guardarContador: jest.fn() }));
jest.mock('../../lib/useRecarregarAoFocar', () => ({ useRecarregarAoFocar: () => ({ atualizando: false, puxarParaAtualizar: jest.fn() }) }));
jest.mock('../../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: mockUsuario }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavegar, goBack: mockVoltar, setOptions: jest.fn() }),
  useRoute: () => ({ params: undefined }),
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Alert, Text, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AutorizacoesScreen } from './AutorizacoesScreen';
import { InicioSupervisorScreen } from './InicioSupervisorScreen';

jest.setTimeout(30_000);

function junta(c: unknown): string {
  return Array.isArray(c) ? c.map(junta).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '';
}

function textos(arvore: ReactTestRenderer): string[] {
  return arvore.root.findAllByType(Text).map((t) => junta(t.props.children));
}

function botao(arvore: ReactTestRenderer, rotulo: string) {
  // O Pressable de verdade (o que tem onPress), não o host do preset de teste.
  const b = arvore.root.findAll((n) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => junta(t.props.children) === rotulo)).pop();
  if (!b) throw new Error(`sem botão ${rotulo}`);
  return b;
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

const autorizacao = {
  id: 'p1', numero: 4858, total: 6212, itens: 14, solicitado_em: new Date(Date.now() - 12 * 60_000).toISOString(),
  cliente: { id: 'c1', fantasia: 'Mercantil Compensa' }, vendedor: { id: 'v1', nome: 'Carlos' },
  justificativa: 'Concorrente deixou o arroz a R$ 27,90.',
  motivos: [{ tipo: 'PRECO_ABAIXO_MINIMO', descricao: 'Abaixo do preço mínimo', itens: [{ id: 'i1', produto: 'Arroz 5 kg', quantidade: 40, preco: 28.4, preco_minimo: 29.2, preco_tabela: 30 }] }],
};

const empresa = { pedidos_venda_habilitado: true, trade_habilitado: false };

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
  mockUsuario = { id: 'u1', nome: 'Rogério Lima', user_type: 'PROMOTOR', empresa, perfil: { id: 'p', nome: 'Sup', permissoes: ['pedidos_venda.aprovar', 'pedidos_venda.criar'] } };
  mockInicio = {
    periodo: '2026-12', hoje: '2026-12-07',
    equipe: { vendedores: 6, com_carteira: true },
    mes: { vendido: 308400, meta_valor: 1400000, percentual_meta: 22, pedidos: 160, ticket_medio: 1910, positivacao_pct: 41 },
    vendido_hoje: 38900,
    contadores: { autorizacoes: 3, cortes: 5 },
    esperando: [autorizacao],
  };
  mockAutorizacoes = [autorizacao];
});

describe('Início do supervisor', () => {
  it('mostra a equipe, os atalhos com contador e o que espera por ele; "Minha carteira" leva ao Início de vendedor', async () => {
    const arvore = await montar(<InicioSupervisorScreen />);
    const t = textos(arvore);
    expect(t).toEqual(expect.arrayContaining(['Autorizações', 'Equipe', 'Cortes e bloqueios', 'Minha carteira', 'Esperando você', '3', '5', '22%']));
    expect(t).toContain('Preço abaixo do mínimo · Mercantil Compensa');
    expect(t).toContain('Carlos · pedido 4858 · 1 item');
    expect(t.some((x) => /Emitir pedido|Iniciar pedido/.test(x))).toBe(false);
    act(() => botao(arvore, 'Minha carteira').props.onPress());
    expect(mockNavegar).toHaveBeenCalledWith('Inicio');
  });

  it('docs/198: assistente da equipe só aparece ligado e abre com o escopo da equipe', async () => {
    const semCartao = await montar(<InicioSupervisorScreen />);
    expect(mockBuscarSituacao).toHaveBeenCalledWith('equipe');
    expect(textos(semCartao)).not.toContain('Sobre a sua equipe, metas, autorizações e cortes');

    mockSituacaoAssistente = { disponivel: true, escopo: 'equipe', estado: 'ok', mensagem: null, equipe: 3 };
    const arvore = await montar(<InicioSupervisorScreen />);
    expect(textos(arvore)).toContain('Sobre a sua equipe, metas, autorizações e cortes');
    act(() => botao(arvore, 'O que está esperando a minha autorização?').props.onPress());
    expect(mockNavegar).toHaveBeenCalledWith('Assistente', { escopo: 'equipe', pergunta: 'O que está esperando a minha autorização?' });
    mockSituacaoAssistente = { disponivel: false, estado: 'desligado', mensagem: null };
  });

  it('quem só aprova não vê "Minha carteira"', async () => {
    mockUsuario = { ...(mockUsuario as object), perfil: { id: 'p', nome: 'Sup', permissoes: ['pedidos_venda.aprovar'] } };
    const arvore = await montar(<InicioSupervisorScreen />);
    expect(textos(arvore)).not.toContain('Minha carteira');
  });

  it('sem vendedores na equipe: estado vazio, sem número inventado', async () => {
    mockInicio = { ...(mockInicio as object), equipe: { vendedores: 0, com_carteira: false }, mes: { vendido: 0, meta_valor: null, percentual_meta: null, pedidos: 0, ticket_medio: null, positivacao_pct: null }, vendido_hoje: 0, contadores: { autorizacoes: 0, cortes: 0 }, esperando: [] };
    const arvore = await montar(<InicioSupervisorScreen />);
    const t = textos(arvore);
    expect(t).toContain('Nenhum vendedor na sua equipe ainda');
    expect(t).toContain('Nenhum pedido esperando autorização.');
    expect(t.some((x) => x.startsWith('Equipe em'))).toBe(false);
  });
});

describe('Autorizações', () => {
  it('mostra o item abaixo do mínimo e a justificativa do vendedor', async () => {
    const arvore = await montar(<AutorizacoesScreen />);
    const t = textos(arvore);
    expect(t).toContain('Abaixo do preço mínimo');
    expect(t).toContain('Arroz 5 kg · 40');
    expect(t.some((x) => /R\$\s?28,40 \(mín\. R\$\s?29,20\)/.test(x))).toBe(true);
    expect(t).toContain('Vendedor: Concorrente deixou o arroz a R$ 27,90.');
    act(() => botao(arvore, 'Ver pedido').props.onPress());
    expect(mockNavegar).toHaveBeenCalledWith('AcompanhamentoPedido', { pedidoId: 'p1' });
  });

  it('recusar exige motivo; depois espera o "Desfazer" antes de ir ao servidor', async () => {
    const arvore = await montar(<AutorizacoesScreen />);
    act(() => botao(arvore, 'Recusar').props.onPress());
    expect(botao(arvore, 'Confirmar recusa').props.disabled).toBe(true);
    act(() => botao(arvore, 'Outro').props.onPress());
    expect(botao(arvore, 'Confirmar recusa').props.disabled).toBe(true);
    act(() => arvore.root.findByType(TextInput).props.onChangeText('Sem verba da indústria'));
    expect(botao(arvore, 'Confirmar recusa').props.disabled).toBe(false);

    jest.useFakeTimers();
    act(() => botao(arvore, 'Confirmar recusa').props.onPress());
    expect(textos(arvore).some((x) => x.startsWith('Recusado: Sem verba da indústria'))).toBe(true);
    act(() => botao(arvore, 'Desfazer').props.onPress());
    act(() => jest.advanceTimersByTime(6000));
    expect(mockRecusar).not.toHaveBeenCalled();
    expect(textos(arvore)).toContain('Aprovar');
  });

  it('aprovar vai ao servidor depois da janela de desfazer', async () => {
    const arvore = await montar(<AutorizacoesScreen />);
    jest.useFakeTimers();
    act(() => botao(arvore, 'Aprovar').props.onPress());
    expect(mockAprovar).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(mockAprovar).toHaveBeenCalledWith('p1');
    jest.useRealTimers();
    await esperar(3);
    expect(textos(arvore).some((x) => x.startsWith('Aprovado por você agora'))).toBe(true);
  });

  it('sem justificativa do vendedor não diz que ele deixou de escrever', async () => {
    mockAutorizacoes = [{ ...autorizacao, justificativa: null }];
    const arvore = await montar(<AutorizacoesScreen />);
    expect(textos(arvore).some((x) => /justificativa/i.test(x))).toBe(false);
  });

  it('saiu da tela na contagem e a decisão falhou: avisa num alerta', async () => {
    const alerta = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockAprovar.mockRejectedValueOnce(Object.assign(new Error('422'), { isAxiosError: true, response: { status: 422, data: { message: 'Este pedido já foi decidido.' } } }));
    const arvore = await montar(<AutorizacoesScreen />);
    act(() => botao(arvore, 'Aprovar').props.onPress());
    await act(async () => arvore.unmount());
    await esperar(3);
    expect(mockAprovar).toHaveBeenCalledWith('p1');
    expect(alerta).toHaveBeenCalledWith('Aprovação não registrada', expect.stringContaining('Pedido de Mercantil Compensa: Este pedido já foi decidido.'));
    alerta.mockRestore();
  });

  it('sem pedidos: estado vazio', async () => {
    mockAutorizacoes = [];
    const arvore = await montar(<AutorizacoesScreen />);
    expect(textos(arvore)).toContain('Nenhum pedido esperando você');
  });
});
