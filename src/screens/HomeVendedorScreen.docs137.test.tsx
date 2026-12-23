// docs/137 §1–2 — Início do vendedor em painel: sem "Emitir pedido", atalhos Carteira/Pedidos/
// Relatórios/Produtos, Perfil e sino no topo, meta e pendências com os dados que existem.

const mockNavegarAbas = jest.fn();
let mockMetas: unknown = { metas: [] };

jest.mock('../lib/api/historicoLoja', () => ({ buscarAvisosPedido: jest.fn(async () => ({ total: 1 })) }));
jest.mock('../lib/api/comentarios', () => ({ buscarNaoLidos: jest.fn(async () => ({ total: 1 })) }));
// Central de notificações (Praxis #602): null = API sem a central (o sino de antes).
let mockContadorCentral: number | null = null;
jest.mock('../lib/api/notificacoes', () => ({ buscarContadorNotificacoes: jest.fn(async () => mockContadorCentral) }));
jest.mock('../lib/api/metas', () => ({ buscarMinhasMetas: jest.fn(async () => mockMetas) }));
jest.mock('../lib/api/pontosVenda', () => ({ listarPontosVenda: jest.fn(async () => ({ pontos_venda: [] })) }));
jest.mock('../lib/api/pedidosVenda', () => ({
  listarTodosMeusPedidosVenda: jest.fn(async () => [
    {
      id: 'b1', numero: 4861, status: 'CONCLUIDO', total: 2136.9, total_itens: 3, itens: [],
      erp: { situacao: 'IMPORTADO', numero_pedido: '1', mensagem: 'limite de crédito', posicao: 'B', pedido: null },
      ponto_venda: { id: 'c1', fantasia: 'Comercial Aleixo', razao_social: null, cnpj: null },
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    },
  ]),
  listarMeusPedidosVenda: jest.fn(async () => ({ pedidos_venda: [] })),
}));
jest.mock('../components/PedidosNaFila', () => ({ usePedidosNaFila: () => ({ pedidos: [], recarregar: jest.fn() }) }));
jest.mock('../components/NaoVendasRecusadas', () => ({ NaoVendasRecusadas: () => null }));
// docs/172: Prioridades e Minhas ações têm testes próprios (lib/prioridades.test.ts, lib/minhasAcoes.test.ts).
jest.mock('../components/inicio/BlocoPrioridades', () => ({ BlocoPrioridades: () => null }));
jest.mock('../components/inicio/BlocoMinhasAcoes', () => ({ BlocoMinhasAcoes: () => null }));
jest.mock('../lib/filaEnvio', () => ({ processarFilaEnvio: jest.fn() }));
jest.mock('../lib/network', () => ({ useEstaOnline: () => true }));
jest.mock('../lib/useFilaEnvioAtualizada', () => ({ usePendenciasEnvio: () => ({ pendentes: 0, ultimaTentativaEm: null }) }));
let mockRecarregar: Array<() => Promise<unknown>> = [];
jest.mock('../lib/useRecarregarAoFocar', () => ({
  useRecarregarAoFocar: (...f: Array<() => Promise<unknown>>) => {
    mockRecarregar = f;
    return { atualizando: false, puxarParaAtualizar: jest.fn() };
  },
}));
jest.mock('../lib/xp', () => ({ ...jest.requireActual('../lib/xp'), xpVisivel: () => false }));
// docs/147: atalho "Cliente novo" só com PEDIDO_VENDA_CADASTRO_CLIENTE ligado.
let mockCadastroLigado = false;
jest.mock('../lib/api/clientesNovos', () => ({ buscarCadastroClienteLigado: jest.fn(async () => mockCadastroLigado) }));
// docs/159: sino com comunicados e bloco "Do trade" só com os parâmetros da empresa ligados.
let mockEmpresa: Record<string, unknown> = { nome_fantasia: 'Boa Mesa' };
jest.mock('../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: { id: 'u1', nome: 'Carlos Menezes', empresa: mockEmpresa } }) }));
const mockCaixa = jest.fn();
jest.mock('../lib/filaComunicados', () => ({ caixaComAcoesLocais: (...a: unknown[]) => mockCaixa(...a), registrarAcaoComunicado: jest.fn() }));
jest.mock('../lib/anexoComunicado', () => ({ baixarAnexo: jest.fn(async () => 'file://x') }));
const mockDoTrade = jest.fn();
jest.mock('../lib/api/alertasCarteira', () => ({ buscarDoTrade: (...a: unknown[]) => mockDoTrade(...a) }));
const mockLojaGuardada = { id: 'pv-1', fantasia: 'Mercantil Compensa', razao_social: 'Mercantil Compensa LTDA' };
jest.mock('../lib/db/pontosVendaCache', () => ({ lerPontosVendaCache: jest.fn(async () => [mockLojaGuardada]) }));
// docs/177 §D: cartões de ruptura (desligados por padrão) e a fila de pedidos do aparelho.
let mockRupturas: unknown = { habilitado: false, cartoes: [] };
jest.mock('../lib/api/rupturasAviso', () => ({ buscarCartoesRuptura: jest.fn(async () => mockRupturas) }));
let mockFilaPedidos: unknown[] = [];
jest.mock('../lib/db/filaPedidosVenda', () => ({ listarPedidosLocais: jest.fn(async () => mockFilaPedidos) }));

// docs/160: cartão "Saldo flex" só com PEDIDO_VENDA_SALDO_FLEX ligado.
let mockFlexLigado = false;
jest.mock('../lib/api/parametros', () => ({
  buscarPoliticaSaldoFlex: jest.fn(async () => ({ habilitado: mockFlexLigado, credito_pct: 100, limite_negativo: 0, sem_saldo: 'AUTORIZA' })),
}));
jest.mock('../lib/api/saldoFlex', () => ({ buscarMeuSaldoFlex: jest.fn(async () => ({ saldo: 312.5, movimentos: [] })) }));
// docs/162: cartão de pontos só com XP_VENDEDOR = LIGADO.
const mockBuscarPontuacao = jest.fn(async () => ({
  estado: 'LIGADO', hoje: '2026-12-08', totais: { hoje: 80, semana: 1240, mes: 3100 },
  liga: { semana: { posicao: 3, participantes: 9, faltam_para_subir: 40, nome_acima: 'Ana' }, mes: null },
  desafios: [{ id: 'd1', titulo: 'Positivar Café Pilão', tipo: 'POSITIVAR_PRODUTO', produto: 'Café', meta: 20, feito: 13, concluido: false, pontos: 200, premio: null, inicio: '2026-12-07', fim: '2026-12-13', prazo: 'termina domingo' }],
  regras: [], pedidos_hoje: [], dica: null,
}));
jest.mock('../lib/api/pontosVendedor', () => ({ buscarPontuacaoVendedor: () => mockBuscarPontuacao() }));
// docs/163: cartão "Comissão prevista" só com PEDIDO_VENDA_COMISSAO ligado.
let mockComissaoLigada = false;
let mockComissao: unknown = { habilitado: false };
jest.mock('../lib/api/comissaoPrevista', () => ({
  buscarComissaoLigada: jest.fn(async () => mockComissaoLigada),
  buscarComissaoPrevista: jest.fn(async () => mockComissao),
}));
// docs/171: cartão "Pergunte ao assistente" só com o assistente disponível para o vendedor.
let mockAssistente = { disponivel: false };
jest.mock('../lib/api/assistente', () => ({ buscarSituacaoAssistente: jest.fn(async () => mockAssistente) }));
// docs/194: pendências de cadastro no Início só com INICIO_VENDEDOR_PENDENCIAS_CADASTRO ligado.
let mockPendenciasCadastro: unknown = { ligado: false, recursos: { cliente_novo: false, limite: false, localizacao: false }, itens: [] };
jest.mock('../lib/api/inicioVendedor', () => ({ buscarPendenciasCadastro: jest.fn(async () => mockPendenciasCadastro) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavegarAbas }) }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StyleSheet, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { espaco } from '../theme';
import { HomeVendedorScreen } from './HomeVendedorScreen';

jest.setTimeout(30_000);

function textos(arvore: ReactTestRenderer): string[] {
  const junta = (c: unknown): string => (Array.isArray(c) ? c.map(junta).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '');
  return arvore.root.findAllByType(Text).map((t) => junta(t.props.children));
}

async function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const navigation = { navigate: jest.fn() };
  let arvore!: ReactTestRenderer;
  await act(async () => {
    arvore = create(
      <QueryClientProvider client={qc}>
        <HomeVendedorScreen navigation={navigation as never} route={{ key: 'k', name: 'Inicio' } as never} />
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 20; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
  return { arvore, navigation };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRupturas = { habilitado: false, cartoes: [] };
  mockFilaPedidos = [];
  mockMetas = { metas: [] };
  mockCadastroLigado = false;
  mockEmpresa = { nome_fantasia: 'Boa Mesa' };
  const comunicado = (id: string, lido: string | null) => ({
    id, titulo: `Aviso ${id}`, texto: 'Texto', prioridade: 'NORMAL', exige_confirmacao: false, vigente: true,
    vigencia_inicio: null, vigencia_fim: null, publicado_em: new Date().toISOString(), autor: null, anexo: null,
    lido_em: lido, confirmado_em: null, pendente: lido === null,
  });
  mockCaixa.mockResolvedValue({ habilitado: true, comunicados: [comunicado('c1', null), comunicado('c2', null), comunicado('c3', '2026-12-01T10:00:00Z')] });
  mockDoTrade.mockResolvedValue({
    habilitado: true, total: 2, versao: 'v', gerado_em: null,
    alertas: [
      { id: 'a1', tipo: 'VALIDADE', tipo_registro: null, produto: { id: 'p1', descricao: 'Iogurte Natural 170 g' }, vinculo: null, observacao: null, promotor: 'Ana Souza', visita_em: null, aberto_em: null, validade: '2026-12-12', dias_para_vencer: 4, quantidade_gondola: null, quantidade_risco: 18, cliente: { id: 'pv-1', fantasia: 'Mercantil Compensa', codigo_externo: '77' } },
      { id: 'a2', tipo: 'RUPTURA', tipo_registro: null, produto: { id: 'p2', descricao: 'Óleo de Soja 900 ml' }, vinculo: null, observacao: null, promotor: 'Ana Souza', visita_em: '2026-12-05T13:00:00Z', aberto_em: null, validade: null, dias_para_vencer: null, quantidade_gondola: null, quantidade_risco: null, cliente: { id: 'pv-2', fantasia: 'Comercial Aleixo', codigo_externo: '78' } },
    ],
  });
  mockFlexLigado = false;
  mockContadorCentral = null;
  mockComissaoLigada = false;
  mockComissao = { habilitado: false };
  mockPendenciasCadastro = { ligado: false, recursos: { cliente_novo: false, limite: false, localizacao: false }, itens: [] };
});

it('docs/159: tudo desligado = Início igual a hoje (sino abre as notificações, sem bloco do trade)', async () => {
  const { arvore } = await montar();
  const t = textos(arvore);
  expect(t).not.toContain('Do trade na sua carteira');
  expect(mockCaixa).not.toHaveBeenCalled();
  expect(mockDoTrade).not.toHaveBeenCalled();
  const sino = arvore.root.findAll((n) => n.props.accessibilityLabel === 'Notificações: 2 novas' && typeof n.props.onPress === 'function')[0];
  await act(async () => sino.props.onPress());
  expect(mockNavegarAbas).toHaveBeenCalledWith('Historico', { screen: 'Notificacoes' });
});

it('Praxis #602: com a central na API, o sino conta só as não lidas dela e abre sempre a central', async () => {
  mockEmpresa = { nome_fantasia: 'Boa Mesa', comunicados_habilitado: true };
  mockContadorCentral = 7;
  const { arvore } = await montar();
  const sino = arvore.root.findAll((n) => n.props.accessibilityLabel === 'Notificações: 7 novas' && typeof n.props.onPress === 'function')[0];
  expect(sino).toBeDefined();
  await act(async () => sino.props.onPress());
  expect(mockNavegarAbas).toHaveBeenCalledWith('Historico', { screen: 'Notificacoes' });
});

it('docs/159: com comunicados o sino soma os não lidos e abre a caixa; com o trade, o bloco abre a ficha', async () => {
  mockEmpresa = { nome_fantasia: 'Boa Mesa', comunicados_habilitado: true, alertas_trade_vendedor: true };
  const { arvore, navigation } = await montar();
  const t = textos(arvore);
  expect(t).toContain('Do trade na sua carteira');
  expect(t).toContain('2 abertas ›');
  expect(t).toContain('Iogurte Natural 170 g vence em 4 dias · 18 un.');
  expect(t).toContain('Óleo de Soja 900 ml · por Ana, 05/12');

  // 1 comentário + 1 aviso de pedido + 2 comunicados não lidos.
  const sino = arvore.root.findAll((n) => n.props.accessibilityLabel === 'Notificações: 4 novas' && typeof n.props.onPress === 'function')[0];
  await act(async () => sino.props.onPress());
  expect(mockNavegarAbas).toHaveBeenCalledWith('Historico', { screen: 'Comunicados' });

  const linha = arvore.root.findAll((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Validade em Mercantil Compensa') && typeof n.props.onPress === 'function')[0];
  await act(async () => {
    linha.props.onPress();
    await new Promise((r) => setTimeout(r, 10));
  });
  expect(navigation.navigate).toHaveBeenCalledWith('Cliente', { cliente: mockLojaGuardada });

  const verTodas = arvore.root.findAll((n) => n.props.accessibilityLabel === '2 abertas. Ver todas' && typeof n.props.onPress === 'function')[0];
  await act(async () => verTodas.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('DoTrade');
});

it('docs/177 §D: cartão de ruptura no Início abre o cliente na aba Trade com o produto; some com o item na fila', async () => {
  const cartao = (id: string, cliente: string, produto: string) => ({
    id, cliente: { id: 'pv-1', fantasia: cliente, codigo_externo: '77' }, produto: { id: produto, descricao: 'Óleo de Soja 900 ml' },
    registrado_em: new Date(Date.now() - 3_600_000).toISOString(), expira_em: new Date(Date.now() + 3_600_000).toISOString(),
  });
  // Desligado (modo PUSH, padrão): nada no Início.
  const desligado = await montar();
  expect(textos(desligado.arvore)).not.toContain('Rupturas nas suas lojas');

  mockRupturas = { habilitado: true, modo: 'CARTAO', cartoes: [cartao('r1', 'Mercantil Compensa', 'p2')] };
  const { arvore, navigation } = await montar();
  const t = textos(arvore);
  expect(t).toContain('Rupturas nas suas lojas');
  expect(t).toContain('1 ruptura');
  expect(t).toContain('Óleo de Soja 900 ml em falta na gôndola');
  const linha = arvore.root.findAll((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Ruptura em Mercantil Compensa') && typeof n.props.onPress === 'function')[0];
  await act(async () => {
    linha.props.onPress();
    await new Promise((r) => setTimeout(r, 10));
  });
  expect(navigation.navigate).toHaveBeenCalledWith('Cliente', { cliente: mockLojaGuardada, abrirAba: 'trade', produtoSugeridoId: 'p2' });

  // Pedido com o produto na fila do aparelho (sem internet): o cartão some.
  mockFilaPedidos = [{ pontoVenda: { id: 'pv-1', fantasia: 'Mercantil Compensa' }, itens: [{ produto_uuid: 'p2' }], criadoEm: new Date().toISOString() }];
  const comPedido = await montar();
  expect(textos(comPedido.arvore)).not.toContain('Rupturas nas suas lojas');
});

it('docs/159 (revisão): puxar para atualizar relê a caixa do sino e o bloco "Do trade"; desligados, não chama', async () => {
  mockEmpresa = { nome_fantasia: 'Boa Mesa', comunicados_habilitado: true, alertas_trade_vendedor: true };
  const ligado = await montar();
  expect(mockCaixa).toHaveBeenCalledTimes(1);
  expect(mockDoTrade).toHaveBeenCalledTimes(1);
  await act(async () => {
    await Promise.all(mockRecarregar.map((f) => f()));
  });
  expect(mockCaixa).toHaveBeenCalledTimes(2);
  expect(mockDoTrade).toHaveBeenCalledTimes(2);
  await act(async () => ligado.arvore.unmount());

  jest.clearAllMocks();
  mockEmpresa = { nome_fantasia: 'Boa Mesa' };
  await montar();
  await act(async () => {
    await Promise.all(mockRecarregar.map((f) => f()));
  });
  expect(mockCaixa).not.toHaveBeenCalled();
  expect(mockDoTrade).not.toHaveBeenCalled();
});

it('cartão "Saldo flex" só com o parâmetro ligado, e abre o extrato (docs/160)', async () => {
  const desligado = await montar();
  expect(textos(desligado.arvore)).not.toContain('Saldo flex');

  mockFlexLigado = true;
  const { arvore, navigation } = await montar();
  const t = textos(arvore);
  expect(t).toContain('Saldo flex');
  expect(t.some((x) => x.replace(/\s/g, ' ').includes('312,50'))).toBe(true);
  const cartao = arvore.root.findAll((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Saldo flex:') && typeof n.props.onPress === 'function')[0];
  await act(async () => cartao.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('ExtratoFlex');
});

it('cartão "Minha pontuação" só com os pontos do vendedor ligados, e abre a tela (docs/162)', async () => {
  const desligado = await montar();
  expect(textos(desligado.arvore)).not.toContain('Minha pontuação');
  expect(mockBuscarPontuacao).not.toHaveBeenCalled();

  mockEmpresa = { nome_fantasia: 'Boa Mesa', controle_xp_habilitado: true, xp: { vendedor: 'LIGADO', ranking_habilitado: true } };
  const { arvore, navigation } = await montar();
  const t = textos(arvore);
  expect(t).toContain('Minha pontuação');
  expect(t).toContain('1.240 pts na semana · 3º de 9');
  expect(t).toContain('Desafio: positivar Café Pilão · 13 de 20');
  await act(async () => {
    arvore.root.findByProps({ accessibilityLabel: 'Pontos' }).props.onPress();
  });
  expect(navigation.navigate).toHaveBeenCalledWith('MinhaPontuacao');
});

it('cartão "Comissão prevista" só com o parâmetro ligado, e abre a tela (docs/163)', async () => {
  const desligado = await montar();
  expect(textos(desligado.arvore)).not.toContain('Comissão prevista');

  mockComissaoLigada = true;
  mockComissao = {
    habilitado: true, mes: '2026-12', fechado: false, atualizado_em: '2026-12-08T14:00:00Z', percentual_vendedor: null, tem_dado: true,
    transmitido: { valor: 55190, comissao: 1655.7, pedidos: 20, pedidos_sem_percentual: 0, percentual_medio: 3 },
    faturado: { valor: 41300, comissao: 1239, pedidos: 15, valor_devolvido: 0, percentual_medio: 3 },
    pedidos: [], aviso: '',
  };
  const { arvore, navigation } = await montar();
  const t = textos(arvore);
  expect(t).toContain('Comissão prevista');
  expect(t).toContain('no mês, sobre o transmitido');
  expect(t.some((x) => x.includes('1.655,70'))).toBe(true);
  const cartao = arvore.root.findAll((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Comissão prevista') && typeof n.props.onPress === 'function')[0];
  await act(async () => cartao.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('Comissao');

  // Sem % do ERP: o cartão diz que não há dado, sem número.
  mockComissao = { ...(mockComissao as object), tem_dado: false };
  const semDado = await montar();
  expect(textos(semDado.arvore)).toContain('Sem dado');
});

it('integração V3 (docs/164): saldo flex e comissão dividem a linha abaixo da meta; pontos depois dos atalhos', async () => {
  mockFlexLigado = true;
  mockComissaoLigada = true;
  mockComissao = {
    habilitado: true, mes: '2026-12', fechado: false, atualizado_em: '2026-12-08T14:00:00Z', percentual_vendedor: null, tem_dado: true,
    transmitido: { valor: 55190, comissao: 1655.7, pedidos: 20, pedidos_sem_percentual: 0, percentual_medio: 3 },
    faturado: { valor: 41300, comissao: 1239, pedidos: 15, valor_devolvido: 0, percentual_medio: 3 },
    pedidos: [], aviso: '',
  };
  mockEmpresa = { nome_fantasia: 'Boa Mesa', controle_xp_habilitado: true, xp: { vendedor: 'LIGADO', ranking_habilitado: true } };
  const { arvore } = await montar();
  const saldo = arvore.root.findAll((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Saldo flex:') && typeof n.props.onPress === 'function')[0];
  const comissao = arvore.root.findAll((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Comissão prevista') && typeof n.props.onPress === 'function')[0];
  // Mesma linha: o cartão da comissão está dentro do pai do cartão do saldo.
  expect(saldo.parent?.findAll((n) => n === comissao)).toHaveLength(1);

  const t = textos(arvore);
  const iMeta = t.indexOf('Transmitido hoje');
  const iSaldo = t.indexOf('Saldo flex');
  const iPontos = t.indexOf('Minha pontuação');
  const iAtalho = t.indexOf('Produtos');
  expect(iSaldo).toBeGreaterThan(-1);
  expect(iSaldo).toBeLessThan(iMeta);
  expect(iPontos).toBeGreaterThan(iAtalho);
});

// Filhos diretos (nós nativos) do corpo do Início: o conteúdo do ScrollView com o `contentContainerStyle`
// de padding e gap espaco.lg. Os componentes no meio (Blocos, Fragment, cartões) são atravessados.
type No = ReactTestRenderer['root'];
function nativos(n: No): No[] {
  return n.children.flatMap((c) => (typeof c === 'string' ? [] : typeof c.type === 'string' ? [c] : nativos(c)));
}
function filhosDoCorpo(arvore: ReactTestRenderer): No[] {
  const rolagem = arvore.root.findAll((n) => {
    if (typeof n.type !== 'string') return false;
    const st = StyleSheet.flatten(n.props.contentContainerStyle) ?? {};
    return st.padding === espaco.lg && st.gap === espaco.lg;
  })[0];
  // O RCTScrollView do jest tem o RefreshControl e a View do conteúdo (a do contentContainerStyle).
  const conteudo = nativos(rolagem).filter((n) => String(n.type) === 'View');
  expect(conteudo).toHaveLength(1);
  return nativos(conteudo[0]);
}
// View sem nada nativo dentro (um cartão que devolveu null não conta como conteúdo).
const vazia = (n: No) => String(n.type) === 'View' && nativos(n).length === 0 && !n.children.some((c) => typeof c === 'string');

it('revisão V3 (docs/164): flex e comissão desligados = nenhuma View vazia no Início; comissão sozinha sem a linha', async () => {
  const desligado = await montar();
  expect(filhosDoCorpo(desligado.arvore).filter(vazia)).toHaveLength(0);
  expect(textos(desligado.arvore)).not.toContain('Saldo flex');
  expect(textos(desligado.arvore)).not.toContain('Comissão prevista');

  // Comissão ligada e flex desligado: o cartão aparece sozinho, filho direto do corpo.
  mockComissaoLigada = true;
  mockComissao = {
    habilitado: true, mes: '2026-12', fechado: false, atualizado_em: '2026-12-08T14:00:00Z', percentual_vendedor: null, tem_dado: true,
    transmitido: { valor: 55190, comissao: 1655.7, pedidos: 20, pedidos_sem_percentual: 0, percentual_medio: 3 },
    faturado: { valor: 41300, comissao: 1239, pedidos: 15, valor_devolvido: 0, percentual_medio: 3 },
    pedidos: [], aviso: '',
  };
  const soComissao = await montar();
  expect(filhosDoCorpo(soComissao.arvore).filter(vazia)).toHaveLength(0);
  expect(textos(soComissao.arvore)).toContain('Comissão prevista');
  expect(textos(soComissao.arvore)).not.toContain('Saldo flex');
  const cartao = soComissao.arvore.root.findAll((n) => typeof n.type === 'string' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Comissão prevista'))[0];
  expect(filhosDoCorpo(soComissao.arvore)).toContain(cartao);
});

it('atalho "Cliente novo" só com o cadastro de cliente ligado, e abre a lista de cadastros (docs/147)', async () => {
  const desligado = await montar();
  expect(textos(desligado.arvore)).not.toContain('Cliente novo');

  mockCadastroLigado = true;
  const { arvore, navigation } = await montar();
  const atalho = arvore.root.findAll((n) => n.props.accessibilityLabel === 'Cliente novo' && typeof n.props.onPress === 'function')[0];
  await act(async () => atalho.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('ClientesNovos');
});

it('não tem "Emitir pedido"; tem os atalhos, o perfil no topo e as pendências', async () => {
  const { arvore, navigation } = await montar();
  const t = textos(arvore);
  expect(t.some((x) => /Emitir pedido|Novo pedido/.test(x))).toBe(false);
  expect(t).toEqual(expect.arrayContaining(['Carteira', 'Pedidos', 'Relatórios', 'Produtos', 'Pedidos com pendência']));
  expect(t).toContain('Bloqueado');
  expect(t).toContain('ERP bloqueou: limite de crédito');
  // Sem meta cadastrada: aviso honesto, sem número inventado.
  expect(t.some((x) => x.startsWith('Sem meta de valor'))).toBe(true);

  const perfil = arvore.root.findAll((n) => n.props.accessibilityLabel === 'Perfil e sincronização' && typeof n.props.onPress === 'function')[0];
  await act(async () => perfil.props.onPress());
  expect(mockNavegarAbas).toHaveBeenCalledWith('Perfil');

  const pendencia = arvore.root.findAll((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith('Comercial Aleixo · 4.861') && typeof n.props.onPress === 'function')[0];
  await act(async () => pendencia.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('AcompanhamentoPedido', { pedidoId: 'b1' });
});

it('com meta: realizado, falta e quanto por dia útil', async () => {
  mockMetas = { metas: [{ tipo: 'GERAL', indicadores: [{ indicador: 'valor', previsto: 260000, realizado: 55190, percentual: 21.2 }] }] };
  const { arvore } = await montar();
  const t = textos(arvore);
  expect(t.some((x) => x.startsWith('Meta de '))).toBe(true);
  expect(t).toContain('21%');
  expect(t).toContain('Falta');
  expect(t.some((x) => x.startsWith('Por dia ('))).toBe(true);
  expect(t.some((x) => x.startsWith('meta semanal'))).toBe(true);
});

it('docs/171: cartão do assistente só quando disponível; a sugestão já abre a conversa perguntando', async () => {
  const desligado = await montar();
  expect(textos(desligado.arvore)).not.toContain('Pergunte ao assistente');

  mockAssistente = { disponivel: true };
  const { arvore, navigation } = await montar();
  expect(textos(arvore)).toContain('Pergunte ao assistente');
  const campo = arvore.root.findAll((n) => n.props.accessibilityLabel === 'Escrever pergunta ao assistente' && typeof n.props.onPress === 'function')[0];
  await act(async () => campo.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('Assistente', undefined);
});

it('docs/194: pendências de cadastro desligadas = bloco "Pedidos com pendência" como antes', async () => {
  const { arvore } = await montar();
  const t = textos(arvore);
  expect(t).toContain('Pedidos com pendência');
  expect(t).not.toContain('Pendências');
});

it('docs/194: ligado, o bloco "Pendências" junta cliente novo, limite e localização e abre a tela certa', async () => {
  const item = (chave: string, cliente: string, texto: string, selo: string, tom: string, destino: unknown) => ({ chave, tipo: 'CLIENTE_NOVO', cliente, cliente_id: null, texto, selo, tom, destino, em: null });
  mockPendenciasCadastro = {
    ligado: true,
    recursos: { cliente_novo: true, limite: true, localizacao: true },
    itens: [
      item('cliente-novo:cn1', 'Mercearia Bom Preço do Coroado', 'Cliente novo enviado hoje 09:15', 'Aguardando aprovação', 'atencao', { tela: 'ClienteNovoAcompanhar', id: 'cn1' }),
      item('limite:l1', 'Minibox Japiim', 'Aumento de limite para R$ 12.000,00', 'Com o financeiro', 'info', { tela: 'Cliente', cliente_id: 'pv-1', aba: 'financeiro' }),
      item('sem-localizacao', '3 clientes da carteira', 'Sem localização confirmada.', 'Localização', 'neutro', { tela: 'MapaClientes' }),
    ],
  };
  const { arvore, navigation } = await montar();
  const t = textos(arvore);
  expect(t).toContain('Pendências');
  expect(t).toContain('Ver pedidos');
  expect(t).not.toContain('Pedidos com pendência');
  expect(t).toEqual(expect.arrayContaining(['Mercearia Bom Preço do Coroado', 'Aguardando aprovação', 'Aumento de limite para R$ 12.000,00', 'Com o financeiro', '3 clientes da carteira']));
  // Pela urgência: aguardando aprovação, depois com o financeiro, depois a localização.
  const nomes = t.filter((x) => ['Mercearia Bom Preço do Coroado', 'Minibox Japiim', '3 clientes da carteira'].includes(x));
  expect(nomes).toEqual(['Mercearia Bom Preço do Coroado', 'Minibox Japiim', '3 clientes da carteira']);

  const tocarLinha = async (inicio: string) => {
    const linha = arvore.root.findAll((n) => typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityLabel.startsWith(inicio) && typeof n.props.onPress === 'function')[0];
    await act(async () => {
      linha.props.onPress();
      await new Promise((r) => setTimeout(r, 10));
    });
  };
  await tocarLinha('Mercearia Bom Preço do Coroado');
  expect(navigation.navigate).toHaveBeenCalledWith('ClienteNovoAcompanhar', { id: 'cn1' });
  await tocarLinha('Minibox Japiim');
  expect(navigation.navigate).toHaveBeenCalledWith('Cliente', { cliente: mockLojaGuardada, abrirAba: 'financeiro' });
  await tocarLinha('3 clientes da carteira');
  expect(navigation.navigate).toHaveBeenCalledWith('MapaClientes');
});
