jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
const mockIncluir = jest.fn();
const mockLoja = jest.fn();
jest.mock('../cliente/useAcoesCliente', () => ({
  useAcoesCliente: () => ({ emitePedido: true, dicaIncluir: null, incluirDoAssistente: mockIncluir }),
}));
jest.mock('../inicio/BlocoDoTrade', () => ({ lojaParaFicha: (...a: unknown[]) => mockLoja(...a) }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import type { CartaoAssistente } from '../../lib/api/assistente';
import { CartaoDaResposta } from './CartoesAssistente';

// docs/171: o cartão de produtos do assistente monta o rascunho e abre "Emitir pedido" com os itens
// marcados; nada é enviado (quem envia é o vendedor, no fechamento).

const produto = (id: string, descricao: string, preco: number) => ({ id, descricao, codigo_barras: null, codigo_externo: id, preco_tabela: preco, desconto_maximo_pct: null });
const CARTAO: CartaoAssistente = {
  tipo: 'produtos',
  titulo: '2 produtos',
  ponto_venda_id: 'pv-1',
  cliente: 'Mercado Silva',
  itens: [
    { produto: produto('arroz', 'Arroz Tipo 1 5kg', 24.9), quantidade: 22, detalhe: 'Costuma levar 20 un. (+10%)' },
    { produto: produto('feijao', 'Feijão Carioca 1kg', 8.5), quantidade: 24, detalhe: null },
  ],
  ficaram_fora: [],
};

const textos = (t: ReactTestRenderer) => t.root.findAllByType(Text).map((n) => [n.props.children].flat().join('').replace(/\u00a0/g, ' '));
function botao(t: ReactTestRenderer, comeco: string) {
  const alvo = t.root.findAll(
    (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((x) => [x.props.children].flat().join('').startsWith(comeco)),
  ).pop();
  if (!alvo) throw new Error(`sem botão "${comeco}": ${textos(t).join(' | ')}`);
  return alvo;
}

async function montar(cartao: CartaoAssistente) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let tela!: ReactTestRenderer;
  await act(async () => {
    tela = create(
      <QueryClientProvider client={queryClient}>
        <CartaoDaResposta cartao={cartao} onAbrirCliente={jest.fn()} />
      </QueryClientProvider>,
    );
  });
  // a busca do cliente no aparelho (react-query) resolve depois do primeiro render
  for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return tela;
}

beforeEach(() => {
  mockIncluir.mockReset();
  mockLoja.mockReset().mockResolvedValue({ id: 'pv-1', fantasia: 'Mercado Silva' });
});

it('"Emitir pedido" abre o rascunho com os itens marcados', async () => {
  const tela = await montar(CARTAO);
  expect(textos(tela)).toContain('Emitir pedido com 2 itens · R$ 751,80');

  // Desmarca o feijão: o botão muda e o rascunho leva só o arroz.
  await act(async () => botao(tela, 'Feijão').props.onPress());
  await act(async () => botao(tela, 'Emitir pedido').props.onPress());
  expect(mockIncluir).toHaveBeenCalledWith([{ produto: produto('arroz', 'Arroz Tipo 1 5kg', 24.9), quantidade: 22 }]);
  expect(mockLoja).toHaveBeenCalledWith('pv-1');
});

it('sem nenhum marcado não abre o pedido', async () => {
  const tela = await montar(CARTAO);
  await act(async () => botao(tela, 'Arroz').props.onPress());
  await act(async () => botao(tela, 'Feijão').props.onPress());
  expect(textos(tela)).toContain('Marque ao menos um produto');
  await act(async () => botao(tela, 'Marque ao menos um produto').props.onPress());
  expect(mockIncluir).not.toHaveBeenCalled();
});

it('cliente que não está no aparelho: avisa em vez do botão', async () => {
  mockLoja.mockResolvedValue(null);
  const tela = await montar(CARTAO);
  expect(textos(tela).some((t) => t.startsWith('Não achei este cliente no aparelho'))).toBe(true);
});

it('cartão de clientes leva ao cliente da linha', async () => {
  const abrir = jest.fn();
  let tela!: ReactTestRenderer;
  await act(async () => {
    tela = create(
      <CartaoDaResposta
        cartao={{ tipo: 'clientes', titulo: 'Vencido na rota de hoje', itens: [{ ponto_venda_id: 'pv-9', nome: 'Comercial Santos', linha: { valor: 50, formato: 'moeda', texto: '1 título' }, selo: 'Vencido há 5 dias', tom: 'aviso' }], total: 3 }}
        onAbrirCliente={abrir}
      />,
    );
  });
  expect(textos(tela)).toContain('R$ 50,00 · 1 título');
  expect(textos(tela)).toContain('E mais 2 na lista completa.');
  await act(async () => botao(tela, 'Abrir cliente').props.onPress());
  expect(abrir).toHaveBeenCalledWith('pv-9');
});
