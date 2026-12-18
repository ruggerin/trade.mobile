// docs/172 (revisão) — depois que a fila envia a etapa, ela não pode voltar a aparecer como aberta:
// a fila do aparelho só é trocada na tela depois de o servidor ser relido.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { MinhaAcao, MovimentoLocal, RespostaMinhasAcoes } from './minhasAcoes';

jest.mock('./auth/AuthContext', () => ({ useAuth: () => ({ usuario: { id: 'u1', empresa: { plano_acao_no_app: true } } }) }));
const mockBuscar = jest.fn();
jest.mock('./api/minhasAcoes', () => ({ buscarMinhasAcoes: (...a: unknown[]) => mockBuscar(...a) }));
const mockListar = jest.fn();
jest.mock('./db/filaAcoesPlano', () => ({ listarMovimentos: (...a: unknown[]) => mockListar(...a), guardarMovimento: jest.fn() }));
jest.mock('./filaAcoesPlano', () => ({ descartarMovimento: jest.fn() }));
jest.mock('./uuid', () => ({ gerarUuidLocal: () => 'novo' }));
jest.mock('./filaEnvio', () => ({
  filaEnvioEvents: new EventTarget(),
  FILA_ENVIO_ATUALIZADA_EVENT: 'fila-envio:atualizada',
  FILA_ENVIO_SERVIDOR_MUDOU_EVENT: 'fila-envio:servidor-mudou',
  processarFilaEnvio: jest.fn(),
  contarPendenciasEnvio: jest.fn(async () => 0),
  ultimaTentativaEnvioEm: () => null,
}));

import { FILA_ENVIO_ATUALIZADA_EVENT, FILA_ENVIO_SERVIDOR_MUDOU_EVENT, filaEnvioEvents } from './filaEnvio';
import { useMinhasAcoes } from './useMinhasAcoes';

function acao(status: MinhaAcao['status']): MinhaAcao {
  return {
    id: 'e1', ordem: 1, total_etapas: 1, titulo: 'Montar gôndola', descricao: null, prazo: '2026-12-12', status, atrasada: false,
    prova: 'OBSERVACAO', evidencia_obrigatoria: false, motivo: null, feita_em: status === 'FEITA' ? '2026-12-12T12:00:00Z' : null,
    atualizada_em: null, evidencia_texto: null, fotos_qtd: 0, pedido_ligado: null, plano: null, ponto_venda: null, origem: null, etapas: [],
  };
}

function resposta(aberta: boolean): RespostaMinhasAcoes {
  return {
    habilitado: true, hoje: '2026-12-12', gerado_em: '', resumo: { abertas: 0, atrasadas: 0, hoje: 0, concluidas: 0 },
    abertas: aberta ? [acao('PENDENTE')] : [], concluidas: aberta ? [] : [acao('FEITA')],
  };
}

const movimento: MovimentoLocal = {
  id: 'mov-1', etapaId: 'e1', acao: 'CONCLUIR', observacao: 'Feito', motivo: null, fotos: [], pedido: null, visitaLocalId: null,
  em: '2026-12-12T12:00:00Z', status: 'PENDENTE', erro: null,
};

const abertasPorRender: string[][] = [];
function Sonda() {
  abertasPorRender.push(useMinhasAcoes().abertas.map((a) => a.id));
  return null;
}

let r: ReactTestRenderer | null = null;
afterEach(() => {
  act(() => r?.unmount());
  r = null;
});

async function esperar() {
  for (let i = 0; i < 5; i++) await act(async () => { await new Promise((ok) => setTimeout(ok, 15)); });
}

it('a fila enviou a etapa: a tela não volta a mostrá-la aberta com a resposta antiga do servidor', async () => {
  let servidorAtualizado = false;
  // A rede demora mais que o SQLite: é nessa janela que a etapa voltava a aparecer aberta.
  mockBuscar.mockImplementation(async () => {
    if (servidorAtualizado) await new Promise((ok) => setTimeout(ok, 30));
    return resposta(!servidorAtualizado);
  });
  mockListar.mockResolvedValue([movimento]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });

  await act(async () => {
    r = create(<QueryClientProvider client={client}><Sonda /></QueryClientProvider>);
  });
  await esperar();
  expect(abertasPorRender[abertasPorRender.length - 1]).toEqual([]);

  // A passada mandou o movimento: sai da fila do aparelho e o servidor passa a ter a etapa FEITA.
  servidorAtualizado = true;
  mockListar.mockResolvedValue([]);
  const desdeAqui = abertasPorRender.length;
  await act(async () => {
    filaEnvioEvents.dispatchEvent(new Event(FILA_ENVIO_ATUALIZADA_EVENT));
    filaEnvioEvents.dispatchEvent(new Event(FILA_ENVIO_SERVIDOR_MUDOU_EVENT));
  });
  await esperar();

  expect(mockBuscar).toHaveBeenCalledTimes(2);
  expect(abertasPorRender.slice(desdeAqui).some((ids) => ids.includes('e1'))).toBe(false);
});

it('mesmo sem o aviso de servidor mudou, o movimento que saiu da fila faz reler o servidor', async () => {
  let servidorAtualizado = false;
  mockBuscar.mockReset();
  mockBuscar.mockImplementation(async () => resposta(!servidorAtualizado));
  mockListar.mockResolvedValue([movimento]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  abertasPorRender.length = 0;

  await act(async () => {
    r = create(<QueryClientProvider client={client}><Sonda /></QueryClientProvider>);
  });
  await esperar();

  servidorAtualizado = true;
  mockListar.mockResolvedValue([]);
  const desdeAqui = abertasPorRender.length;
  await act(async () => {
    filaEnvioEvents.dispatchEvent(new Event(FILA_ENVIO_ATUALIZADA_EVENT));
  });
  await esperar();

  expect(mockBuscar).toHaveBeenCalledTimes(2);
  expect(abertasPorRender.slice(desdeAqui).some((ids) => ids.includes('e1'))).toBe(false);
});
