// docs/151 — "Corrigir localização": só envia leitura nova com a precisão da empresa, motivo "Outro"
// exige observação, e sem internet a correção fica no celular para a fila de envio.

const mockLeitura: { current: unknown } = { current: null };

jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('react-native-maps', () => ({ __esModule: true, default: () => null, Circle: () => null, Marker: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: { id: 'usr-1' } }) }));
jest.mock('../../lib/location/useGpsNaPorta', () => ({
  useGpsNaPorta: () => ({ leitura: mockLeitura.current, permissaoNegada: false, erro: null, lerDeNovo: jest.fn() }),
}));
jest.mock('../../lib/api/parametros', () => ({ buscarParametros: jest.fn(async () => []) }));
jest.mock('../../lib/api/correcoesLocalizacao', () => ({
  buscarCorrecoesDaLoja: jest.fn(async () => ({ habilitado: true, precisao_maxima_metros: 30, motivos: [], pendente: null, historico: [] })),
  pedirCorrecaoLocalizacao: jest.fn(),
}));
jest.mock('../../lib/db/filaCorrecoesLocalizacao', () => ({ criarCorrecaoLocal: jest.fn(async () => {}) }));
jest.mock('../../lib/db/database', () => ({
  ehErroTransitorio: (err: { response?: { status: number } }) => !err.response || err.response.status >= 500,
}));
jest.mock('../../lib/uuid', () => ({ gerarUuidLocal: () => 'uuid-local-1' }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Alert, Text, TextInput } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { buscarCorrecoesDaLoja, pedirCorrecaoLocalizacao } from '../../lib/api/correcoesLocalizacao';
import { criarCorrecaoLocal } from '../../lib/db/filaCorrecoesLocalizacao';
import type { PontoVenda } from '../../types/api';
import { CorrigirLocalizacaoScreen } from './CorrigirLocalizacaoScreen';

const pedir = pedirCorrecaoLocalizacao as jest.Mock;
const ALEIXO = { id: 'pdv-1', fantasia: 'Comercial Aleixo', endereco: 'Rua das Palmeiras', numero: '410', latitude: -3.1, longitude: -60.0 } as unknown as PontoVenda;
const BOA = { latitude: -3.1032, longitude: -59.9921, precisaoMetros: 6, aproximada: false, capturadaEm: '2026-12-07T15:00:00.000Z' };

jest.setTimeout(30_000);
let tela: ReactTestRenderer;
afterEach(() => act(() => tela?.unmount()));
const voltar = jest.fn();

async function abrir(cliente = ALEIXO) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    tela = create(
      <QueryClientProvider client={queryClient}>
        <CorrigirLocalizacaoScreen navigation={{ goBack: voltar } as never} route={{ key: 'k', name: 'CorrigirLocalizacao', params: { cliente } } as never} />
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
}

const textos = () => tela.root.findAllByType(Text).map((t) => [t.props.children].flat().filter((x) => typeof x === 'string' || typeof x === 'number').join(''));
const botao = (rotulo: string): ReactTestInstance =>
  tela.root.findAll((n) => n.props.accessibilityRole === 'button' && n.findAllByType(Text).some((t) => [t.props.children].flat().join('') === rotulo))[0];
const chip = (rotulo: string): ReactTestInstance =>
  tela.root.findAll((n) => n.props.accessibilityRole === 'radio' && n.findAllByType(Text).some((t) => t.props.children === rotulo))[0];

beforeEach(() => {
  jest.clearAllMocks();
  mockLeitura.current = BOA;
});

it('precisão pior que a da empresa não deixa enviar', async () => {
  mockLeitura.current = { ...BOA, precisaoMetros: 48 };
  await abrir();
  expect(textos().some((t) => t.includes('Precisão de 48 m: precisa ser de até 30 m'))).toBe(true);
  expect(botao('Enviar para aprovação').props.disabled).toBe(true);
});

it('última posição conhecida não serve', async () => {
  mockLeitura.current = { ...BOA, aproximada: true };
  await abrir();
  expect(botao('Enviar para aprovação').props.disabled).toBe(true);
});

it('envia o GPS da porta com o motivo e mostra que está com o gestor', async () => {
  pedir.mockResolvedValue({ id: 'c1' });
  await abrir();
  expect(textos()).toEqual(expect.arrayContaining(['Precisão de 6 m', 'Você, na porta · 947 m']));
  await act(async () => chip('Entrada por outra rua').props.onPress());
  await act(async () => botao('Enviar para aprovação').props.onPress());

  expect(pedir).toHaveBeenCalledWith('pdv-1', {
    uuid_aparelho: 'uuid-local-1',
    latitude: -3.1032,
    longitude: -59.9921,
    precisao_metros: 6,
    capturada_em: '2026-12-07T15:00:00.000Z',
    motivo: 'ENTRADA_OUTRA_RUA',
    observacao: null,
  });
  expect(textos()).toEqual(expect.arrayContaining(['COM O GESTOR', 'Correção enviada: entrada por outra rua']));
});

it('"Outro" exige observação', async () => {
  await abrir();
  await act(async () => chip('Outro').props.onPress());
  expect(botao('Enviar para aprovação').props.disabled).toBe(true);
  await act(async () => tela.root.findByType(TextInput).props.onChangeText('A loja mudou de frente'));
  expect(botao('Enviar para aprovação').props.disabled).toBe(false);
});

it('sem internet: fica no celular com o mesmo uuid', async () => {
  pedir.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true }));
  await abrir();
  await act(async () => botao('Enviar para aprovação').props.onPress());
  expect(criarCorrecaoLocal).toHaveBeenCalledWith(expect.objectContaining({ usuarioId: 'usr-1', pontoVendaId: 'pdv-1', payload: expect.objectContaining({ uuid_aparelho: 'uuid-local-1', motivo: 'PINO_ERRADO' }) }));
  expect(textos()).toContain('SALVA NO CELULAR');
});

it('recusa do servidor mostra a mensagem e não salva no celular', async () => {
  const alerta = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  pedir.mockRejectedValue(Object.assign(new Error('409'), { isAxiosError: true, response: { status: 409, data: { message: 'Este cliente já tem uma correção de localização aguardando o gestor.' } } }));
  await abrir();
  await act(async () => botao('Enviar para aprovação').props.onPress());
  expect(alerta).toHaveBeenCalledWith('Correção não enviada', expect.any(String));
  expect(criarCorrecaoLocal).not.toHaveBeenCalled();
});

it('loja sem localização começa pelo motivo "Cliente sem localização"', async () => {
  await abrir({ ...ALEIXO, latitude: null, longitude: null } as unknown as PontoVenda);
  expect(chip('Cliente sem localização').props.accessibilityState).toEqual({ selected: true });
  expect(textos()).toContain('Este cliente não tem localização no cadastro.');
});

it('já tem correção aguardando o gestor: não deixa pedir outra', async () => {
  (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValueOnce({ habilitado: true, precisao_maxima_metros: 30, motivos: [], pendente: { motivo_rotulo: 'Pino no lugar errado' }, historico: [] });
  await abrir();
  expect(textos().some((t) => t.includes('já tem uma correção aguardando o gestor'))).toBe(true);
});
