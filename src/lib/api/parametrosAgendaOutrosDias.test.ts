// Agenda de outros dias (PROMOTOR_VE_AGENDA_OUTROS_DIAS, tarefa #600): ausente = ligado, igual à API
// (App\Support\PromotorAgendaOutrosDias); inativo ou valor falso = a Agenda mostra só hoje.

const mockGet = jest.fn();
jest.mock('./client', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }));
jest.mock('../db/parametrosCache', () => ({ salvarParametrosCache: jest.fn(), lerParametrosCache: jest.fn() }));
jest.mock('../redeComPrazo', () => ({ redeComPrazo: ({ rede }: { rede: () => Promise<unknown> }) => rede() }));

import { buscarPromotorVeAgendaOutrosDias, promotorVeAgendaOutrosDiasConhecido } from './parametros';

function responder(parametros: { chave: string; valor: string; ativo: boolean }[]) {
  mockGet.mockResolvedValue({ data: { parametros } });
}

const CHAVE = 'PROMOTOR_VE_AGENDA_OUTROS_DIAS';

it('ausente: ligado (servidor antigo ou empresa sem a linha)', async () => {
  responder([{ chave: 'ROTEIRO_ORDEM', valor: 'SEQUENCIA', ativo: true }]);
  expect(await buscarPromotorVeAgendaOutrosDias()).toBe(true);
});

it("valor 'false': só hoje", async () => {
  responder([{ chave: CHAVE, valor: 'false', ativo: true }]);
  expect(await buscarPromotorVeAgendaOutrosDias()).toBe(false);
});

it('inativo: só hoje, mesmo com valor verdadeiro', async () => {
  responder([{ chave: CHAVE, valor: 'true', ativo: false }]);
  expect(await buscarPromotorVeAgendaOutrosDias()).toBe(false);
});

it('valores verdadeiros aceitos como na API', async () => {
  for (const valor of ['true', 'TRUE', ' sim ', '1', 'yes']) {
    responder([{ chave: CHAVE, valor, ativo: true }]);
    expect(await buscarPromotorVeAgendaOutrosDias()).toBe(true);
  }
});

it('guarda o último valor lido para a tela começar por ele', async () => {
  responder([{ chave: CHAVE, valor: 'false', ativo: true }]);
  await buscarPromotorVeAgendaOutrosDias();
  expect(promotorVeAgendaOutrosDiasConhecido()).toBe(false);

  responder([]);
  await buscarPromotorVeAgendaOutrosDias();
  expect(promotorVeAgendaOutrosDiasConhecido()).toBe(true);
});
