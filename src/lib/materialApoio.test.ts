// Tarefa #604 — Material de apoio: regra da aba (material × planograma), busca, filtros, agrupamento,
// selos, leitura local por cima da lista e limpeza dos arquivos guardados.

import type { Usuario } from '../types/api';
import {
  agruparPorPasta,
  aplicarAcoesLocais,
  arquivosParaApagar,
  contagemFiltros,
  contagemSelo,
  entradaMaterial,
  filtrarMateriais,
  idsNaFila,
  lidoPorMim,
  materialApoioLigado,
  metaDoMaterial,
  nomeArquivoMaterial,
  ordenarMateriais,
  pendentesObrigatorios,
  seloVencimento,
  type MaterialApoio,
  type PastaMaterial,
} from './materialApoio';

const comEmpresa = (empresa: Partial<NonNullable<Usuario['empresa']>> | null) => ({ empresa }) as unknown as Usuario;

function material(extra: Partial<MaterialApoio> = {}): MaterialApoio {
  return {
    id: 'm1',
    titulo: 'Planograma de biscoitos',
    descricao: 'Nova ordem das prateleiras',
    pasta_id: 'p1',
    versao: 1,
    exige_leitura: false,
    validade_fim: null,
    vencido: false,
    publicado_em: '2026-12-15T10:00:00Z',
    atualizado_em: '2026-12-15T10:00:00Z',
    arquivo: { nome: 'biscoitos.pdf', mime: 'application/pdf', tamanho: 2_516_582, url: 'https://api/x?v=1' },
    lido_em: null,
    confirmado_em: null,
    novo: false,
    ...extra,
  };
}

const PASTAS: PastaMaterial[] = [
  { id: 'p2', nome: 'Campanhas e preços', ordem: 2 },
  { id: 'p1', nome: 'Exposição e planogramas', ordem: 1 },
];

describe('regra da aba (material × planograma)', () => {
  it('ausente (API antiga) = desligado; só true liga', () => {
    expect(materialApoioLigado(comEmpresa({}))).toBe(false);
    expect(materialApoioLigado(comEmpresa({ material_apoio_habilitado: false }))).toBe(false);
    expect(materialApoioLigado(null)).toBe(false);
    expect(materialApoioLigado(comEmpresa({ material_apoio_habilitado: true }))).toBe(true);
  });

  it('planograma desligado e material ligado: a 3ª aba vira Material', () => {
    expect(entradaMaterial(comEmpresa({ material_apoio_habilitado: true, planograma_habilitado: false }))).toBe('aba');
  });

  it('os dois ligados: o material entra dentro da aba Planogramas (planograma ausente = ligado)', () => {
    expect(entradaMaterial(comEmpresa({ material_apoio_habilitado: true, planograma_habilitado: true }))).toBe('dentro_planogramas');
    expect(entradaMaterial(comEmpresa({ material_apoio_habilitado: true }))).toBe('dentro_planogramas');
  });

  it('material desligado ou modo vendas: nada muda', () => {
    expect(entradaMaterial(comEmpresa({ material_apoio_habilitado: false, planograma_habilitado: false }))).toBe('nenhuma');
    expect(entradaMaterial(comEmpresa({ planograma_habilitado: true }))).toBe('nenhuma');
    expect(entradaMaterial(comEmpresa({ material_apoio_habilitado: true, planograma_habilitado: false }), true)).toBe('nenhuma');
  });
});

describe('lista e busca', () => {
  const lista = [
    material(),
    material({ id: 'm2', titulo: 'Tabloide Atacadão Torquato', descricao: 'Ofertas da semana', pasta_id: 'p2', arquivo: { nome: 't.jpg', mime: 'image/jpeg', tamanho: 900_000, url: 'u' } }),
    material({ id: 'm3', titulo: 'Regras da campanha', descricao: null, pasta_id: 'p2', exige_leitura: true, lido_em: '2026-12-15T11:00:00Z' }),
    material({ id: 'm4', titulo: 'Tabela de novembro', pasta_id: 'p2', vencido: true, validade_fim: '2026-11-30' }),
  ];

  it('busca no título, na descrição e no nome da pasta, sem acento nem maiúscula', () => {
    expect(filtrarMateriais(lista, PASTAS, 'atacadao', 'TODOS', new Set()).map((m) => m.id)).toEqual(['m2']);
    expect(filtrarMateriais(lista, PASTAS, 'OFERTAS', 'TODOS', new Set()).map((m) => m.id)).toEqual(['m2']);
    expect(filtrarMateriais(lista, PASTAS, 'exposição', 'TODOS', new Set()).map((m) => m.id)).toEqual(['m1']);
    expect(filtrarMateriais(lista, PASTAS, 'campanha preços', 'TODOS', new Set()).map((m) => m.id)).toEqual(['m2', 'm3', 'm4']);
    expect(filtrarMateriais(lista, PASTAS, 'regras campanha', 'TODOS', new Set()).map((m) => m.id)).toEqual(['m3']);
    expect(filtrarMateriais(lista, PASTAS, 'nada disso', 'TODOS', new Set())).toEqual([]);
  });

  it('filtros Para ler (sem vencidos e sem obrigatória confirmada) e No celular', () => {
    expect(filtrarMateriais(lista, PASTAS, '', 'PARA_LER', new Set()).map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);
    expect(filtrarMateriais(lista, PASTAS, '', 'NO_CELULAR', new Set(['m2'])).map((m) => m.id)).toEqual(['m2']);
    expect(contagemFiltros(lista, new Set(['m2', 'm4']))).toEqual({ TODOS: 4, PARA_LER: 3, NO_CELULAR: 2 });
  });

  it('agrupa na ordem das pastas, sem pasta por último, vencidos no fim e novos primeiro', () => {
    const grupos = agruparPorPasta(
      [...lista, material({ id: 'm5', pasta_id: null, titulo: 'Solto' }), material({ id: 'm6', pasta_id: 'p2', novo: true, publicado_em: '2026-01-01T00:00:00Z', atualizado_em: null })],
      PASTAS,
    );
    expect(grupos.map((g) => g.nome)).toEqual(['Exposição e planogramas', 'Campanhas e preços', 'Outros']);
    expect(grupos[1].itens.map((m) => m.id)).toEqual(['m6', 'm3', 'm2', 'm4']);
  });

  it('ordena pelo mais recente entre iguais', () => {
    const a = material({ id: 'a', atualizado_em: '2026-12-01T00:00:00Z' });
    const b = material({ id: 'b', atualizado_em: '2026-12-10T00:00:00Z' });
    expect(ordenarMateriais([a, b]).map((m) => m.id)).toEqual(['b', 'a']);
  });

  it('meta do cartão: tipo, tamanho e data', () => {
    expect(metaDoMaterial(material())).toMatch(/^PDF · 2,4 MB · \d{2}\/12$/);
  });
});

describe('selos e leitura', () => {
  it('obrigatória só conta como lida com "Li e entendi"', () => {
    expect(lidoPorMim(material({ exige_leitura: true, lido_em: 'x' }))).toBe(false);
    expect(lidoPorMim(material({ exige_leitura: true, lido_em: 'x', confirmado_em: 'y' }))).toBe(true);
    expect(lidoPorMim(material({ lido_em: 'x' }))).toBe(true);
  });

  it('selo da aba = novos + obrigatórios pendentes, sem contar duas vezes nem vencidos', () => {
    const lista = [
      material({ id: 'a', novo: true }),
      material({ id: 'b', novo: true, exige_leitura: true }),
      material({ id: 'c', exige_leitura: true }),
      material({ id: 'd', exige_leitura: true, confirmado_em: 'x' }),
      material({ id: 'e', novo: true, vencido: true }),
    ];
    expect(contagemSelo(lista)).toBe(3);
    expect(pendentesObrigatorios(lista).map((m) => m.id)).toEqual(['b', 'c']);
  });

  it('"Vence em X dias" só com 7 dias ou menos', () => {
    const agora = new Date(2026, 11, 16, 9, 0);
    expect(seloVencimento(material({ validade_fim: '2026-12-19' }), agora)).toBe('Vence em 3 dias');
    expect(seloVencimento(material({ validade_fim: '2026-12-17' }), agora)).toBe('Vence em 1 dia');
    expect(seloVencimento(material({ validade_fim: '2026-12-16' }), agora)).toBe('Vence hoje');
    expect(seloVencimento(material({ validade_fim: '2026-12-31' }), agora)).toBeNull();
    expect(seloVencimento(material({ validade_fim: '2026-12-10', vencido: true }), agora)).toBeNull();
  });

  it('leitura feita no aparelho vale por cima da lista, só para a mesma versão do arquivo', () => {
    const lista = [material({ novo: true, exige_leitura: true }), material({ id: 'm2', versao: 2 })];
    const acoes = [
      { materialId: 'm1', acao: 'LIDO' as const, em: '2026-12-16T08:00:00Z', versao: 1 },
      { materialId: 'm1', acao: 'CONFIRMAR' as const, em: '2026-12-16T08:05:00Z', versao: 1 },
      { materialId: 'm2', acao: 'LIDO' as const, em: '2026-12-16T08:00:00Z', versao: 1 },
    ];
    const [m1, m2] = aplicarAcoesLocais(lista, acoes);
    expect(m1).toMatchObject({ lido_em: '2026-12-16T08:00:00Z', confirmado_em: '2026-12-16T08:05:00Z', novo: false });
    expect(m2.lido_em).toBeNull();
    expect(idsNaFila(lista, acoes)).toEqual(['m1']);
  });
});

describe('arquivos guardados no aparelho', () => {
  it('nome = id + versão, nunca o nome original', () => {
    expect(nomeArquivoMaterial(material({ id: 'abc-1', versao: 3 }))).toBe('abc-1-v3.pdf');
    expect(nomeArquivoMaterial(material({ id: '../x', arquivo: { nome: 'a b.png', mime: 'image/png', tamanho: 1, url: 'u' } }))).toBe('x-v1.png');
  });

  it('limpeza: versão antiga, material que saiu e download que caiu no meio saem; o que está baixando fica', () => {
    const lista = [material({ id: 'm1', versao: 2 }), material({ id: 'm2' })];
    const arquivos = ['m1-v1.pdf', 'm1-v2.pdf', 'm2-v1.pdf', 'm9-v1.pdf', 'm2-v1.pdf.parcial', 'm9-v1.pdf.parcial'];
    expect(arquivosParaApagar(arquivos, lista, new Set(['m2-v1.pdf']))).toEqual(['m1-v1.pdf', 'm9-v1.pdf', 'm9-v1.pdf.parcial']);
  });
});
