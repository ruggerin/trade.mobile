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
  enviarCorrecaoLocalizacao: jest.fn(),
}));
jest.mock('../../lib/db/filaCorrecoesLocalizacao', () => ({ criarCorrecaoLocal: jest.fn(async () => {}) }));
jest.mock('../../lib/db/database', () => ({
  ehErroTransitorio: (err: { response?: { status: number } }) => !err.response || err.response.status >= 500,
}));
const mockUuid = { n: 0 };
jest.mock('../../lib/uuid', () => ({ gerarUuidLocal: () => `uuid-local-${++mockUuid.n}` }));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Alert, Text, TextInput } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { buscarCorrecoesDaLoja, enviarCorrecaoLocalizacao, pedirCorrecaoLocalizacao } from '../../lib/api/correcoesLocalizacao';
import { buscarParametros } from '../../lib/api/parametros';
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
  mockUuid.n = 0;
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

// docs/185 — correção na hora pelo promotor, código do admin e a fila liberando o check-in.
describe('localização confiável (docs/185)', () => {
  const aplicar = enviarCorrecaoLocalizacao as jest.Mock;
  // popTo: volta ao check-in que abriu a tela, sem empilhar outro (docs/185).
  const navegar = jest.fn();
  const NA_HORA = { habilitado: true, vezes_por_loja: 1, vezes_usadas: 0, vez_disponivel: true, distancia_maxima_metros: 0, ultima: null };
  const estado = (extra: Record<string, unknown>) => ({ habilitado: true, precisao_maxima_metros: 30, motivos: [], pendente: null, historico: [], pendente_checkin: 'BLOQUEIA', ...extra });

  async function abrirDoCheckin() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      tela = create(
        <QueryClientProvider client={queryClient}>
          <CorrigirLocalizacaoScreen navigation={{ goBack: voltar, navigate: jest.fn(), popTo: navegar } as never} route={{ key: 'k', name: 'CorrigirLocalizacao', params: { cliente: ALEIXO, retorno: 'checkin' } } as never} />
        </QueryClientProvider>,
      );
    });
    for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
  }

  it('com a vez da loja: vale na hora e volta ao check-in', async () => {
    (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValueOnce(estado({ na_hora: NA_HORA }));
    aplicar.mockResolvedValue({ correcao: { id: 'c1', status: 'APLICADA' }, confianca: { confirmada: true } });
    await abrirDoCheckin();
    expect(textos()).toContain('Esta correção vale na hora');
    await act(async () => botao('Corrigir e fazer check-in').props.onPress());

    expect(aplicar).toHaveBeenCalledWith('pdv-1', expect.objectContaining({ modo: 'NA_HORA', latitude: -3.1032, longitude: -59.9921, motivo: 'PINO_ERRADO' }));
    expect(pedir).not.toHaveBeenCalled();
    expect(navegar).toHaveBeenCalledWith(
      'PontoVendaCheckin',
      { correcao: { id: expect.any(String), aplicada: true, latitude: -3.1032, longitude: -59.9921, iniciar: true } },
      { merge: true },
    );
  });

  it('vez usada: pede o código de 6 dígitos ou manda para o admin', async () => {
    (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValue(
      estado({ na_hora: { ...NA_HORA, vezes_usadas: 1, vez_disponivel: false, ultima: { por: { id: 'u', nome: 'Bruno' }, em: '2026-12-10T12:00:00Z' } } }),
    );
    aplicar.mockResolvedValue({ correcao: { id: 'c2', status: 'APROVADA_CODIGO' }, confianca: null });
    await abrirDoCheckin();
    expect(textos().some((t) => t.startsWith('Esta loja já foi corrigida pelo app (Bruno, ') && t.endsWith('Agora a correção passa pelo admin.'))).toBe(true);
    expect(textos()).not.toContain('Esta correção vale na hora');

    expect(botao('Corrigir com o código').props.disabled).toBe(true);
    const campo = tela.root.findAllByType(TextInput).find((t) => t.props.accessibilityLabel === 'Código do admin')!;
    await act(async () => campo.props.onChangeText('12a34-56'));
    expect(botao('Corrigir com o código').props.disabled).toBe(false);
    await act(async () => botao('Corrigir com o código').props.onPress());
    expect(aplicar).toHaveBeenCalledWith('pdv-1', expect.objectContaining({ modo: 'CODIGO', codigo: '123456' }));

    pedir.mockResolvedValue({ id: 'c3' });
    expect(botao('Enviar para o admin aprovar')).toBeTruthy();
  });

  it('na fila com o check-in liberado: selo de correção pendente e "Fazer check-in"', async () => {
    (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValue(estado({ na_hora: { ...NA_HORA, vez_disponivel: false }, pendente_checkin: 'LIBERA' }));
    pedir.mockResolvedValue({ id: 'c4' });
    await abrirDoCheckin();
    await act(async () => botao('Enviar para o admin aprovar').props.onPress());
    expect(textos()).toEqual(expect.arrayContaining(['CORREÇÃO PENDENTE', 'Check-in liberado com a correção pendente']));
    await act(async () => botao('Fazer check-in').props.onPress());
    expect(navegar).toHaveBeenCalledWith('PontoVendaCheckin', { correcao: expect.objectContaining({ aplicada: false, iniciar: true }) }, { merge: true });
  });

  it('na fila com o check-in bloqueado: só depois da aprovação', async () => {
    (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValue(estado({ na_hora: { ...NA_HORA, vez_disponivel: false } }));
    pedir.mockResolvedValue({ id: 'c5' });
    await abrirDoCheckin();
    await act(async () => botao('Enviar para o admin aprovar').props.onPress());
    expect(textos()).toContain('Check-in só depois da aprovação');
    expect(textos()).toContain('Voltar à loja');
  });

  it('posição simulada não deixa corrigir', async () => {
    (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValueOnce(estado({ na_hora: NA_HORA }));
    mockLeitura.current = { ...BOA, simulada: true };
    await abrirDoCheckin();
    expect(textos().some((t) => t.includes('posição simulada'))).toBe(true);
    expect(botao('Corrigir e fazer check-in').props.disabled).toBe(true);
  });

  it('acima da distância máxima: passa pelo admin', async () => {
    (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValueOnce(estado({ na_hora: { ...NA_HORA, distancia_maxima_metros: 300 } }));
    await abrirDoCheckin();
    expect(textos().some((t) => t.startsWith('O ponto novo fica a 947 m do cadastrado, mais que os 300 m'))).toBe(true);
  });

  it('na hora: também oferece o código do admin e "Enviar para o admin aprovar"', async () => {
    (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValue(estado({ na_hora: NA_HORA }));
    pedir.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true }));
    await abrirDoCheckin();
    expect(botao('Corrigir e fazer check-in')).toBeTruthy();
    expect(textos()).toContain('Outras opções');
    expect(tela.root.findAllByType(TextInput).some((t) => t.props.accessibilityLabel === 'Código do admin')).toBe(true);
    expect(botao('Corrigir com o código')).toBeTruthy();
    // Sem internet: "Enviar para o admin aprovar" deixa a correção no celular, como a fila sempre fez.
    await act(async () => botao('Enviar para o admin aprovar').props.onPress());
    expect(criarCorrecaoLocal).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ uuid_aparelho: 'uuid-local-1' }) }));
    expect(textos()).toContain('SALVA NO CELULAR');
  });

  it('API recusa a correção na hora (distância máxima): o caminho passa a ser o do admin', async () => {
    const alerta = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValue(estado({ na_hora: NA_HORA }));
    aplicar.mockRejectedValue(
      Object.assign(new Error('422'), {
        isAxiosError: true,
        response: { status: 422, data: { message: 'O ponto novo fica a 900 m do cadastrado, mais que os 300 m que valem na hora. Use o código do admin ou envie para aprovação.', codigo: 'DISTANCIA_MAXIMA' } },
      }),
    );
    await abrirDoCheckin();
    await act(async () => botao('Corrigir e fazer check-in').props.onPress());
    expect(alerta).toHaveBeenCalledWith('Correção não feita', expect.stringContaining('900 m'));
    expect(textos()).not.toContain('Esta correção vale na hora');
    expect(textos().some((t) => t.startsWith('O ponto novo fica a 900 m'))).toBe(true);
    expect(botao('Enviar para o admin aprovar')).toBeTruthy();
    expect(botao('Corrigir e fazer check-in')).toBeUndefined();
  });

  it('reenvio depois de "sem resposta": mesmo uuid_aparelho, e a correção que já entrou volta ao check-in', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValue(estado({ na_hora: NA_HORA }));
    aplicar
      .mockRejectedValueOnce(Object.assign(new Error('timeout'), { isAxiosError: true }))
      .mockResolvedValueOnce({ correcao: { id: 'c1', status: 'APLICADA', latitude: -3.1031, longitude: -59.992 }, confianca: { confirmada: true } });
    await abrirDoCheckin();
    await act(async () => botao('Corrigir e fazer check-in').props.onPress());
    expect(Alert.alert).toHaveBeenCalledWith('Sem resposta do servidor', expect.any(String));
    await act(async () => botao('Corrigir e fazer check-in').props.onPress());

    expect(aplicar).toHaveBeenCalledTimes(2);
    expect(aplicar.mock.calls[0][1].uuid_aparelho).toBe('uuid-local-1');
    expect(aplicar.mock.calls[1][1].uuid_aparelho).toBe('uuid-local-1');
    // Volta com o ponto que a API gravou.
    expect(navegar).toHaveBeenCalledWith('PontoVendaCheckin', { correcao: expect.objectContaining({ aplicada: true, latitude: -3.1031, longitude: -59.992 }) }, { merge: true });
  });

  it('"Enviar para o admin aprovar" depois de uma na hora que entrou: a API devolve a aplicada e volta ao check-in', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValue(estado({ na_hora: NA_HORA }));
    aplicar.mockRejectedValueOnce(Object.assign(new Error('timeout'), { isAxiosError: true }));
    pedir.mockResolvedValue({ id: 'c1', status: 'APLICADA', latitude: -3.1032, longitude: -59.9921 });
    await abrirDoCheckin();
    await act(async () => botao('Corrigir e fazer check-in').props.onPress());
    await act(async () => botao('Enviar para o admin aprovar').props.onPress());
    expect(pedir.mock.calls[0][1].uuid_aparelho).toBe(aplicar.mock.calls[0][1].uuid_aparelho);
    expect(navegar).toHaveBeenCalledWith('PontoVendaCheckin', { correcao: expect.objectContaining({ aplicada: true }) }, { merge: true });
  });

  it('correção pendente com o check-in liberado: volta com o ponto da pendente', async () => {
    (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValue(
      estado({ pendente: { motivo_rotulo: 'Pino no lugar errado', latitude: -3.105, longitude: -59.99 }, pendente_checkin: 'LIBERA' }),
    );
    await abrirDoCheckin();
    await act(async () => botao('Fazer check-in com a correção pendente').props.onPress());
    expect(navegar).toHaveBeenCalledWith('PontoVendaCheckin', { correcao: expect.objectContaining({ aplicada: false, iniciar: true, latitude: -3.105, longitude: -59.99 }) }, { merge: true });
  });
  it('reenvio com o mesmo uuid devolve a correção recusada: avisa e não volta ao check-in', async () => {
    const alerta = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValue(estado({ na_hora: NA_HORA }));
    aplicar
      .mockRejectedValueOnce(Object.assign(new Error('timeout'), { isAxiosError: true }))
      .mockResolvedValueOnce({ correcao: { id: 'c1', status: 'RECUSADA', latitude: -3.1031, longitude: -59.992 }, confianca: null })
      .mockResolvedValueOnce({ correcao: { id: 'c9', status: 'APLICADA', latitude: -3.1032, longitude: -59.9921 }, confianca: { confirmada: true } });
    await abrirDoCheckin();
    await act(async () => botao('Corrigir e fazer check-in').props.onPress());
    await act(async () => botao('Corrigir e fazer check-in').props.onPress());

    expect(alerta).toHaveBeenCalledWith('Correção recusada pelo admin', expect.stringContaining('ponto antigo'));
    expect(navegar).not.toHaveBeenCalled();
    // Nova tentativa é uma correção nova (uuid novo), não a recusada de novo.
    await act(async () => botao('Corrigir e fazer check-in').props.onPress());
    expect(aplicar.mock.calls[2][1].uuid_aparelho).not.toBe(aplicar.mock.calls[0][1].uuid_aparelho);
    expect(navegar).toHaveBeenCalledWith('PontoVendaCheckin', { correcao: expect.objectContaining({ aplicada: true }) }, { merge: true });
  });

  it('"Enviar para o admin aprovar" que devolve a correção desfeita: avisa e não oferece o check-in', async () => {
    const alerta = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValue(estado({ na_hora: { ...NA_HORA, vez_disponivel: false }, pendente_checkin: 'LIBERA' }));
    pedir.mockResolvedValue({ id: 'c1', status: 'DESFEITA', latitude: -3.1032, longitude: -59.9921 });
    await abrirDoCheckin();
    await act(async () => botao('Enviar para o admin aprovar').props.onPress());
    expect(alerta).toHaveBeenCalledWith('Correção desfeita pelo admin', expect.any(String));
    expect(textos()).not.toContain('Check-in liberado com a correção pendente');
    expect(navegar).not.toHaveBeenCalled();
  });

  describe('cerca travada em loja confirmada (docs/185 §2.6)', () => {
    const CERCA = [{ chave: 'CERCA_LOJA_CONFIRMADA', valor: 'true', ativo: true }];
    afterEach(() => (buscarParametros as jest.Mock).mockResolvedValue([]));
    const CONFIRMADA = { confirmada: true, em: '2026-12-18T12:00:00Z', origem: 'ADMIN', origem_rotulo: null, por: null, capturada_no_checkin: false };

    it('com LIBERA, a correção pendente não oferece o check-in', async () => {
      (buscarParametros as jest.Mock).mockResolvedValue(CERCA);
      (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValue(
        estado({ pendente: { motivo_rotulo: 'Pino no lugar errado', latitude: -3.105, longitude: -59.99 }, pendente_checkin: 'LIBERA', confianca: CONFIRMADA }),
      );
      await abrirDoCheckin();
      expect(botao('Fazer check-in com a correção pendente')).toBeUndefined();
      expect(textos().some((t) => t.includes('cerca travada'))).toBe(true);
    });

    it('com LIBERA, a correção enviada à fila não libera o check-in', async () => {
      (buscarParametros as jest.Mock).mockResolvedValue(CERCA);
      (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValue(estado({ na_hora: { ...NA_HORA, vez_disponivel: false }, pendente_checkin: 'LIBERA', confianca: CONFIRMADA }));
      pedir.mockResolvedValue({ id: 'c4', status: 'PENDENTE' });
      await abrirDoCheckin();
      await act(async () => botao('Enviar para o admin aprovar').props.onPress());
      expect(textos()).toContain('Check-in só depois da aprovação');
      expect(botao('Fazer check-in')).toBeUndefined();
    });

    it('cerca ligada em loja não confirmada: LIBERA segue valendo', async () => {
      (buscarParametros as jest.Mock).mockResolvedValue(CERCA);
      (buscarCorrecoesDaLoja as jest.Mock).mockResolvedValue(
        estado({ pendente: { motivo_rotulo: 'Pino no lugar errado', latitude: -3.105, longitude: -59.99 }, pendente_checkin: 'LIBERA', confianca: { ...CONFIRMADA, confirmada: false, em: null, origem: null } }),
      );
      await abrirDoCheckin();
      expect(botao('Fazer check-in com a correção pendente')).toBeTruthy();
    });
  });
});
