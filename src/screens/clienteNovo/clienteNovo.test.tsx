// docs/147 — tela "Acompanhar" do cliente novo: situação, histórico, correção e orçamento do
// cliente pendente (decisão 1: pedido só depois de aprovado).
let mockCadastro: Record<string, unknown>;
let mockOrcamentoPendente = true;
jest.mock('../../lib/api/clientesNovos', () => ({
  buscarClienteNovo: jest.fn(async () => mockCadastro),
  buscarOrcamentoParaPendente: jest.fn(async () => mockOrcamentoPendente),
}));
jest.mock('../../lib/api/parametros', () => ({
  buscarConfigOrcamento: jest.fn(async () => ({ habilitado: true, validadeDias: 7 })),
  buscarPedidoSemVisitaPermitido: jest.fn(async () => true),
}));
jest.mock('../../lib/api/pedidosVenda', () => ({
  listarMeusPedidosVenda: jest.fn(async () => ({
    pedidos_venda: [{ id: 'o1', orcamento: true, orcamento_validade: '2026-12-14', total: 1840, total_itens: 9, created_at: '2026-12-07T13:20:00Z' }],
  })),
}));
jest.mock('../../lib/api/pontosVenda', () => ({ listarPontosVenda: jest.fn(async () => ({ pontos_venda: [{ id: 'loja-1', fantasia: 'Mercearia Bom Preço' }] })) }));
jest.mock('../../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: { id: 'u1' } }) }));
jest.mock('../../lib/network', () => ({ useEstaOnline: () => true }));
jest.mock('../../lib/useRecarregarAoFocar', () => ({ useRecarregarAoFocar: () => ({ atualizando: false, puxarParaAtualizar: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ClienteNovoAcompanharScreen } from './ClienteNovoAcompanharScreen';

jest.setTimeout(30_000);

function cadastro(extra: Record<string, unknown> = {}) {
  return {
    id: 'c1', status: 'PENDENTE_APROVACAO', status_rotulo: 'Aguardando aprovação', cnpj: '11222333000181', cnpj_formatado: '11.222.333/0001-81',
    razao_social: 'Bom Preço Comércio de Alimentos Ltda', fantasia: 'Mercearia Bom Preço', endereco: 'Rua Ipixuna', numero: '215', bairro: 'Coroado',
    contato_nome: 'Dona Socorro', contato_telefone: '92981234410', plano_pagamento: null, cobranca: null, limite_credito_desejado: 5000,
    recebimento: { dias: ['seg', 'qua'], das: '07:00', ate: '11:30' }, decidido_por: null, motivo_recusa: null, motivo_correcao: null,
    erp: { codigo_cliente: null, mensagem: null }, loja: { id: 'loja-1', fantasia: 'Mercearia Bom Preço', codigo_externo: null },
    loja_criada_no_cadastro: true, pedido_liberado: false, pode_corrigir: false, solicitado_em: '2026-12-07T13:15:00Z', created_at: '2026-12-07T13:15:00Z',
    historico: [{ status: 'PENDENTE_APROVACAO', status_rotulo: 'Aguardando aprovação', texto: 'Cadastro enviado', usuario: { id: 'u1', nome: 'Carlos' }, em: '2026-12-07T13:15:00Z' }],
    ...extra,
  };
}

function textos(arvore: ReactTestRenderer): string[] {
  const junta = (c: unknown): string => (Array.isArray(c) ? c.map(junta).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '');
  return arvore.root.findAllByType(Text).map((t) => junta(t.props.children));
}

async function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const navigation = { navigate: jest.fn(), goBack: jest.fn() };
  let arvore!: ReactTestRenderer;
  await act(async () => {
    arvore = create(
      <QueryClientProvider client={qc}>
        <ClienteNovoAcompanharScreen navigation={navigation as never} route={{ key: 'k', name: 'ClienteNovoAcompanhar', params: { id: 'c1' } } as never} />
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 15; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
  return { arvore, navigation };
}

function botao(arvore: ReactTestRenderer, rotulo: string) {
  return arvore.root.findAll((n) => n.props.accessibilityLabel === rotulo && typeof n.props.onPress === 'function')[0];
}

beforeEach(() => {
  jest.clearAllMocks();
  mockOrcamentoPendente = true;
});

it('aguardando: histórico, orçamentos e "Salvar outro orçamento", sem ficha nem pedido', async () => {
  mockCadastro = cadastro();
  const { arvore, navigation } = await montar();
  const t = textos(arvore);
  expect(t).toEqual(expect.arrayContaining(['Aguardando aprovação', 'Na fila do escritório', 'Cadastro enviado', 'Orçamentos para este cliente', 'Iniciar pedido libera quando o cadastro for aprovado.']));
  expect(botao(arvore, 'Abrir ficha do cliente')).toBeUndefined();
  await act(async () => botao(arvore, 'Salvar outro orçamento').props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('PedidoVenda', { pontoVenda: { id: 'loja-1', fantasia: 'Mercearia Bom Preço' }, soOrcamento: true });
});

it('correção pedida: motivo de quem pediu e "Corrigir e reenviar"', async () => {
  mockCadastro = cadastro({
    status: 'CORRECAO_PEDIDA', motivo_correcao: 'Confirme o sábado', decidido_por: { id: 'g', nome: 'Marta' }, pode_corrigir: true,
    historico: [
      { status: 'PENDENTE_APROVACAO', texto: 'Cadastro enviado', usuario: null, em: '2026-12-07T13:15:00Z' },
      { status: 'CORRECAO_PEDIDA', texto: 'Confirme o sábado', usuario: { id: 'g', nome: 'Marta' }, em: '2026-12-07T14:40:00Z' },
    ],
  });
  const { arvore, navigation } = await montar();
  const t = textos(arvore);
  expect(t).toContain('Marta: "Confirme o sábado". Corrija e reenvie.');
  expect(t).toContain('"Confirme o sábado"');
  await act(async () => botao(arvore, 'Corrigir e reenviar').props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('ClienteNovoCadastro', { corrigirId: 'c1' });
});

it('aprovado: pedido liberado, abre a ficha do cliente', async () => {
  mockCadastro = cadastro({ status: 'INTEGRADO', pedido_liberado: true, erp: { codigo_cliente: '11241', mensagem: null }, loja: { id: 'loja-1', fantasia: 'Mercearia Bom Preço', codigo_externo: '11241' } });
  const { arvore, navigation } = await montar();
  expect(textos(arvore)).toContain('Cliente liberado para pedido');
  expect(botao(arvore, 'Salvar orçamento')).toBeUndefined();
  await act(async () => botao(arvore, 'Abrir ficha do cliente').props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('Cliente', { cliente: { id: 'loja-1', fantasia: 'Mercearia Bom Preço' } });
});

it('recusado: motivo e nenhum botão de venda', async () => {
  mockCadastro = cadastro({ status: 'RECUSADO', motivo_recusa: 'IE suspensa', decidido_por: { id: 'g', nome: 'Marta' } });
  const { arvore } = await montar();
  expect(textos(arvore)).toContain('Marta: "IE suspensa".');
  expect(botao(arvore, 'Salvar orçamento')).toBeUndefined();
  expect(botao(arvore, 'Salvar outro orçamento')).toBeUndefined();
  expect(botao(arvore, 'Abrir ficha do cliente')).toBeUndefined();
});
