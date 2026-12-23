import type { PontoVenda } from '../types/api';
import type { ItemCarteira } from './carteira';
import {
  avisoDoCliente,
  buscaCliente,
  chipsDoCliente,
  diasEntre,
  filtrosDaCarteira,
  legendaDaCarteira,
  passaNoFiltro,
  resumoComercial,
  textoUltimaCompra,
} from './carteiraVendedor';
import { destinoIniciarPedido, rotaExiste } from './navegacaoVendedor';

const HOJE = '2026-12-07';
function cliente(extra: Partial<PontoVenda> = {}): PontoVenda {
  return {
    id: 'c1',
    fantasia: 'Mercadinho São Raimundo',
    razao_social: 'M S R Comércio Ltda',
    codigo_externo: '10482',
    bairro: 'Aleixo',
    cnpj: '12.345.678/0001-90',
    credito: { limite: 15000, disponivel: 8400, titulos_vencidos: null, atualizado_em: '2026-12-07T08:00:00-04:00' },
    comercial: { bloqueado: false, motivo_bloqueio: null, filial_id: null, regiao_id: null, plano_pagamento_padrao_id: null, cobranca_padrao_id: null, planos_permitidos: [] },
    ultima_compra_em: '2026-12-01',
    ...extra,
  } as PontoVenda;
}
const item = (c: PontoVenda, extra: Partial<ItemCarteira> = {}): ItemCarteira => ({ cliente: c, situacao: 'A_VISITAR', horario: null, naRota: false, ordemServico: null, ...extra });
const chaves = (i: ItemCarteira, dias = 30) => chipsDoCliente(i, HOJE, dias).map((c) => c.chave);

describe('carteira rica do vendedor (docs/138)', () => {
  it('dias entre datas puras e texto da última compra', () => {
    expect(diasEntre('2026-12-01', HOJE)).toBe(6);
    expect(textoUltimaCompra(0)).toBe('Comprou hoje');
    expect(textoUltimaCompra(1)).toBe('há 1 dia');
    expect(textoUltimaCompra(41)).toBe('há 41 dias');
    expect(textoUltimaCompra(null)).toBe('sem data');
  });

  it('cliente liberado sem rota é Ativo; na rota ganha Visitar hoje', () => {
    expect(chaves(item(cliente()))).toEqual(['ativo']);
    expect(chaves(item(cliente(), { naRota: true }))).toEqual(['hoje']);
  });

  it('bloqueado, crédito negativo e sem compra +N dias viram chips e saem de Ativo', () => {
    const c = cliente({
      comercial: { ...cliente().comercial!, bloqueado: true, motivo_bloqueio: 'Título vencido' },
      credito: { limite: 15000, disponivel: -1230, titulos_vencidos: 1280, atualizado_em: '2026-12-07T08:00:00-04:00' },
      ultima_compra_em: '2026-10-27',
    });
    const i = item(c);
    expect(chaves(i)).toEqual(['bloqueado', 'vencido', 'credito', 'sem_compra']);
    const r = resumoComercial(i, HOJE, 30);
    expect(r).toMatchObject({ bloqueado: true, creditoEstourado: true, diasSemCompra: 41, semCompra: true, ativo: false });
    expect(avisoDoCliente(r, (v) => `R$ ${v}`)).toBe('Bloqueado no ERP: Título vencido. Confira com o financeiro antes de emitir o pedido.');
    expect(avisoDoCliente(resumoComercial(item(cliente({ credito: { ...c.credito!, disponivel: -50 } })), HOJE, 30), (v) => `R$ ${v}`)).toContain('Crédito estourado em R$ 50');
    expect(avisoDoCliente(resumoComercial(item(cliente()), HOJE, 30), String)).toBeNull();
  });

  it('o N de "sem compra" é o parâmetro da empresa', () => {
    const i = item(cliente({ ultima_compra_em: '2026-11-17' }));
    expect(chaves(i, 30)).toEqual(['ativo']);
    expect(chaves(i, 15)).toEqual(['sem_compra']);
    expect(chipsDoCliente(i, HOJE, 15)[0].label).toBe('Sem compra +15 dias');
    expect(filtrosDaCarteira(15)[5]).toEqual(['sem_compra', 'Sem compra +15 dias']);
  });

  it('sem dado do ERP não inventa: nem crédito estourado nem sem compra', () => {
    const r = resumoComercial(item(cliente({ credito: null, ultima_compra_em: null })), HOJE, 30);
    expect(r).toMatchObject({ creditoDisponivel: null, creditoEstourado: false, diasSemCompra: null, semCompra: false });
  });

  it('sem crédito do ERP ou sem permissão de ver crédito, não afirma "Ativo"', () => {
    const semCredito = item(cliente({ credito: null }));
    expect(resumoComercial(semCredito, HOJE, 30).ativo).toBe(false);
    expect(chaves(semCredito)).toEqual([]);
    expect(passaNoFiltro(semCredito, 'ativo', HOJE, 30)).toBe(false);
    const semPermissao = item(cliente({ credito: undefined, comercial: undefined }));
    expect(resumoComercial(semPermissao, HOJE, 30).ativo).toBe(false);
    expect(legendaDaCarteira(30)[1].texto).not.toMatch(/e com crédito\./);
  });

  it('pedido emitido hoje conta como compra de hoje e mostra o chip do dia', () => {
    const i = item(cliente({ ultima_compra_em: '2026-09-01' }), { situacao: 'POSITIVADO' });
    expect(resumoComercial(i, HOJE, 30).diasSemCompra).toBe(0);
    expect(chaves(i)).toEqual(['vendido']);
    expect(chaves(item(cliente(), { situacao: 'NAO_VENDEU' }))).toEqual(['nao_vendeu']);
  });

  it('filtros', () => {
    const ativo = item(cliente());
    const hoje = item(cliente({ id: 'c2' }), { naRota: true });
    const bloq = item(cliente({ id: 'c3', comercial: { ...cliente().comercial!, bloqueado: true } }));
    const lista = [ativo, hoje, bloq];
    const ids = (f: Parameters<typeof passaNoFiltro>[1]) => lista.filter((i) => passaNoFiltro(i, f, HOJE, 30)).map((i) => i.cliente.id);
    expect(ids('todos')).toEqual(['c1', 'c2', 'c3']);
    expect(ids('hoje')).toEqual(['c2']);
    expect(ids('bloqueado')).toEqual(['c3']);
    expect(ids('ativo')).toEqual(['c1', 'c2']);
    expect(ids('credito')).toEqual([]);
  });

  it('busca por nome, código, CNPJ com ou sem pontuação e bairro', () => {
    const c = cliente();
    expect(buscaCliente(c, 'raimundo')).toBe(true);
    expect(buscaCliente(c, '10482')).toBe(true);
    expect(buscaCliente(c, '12345678')).toBe(true);
    expect(buscaCliente(c, 'aleixo')).toBe(true);
    expect(buscaCliente(c, 'tarumã')).toBe(false);
    expect(buscaCliente(c, '  ')).toBe(true);
  });

  it('legenda cobre os chips de filtro com o prazo da empresa', () => {
    const l = legendaDaCarteira(45);
    expect(l.map((x) => x.chip.chave)).toEqual(['hoje', 'ativo', 'vendido', 'bloqueado', 'vencido', 'credito', 'sem_compra']);
    expect(l[6].texto).toContain('45 dias');
  });

  it('Iniciar pedido abre a visita quando a empresa exige (ou ainda não se sabe)', () => {
    expect(destinoIniciarPedido(true)).toBe('PedidoVenda');
    expect(destinoIniciarPedido(false)).toBe('PontoVendaCheckin');
    expect(destinoIniciarPedido(undefined)).toBe('PontoVendaCheckin');
  });

  it('rota de outra frente só é usada quando está registrada', () => {
    expect(rotaExiste({ getState: () => ({ routeNames: ['Cliente', 'SugestaoPedido'] }) }, 'SugestaoPedido')).toBe(true);
    expect(rotaExiste({ getState: () => ({ routeNames: ['Cliente'] }) }, 'SugestaoPedido')).toBe(false);
    expect(rotaExiste({ getState: () => undefined }, 'SugestaoPedido')).toBe(false);
  });
});
