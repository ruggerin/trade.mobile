const mockMemoria = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockMemoria.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    mockMemoria.set(k, v);
  }),
}));

import type { PontoVenda } from '../types/api';
import type { ItemCarteira } from './carteira';
import { chipsDoCliente, filtrosDaCarteira, ordenarCarteira, passaNoFiltro, proximaOrdem, resumoComercial, rotuloOrdem, type OrdemCarteira } from './carteiraVendedor';
import { lerOrdemCarteira, salvarOrdemCarteira } from './ordemCarteiraSalva';

// docs/193 §1: filtro "Título vencido" e troca de ordem da carteira, guardada no aparelho.

const HOJE = '2026-12-23';
function cliente(id: string, fantasia: string, extra: Partial<PontoVenda> = {}): PontoVenda {
  return {
    id,
    fantasia,
    razao_social: fantasia,
    codigo_externo: id,
    credito: { limite: 5000, disponivel: 1000, titulos_vencidos: null, atualizado_em: '2026-12-23T08:00:00-04:00' },
    comercial: { bloqueado: false, motivo_bloqueio: null, filial_id: null, regiao_id: null, plano_pagamento_padrao_id: null, cobranca_padrao_id: null, planos_permitidos: [] },
    ultima_compra_em: '2026-12-20',
    ...extra,
  } as PontoVenda;
}
const vencido = (valor: number | null) => ({ credito: { limite: 5000, disponivel: 1000, titulos_vencidos: valor, atualizado_em: '2026-12-23T08:00:00-04:00' } });
const item = (c: PontoVenda, extra: Partial<ItemCarteira> = {}): ItemCarteira => ({ cliente: c, situacao: 'A_VISITAR', horario: null, naRota: false, ordemServico: null, ...extra });

const silva = item(cliente('1', 'Supermercado Silva', { ...vencido(1280), ultima_compra_em: '2026-11-15' }), { naRota: true, horario: '11:20' });
const bomPreco = item(cliente('2', 'Mercado Bom Preço', { ultima_compra_em: '2026-12-14' }), { naRota: true, horario: '10:40' });
const atacadao = item(cliente('3', 'Atacadão Popular', { ...vencido(640), ultima_compra_em: '2026-12-02' }));
const padaria = item(cliente('4', 'Padaria Pão Nosso', { ultima_compra_em: null }));
const zerado = item(cliente('5', 'Casa de Carnes Boi Bom', { ...vencido(0), ultima_compra_em: '2026-11-01' }));
const lista = [atacadao, zerado, padaria, silva, bomPreco];
const ids = (l: ItemCarteira[]) => l.map((i) => i.cliente.id);

describe('filtro Título vencido', () => {
  it('pega só quem tem título vencido > 0 vindo do ERP', () => {
    expect(lista.filter((i) => passaNoFiltro(i, 'vencido', HOJE, 30)).map((i) => i.cliente.id)).toEqual(['3', '1']);
    expect(filtrosDaCarteira(30).map(([id]) => id)).toContain('vencido');
  });

  it('sem financeiro do ERP (null) ou zerado não entra nem ganha chip', () => {
    expect(passaNoFiltro(zerado, 'vencido', HOJE, 30)).toBe(false);
    expect(passaNoFiltro(padaria, 'vencido', HOJE, 30)).toBe(false);
    expect(chipsDoCliente(zerado, HOJE, 30).map((c) => c.chave)).not.toContain('vencido');
    expect(chipsDoCliente(silva, HOJE, 30).map((c) => c.chave)).toContain('vencido');
    expect(resumoComercial(silva, HOJE, 30)).toMatchObject({ valorVencido: 1280, tituloVencido: true });
  });
});

describe('ordem da carteira', () => {
  it('prioridade = rota de hoje pelo horário, depois por nome (a ordem de antes)', () => {
    expect(ids(ordenarCarteira(lista, 'prioridade', HOJE, 30))).toEqual(['2', '1', '3', '5', '4']);
  });

  it('última compra: mais dias sem compra primeiro; quem nunca comprou vem antes', () => {
    expect(ids(ordenarCarteira(lista, 'ultima_compra', HOJE, 30))).toEqual(['4', '5', '1', '3', '2']);
  });

  it('valor: maior valor vencido primeiro; sem vencido por nome no fim', () => {
    expect(ids(ordenarCarteira(lista, 'valor', HOJE, 30))).toEqual(['1', '3', '5', '2', '4']);
  });

  it('não mexe na lista recebida', () => {
    const copia = [...lista];
    ordenarCarteira(lista, 'ultima_compra', HOJE, 30);
    expect(lista).toEqual(copia);
  });

  it('o botão passa pelas 3 do protótipo V1 e volta para a primeira', () => {
    const vistas: OrdemCarteira[] = [];
    let o: OrdemCarteira = 'prioridade';
    for (let i = 0; i < 3; i++) {
      vistas.push(o);
      o = proximaOrdem(o);
    }
    expect(vistas).toEqual(['prioridade', 'ultima_compra', 'valor']);
    expect(o).toBe('prioridade');
    expect(vistas.map(rotuloOrdem)).toEqual(['Ordem da rota de hoje', 'Mais dias sem compra primeiro', 'Maior valor vencido primeiro']);
  });
});

describe('ordem guardada no aparelho', () => {
  beforeEach(() => mockMemoria.clear());

  it('sem nada salvo, a de sempre', async () => {
    expect(await lerOrdemCarteira()).toBe('prioridade');
  });

  it('lembra a escolha', async () => {
    await salvarOrdemCarteira('ultima_compra');
    expect(await lerOrdemCarteira()).toBe('ultima_compra');
  });

  it('valor estranho no aparelho volta para a de sempre', async () => {
    mockMemoria.set('carteira_ordem', 'aleatoria');
    expect(await lerOrdemCarteira()).toBe('prioridade');
  });

  it('"nome" guardado por uma versão anterior volta para a de sempre', async () => {
    mockMemoria.set('carteira_ordem', 'nome');
    expect(await lerOrdemCarteira()).toBe('prioridade');
  });
});
