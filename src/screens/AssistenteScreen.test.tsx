// docs/171 (revisão): "Nova conversa" no meio da espera abre uma conversa limpa. A falha da pergunta
// abortada ("Você cancelou a pergunta.") não pode cair nela nem ficar guardada no cache do dia.
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../components/assistente/CartoesAssistente', () => ({ CartaoDaResposta: () => null }));
jest.mock('../components/inicio/BlocoDoTrade', () => ({ lojaParaFicha: jest.fn() }));
jest.mock('../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: { id: 'u-1', nome: 'Carlos Lima' } }) }));
const mockSalvar = jest.fn(async () => undefined);
jest.mock('../lib/db/consultasCache', () => ({ lerConsultaCache: jest.fn(async () => null), salvarConsultaCache: (...a: unknown[]) => mockSalvar(...(a as [])) }));
jest.mock('../lib/api/assistente', () => {
  // Sem o módulo real: ele carrega o cliente HTTP do app, que deixa o jest preso no fim.
  class ErroAssistente extends Error {
    estado: string;
    constructor(mockEstado: string, mockMensagem: string) {
      super(mockMensagem);
      this.estado = mockEstado;
    }
  }
  return {
    ErroAssistente,
    avisarGestorAssistente: jest.fn(),
    // docs/198 §3: passos reais que o servidor informa.
    buscarAndamentoAssistente: jest.fn(async () => ({ etapas: [], terminou: false })),
    buscarSituacaoAgora: jest.fn(async () => ({ disponivel: true, estado: 'ok', mensagem: null, carteira: 10 })),
    // Fica "pensando" até o app abortar; aí falha como o axios cancelado.
    perguntarAssistente: jest.fn(
      (_corpo: unknown, sinal?: AbortSignal) => new Promise((_ok, falha) => sinal?.addEventListener('abort', () => falha(new ErroAssistente('ok', 'Pergunta cancelada.')))),
    ),
  };
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import * as apiAssistente from '../lib/api/assistente';
import { AssistenteScreen, INTERVALO_ANDAMENTO_MS } from './AssistenteScreen';

// Tela inteira com react-query: na suíte completa (workers em paralelo) o 1º render passa de 5 s.
jest.setTimeout(30_000);

const textos = (t: ReactTestRenderer) => t.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));
function tocar(t: ReactTestRenderer, rotulo: string) {
  const alvo = t.root.findAll((n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((x) => [x.props.children].flat().join('') === rotulo)).pop();
  if (!alvo) throw new Error(`sem "${rotulo}": ${textos(t).join(' | ')}`);
  return act(async () => alvo.props.onPress());
}
const esperar = async () => {
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};

it('"Nova conversa" durante a espera não deixa a falha da pergunta cancelada na conversa nova', async () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const navigation = { setOptions: jest.fn(), goBack: jest.fn(), navigate: jest.fn() };
  let tela!: ReactTestRenderer;
  await act(async () => {
    tela = create(
      <QueryClientProvider client={queryClient}>
        <AssistenteScreen navigation={navigation as never} route={{ key: 'a', name: 'Assistente', params: { pergunta: 'Quanto falta para a meta?' } } as never} />
      </QueryClientProvider>,
    );
  });
  await esperar();
  expect(textos(tela)).toContain('Quanto falta para a meta?');

  await tocar(tela, 'Nova conversa');
  await esperar();

  expect(textos(tela)).not.toContain('Quanto falta para a meta?');
  expect(textos(tela).join(' ')).not.toMatch(/cancelou a pergunta/);
  const ultimoSalvo = (mockSalvar.mock.calls.at(-1) as unknown as [string, { mensagens: unknown[] }])[1];
  expect(ultimoSalvo.mensagens).toEqual([]);
  act(() => tela.unmount());
});

function montar(params: Record<string, unknown>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const navigation = { setOptions: jest.fn(), goBack: jest.fn(), navigate: jest.fn() };
  return create(
    <QueryClientProvider client={queryClient}>
      <AssistenteScreen navigation={navigation as never} route={{ key: 'a', name: 'Assistente', params } as never} />
    </QueryClientProvider>,
  );
}

it('docs/198: a espera mostra só os passos que o servidor informou', async () => {
  const andamento = apiAssistente.buscarAndamentoAssistente as jest.Mock;
  andamento.mockResolvedValue({
    etapas: [
      { etapa: 'ia', texto: 'Consultando a IA', em: '2026-12-23T12:00:00Z' },
      { etapa: 'minha_meta', texto: 'Lendo a sua meta', em: '2026-12-23T12:00:01Z' },
    ],
    terminou: false,
  });
  let tela!: ReactTestRenderer;
  await act(async () => {
    tela = montar({ pergunta: 'Quanto falta para a meta?' });
  });
  await esperar();
  // Antes da primeira consulta: só o que é verdade (a pergunta foi enviada), nenhum passo inventado.
  expect(textos(tela)).toContain('Pergunta enviada, esperando o servidor…');
  expect(textos(tela)).not.toContain('Lendo a sua meta');

  await act(async () => {
    await new Promise((r) => setTimeout(r, INTERVALO_ANDAMENTO_MS + 200));
  });
  await esperar();
  expect(andamento).toHaveBeenCalledWith(expect.any(String));
  expect(textos(tela)).toContain('Consultando a IA');
  expect(textos(tela)).toContain('Lendo a sua meta');
  expect(textos(tela)).not.toContain('Pergunta enviada, esperando o servidor…');
  await tocar(tela, 'Nova conversa');
  act(() => tela.unmount());
});

it('docs/198: aberto pelo supervisor, pergunta com o escopo da equipe', async () => {
  const situacao = apiAssistente.buscarSituacaoAgora as jest.Mock;
  situacao.mockResolvedValue({ disponivel: true, escopo: 'equipe', estado: 'ok', mensagem: null, equipe: 3 });
  const perguntar = apiAssistente.perguntarAssistente as jest.Mock;
  perguntar.mockClear();
  let tela!: ReactTestRenderer;
  await act(async () => {
    tela = montar({ escopo: 'equipe' });
  });
  await esperar();
  expect(situacao).toHaveBeenCalledWith('equipe');
  expect(textos(tela).join(' ')).toMatch(/Sua equipe · 3 vendedores/);
  await tocar(tela, 'Quem está abaixo da meta?');
  await esperar();
  expect(perguntar).toHaveBeenCalledWith(expect.objectContaining({ pergunta: 'Quem está abaixo da meta?', escopo: 'equipe', ponto_venda_uuid: null }), expect.anything());
  await tocar(tela, 'Nova conversa');
  act(() => tela.unmount());
});
