import { AxiosError, AxiosHeaders } from 'axios';
import { enviarMovimento } from './api/minhasAcoes';
import { excluirMovimento, listarMovimentos, marcarMovimentoComErro } from './db/filaAcoesPlano';
import { listarPedidosLocais, type PedidoLocal } from './db/filaPedidosVenda';
import { apagarImagemPersistente } from './db/filaRegistros';
import { lerVisitaLocal, type VisitaLocal } from './db/filaVisitas';
import { descartarMovimento, enviarAcoesPlanoPendentes } from './filaAcoesPlano';
import type { MovimentoLocal } from './minhasAcoes';

jest.mock('./api/minhasAcoes', () => ({ enviarMovimento: jest.fn() }));
jest.mock('./db/filaAcoesPlano', () => ({ listarMovimentos: jest.fn(), excluirMovimento: jest.fn(), marcarMovimentoComErro: jest.fn() }));
jest.mock('./db/filaPedidosVenda', () => ({ listarPedidosLocais: jest.fn() }));
jest.mock('./db/filaRegistros', () => ({ apagarImagemPersistente: jest.fn(() => Promise.resolve()) }));
jest.mock('./db/filaVisitas', () => ({ lerVisitaLocal: jest.fn() }));
jest.mock('./db/database', () => ({
  ehErroTransitorio: (err: { response?: { status: number } }) => !err.response || err.response.status >= 500,
}));

const mockEnviar = enviarMovimento as jest.MockedFunction<typeof enviarMovimento>;
const mockListar = listarMovimentos as jest.MockedFunction<typeof listarMovimentos>;
const mockLerVisita = lerVisitaLocal as jest.MockedFunction<typeof lerVisitaLocal>;
const mockPedidosLocais = listarPedidosLocais as jest.MockedFunction<typeof listarPedidosLocais>;

function pedidoLocal(id: string, status: PedidoLocal['status']): PedidoLocal {
  return { id, status } as unknown as PedidoLocal;
}

function movimento(extra: Partial<MovimentoLocal> = {}): MovimentoLocal {
  return {
    id: 'mov-1',
    etapaId: 'etapa-1',
    acao: 'CONCLUIR',
    observacao: 'Gôndola montada',
    motivo: null,
    fotos: ['file:///foto1.jpg'],
    pedido: null,
    visitaLocalId: null,
    em: '2026-12-12T12:34:00.000Z',
    status: 'PENDENTE',
    erro: null,
    ...extra,
  };
}

function erroHttp(status: number, data: object = {}): AxiosError {
  return new AxiosError('x', 'ERR', undefined, undefined, { status, statusText: '', headers: {}, config: { headers: new AxiosHeaders() }, data });
}

beforeEach(() => jest.clearAllMocks());

test('envia com o uuid_aparelho, tira da fila e apaga as fotos do aparelho', async () => {
  mockListar.mockResolvedValue([movimento()]);
  mockEnviar.mockResolvedValue({} as never);
  const r = await enviarAcoesPlanoPendentes('u');
  expect(r).toEqual({ enviadas: 1, comErro: 0 });
  expect(mockEnviar).toHaveBeenCalledWith('etapa-1', expect.objectContaining({ acao: 'CONCLUIR', uuid_aparelho: 'mov-1', fotos: ['file:///foto1.jpg'], visita_uuid: null }));
  expect(excluirMovimento).toHaveBeenCalledWith('mov-1');
  expect(apagarImagemPersistente).toHaveBeenCalledWith('file:///foto1.jpg', 'enviada_ao_servidor');
});

test('espera a visita subir antes de mandar a etapa concluída nela', async () => {
  mockListar.mockResolvedValue([movimento({ visitaLocalId: 'v-local' })]);
  mockLerVisita.mockResolvedValue({ id: 'v-local', servidorId: null, status: 'PENDENTE' } as unknown as VisitaLocal);
  const r = await enviarAcoesPlanoPendentes('u');
  expect(r).toEqual({ enviadas: 0, comErro: 0 });
  expect(mockEnviar).not.toHaveBeenCalled();

  mockLerVisita.mockResolvedValue({ id: 'v-local', servidorId: 'v-srv', status: 'SINCRONIZADA' } as unknown as VisitaLocal);
  mockEnviar.mockResolvedValue({} as never);
  await enviarAcoesPlanoPendentes('u');
  expect(mockEnviar).toHaveBeenCalledWith('etapa-1', expect.objectContaining({ visita_uuid: 'v-srv' }));
});

test('pedido ainda na fila vai pelo uuid_aparelho; 409 PEDIDO_NAO_ENCONTRADO espera', async () => {
  mockListar.mockResolvedValue([movimento({ pedido: { uuid: null, uuidAparelho: 'ped-local', numero: null } })]);
  mockPedidosLocais.mockResolvedValue([pedidoLocal('ped-local', 'PENDENTE')]);
  mockEnviar.mockRejectedValue(erroHttp(409, { codigo: 'PEDIDO_NAO_ENCONTRADO' }));
  const r = await enviarAcoesPlanoPendentes('u');
  expect(mockEnviar).toHaveBeenCalledWith('etapa-1', expect.objectContaining({ pedido_uuid: null, pedido_uuid_aparelho: 'ped-local' }));
  expect(r).toEqual({ enviadas: 0, comErro: 0 });
  expect(marcarMovimentoComErro).not.toHaveBeenCalled();
  expect(excluirMovimento).not.toHaveBeenCalled();
});

test('pedido ligado recusado pelo servidor: a ação vira erro em vez de esperar para sempre', async () => {
  mockListar.mockResolvedValue([movimento({ pedido: { uuid: null, uuidAparelho: 'ped-local', numero: null } })]);
  mockPedidosLocais.mockResolvedValue([pedidoLocal('ped-local', 'ERRO')]);
  mockEnviar.mockRejectedValue(erroHttp(409, { codigo: 'PEDIDO_NAO_ENCONTRADO' }));
  expect(await enviarAcoesPlanoPendentes('u')).toEqual({ enviadas: 0, comErro: 1 });
  expect(marcarMovimentoComErro).toHaveBeenCalledWith('mov-1', expect.stringContaining('recusado'));
});

test('pedido ligado que saiu do celular sem chegar ao servidor: a ação vira erro', async () => {
  mockListar.mockResolvedValue([movimento({ pedido: { uuid: null, uuidAparelho: 'ped-local', numero: null } })]);
  mockPedidosLocais.mockResolvedValue([]);
  mockEnviar.mockRejectedValue(erroHttp(409, { codigo: 'PEDIDO_NAO_ENCONTRADO' }));
  expect(await enviarAcoesPlanoPendentes('u')).toEqual({ enviadas: 0, comErro: 1 });
  expect(marcarMovimentoComErro).toHaveBeenCalledWith('mov-1', expect.stringContaining('saiu do celular'));
});

test('o movimento que ficou esperando segura os seguintes da mesma etapa, não os de outra', async () => {
  mockListar.mockResolvedValue([
    movimento({ id: 'mov-a', acao: 'TRAVAR', motivo: 'motivo 1', fotos: [] }),
    movimento({ id: 'mov-b', acao: 'TRAVAR', motivo: 'motivo 2', fotos: [] }),
    movimento({ id: 'mov-c', etapaId: 'etapa-2', fotos: [] }),
  ]);
  mockEnviar.mockImplementation(async (_etapa, p) => {
    if (p.uuid_aparelho === 'mov-a') throw erroHttp(504);
    return {} as never;
  });
  expect(await enviarAcoesPlanoPendentes('u')).toEqual({ enviadas: 1, comErro: 0 });
  expect(mockEnviar.mock.calls.map(([, p]) => p.uuid_aparelho)).toEqual(['mov-a', 'mov-c']);
  expect(excluirMovimento).toHaveBeenCalledWith('mov-c');
  expect(excluirMovimento).not.toHaveBeenCalledWith('mov-b');
});

test('etapa esperando a visita subir também segura o movimento seguinte dela', async () => {
  mockListar.mockResolvedValue([movimento({ id: 'mov-a', visitaLocalId: 'v-local' }), movimento({ id: 'mov-b', acao: 'TRAVAR', motivo: 'x', fotos: [] })]);
  mockLerVisita.mockResolvedValue({ id: 'v-local', servidorId: null, status: 'PENDENTE' } as unknown as VisitaLocal);
  await enviarAcoesPlanoPendentes('u');
  expect(mockEnviar).not.toHaveBeenCalled();
});

test('sem rede ou 5xx fica para a próxima passada', async () => {
  mockListar.mockResolvedValue([movimento()]);
  mockEnviar.mockRejectedValue(erroHttp(503));
  expect(await enviarAcoesPlanoPendentes('u')).toEqual({ enviadas: 0, comErro: 0 });
  expect(marcarMovimentoComErro).not.toHaveBeenCalled();
});

test('etapa já finalizada pelo gestor vira erro com a mensagem do servidor', async () => {
  mockListar.mockResolvedValue([movimento()]);
  mockEnviar.mockRejectedValue(erroHttp(409, { codigo: 'ETAPA_JA_FINALIZADA', message: 'Esta etapa já foi finalizada.' }));
  expect(await enviarAcoesPlanoPendentes('u')).toEqual({ enviadas: 0, comErro: 1 });
  expect(marcarMovimentoComErro).toHaveBeenCalledWith('mov-1', expect.any(String));
  expect(excluirMovimento).not.toHaveBeenCalled();
});

test('não reenvia o que já está com erro', async () => {
  mockListar.mockResolvedValue([movimento({ status: 'ERRO', erro: 'x' })]);
  await enviarAcoesPlanoPendentes('u');
  expect(mockEnviar).not.toHaveBeenCalled();
});

test('desfazer tira da fila e apaga as fotos', async () => {
  await descartarMovimento(movimento({ fotos: ['a.jpg', 'b.jpg'] }));
  expect(excluirMovimento).toHaveBeenCalledWith('mov-1');
  expect(apagarImagemPersistente).toHaveBeenCalledTimes(2);
});
