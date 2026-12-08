// docs/162 §6 — "Minha pontuação" do vendedor: placar por período, desafios, regras e liga.

const mockRanking = jest.fn(async (periodo: string) => ({
  periodo, inicio: '2026-12-07', fecha_em: '2026-12-14T03:00:00.000000Z', grupo: 'Equipe', participantes: 9,
  linhas: [
    { posicao: 1, nome: 'Bruno', pontos: 1800, eu: false, foto_url: null },
    { posicao: 3, nome: 'Carlos', pontos: 1240, eu: true, foto_url: null },
  ],
  escondidos: 6, eu: { posicao: 3, pontos: 1240 }, alvo: { nome: 'Ana', faltam: 40 },
}));
jest.mock('../lib/api/pontosVendedor', () => ({
  buscarPontuacaoVendedor: jest.fn(async () => ({
    estado: 'LIGADO', hoje: '2026-12-08', totais: { hoje: 80, semana: 1240, mes: 3100 },
    liga: { semana: { posicao: 3, participantes: 9, faltam_para_subir: 40, nome_acima: 'Ana' }, mes: { posicao: 1, participantes: 9, faltam_para_subir: null, nome_acima: null } },
    desafios: [{ id: 'd1', titulo: 'Positivar Café Pilão', tipo: 'POSITIVAR_PRODUTO', produto: 'Café', meta: 20, feito: 13, concluido: false, pontos: 200, premio: 'Vale R$ 100', inicio: '2026-12-07', fim: '2026-12-13', prazo: 'termina domingo' }],
    regras: [{ chave: 'mix', nome: 'Mix', sub: 'produto que o cliente nunca comprou', pontos: 10, por_produto: true }],
    pedidos_hoje: [{ pedido_id: 'p1', loja: 'Comercial Aleixo', hora: '09:12', pontos: 80, aguarda_faturar: true }],
    dica: '12 clientes da sua carteira ainda não compraram no mês',
  })),
  buscarRankingVendedor: (periodo: string) => mockRanking(periodo),
}));
jest.mock('../lib/network', () => ({ useEstaOnline: () => true }));
jest.mock('../lib/useRecarregarAoFocar', () => ({ useRecarregarAoFocar: () => ({ atualizando: false, puxarParaAtualizar: jest.fn() }) }));
jest.mock('../lib/auth/AuthContext', () => ({
  useAuth: () => ({ usuario: { id: 'u1', nome: 'Carlos', empresa: { controle_xp_habilitado: true, xp: { vendedor: 'LIGADO', ranking_habilitado: true } } } }),
}));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { PontosVendedorScreen } from './PontosVendedorScreen';

jest.setTimeout(30_000);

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

it('mostra a semana com a posição, o desafio, as regras e a liga; troca para hoje', async () => {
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
  let t = textos(arvore);
  expect(t).toContain('1.240 pts');
  expect(t).toContain('3º de 9 na equipe · faltam 40 pts para passar Ana');
  expect(t).toContain('Positivar Café Pilão');
  expect(t).toContain('Prêmio: +200 pts · Vale R$ 100');
  expect(t).toContain('+10/produto');
  expect(t).toContain('Você');
  expect(mockRanking).toHaveBeenCalledWith('semana');
  expect(t).not.toContain('Pedidos de hoje');
  // O instante do servidor (ISO, em UTC) nunca aparece cru: texto fixo como no protótipo.
  expect(t).toContain('Fecha segunda, 00h.');
  expect(t.join(' ')).not.toContain('2026-12-14T03');

  await act(async () => {
    arvore.root.findAllByProps({ accessibilityRole: 'tab' })[0].props.onPress();
  });
  await esperar();
  t = textos(arvore);
  expect(t).toContain('80 pts');
  expect(t).toContain('Pedidos de hoje');
  expect(t).toContain('Comercial Aleixo');
  expect(t).toContain('09:12 · "sem corte" aguarda faturar');
});
