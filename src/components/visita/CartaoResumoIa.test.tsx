// docs/198 §1: cartão "Resumo da visita". A IA só é chamada no toque; sem internet mostra o último
// resumo guardado com a data e o botão fica desligado.
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('../../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: { id: 'u-1', nome: 'Ana' } }) }));
let mockOnline = true;
jest.mock('../../lib/network', () => ({ useEstaOnline: () => mockOnline }));
const mockGuardado: { valor: unknown } = { valor: null };
const mockSalvar = jest.fn(async () => undefined);
jest.mock('../../lib/db/consultasCache', () => ({
  lerConsultaCache: jest.fn(async () => mockGuardado.valor),
  salvarConsultaCache: (...a: unknown[]) => mockSalvar(...(a as [])),
}));
jest.mock('../../lib/api/assistente', () => {
  class ErroAssistente extends Error {
    estado: string;
    constructor(mockEstado: string, mockMensagem: string) {
      super(mockMensagem);
      this.estado = mockEstado;
    }
  }
  return { ErroAssistente };
});
const mockGerar = jest.fn();
jest.mock('../../lib/api/resumoVisitaIa', () => ({ gerarResumoVisita: (...a: unknown[]) => mockGerar(...a), buscarSituacaoResumoVisita: jest.fn() }));

import { Text } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { ErroAssistente } from '../../lib/api/assistente';
import { CartaoResumoIa } from './CartaoResumoIa';

const textos = (t: ReactTestRenderer) => t.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));
const botao = (t: ReactTestRenderer, rotulo: string) =>
  t.root.findAll((n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((x) => [x.props.children].flat().join('') === rotulo)).pop();
const esperar = async () => {
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};

beforeEach(() => {
  mockOnline = true;
  mockGuardado.valor = null;
  mockGerar.mockReset();
  mockSalvar.mockClear();
});

it('não chama a IA sozinho; gera no toque e guarda no aparelho', async () => {
  mockGerar.mockResolvedValue({ texto: '- Compra **arroz** sempre.\nComece por: repor o arroz.', ponto_venda_id: 'pv-1', gerado_em: new Date().toISOString(), fonte_em: null, cortada: false });
  let t!: ReactTestRenderer;
  await act(async () => {
    t = create(<CartaoResumoIa pontoVendaId="pv-1" />);
  });
  await esperar();
  expect(mockGerar).not.toHaveBeenCalled();
  expect(textos(t)).toContain('Gerar resumo da visita');

  await act(async () => botao(t, 'Gerar resumo da visita')!.props.onPress());
  await esperar();
  expect(mockGerar).toHaveBeenCalledWith('pv-1');
  // O negrito vem em Text aninhado: o texto da linha é a junção das partes.
  expect(textos(t).join('')).toContain('Compra arroz sempre.');
  expect(textos(t)).toContain('Comece por: repor o arroz.');
  expect(textos(t).join(' ')).toMatch(/Gerado às \d\d:\d\d/);
  expect(mockSalvar).toHaveBeenCalledWith('resumo-visita-ia:u-1:pv-1', expect.objectContaining({ ponto_venda_id: 'pv-1' }));
  expect(textos(t)).toContain('Gerar de novo');
  act(() => t.unmount());
});

it('sem internet mostra o último resumo guardado com a data e não gera', async () => {
  mockOnline = false;
  mockGuardado.valor = { texto: '- Título vencido de R$ 100,00.', gerado_em: new Date(2026, 11, 10, 8, 0).toISOString(), ponto_venda_id: 'pv-1' };
  let t!: ReactTestRenderer;
  await act(async () => {
    t = create(<CartaoResumoIa pontoVendaId="pv-1" />);
  });
  await esperar();
  expect(textos(t)).toContain('Título vencido de R$ 100,00.');
  expect(textos(t).join(' ')).toMatch(/Gerado em 10\/12, 08:00 · sem internet, é o último resumo guardado/);
  const b = botao(t, 'Precisa de internet para gerar');
  expect(b?.props.disabled).toBe(true);
  expect(mockGerar).not.toHaveBeenCalled();
  act(() => t.unmount());
});

it('teto do mês: mostra o estado do assistente, sem valor em dólar', async () => {
  mockGerar.mockRejectedValue(new ErroAssistente('teto', 'A sua empresa definiu um limite mensal para o assistente e ele já foi usado. Volta em 01/01.'));
  let t!: ReactTestRenderer;
  await act(async () => {
    t = create(<CartaoResumoIa pontoVendaId="pv-1" />);
  });
  await esperar();
  await act(async () => botao(t, 'Gerar resumo da visita')!.props.onPress());
  await esperar();
  expect(textos(t)).toContain('O limite de uso deste mês acabou');
  expect(textos(t).join(' ')).not.toMatch(/US\$/);
  act(() => t.unmount());
});

it('"Montar pedido sugerido" (protótipo V1) aparece com o resumo e a sugestão ligada, e leva ao pedido', async () => {
  mockGuardado.valor = { texto: '- Parou de comprar o café.\nComece por: repor o café.', gerado_em: new Date().toISOString(), ponto_venda_id: 'pv-1' };
  const montar = jest.fn();
  let t!: ReactTestRenderer;
  await act(async () => {
    t = create(<CartaoResumoIa pontoVendaId="pv-1" onMontarPedido={montar} />);
  });
  await esperar();
  await act(async () => botao(t, 'Montar pedido sugerido')!.props.onPress());
  expect(montar).toHaveBeenCalledTimes(1);
  expect(mockGerar).not.toHaveBeenCalled();
  act(() => t.unmount());

  // Sem a sugestão de pedido ligada (null) ou sem resumo ainda: o botão não aparece.
  await act(async () => {
    t = create(<CartaoResumoIa pontoVendaId="pv-1" onMontarPedido={null} />);
  });
  await esperar();
  expect(textos(t)).not.toContain('Montar pedido sugerido');
  act(() => t.unmount());
  mockGuardado.valor = null;
  await act(async () => {
    t = create(<CartaoResumoIa pontoVendaId="pv-1" onMontarPedido={montar} />);
  });
  await esperar();
  expect(textos(t)).not.toContain('Montar pedido sugerido');
  act(() => t.unmount());
});

it('cota do dia (VISITA_VENDEDOR_RESUMO_IA_DIA): fala de resumos, não de perguntas', async () => {
  mockGerar.mockRejectedValue(new ErroAssistente('limite_dia', 'Você já gerou os 10 resumos de hoje.'));
  let t!: ReactTestRenderer;
  await act(async () => {
    t = create(<CartaoResumoIa pontoVendaId="pv-1" />);
  });
  await esperar();
  await act(async () => botao(t, 'Gerar resumo da visita')!.props.onPress());
  await esperar();
  expect(textos(t)).toContain('Os resumos de hoje acabaram');
  expect(textos(t)).toContain('Você já gerou os 10 resumos de hoje.');
  act(() => t.unmount());
});
