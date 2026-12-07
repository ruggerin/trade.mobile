// docs/128 P1 (revisão) — a resposta da REDE da Agenda e das pendências tira do aparelho a OS que o
// servidor reabriu (gestor anulou a visita); a do cache nunca. E a tela só recebe as OS depois disso,
// pra já reler a lista do aparelho atualizada.

const mockGet = jest.fn();
jest.mock('./client', () => ({ apiClient: { get: (...a: unknown[]) => mockGet(...a) } }));
jest.mock('../db/database', () => ({ ehErroDeRede: (e: { isAxiosError?: boolean }) => Boolean(e?.isAxiosError) }));
jest.mock('../db/ordensServicoCache', () => ({ salvarOrdensServicoCache: jest.fn(async () => {}), lerOrdensServicoCache: jest.fn() }));
jest.mock('../db/consultasCache', () => ({ consultaComCache: jest.fn() }));
jest.mock('../redeComPrazo', () => ({ redeComPrazo: jest.fn() }));
jest.mock('../db/osConcluidasLocal', () => ({ esquecerReabertasNoServidor: jest.fn() }));

import { lerOrdensServicoCache } from '../db/ordensServicoCache';
import { esquecerReabertasNoServidor } from '../db/osConcluidasLocal';
import { redeComPrazo } from '../redeComPrazo';
import { buscarAgendaNaRede, listarOrdensServicoPendentes } from './ordensServico';

const esquecer = esquecerReabertasNoServidor as jest.Mock;
const ORDENS = [{ id: 'os-6580', status: 'PENDENTE' }];

beforeEach(() => {
  jest.clearAllMocks();
  esquecer.mockResolvedValue(undefined);
  mockGet.mockResolvedValue({ data: { ordens_servico: ORDENS } });
});

it('Agenda pela rede: confere as OS do aparelho com a hora do pedido, antes de devolver', async () => {
  const ordem: string[] = [];
  esquecer.mockImplementation(async () => {
    ordem.push('conferiu');
  });
  const antes = Date.now();
  const resposta = await buscarAgendaNaRede({ prazoDe: '2026-12-07', prazoAte: '2026-12-07' }).then((r) => {
    ordem.push('devolveu');
    return r;
  });
  expect(resposta).toBe(ORDENS);
  expect(ordem).toEqual(['conferiu', 'devolveu']);
  const [ordens, pedidaEm] = esquecer.mock.calls[0];
  expect(ordens).toBe(ORDENS);
  expect((pedidaEm as Date).getTime()).toBeGreaterThanOrEqual(antes);
});

it('falha ao conferir não derruba a consulta', async () => {
  esquecer.mockRejectedValue(new Error('disco cheio'));
  await expect(buscarAgendaNaRede({ prazoDe: '2026-12-07', prazoAte: '2026-12-07' })).resolves.toBe(ORDENS);
});

it('pendências: só a chamada de rede confere, o cache não', async () => {
  (redeComPrazo as jest.Mock).mockImplementation(async (op: { rede: () => Promise<unknown> }) => op.rede());
  await listarOrdensServicoPendentes();
  expect(esquecer).toHaveBeenCalledWith(ORDENS, expect.any(Date));

  esquecer.mockClear();
  (lerOrdensServicoCache as jest.Mock).mockResolvedValue(ORDENS);
  (redeComPrazo as jest.Mock).mockImplementation(async (op: { lerCache: () => Promise<unknown> }) => op.lerCache());
  await listarOrdensServicoPendentes();
  expect(esquecer).not.toHaveBeenCalled();
});
