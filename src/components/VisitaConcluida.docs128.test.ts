// docs/128 P1 (revisão) — a tela de visita concluída não sugere como "Próxima visita" uma OS que já
// teve o checkout confirmado neste aparelho, mesmo que a Agenda de hoje (cache) ainda a traga PENDENTE.

jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../lib/api/ordensServico', () => ({ listarOrdensServicoAgenda: jest.fn() }));
jest.mock('../lib/api/parametros', () => ({ buscarRoteiroPorSequencia: jest.fn() }));
jest.mock('../lib/api/xp', () => ({ buscarPontuacaoHoje: jest.fn(), buscarPontuacaoVisita: jest.fn() }));
jest.mock('../lib/api/pontosVenda', () => ({ buscarPontoVenda: jest.fn(), listarPontosVenda: jest.fn() }));
jest.mock('../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: null }) }));
jest.mock('../lib/db/osConcluidasLocal', () => ({ listarOsConcluidasLocal: jest.fn(async () => []) }));
jest.mock('../lib/useFilaEnvioAtualizada', () => ({ useAoAtualizarFilaEnvio: () => {} }));

import type { OrdemServico } from '../types/api';
import { resumoDoDia } from './VisitaConcluida';

const HOJE = '2026-12-07';
const os = (id: string, horario: string, status: OrdemServico['status'] = 'PENDENTE') =>
  ({ id, status, horario_previsto: horario, prazo_inicio: `${HOJE}T00:00:00`, prazo_fim: `${HOJE}T23:59:59`, ponto_venda: { id: `pdv-${id}` } }) as unknown as OrdemServico;

// De manhã a OS A foi concluída (checkout confirmado), mas a Agenda relida caiu no cache com A PENDENTE.
const AGENDA = [os('os-A', '08:00'), os('os-B', '10:00'), os('os-C', '14:00')];

it('sem marca no aparelho, a mais cedo pendente é a próxima (comportamento de antes)', () => {
  expect(resumoDoDia(AGENDA, new Set(), 'os-B', null, HOJE, false)?.proxima?.id).toBe('os-A');
});

it('OS concluída no aparelho não vira "Próxima visita" e conta como feita', () => {
  const dia = resumoDoDia(AGENDA, new Set(['os-A']), 'os-B', null, HOJE, false);
  expect(dia?.proxima?.id).toBe('os-C');
  expect(dia?.feitas).toBe(2); // A (no aparelho) + B (esta visita)
  expect(dia?.total).toBe(3);
});
