// docs/187 — sinergia na visita do vendedor: separação do "+", aba Mix e cartão de Oportunidades.

import type { MixCliente } from './api/fichaCliente';
import type { PedidoLoja } from './api/historicoLoja';
import type { AlertaAberto, PedidoDaVisita } from './encerramentoVisita';
import { paramsPedidoDaVisita } from './navegacaoVendedor';
import {
  avisoSeparacao,
  avisoSeparacaoNoEncerramento,
  botaoPedidoComSeparacao,
  comSeparacao,
  LEGENDA_MIX,
  resumoSeparacao,
  semOsQueEntraram,
  embalagemDoMix,
  embalagensSeparadas,
  itensDaSeparacao,
  linhasMixVisita,
  montarOportunidades,
  podeSeparar,
  reposicaoRecente,
  somarNaSeparacao,
  tirarDaSeparacao,
  type FontesOportunidades,
  type Separacao,
} from './sinergiaVisita';
import type { ProdutoCatalogo } from '../types/api';

const AGORA = new Date('2026-12-22T10:00:00');
const HOJE = '2026-12-22';

function produtoFicha(id: string, descricao: string) {
  return { id, descricao, codigo_barras: null, codigo_externo: `C${id}`, preco_tabela: 10, desconto_maximo_pct: null, ativo: true };
}

function ruptura(id: string, produtoId: string, descricao: string, extra: Partial<AlertaAberto> = {}): AlertaAberto {
  return {
    id,
    tipo: 'RUPTURA',
    tipo_registro: null,
    produto: { id: produtoId, descricao, codigo_barras: null, codigo_externo: `C${produtoId}`, preco_tabela: 23.8, desconto_maximo_pct: null, ativo: true, vendavel: true },
    vinculo: null,
    observacao: null,
    foto_url: null,
    promotor: 'Ana Paula',
    visita_id: null,
    aberto_em: '2026-12-21T16:40:00',
    visita_em: '2026-12-21T16:40:00',
    expira_em: null,
    validade: null,
    dias_para_vencer: null,
    quantidade_gondola: null,
    quantidade_risco: null,
    ciente_por_mim: false,
    ciente_em: null,
    ...extra,
  };
}

const mix: MixCliente = {
  sortimento_total: 5,
  comprando: 2,
  percentual: 40,
  dias_parou: 45,
  janela_dias: 180,
  compra_sempre: [
    { produto: produtoFicha('feijao', 'Feijão carioca 1 kg'), ultima_compra: '2026-11-14', dias_desde_ultima: 38, compras: 6, frequencia_dias: 15 },
    { produto: produtoFicha('arroz', 'Arroz 5 kg'), ultima_compra: '2026-12-10', dias_desde_ultima: 12, compras: 4, frequencia_dias: null },
  ],
  parou_de_comprar: [{ produto: produtoFicha('cafe', 'Café torrado 500 g'), ultima_compra: '2026-10-08', dias_desde_ultima: 75, compras: 3, frequencia_dias: 20 }],
  nunca_comprou: [{ produto: produtoFicha('panetone', 'Panetone 400 g') }],
};

function pedido(estado: PedidoDaVisita['estado'], extra: Partial<PedidoDaVisita> = {}): PedidoDaVisita {
  return { estado, uuid: estado === 'NENHUM' ? null : 'pv-1', numero: null, itens: 0, total: 0, naFila: false, enviadoEm: null, rascunho: null, produtosNoPedido: new Set(), recusado: null, ...extra };
}

const catalogo = {
  id: 'arroz',
  descricao: 'Arroz 5 kg',
  preco_tabela: 23.8,
  embalagens: [
    { codigo_barras: '789-un', descricao: null, unidade: 'UN', fator: 1, padrao: false },
    { codigo_barras: '789-fd', descricao: 'Fardo', unidade: 'FD', fator: 6, padrao: true },
  ],
} as unknown as ProdutoCatalogo;

describe('embalagem do "+" e separação', () => {
  it('usa a embalagem padrão do catálogo do aparelho, com o preço de tabela dela', () => {
    expect(embalagemDoMix(catalogo, null)).toEqual({ rotulo: 'FD 6', fator: 6, codigo_barras: '789-fd', preco: 142.8 });
  });

  it('sem o produto no catálogo do aparelho separa uma unidade', () => {
    expect(embalagemDoMix(null, 10)).toEqual({ rotulo: 'UN', fator: 1, codigo_barras: null, preco: 10 });
  });

  it('cada "+" soma uma embalagem; "Remover" tira o item', () => {
    const emb = embalagemDoMix(catalogo, null);
    const p = { id: 'arroz', descricao: 'Arroz 5 kg', codigo: '7104' };
    let sep: Separacao = {};
    sep = somarNaSeparacao(sep, p, emb);
    sep = somarNaSeparacao(sep, p, emb);
    expect(sep.arroz.quantidade).toBe(12);
    expect(embalagensSeparadas(sep.arroz)).toBe(2);
    expect(itensDaSeparacao(sep)).toEqual([{ produto_uuid: 'arroz', descricao: 'Arroz 5 kg', codigo: '7104', quantidade: 12, codigo_barras_embalagem: '789-fd' }]);
    expect(tirarDaSeparacao(sep, 'arroz')).toEqual({});
  });

  it('avisa no cartão do pedido o que entra e onde; com pedido emitido não separa', () => {
    const sep = somarNaSeparacao({}, { id: 'arroz', descricao: 'Arroz', codigo: null }, embalagemDoMix(catalogo, null));
    expect(avisoSeparacao(sep, 'NENHUM')).toBe('1 item separado na visita entra no pedido.');
    expect(avisoSeparacao(sep, 'RASCUNHO')).toBe('1 item separado na visita entra no rascunho desta visita.');
    expect(avisoSeparacao(sep, 'ENVIADO')).toBeNull();
    expect(avisoSeparacao({}, 'NENHUM')).toBeNull();
    expect(podeSeparar(pedido('NENHUM'))).toBe(true);
    expect(podeSeparar(pedido('RASCUNHO'))).toBe(true);
    expect(podeSeparar(pedido('ENVIADO'))).toBe(false);
  });
});

describe('"+" cria o pedido ou reusa o rascunho da visita', () => {
  const sep = somarNaSeparacao({}, { id: 'arroz', descricao: 'Arroz', codigo: null }, embalagemDoMix(catalogo, null));
  const base = (estado: PedidoDaVisita['estado'], uuid: string | null) =>
    paramsPedidoDaVisita({ pedidoUuid: uuid, estado, pontoVenda: { id: 'pv', fantasia: 'Silva' }, visitaServidorId: 'vs', visitaLocalId: 'vl' });

  it('sem pedido na visita: pedido novo já com os itens separados', () => {
    const p = comSeparacao(base('NENHUM', null), sep, 'NENHUM', 'vl', 'k1') as Record<string, unknown>;
    expect(p.pedidoId).toBeUndefined();
    expect(p.incluirNoPedido).toEqual({ chave: 'visita:vl:k1', origem: 'VISITA', itens: itensDaSeparacao(sep) });
    expect(p.separacaoVisita).toBe('vl');
  });

  it('com rascunho aberto: abre o mesmo rascunho e soma os itens nele', () => {
    const p = comSeparacao(base('RASCUNHO', 'rasc-1'), sep, 'RASCUNHO', 'vl', 'k2') as Record<string, unknown>;
    expect(p.pedidoId).toBe('rasc-1');
    expect((p.incluirNoPedido as { itens: unknown[] }).itens).toHaveLength(1);
  });

  it('pedido já emitido ou nada separado: abre o pedido como sempre', () => {
    expect(comSeparacao(base('ENVIADO', 'pv-1'), sep, 'ENVIADO', 'vl')).toEqual(base('ENVIADO', 'pv-1'));
    expect(comSeparacao(base('NENHUM', null), {}, 'NENHUM', 'vl')).toEqual(base('NENHUM', null));
  });
});

describe('aba Mix da visita', () => {
  it('ruptura primeiro (sem repetir), depois compra sempre, parou e nunca comprou', () => {
    const linhas = linhasMixVisita(mix, [ruptura('r1', 'arroz', 'Arroz 5 kg'), ruptura('r2', 'molho', 'Molho 340 g')], AGORA);
    expect(linhas.map((l) => [l.produtoId, l.situacao])).toEqual([
      ['arroz', 'RUPTURA'],
      ['molho', 'RUPTURA'],
      ['feijao', 'COMPRA_SEMPRE'],
      ['cafe', 'PAROU'],
      ['panetone', 'NUNCA'],
    ]);
    expect(linhas[0].motivo).toBe('Ruptura vista pelo promotor Ana ontem');
    expect(linhas[2].motivo).toBe('Compra sempre · a cada 15 dias, última há 38');
    expect(linhas[3].motivo).toBe('Parou de comprar · última há 75 dias');
  });

  it('sem o mix guardado mostra ao menos as rupturas; ruptura sem produto vendável fica de fora', () => {
    const naoVende = ruptura('r3', 'x', 'Marca X', { produto: { ...ruptura('r', 'x', 'X').produto!, vendavel: false } });
    expect(linhasMixVisita(undefined, [ruptura('r1', 'arroz', 'Arroz 5 kg'), naoVende], AGORA).map((l) => l.produtoId)).toEqual(['arroz']);
  });
});

describe('Oportunidades desta visita', () => {
  const acao = { id: 'e1', titulo: 'Negociar a ponta de gôndola de Natal', ordem: 2, total_etapas: 3, prazo: '2026-12-22', status: 'PENDENTE' as const, ponto_venda: { id: 'pv', fantasia: 'Silva', codigo_externo: null, endereco: null, bairro: null, cidade: null, telefone: null } };
  const entregue: PedidoLoja = {
    id: 'p1', numero_pedido: '20517', numero_nf: null, data_pedido: '2026-12-15', status: 'ENTREGUE', entregue_em: '2026-12-18', itens: [],
    reposicao: { id: 'rep1', status: 'CONCLUIDA', atrasada: false, prazo: '2026-12-20', concluida_em: '2026-12-19', concluida_por: 'Ana Paula', tem_foto: true, repostos: 5, total: 6, nao_repostos: [{ descricao: 'Óleo', motivo: 'Sem espaço na gôndola' }] },
  };
  const fontes = (extra: Partial<FontesOportunidades> = {}): FontesOportunidades => ({
    rupturas: [ruptura('r1', 'arroz', 'Arroz 5 kg')],
    mix,
    acoes: [acao],
    pedidosLoja: [entregue],
    pontoVendaId: 'pv',
    noPedido: new Set(),
    separados: {},
    mixNaVisita: true,
    pedidoEmitido: false,
    hoje: HOJE,
    agora: AGORA,
    ...extra,
  });

  it('junta ruptura, parou de comprar, etapa do plano e reposição, cada uma com a ação direta', () => {
    const l = montarOportunidades(fontes());
    expect(l.map((o) => [o.tipo, o.rotulo])).toEqual([
      ['RUPTURA', 'Incluir no pedido'],
      ['PAROU', 'Ver no mix'],
      ['PLANO', 'Ver etapa'],
      ['REPOSICAO', 'Ver na loja'],
    ]);
    expect(l[2].detalhe).toBe('Sua etapa 2 de 3 no plano de ação · hoje');
    expect(l[3].titulo).toBe('Entrega do pedido 20517 em 18/12');
    expect(l[3].detalhe).toBe('Ana repôs 5 de 6 na gôndola · 1 não deu');
  });

  it('sem trade na empresa (fontes do trade nulas) mostra só o que é de vendas', () => {
    const l = montarOportunidades(fontes({ rupturas: null, pedidosLoja: null, acoes: null }));
    expect(l.map((o) => o.tipo)).toEqual(['PAROU']);
  });

  it('sem a aba Mix ligada, "Parou de comprar" inclui direto no pedido', () => {
    expect(montarOportunidades(fontes({ mixNaVisita: false })).find((o) => o.tipo === 'PAROU')?.acao).toBe('INCLUIR');
  });

  it('o que já está no pedido ou separado vira "No pedido"; pedido emitido não recebe mais', () => {
    const sep = somarNaSeparacao({}, { id: 'arroz', descricao: 'Arroz', codigo: null }, embalagemDoMix(null, 10));
    expect(montarOportunidades(fontes({ separados: sep }))[0]).toMatchObject({ feita: true, rotulo: 'No pedido' });
    expect(montarOportunidades(fontes({ noPedido: new Set(['arroz']) }))[0]).toMatchObject({ feita: true, rotulo: 'No pedido' });
    expect(montarOportunidades(fontes({ pedidoEmitido: true }))[0]).toMatchObject({ feita: true, rotulo: 'Pedido emitido' });
  });

  it('etapa concluída, de outra loja ou reposição velha não aparecem', () => {
    const l = montarOportunidades(
      fontes({
        acoes: [{ ...acao, status: 'FEITA' }, { ...acao, id: 'e2', ponto_venda: { ...acao.ponto_venda, id: 'outra' } }],
        pedidosLoja: [{ ...entregue, entregue_em: '2026-11-20' }],
      }),
    );
    expect(l.map((o) => o.tipo)).toEqual(['RUPTURA', 'PAROU']);
  });

  it('reposição aberta e atrasada diz que o promotor ainda não repôs', () => {
    const aberta = { ...entregue, reposicao: { ...entregue.reposicao!, status: 'ABERTA' as const, atrasada: true, concluida_por: null } };
    expect(reposicaoRecente([aberta], HOJE)).toBe(aberta);
    expect(montarOportunidades(fontes({ pedidosLoja: [aberta] })).find((o) => o.tipo === 'REPOSICAO')?.detalhe).toBe('Reposição atrasada: o promotor ainda não repôs');
  });
});

describe('separação no cartão do pedido e no encerramento (revisão docs/187)', () => {
  const fd6 = embalagemDoMix(catalogo as unknown as ProdutoCatalogo, null);
  const arroz = { id: 'arroz', descricao: 'Arroz 5 kg', codigo: null };
  const feijao = { id: 'feijao', descricao: 'Feijão 1 kg', codigo: null };
  const sep = somarNaSeparacao(somarNaSeparacao({}, arroz, fd6), feijao, { rotulo: 'UN', fator: 1, codigo_barras: null, preco: 8.5 });

  it('guarda o preço de tabela da embalagem e soma o total do que foi separado', () => {
    expect(sep.arroz.preco).toBe(142.8);
    expect(resumoSeparacao(sep)).toEqual({ itens: 2, total: 151.3 });
    // Item sem preço (ou separado antes desta versão): o total não é inventado.
    expect(resumoSeparacao({ ...sep, feijao: { ...sep.feijao, preco: undefined } })).toEqual({ itens: 2, total: null });
    expect(resumoSeparacao({})).toEqual({ itens: 0, total: 0 });
  });

  it('o botão do pedido conta os itens separados (protótipo V1: "Continuar pedido · N itens · R$")', () => {
    expect(botaoPedidoComSeparacao(pedido('NENHUM'), {})).toBe('Iniciar pedido');
    expect(botaoPedidoComSeparacao(pedido('NENHUM'), sep)).toMatch(/^Continuar pedido · 2 itens · R\$\s151,30$/);
    expect(botaoPedidoComSeparacao(pedido('RASCUNHO', { itens: 3, total: 90 }), sep)).toMatch(/^Continuar pedido · 3 itens · R\$\s90,00 \+ 2 separados$/);
    expect(botaoPedidoComSeparacao(pedido('ENVIADO'), sep)).toBe('Ver pedido');
  });

  it('encerrar com separação sem pedido emitido avisa; com pedido emitido avisa sem oferecer emitir', () => {
    expect(avisoSeparacaoNoEncerramento({}, 'NENHUM')).toBeNull();
    const aviso = avisoSeparacaoNoEncerramento(sep, 'NENHUM')!;
    expect(aviso.podeEmitir).toBe(true);
    expect(aviso.titulo).toBe('Itens separados sem pedido');
    expect(aviso.texto).toContain('2 itens separados');
    expect(aviso.texto).toContain('não vira pedido');
    expect(avisoSeparacaoNoEncerramento(sep, 'RASCUNHO')!.podeEmitir).toBe(true);
    expect(avisoSeparacaoNoEncerramento(tirarDaSeparacao(sep, 'feijao'), 'ENVIADO')).toMatchObject({ podeEmitir: false, titulo: 'Item separado sem pedido' });
  });

  it('o pedido tira da separação só o que entrou nele', () => {
    expect(Object.keys(semOsQueEntraram(sep, ['arroz']))).toEqual(['feijao']);
    expect(semOsQueEntraram(sep, ['arroz', 'feijao'])).toEqual({});
    expect(semOsQueEntraram(sep, [])).toBe(sep);
  });

  it('a 4ª legenda do Mix é "Oportunidade", como no protótipo V1', () => {
    expect(LEGENDA_MIX.map((l) => l.nome)).toEqual(['Ruptura', 'Compra sempre', 'Parou de comprar', 'Oportunidade']);
  });
});
