import { AxiosError, AxiosHeaders } from 'axios';
import { criarPedidoVenda, enviarPedidoVenda } from './api/pedidosVenda';
import { excluirPedidoLocal, listarPedidosLocais, marcarPedidoLocalComErro, type PedidoLocal } from './db/filaPedidosVenda';
import { lerVisitaLocal } from './db/filaVisitas';
import { enviarPedidosVendaPendentes } from './filaPedidosVenda';
import type { PedidoVendaDetailResponse } from './api/pedidosVenda';
import type { VisitaLocal } from './db/filaVisitas';

jest.mock('./api/pedidosVenda', () => ({ criarPedidoVenda: jest.fn(), enviarPedidoVenda: jest.fn() }));
jest.mock('./db/filaPedidosVenda', () => ({
  listarPedidosLocais: jest.fn(),
  excluirPedidoLocal: jest.fn(),
  marcarPedidoLocalComErro: jest.fn(),
}));
jest.mock('./db/filaVisitas', () => ({ lerVisitaLocal: jest.fn() }));
// Mesma regra do app (sem rede ou 5xx = tentar de novo) sem carregar o SQLite.
jest.mock('./db/database', () => ({
  ehErroTransitorio: (err: { response?: { status: number } }) => !err.response || err.response.status >= 500,
}));

const mockCriar = criarPedidoVenda as jest.MockedFunction<typeof criarPedidoVenda>;
const mockAcao = enviarPedidoVenda as jest.MockedFunction<typeof enviarPedidoVenda>;
const mockListar = listarPedidosLocais as jest.MockedFunction<typeof listarPedidosLocais>;
const mockLerVisita = lerVisitaLocal as jest.MockedFunction<typeof lerVisitaLocal>;

function pedidoLocal(extra: Partial<PedidoLocal> = {}): PedidoLocal {
  return {
    id: 'uuid-1',
    usuarioId: 'u',
    pontoVenda: { id: 'pdv-1', fantasia: 'Bazar' },
    visitaServidorId: null,
    visitaLocalId: null,
    observacao: null,
    itens: [{ produto_uuid: 'p1', descricao: 'Arroz', quantidade: 2, preco: 10 }],
    total: 20,
    criadoEm: '2026-11-25T10:00:00.000Z',
    status: 'PENDENTE',
    erro: null,
    servidorId: null,
    ...extra,
  };
}

const resposta = (status: string) => ({ pedido_venda: { id: 'srv-1', status } }) as unknown as PedidoVendaDetailResponse;

function erroHttp(status: number, message: string): AxiosError {
  return new AxiosError(message, 'ERR', undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { message },
  });
}

beforeEach(() => jest.clearAllMocks());

describe('enviarPedidosVendaPendentes', () => {
  it('cria com o uuid do aparelho, envia o rascunho e tira da fila', async () => {
    mockListar.mockResolvedValue([pedidoLocal()]);
    mockCriar.mockResolvedValue(resposta('RASCUNHO'));
    mockAcao.mockResolvedValue(resposta('APROVADO'));

    expect(await enviarPedidosVendaPendentes('u')).toEqual({ enviados: 1, comErro: 0 });
    expect(mockCriar).toHaveBeenCalledWith(
      expect.objectContaining({ uuid_aparelho: 'uuid-1', criado_offline_em: '2026-11-25T10:00:00.000Z', itens: [{ produto_uuid: 'p1', quantidade: 2, preco: 10 }] }),
    );
    expect(mockAcao).toHaveBeenCalledWith('srv-1', undefined);
    expect(excluirPedidoLocal).toHaveBeenCalledWith('uuid-1');
  });

  it('a justificativa escrita sem internet vai no envio (docs/192)', async () => {
    mockListar.mockResolvedValue([pedidoLocal({ justificativa: 'Concorrente fez a R$ 8,40' })]);
    mockCriar.mockResolvedValue(resposta('RASCUNHO'));
    mockAcao.mockResolvedValue(resposta('PENDENTE_AUTORIZACAO'));

    expect(await enviarPedidosVendaPendentes('u')).toEqual({ enviados: 1, comErro: 0 });
    expect(mockAcao).toHaveBeenCalledWith('srv-1', 'Concorrente fez a R$ 8,40');
    // A justificativa não vai na criação (o servidor só aceita no envio).
    expect(mockCriar.mock.calls[0][0]).not.toHaveProperty('justificativa');
  });

  it('orçamento salvo sem internet (docs/140): cria com a marca e a validade, nunca envia', async () => {
    mockListar.mockResolvedValue([pedidoLocal({ orcamento: { validade: '2026-11-20' } })]);
    mockCriar.mockResolvedValue(resposta('RASCUNHO'));

    expect(await enviarPedidosVendaPendentes('u')).toEqual({ enviados: 1, comErro: 0 });
    expect(mockCriar).toHaveBeenCalledWith(expect.objectContaining({ uuid_aparelho: 'uuid-1', orcamento: true, orcamento_validade: '2026-11-20' }));
    expect(mockAcao).not.toHaveBeenCalled();
    expect(excluirPedidoLocal).toHaveBeenCalledWith('uuid-1');
  });

  it('pedido comum na fila não manda a marca de orçamento', async () => {
    mockListar.mockResolvedValue([pedidoLocal()]);
    mockCriar.mockResolvedValue(resposta('RASCUNHO'));
    mockAcao.mockResolvedValue(resposta('APROVADO'));

    await enviarPedidosVendaPendentes('u');
    expect(mockCriar.mock.calls[0][0]).not.toHaveProperty('orcamento');
  });

  it('rupturas do trade (docs/168) vão no corpo; pedido antigo da fila, sem o campo, não manda nada', async () => {
    const rupturas = [
      { uuid: 'ru-1', registro_id: 'reg-1' },
      { uuid: 'ru-2', registro_id: 'reg-2', motivo: 'Sem estoque no CD' },
    ];
    mockListar.mockResolvedValue([pedidoLocal({ rupturas }), pedidoLocal({ id: 'uuid-2' })]);
    mockCriar.mockResolvedValue(resposta('RASCUNHO'));
    mockAcao.mockResolvedValue(resposta('APROVADO'));

    await enviarPedidosVendaPendentes('u');
    expect(mockCriar.mock.calls[0][0]).toEqual(expect.objectContaining({ uuid_aparelho: 'uuid-1', rupturas }));
    expect(mockCriar.mock.calls[1][0]).not.toHaveProperty('rupturas');
  });

  it('reenvio de um pedido que já chegou: não envia de novo, só tira da fila', async () => {
    mockListar.mockResolvedValue([pedidoLocal()]);
    mockCriar.mockResolvedValue(resposta('PENDENTE_AUTORIZACAO'));

    await enviarPedidosVendaPendentes('u');
    expect(mockAcao).not.toHaveBeenCalled();
    expect(excluirPedidoLocal).toHaveBeenCalledWith('uuid-1');
  });

  it('sem rede, 5xx ou sessão expirada: fica na fila', async () => {
    mockListar.mockResolvedValue([pedidoLocal()]);
    for (const err of [new AxiosError('Network Error'), erroHttp(503, 'x'), erroHttp(401, 'x')]) {
      mockCriar.mockRejectedValueOnce(err);
      expect(await enviarPedidosVendaPendentes('u')).toEqual({ enviados: 0, comErro: 0 });
    }
    expect(excluirPedidoLocal).not.toHaveBeenCalled();
    expect(marcarPedidoLocalComErro).not.toHaveBeenCalled();
  });

  it('recusa de regra no envio: ERRO com o motivo e o pedido do servidor para corrigir', async () => {
    mockListar.mockResolvedValue([pedidoLocal()]);
    mockCriar.mockResolvedValue(resposta('RASCUNHO'));
    mockAcao.mockRejectedValue(erroHttp(422, 'Preço mudou.'));

    expect(await enviarPedidosVendaPendentes('u')).toEqual({ enviados: 0, comErro: 1 });
    expect(marcarPedidoLocalComErro).toHaveBeenCalledWith('uuid-1', 'Preço mudou.', 'srv-1');
  });

  it('visita feita sem sinal: espera o check-in subir e manda ligado a ela', async () => {
    mockListar.mockResolvedValue([pedidoLocal({ visitaLocalId: 'v-local' })]);
    mockLerVisita.mockResolvedValueOnce({ status: 'RASCUNHO', servidorId: null } as unknown as VisitaLocal);
    await enviarPedidosVendaPendentes('u');
    expect(mockCriar).not.toHaveBeenCalled();

    mockLerVisita.mockResolvedValueOnce({ status: 'CHECKIN_ENVIADO', servidorId: 'v-srv' } as unknown as VisitaLocal);
    mockCriar.mockResolvedValue(resposta('APROVADO'));
    await enviarPedidosVendaPendentes('u');
    expect(mockCriar).toHaveBeenCalledWith(expect.objectContaining({ visita_uuid: 'v-srv' }));
  });
});

describe('enviarPedidosVendaPendentes — camada comercial (docs/120)', () => {
  it('leva plano, cobrança e a embalagem do item; sem escolha, não manda (padrão do cliente)', async () => {
    mockListar.mockResolvedValue([
      pedidoLocal({
        planoPagamentoId: 'plano-1',
        cobrancaId: null,
        itens: [{ produto_uuid: 'p1', descricao: 'Arroz', quantidade: 24, preco: 10, codigo_barras_embalagem: 'CX12' }],
      }),
    ]);
    mockCriar.mockResolvedValue(resposta('APROVADO'));

    await enviarPedidosVendaPendentes('u');
    const payload = mockCriar.mock.calls[0][0];
    expect(payload).toMatchObject({ plano_pagamento_uuid: 'plano-1', itens: [{ quantidade: 24, codigo_barras_embalagem: 'CX12' }] });
    expect(payload).not.toHaveProperty('cobranca_uuid');
  });
});
