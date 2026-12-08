// Pinos "Aguardando aprovação" do mapa (docs/147, docs/151): só o que ainda não é loja na carteira.

const mockGet = jest.fn();
jest.mock('./client', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }));

import { listarCadastrosNoMapa } from './mapaClientes';

const base = { status_rotulo: 'x', fantasia: null, razao_social: 'Mercado', bairro: null, latitude: -3.1, longitude: -60 };

it('inclui o cadastro com correção pedida e deixa de fora o que já tem loja provisória', async () => {
  mockGet.mockResolvedValue({
    data: {
      clientes_pendentes: [
        { ...base, id: 'a', status: 'PENDENTE_APROVACAO' },
        { ...base, id: 'b', status: 'CORRECAO_PEDIDA' },
        { ...base, id: 'c', status: 'PENDENTE_APROVACAO', loja_criada_no_cadastro: true, loja: { id: 'l1' } },
        { ...base, id: 'd', status: 'RECUSADO' },
        { ...base, id: 'e', status: 'APROVADO', latitude: null, longitude: null },
      ],
    },
  });
  expect((await listarCadastrosNoMapa()).map((c) => c.id)).toEqual(['a', 'b']);
});
