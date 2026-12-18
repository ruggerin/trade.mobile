// Tarefa #604 — lista do Material de apoio: agrupa por pasta, busca, filtros e o aviso de sem internet.

jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));
const mockNavegar = jest.fn();
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual('react');
  return { useNavigation: () => ({ navigate: mockNavegar }), useFocusEffect: (efeito: () => void) => useEffect(efeito, [efeito]) };
});
jest.mock('../../lib/network', () => ({ useEstaOnline: () => false }));
jest.mock('../../lib/arquivoMaterial', () => ({
  baixarMaterial: jest.fn(),
  baixarVarios: jest.fn(),
  caminhoMaterial: () => 'file:///x',
  useProgressoDownloads: () => new Map(),
}));
let mockMaterial: Record<string, unknown> = {};
jest.mock('../../lib/useMaterialApoio', () => ({ useMaterialApoio: () => mockMaterial }));

import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import type { MaterialApoio } from '../../lib/materialApoio';
import { MaterialApoioListaScreen } from './MaterialApoioListaScreen';

function material(id: string, extra: Partial<MaterialApoio> = {}): MaterialApoio {
  return {
    id,
    titulo: id,
    descricao: null,
    pasta_id: 'p1',
    versao: 1,
    exige_leitura: false,
    validade_fim: null,
    vencido: false,
    publicado_em: '2026-12-15T10:00:00Z',
    atualizado_em: '2026-12-15T10:00:00Z',
    arquivo: { nome: 'a.pdf', mime: 'application/pdf', tamanho: 1000, url: 'u' },
    lido_em: null,
    confirmado_em: null,
    novo: false,
    ...extra,
  };
}

let tela: ReactTestRenderer;

function textos(): string {
  return tela.root
    .findAll((n: ReactTestInstance) => (n.type as unknown) === 'Text')
    .map((n) => n.props.children ?? [])
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string' || typeof c === 'number')
    .join(' | ');
}

beforeEach(() => {
  const materiais = [
    material('Planograma de biscoitos', { novo: true }),
    material('Tabloide Atacadão', { pasta_id: 'p2', descricao: 'Ofertas da semana' }),
    material('Regras da campanha', { pasta_id: 'p2', exige_leitura: true }),
  ];
  mockMaterial = {
    query: { isLoading: false, isError: false, data: {}, refetch: jest.fn() },
    pastas: [
      { id: 'p1', nome: 'Exposição', ordem: 1 },
      { id: 'p2', nome: 'Campanhas', ordem: 2 },
    ],
    materiais,
    naFila: new Set(['Regras da campanha']),
    noCelular: new Set(['Planograma de biscoitos']),
    atualizarNoCelular: jest.fn(),
    registrar: jest.fn(),
    pendentes: [materiais[2]],
    selo: 2,
  };
});

afterEach(() => act(() => tela?.unmount()));

it('mostra as pastas, os selos, o aviso de sem internet e o de leitura obrigatória', async () => {
  await act(async () => {
    tela = create(<MaterialApoioListaScreen />);
  });
  const t = textos();
  expect(t).toContain('Exposição');
  expect(t).toContain('Campanhas');
  expect(t).toContain('Sem internet.');
  expect(t).toContain('1 arquivo pede');
  expect(t).toContain('Novo');
  expect(t).toContain('No celular');
  expect(t).toContain('Leitura vai quando tiver internet');
  expect(t).toContain('Leitura obrigatória');
});

it('busca e filtro "No celular"', async () => {
  await act(async () => {
    tela = create(<MaterialApoioListaScreen />);
  });
  const busca = tela.root.findByProps({ placeholder: 'Buscar por nome, loja ou assunto' });
  await act(async () => busca.props.onChangeText('ofertas'));
  expect(textos()).toContain('Tabloide Atacadão');
  expect(textos()).not.toContain('Planograma de biscoitos');

  await act(async () => busca.props.onChangeText(''));
  const noCelular = tela.root.findAll((n: ReactTestInstance) => n.props.testID === 'filtro-NO_CELULAR' && typeof n.props.onPress === 'function')[0];
  await act(async () => noCelular.props.onPress());
  expect(textos()).toContain('Planograma de biscoitos');
  expect(textos()).not.toContain('Tabloide Atacadão');
});

it('tocar no cartão abre o detalhe', async () => {
  await act(async () => {
    tela = create(<MaterialApoioListaScreen />);
  });
  const cartao = tela.root.findAll((n: ReactTestInstance) => n.props.accessibilityLabel === 'Regras da campanha' && typeof n.props.onPress === 'function')[0];
  act(() => cartao.props.onPress());
  expect(mockNavegar).toHaveBeenCalledWith('MaterialApoioDetalhe', { materialId: 'Regras da campanha' });
});
