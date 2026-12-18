// docs/128 P1 (revisão) — o que de fato evita o check-in na tela: o "Iniciar visita" de uma OS que
// veio do card da Agenda confere a OS antes de gravar a visita (caso Mikaely: checkout feito neste
// aparelho, app reiniciado, Agenda em cache com a OS PENDENTE, sem internet). E, pela aba Lojas, a OS
// concluída no aparelho não é escolhida entre as pendentes do cache.

const mockUsuario: { current: Record<string, unknown> } = { current: {} };
// CHECKIN_OS_NAO_PENDENTE da empresa (docs/128 P2). Os testes do P1 rodam com RECUSAR, que é o P1 de antes.
const mockModo: { current: 'VISITA_AVULSA' | 'RECUSAR' | 'FALHA' } = { current: 'RECUSAR' };
const mockConcluidas = new Map<string, { ordemServicoId: string; pontoVendaId: string | null; concluidaEm: string }[]>();

jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
jest.mock('react-native-maps', () => ({ __esModule: true, default: () => null, Circle: () => null, Marker: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../components/AcoesCompromisso', () => ({ AcoesCompromisso: () => null }));
jest.mock('../components/AutorizacaoGestorModal', () => ({ AutorizacaoGestorModal: () => null }));
jest.mock('../components/DadosCadastraisLoja', () => ({ DadosCadastraisLoja: () => null }));
jest.mock('../components/HistoricoLojaPanel', () => ({ HistoricoLojaPanel: () => null }));
jest.mock('../components/PainelLoja', () => ({ PainelLoja: () => null }));
jest.mock('../lib/useEspacoInferior', () => ({ useEspacoInferior: () => 0 }));
jest.mock('../lib/auth/AuthContext', () => ({ useAuth: () => ({ usuario: mockUsuario.current }) }));
jest.mock('../lib/api/visitas', () => ({ buscarSaidaDetectada: jest.fn(), liberarVisita: jest.fn() }));
jest.mock('../lib/api/ordensServico', () => ({
  escolherOrdemDaLoja: (ordens: { id: string }[]) => ordens[0],
  listarOrdensServicoPendentes: jest.fn(),
  buscarStatusOrdemServicoNaRede: jest.fn(),
}));
jest.mock('../lib/api/parametros', () => ({
  buscarCheckinSemCoordenada: jest.fn(async () => 'LIBERAR'),
  buscarConfigCheckout: jest.fn(async () => ({ sugerirSaida: false })),
  buscarRaioCheckinMetros: jest.fn(async () => 200),
  buscarParametros: jest.fn(async () => []),
  buscarCheckinOsNaoPendente: jest.fn(async () => {
    if (mockModo.current === 'FALHA') throw new Error('sem cache');
    return mockModo.current;
  }),
}));
jest.mock('../lib/api/correcoesLocalizacao', () => ({ buscarCorrecoesDaLoja: jest.fn(async () => null) }));
jest.mock('../lib/api/pontosVenda', () => ({ buscarAgendaSemanal: jest.fn(async () => []) }));
jest.mock('../lib/location/useLocalizacaoAtual', () => ({
  LocalizacaoDemorouError: class extends Error {},
  obterLocalizacaoAtual: jest.fn(async () => ({ latitude: -3.1, longitude: -60.0 })),
  useLocalizacaoAtual: () => ({ coords: { latitude: -3.1, longitude: -60.0 } }),
}));
// Lista do aparelho de verdade (osConcluida.ts usa estas funções), sobre um mapa em memória.
jest.mock('../lib/db/osConcluidasLocal', () => ({
  listarOsConcluidasLocal: async (u: string) => mockConcluidas.get(u) ?? [],
  osConcluidaLocalmente: async (u: string, os: string) => (mockConcluidas.get(u) ?? []).some((e) => e.ordemServicoId === os),
  esquecerOsConcluidasLocal: async () => {},
}));
jest.mock('../lib/network', () => ({ semRedeUtil: jest.fn(async () => true) }));
jest.mock('../lib/useFilaEnvioAtualizada', () => ({ useAoAtualizarFilaEnvio: () => {} }));
jest.mock('../lib/visitaLocal', () => ({
  buscarVisitaEmAndamento: jest.fn(async () => null),
  finalizarVisitaLocal: jest.fn(),
  iniciarVisitaLocal: jest.fn(async () => ({ id: 'visita-local-nova' })),
  ObrigatoriasPendentesError: class extends Error {},
  RascunhosPendentesError: class extends Error {},
  VisitaEmAndamentoError: class extends Error {},
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Alert, type AlertButton } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { buscarStatusOrdemServicoNaRede, listarOrdensServicoPendentes } from '../lib/api/ordensServico';
import { iniciarVisitaLocal } from '../lib/visitaLocal';
import type { OrdemServico, PontoVenda } from '../types/api';
import { PontoVendaCheckinScreen } from './PontoVendaCheckinScreen';

const iniciar = iniciarVisitaLocal as jest.Mock;
const pendentes = listarOrdensServicoPendentes as jest.Mock;
const COROADO = { id: 'pdv-327147', fantasia: 'SUPERATACADO COROADO', latitude: -3.1, longitude: -60.0 } as unknown as PontoVenda;
// Agenda em cache, gravada antes do checkout: a OS 6580 ainda PENDENTE.
const OS_6580 = { id: 'os-6580', status: 'PENDENTE', ponto_venda: { id: COROADO.id } } as unknown as OrdemServico;
const OS_7352 = { id: 'os-7352', status: 'PENDENTE', ponto_venda: { id: COROADO.id } } as unknown as OrdemServico;

// A primeira renderização da tela (1.300 linhas e dependências) passa dos 5 s padrão no CI local.
jest.setTimeout(30_000);

let alerta: jest.SpyInstance;
let tela: ReactTestRenderer;
let queryClient: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  mockConcluidas.clear();
  mockModo.current = 'RECUSAR';
  mockConcluidas.set('mikaely', [{ ordemServicoId: 'os-6580', pontoVendaId: COROADO.id, concluidaEm: new Date().toISOString() }]);
  mockUsuario.current = { id: 'mikaely', user_type: 'PROMOTOR', perfil: { id: 'p', nome: 'Promotor', permissoes: [] } };
  pendentes.mockResolvedValue([OS_6580]);
  alerta = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  // gcTime infinito: sem timer de coleta pendurado depois do teste (o Jest não saía).
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
});

afterEach(() => {
  act(() => tela?.unmount());
  queryClient.clear();
  alerta.mockRestore();
});

async function abrir(params: { ordemServico?: OrdemServico; ordemServicoEscolhida?: boolean }) {
  const navigation = { replace: jest.fn(), navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn() };
  await act(async () => {
    tela = create(
      <QueryClientProvider client={queryClient}>
        <PontoVendaCheckinScreen route={{ key: 'k', name: 'PontoVendaCheckin', params: { pontoVenda: COROADO, ...params } } as never} navigation={navigation as never} />
      </QueryClientProvider>,
    );
  });
  await act(async () => {}); // consultas da tela (visita em andamento, raio...)
  return navigation;
}

function botao(texto: string): ReactTestInstance {
  const rotulo = tela.root.find((n) => n.props.children === texto);
  let no: ReactTestInstance | null = rotulo;
  while (no && !no.props.onPress) no = no.parent;
  if (!no) throw new Error(`botão "${texto}" sem onPress`);
  return no;
}

async function tocar(texto: string) {
  await act(async () => {
    botao(texto).props.onPress();
  });
  await act(async () => {});
}

describe('card da Agenda (OS escolhida), sem internet, OS concluída neste aparelho (RECUSAR = P1)', () => {
  it('não grava a visita e avisa, oferecendo "Fazer visita avulsa" a quem não é obrigado a seguir a agenda', async () => {
    const navigation = await abrir({ ordemServico: OS_6580, ordemServicoEscolhida: true });
    await tocar('Iniciar visita');

    expect(iniciar).not.toHaveBeenCalled();
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(buscarStatusOrdemServicoNaRede).not.toHaveBeenCalled(); // sem rede: vale a lista do aparelho
    expect(alerta).toHaveBeenCalledTimes(1);
    const [titulo, , botoes] = alerta.mock.calls[0] as [string, string, AlertButton[]];
    expect(titulo).toBe('Esta visita já foi realizada.');
    expect(botoes.map((b) => b.text)).toEqual(['Agora não', 'Fazer visita avulsa']);

    // "Fazer visita avulsa" grava a visita sem OS nenhuma.
    await act(async () => {
      botoes[1].onPress?.();
    });
    await act(async () => {});
    expect(iniciar).toHaveBeenCalledTimes(1);
    expect(iniciar).toHaveBeenCalledWith(expect.objectContaining({ ordemServicoId: null, pontoVenda: COROADO }));
    expect(navigation.replace).toHaveBeenCalledWith('VisitaAndamento', { visitaLocalId: 'visita-local-nova' });
  });

  it('perfil obrigado a seguir a agenda: só o aviso, sem visita avulsa', async () => {
    mockUsuario.current = { ...mockUsuario.current, perfil: { id: 'p', nome: 'Promotor', permissoes: ['visitas.exigir_agenda'] } };
    await abrir({ ordemServico: OS_6580, ordemServicoEscolhida: true });
    await tocar('Iniciar visita');

    expect(iniciar).not.toHaveBeenCalled();
    const [, , botoes] = alerta.mock.calls[0] as [string, string, AlertButton[]];
    expect(botoes.map((b) => b.text)).toEqual(['OK']);
  });

  it('OS que não foi concluída aqui segue como sempre: grava a visita ligada a ela', async () => {
    const navigation = await abrir({ ordemServico: OS_7352, ordemServicoEscolhida: true });
    await tocar('Iniciar visita');

    expect(alerta).not.toHaveBeenCalled();
    expect(iniciar).toHaveBeenCalledWith(expect.objectContaining({ ordemServicoId: 'os-7352', ordemServicoEscolhida: true }));
    expect(navigation.replace).toHaveBeenCalledWith('VisitaAndamento', { visitaLocalId: 'visita-local-nova' });
  });
});

describe('aba Lojas (sem OS escolhida), pendências do cache ainda com a OS concluída aqui', () => {
  it('não escolhe a OS concluída no aparelho: a visita começa sem ela', async () => {
    await abrir({});
    await tocar('Iniciar visita');

    expect(alerta).not.toHaveBeenCalled();
    expect(iniciar).toHaveBeenCalledTimes(1);
    expect(iniciar.mock.calls[0][0].ordemServicoId).toBeUndefined();
  });

  it('a outra pendente da loja continua sendo escolhida', async () => {
    pendentes.mockResolvedValue([OS_6580, OS_7352]);
    await abrir({});
    await tocar('Iniciar visita');

    expect(iniciar.mock.calls[0][0].ordemServicoId).toBe('os-7352');
  });
});

// docs/128 P2 — CHECKIN_OS_NAO_PENDENTE = VISITA_AVULSA (o padrão): todo perfil ganha a visita avulsa.
describe('P2: VISITA_AVULSA, OS do card já concluída', () => {
  const EXIGE_AGENDA = { id: 'p', nome: 'Promotor', permissoes: ['visitas.exigir_agenda'] };

  beforeEach(() => {
    mockModo.current = 'VISITA_AVULSA';
  });

  async function escolherAvulsa() {
    const [titulo, , botoes] = alerta.mock.calls[0] as [string, string, AlertButton[]];
    expect(titulo).toBe('Esta visita já foi realizada.');
    expect(botoes.map((b) => b.text)).toEqual(['Agora não', 'Fazer visita avulsa']);
    await act(async () => {
      botoes[1].onPress?.();
    });
    await act(async () => {});
  }

  it('sem internet, perfil obrigado a seguir a agenda: oferece a visita avulsa e leva a OS para a API converter', async () => {
    mockUsuario.current = { ...mockUsuario.current, perfil: EXIGE_AGENDA };
    const navigation = await abrir({ ordemServico: OS_6580, ordemServicoEscolhida: true });
    await tocar('Iniciar visita');

    expect(iniciar).not.toHaveBeenCalled();
    await escolherAvulsa();
    // No aparelho a visita nasce sem OS; a OS encerrada vai no check-in, com a escolha do card, para
    // a API não recusar com SO_PELA_AGENDA.
    expect(iniciar).toHaveBeenCalledTimes(1);
    expect(iniciar).toHaveBeenCalledWith(
      expect.objectContaining({ ordemServicoId: null, osEncerradaId: 'os-6580', ordemServicoEscolhida: true, pontoVenda: COROADO }),
    );
    expect(navigation.replace).toHaveBeenCalledWith('VisitaAndamento', { visitaLocalId: 'visita-local-nova' });
  });

  it('com internet, OS CANCELADA no servidor e perfil obrigado a seguir a agenda: mesma saída', async () => {
    mockUsuario.current = { ...mockUsuario.current, perfil: EXIGE_AGENDA };
    mockConcluidas.clear();
    const { semRedeUtil } = jest.requireMock('../lib/network') as { semRedeUtil: jest.Mock };
    semRedeUtil.mockResolvedValueOnce(false);
    (buscarStatusOrdemServicoNaRede as jest.Mock).mockResolvedValueOnce('CANCELADA');
    await abrir({ ordemServico: OS_7352, ordemServicoEscolhida: true });
    await tocar('Iniciar visita');

    expect(buscarStatusOrdemServicoNaRede).toHaveBeenCalledWith('os-7352');
    const [titulo] = alerta.mock.calls[0] as [string];
    expect(titulo).toBe('Esta visita foi cancelada.');
    const [, , botoes] = alerta.mock.calls[0] as [string, string, AlertButton[]];
    expect(botoes.map((b) => b.text)).toEqual(['Agora não', 'Fazer visita avulsa']);
    await act(async () => {
      botoes[1].onPress?.();
    });
    await act(async () => {});
    expect(iniciar).toHaveBeenCalledWith(expect.objectContaining({ ordemServicoId: null, osEncerradaId: 'os-7352', ordemServicoEscolhida: true }));
  });

  it('perfil sem agenda obrigatória: visita avulsa sem OS nenhuma, como no P1', async () => {
    await abrir({ ordemServico: OS_6580, ordemServicoEscolhida: true });
    await tocar('Iniciar visita');
    await escolherAvulsa();

    expect(iniciar).toHaveBeenCalledWith(expect.objectContaining({ ordemServicoId: null, osEncerradaId: null, ordemServicoEscolhida: false }));
  });

  // Revisão de 07/12: sem saber se o servidor tem o P2, não leva a OS encerrada no check-in (um
  // servidor antigo recusaria e os registros se perderiam): vale o P1 (RECUSAR).
  it('parâmetro que não pôde ser lido (sem rede e sem cache): vale o P1, só o aviso para quem só visita pela agenda', async () => {
    mockUsuario.current = { ...mockUsuario.current, perfil: EXIGE_AGENDA };
    mockModo.current = 'FALHA';
    await abrir({ ordemServico: OS_6580, ordemServicoEscolhida: true });
    await tocar('Iniciar visita');

    expect(iniciar).not.toHaveBeenCalled();
    const [, , botoes] = alerta.mock.calls[0] as [string, string, AlertButton[]];
    expect(botoes.map((b) => b.text)).toEqual(['OK']);
  });

  it('RECUSAR, perfil obrigado a seguir a agenda: só o aviso, como no P1', async () => {
    mockUsuario.current = { ...mockUsuario.current, perfil: EXIGE_AGENDA };
    mockModo.current = 'RECUSAR';
    await abrir({ ordemServico: OS_6580, ordemServicoEscolhida: true });
    await tocar('Iniciar visita');

    expect(iniciar).not.toHaveBeenCalled();
    const [, , botoes] = alerta.mock.calls[0] as [string, string, AlertButton[]];
    expect(botoes.map((b) => b.text)).toEqual(['OK']);
  });
});
