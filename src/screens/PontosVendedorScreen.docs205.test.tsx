// docs/205 — "Visitas de hoje" na tela de pontos do vendedor (protótipo V3), atrás de
// XP_VENDEDOR_VISITAS_HOJE: a API manda `visitas_hoje` (null = desligado, só "Pedidos de hoje").

const mockPontuacao = jest.fn();
jest.mock('../lib/api/pontosVendedor', () => ({
  buscarPontuacaoVendedor: () => mockPontuacao(),
  buscarRankingVendedor: jest.fn(async () => undefined),
}));
jest.mock('../lib/network', () => ({ useEstaOnline: () => true }));
jest.mock('../lib/useRecarregarAoFocar', () => ({ useRecarregarAoFocar: () => ({ atualizando: false, puxarParaAtualizar: jest.fn() }) }));
jest.mock('../lib/auth/AuthContext', () => ({
  useAuth: () => ({ usuario: { id: 'u1', nome: 'Carlos', empresa: { controle_xp_habilitado: true, xp: { vendedor: 'LIGADO', vendedor_ranking: false } } } }),
}));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { PontuacaoVendedor } from '../types/api';
import { PontosVendedorScreen } from './PontosVendedorScreen';

jest.setTimeout(30_000);

const base: PontuacaoVendedor = {
  estado: 'LIGADO',
  hoje: '2026-12-08',
  totais: { hoje: 50, semana: 1240, mes: 3100 },
  liga: null,
  desafios: [],
  regras: [],
  pedidos_hoje: [{ pedido_id: 'p1', loja: 'Comercial Aleixo', hora: '09:12', pontos: 50, aguarda_faturar: false }],
  dica: null,
};

function textos(arvore: ReactTestRenderer): string[] {
  const junta = (c: unknown): string => (Array.isArray(c) ? c.map(junta).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '');
  return arvore.root.findAllByType(Text).map((t) => junta(t.props.children));
}

async function esperar() {
  for (let i = 0; i < 15; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
}

async function abrirHoje(): Promise<string[]> {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let arvore!: ReactTestRenderer;
  await act(async () => {
    arvore = create(
      <QueryClientProvider client={qc}>
        <PontosVendedorScreen />
      </QueryClientProvider>,
    );
  });
  await esperar();
  await act(async () => {
    arvore.root.findAllByProps({ accessibilityRole: 'tab' })[0].props.onPress();
  });
  await esperar();
  return textos(arvore);
}

it('desligado (visitas_hoje null): só "Pedidos de hoje", como antes', async () => {
  mockPontuacao.mockResolvedValue({ ...base, visitas_hoje: null });
  const t = await abrirHoje();
  expect(t).toContain('Pedidos de hoje');
  expect(t).not.toContain('Visitas de hoje');
});

it('API antiga (sem o campo): também só "Pedidos de hoje"', async () => {
  mockPontuacao.mockResolvedValue(base);
  const t = await abrirHoje();
  expect(t).not.toContain('Visitas de hoje');
});

it('ligado: visitas feitas e da rota com os pontos de cada uma, e os pedidos de hoje logo abaixo', async () => {
  mockPontuacao.mockResolvedValue({
    ...base,
    visitas_hoje: [
      { ponto_venda_id: 'l1', loja: 'Comercial Aleixo', situacao: 'PEDIDO', hora: '09:12', pontos: 50, pedidos: 1 },
      { ponto_venda_id: 'l2', loja: 'Bodega do Zé', situacao: 'VISITADA', hora: '10:00', pontos: 0, pedidos: 0 },
      { ponto_venda_id: 'l3', loja: 'Mercantil Compensa', situacao: 'A_VISITAR', hora: '14:00', pontos: 0, pedidos: 0 },
      { ponto_venda_id: 'l4', loja: 'Minibox Japiim', situacao: 'A_VISITAR', hora: null, pontos: 0, pedidos: 0 },
    ],
  });
  const t = await abrirHoje();
  const visitas = t.indexOf('Visitas de hoje');
  expect(visitas).toBeGreaterThanOrEqual(0);
  expect(t.indexOf('Pedidos de hoje')).toBeGreaterThan(visitas);
  expect(t).toContain('2 de 4 visitados');
  expect(t).toContain('pedido emitido · 09:12');
  expect(t).toContain('+50 pts');
  expect(t).toContain('visitada · 10:00 · sem pedido');
  expect(t).toContain('previsto 14:00');
  expect(t).toContain('na rota de hoje');
  expect(t.filter((x) => x === 'a visitar')).toHaveLength(2);
});

it('ligado sem visita nem rota: diz que não há visitas', async () => {
  mockPontuacao.mockResolvedValue({ ...base, visitas_hoje: [] });
  const t = await abrirHoje();
  expect(t).toContain('Visitas de hoje');
  expect(t).toContain('Nenhuma visita hoje. Os clientes da sua rota de hoje aparecem aqui.');
});
