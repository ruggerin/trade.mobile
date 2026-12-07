import { AxiosError, type AxiosResponse } from 'axios';
import type { ProdutoCatalogo } from '../types/api';
import {
  conferenciaDaLeitura,
  conferirProdutos,
  erroDaLeitura,
  erroDoTamanho,
  iniciarPolling,
  INTERVALO_DEPOIS_MS,
  INTERVALO_INICIAL_MS,
  itemAcrescentado,
  itemDaLeitura,
  MAXIMO_POLLING_MS,
  ordenarDuvidososPrimeiro,
  payloadRevisao,
  pendencias,
  podeIncluir,
  somarQuantidade,
  TempoEsgotadoLeitura,
  textoPendencias,
  textoQuantidade,
  trocarProduto,
  unidadesDoItem,
  type ItemLeitura,
  type LeituraPedido,
} from './pedidoPorFoto';

// docs/134 — pedido por foto: montagem da conferência a partir da leitura, ordem, bloqueio do botão,
// payload da revisão e polling.

function item(pedido: number, i: number, parcial: Partial<ItemLeitura> = {}): ItemLeitura {
  return {
    pedido,
    item: i,
    lido: {
      linha_original: `linha ${i}`,
      descricao: null,
      codigo: null,
      codigo_barras: null,
      quantidade_escrita: null,
      quantidade: null,
      unidade: null,
      confianca: null,
      motivo: null,
      rasura: false,
    },
    alertas: [],
    sugestao: null,
    candidatos: [],
    precisa_revisar: false,
    ...parcial,
  };
}

const sugestao = (uuid: string, quantidade: number | null, fator = 1, ean: string | null = null) => ({
  produto_uuid: uuid,
  descricao: `Produto ${uuid}`,
  codigo_externo: `C-${uuid}`,
  quantidade,
  codigo_barras_embalagem: ean,
  fator,
  origem: 'underlink' as const,
});

const FEIJAO = {
  id: 'feijao',
  descricao: 'Feijão Kicaldo Carioca 1kg',
  codigo_externo: '10233',
  embalagens: [
    { codigo_barras: '789-UN', descricao: null, unidade: 'UN', fator: 1, padrao: false },
    { codigo_barras: '789-CX', descricao: null, unidade: 'CX', fator: 10, padrao: true },
  ],
} as unknown as ProdutoCatalogo;

const FEIJAO_PRETO = {
  id: 'preto',
  descricao: 'Feijão Kicaldo Preto 1kg',
  codigo_externo: '10234',
  embalagens: [{ codigo_barras: '790-CX', descricao: null, unidade: 'CX', fator: 12, padrao: true }],
} as unknown as ProdutoCatalogo;

const OLEO = { id: 'oleo', descricao: 'Óleo Soya 900ml', codigo_externo: '20871', embalagens: [] } as unknown as ProdutoCatalogo;

const produtos = new Map([[FEIJAO.id, FEIJAO]]);

describe('conferência montada a partir da leitura', () => {
  it('quantidade do servidor (em UN) aparece na embalagem e volta igual no payload: o fator não é aplicado duas vezes', () => {
    // "7 cx feijao": o servidor já converteu para 70 UN com a caixa de 10.
    const c = itemDaLeitura(item(0, 0, { sugestao: sugestao('feijao', 70, 10, '789-CX') }), produtos);
    expect(c.quantidade).toBe(7);
    expect(c.embalagem).toEqual({ ean: '789-CX', fator: 10, unidade: 'CX' });
    expect(textoQuantidade(c)).toEqual({ texto: '7 CX', equivale: '= 70 unidades' });
    expect(unidadesDoItem(c)).toBe(70);
    expect(payloadRevisao([c]).itens[0]).toEqual({ pedido: 0, item: 0, acao: 'incluir', produto_uuid: 'feijao', quantidade: 70, codigo_barras_embalagem: '789-CX' });
  });

  it('embalagem sem nome no catálogo do aparelho mostra o fator; em UN, sem "= unidades"', () => {
    const semNome = itemDaLeitura(item(0, 0, { sugestao: sugestao('x', 24, 12, 'EAN-X') }), new Map());
    expect(textoQuantidade(semNome)).toEqual({ texto: '2 emb. 12', equivale: '= 24 unidades' });
    const un = itemDaLeitura(item(0, 1, { sugestao: sugestao('oleo', 20) }), new Map());
    expect(textoQuantidade(un)).toEqual({ texto: '20 UN', equivale: '' });
    expect(payloadRevisao([un]).itens[0]).not.toHaveProperty('codigo_barras_embalagem');
  });

  it('quantidade ilegível fica "?" e convida a informar', () => {
    const c = itemDaLeitura(item(0, 0, { precisa_revisar: true, sugestao: sugestao('feijao', null, 1) }), produtos);
    expect(c.quantidade).toBeNull();
    expect(c.motivo).toBe('Quantidade não deu para ler');
    expect(textoQuantidade(c)).toEqual({ texto: '?', equivale: 'Toque + para informar' });
    expect(somarQuantidade(c, 1).quantidade).toBe(1);
    expect(somarQuantidade(somarQuantidade(c, 1), -1).quantidade).toBe(0);
  });

  it('motivo: o do Underlink primeiro, depois alerta, candidatos, sem produto, descrição', () => {
    expect(itemDaLeitura(item(0, 0, { precisa_revisar: true, lido: { ...item(0, 0).lido, motivo: 'Letra difícil: pode ser 1' } }), produtos).motivo).toBe('Letra difícil: pode ser 1');
    expect(itemDaLeitura(item(0, 0, { precisa_revisar: true, alertas: ['Acima do costume: em média 6'], sugestao: sugestao('oleo', 20) }), produtos).motivo).toBe('Acima do costume: em média 6');
    const dois = [{ produto_uuid: 'a', descricao: 'A', codigo_externo: null }, { produto_uuid: 'b', descricao: 'B', codigo_externo: null }];
    expect(itemDaLeitura(item(0, 0, { precisa_revisar: true, candidatos: dois }), produtos).motivo).toBe('Achei mais de um produto parecido');
    expect(itemDaLeitura(item(0, 0, { precisa_revisar: true }), produtos).motivo).toBe('Não achei com certeza no catálogo');
    expect(itemDaLeitura(item(0, 0, { precisa_revisar: true, sugestao: { ...sugestao('oleo', 2), origem: 'descricao' } }), produtos).motivo).toBe('Achei pelo nome: confira o produto');
    expect(itemDaLeitura(item(0, 0, { sugestao: sugestao('oleo', 2) }), produtos).motivo).toBeNull();
  });

  it('duvidosos primeiro, na ordem do papel; depois os prontos', () => {
    const leitura = {
      itens: [
        item(0, 0, { sugestao: sugestao('a', 1) }),
        item(0, 1, { precisa_revisar: true, sugestao: sugestao('b', 1) }),
        item(1, 0, { precisa_revisar: true }),
        item(0, 2, { sugestao: sugestao('c', 1) }),
      ],
    } as LeituraPedido;
    expect(conferenciaDaLeitura(leitura, produtos).map((i) => i.chave)).toEqual(['0:1', '1:0', '0:0', '0:2']);
    expect(ordenarDuvidososPrimeiro([{ duvidoso: false, pedido: 0, item: 0 }, { duvidoso: true, pedido: 0, item: 5 }]).map((i) => i.item)).toEqual([5, 0]);
  });
});

describe('botão "Incluir no pedido"', () => {
  const pronto = itemDaLeitura(item(0, 0, { sugestao: sugestao('feijao', 70, 10, '789-CX') }), produtos);
  const semQtd = itemDaLeitura(item(0, 1, { precisa_revisar: true, sugestao: sugestao('oleo', null) }), produtos);
  const semProduto = itemDaLeitura(item(0, 2, { precisa_revisar: true, lido: { ...item(0, 2).lido, linha_original: '5 bisc maizena' } }), produtos);

  it('fica bloqueado até cada duvidoso ter produto e quantidade', () => {
    expect(podeIncluir([pronto, semQtd, semProduto])).toBe(false);
    expect(pendencias([pronto, semQtd, semProduto])).toEqual(['a quantidade de Produto oleo', 'qual é o produto de “5 bisc maizena”']);
    expect(textoPendencias([pronto, semQtd, semProduto])).toBe('Falta informar a quantidade de Produto oleo e qual é o produto de “5 bisc maizena”.');
  });

  it('remover resolve a pendência; quantidade zero não vale', () => {
    const resolvido = [pronto, { ...semQtd, quantidade: 6 }, { ...semProduto, removido: true }];
    expect(podeIncluir(resolvido)).toBe(true);
    expect(textoPendencias(resolvido)).toBeNull();
    expect(podeIncluir([pronto, { ...semQtd, quantidade: 0 }])).toBe(false);
  });

  it('tudo removido não libera (não há o que incluir)', () => {
    expect(podeIncluir([{ ...pronto, removido: true }])).toBe(false);
  });

  it('mais de dois pendentes vira um resumo', () => {
    expect(textoPendencias([semQtd, semProduto, { ...semQtd, chave: 'x' }])).toBe('Falta resolver 3 itens em dúvida.');
  });
});

describe('trocar produto', () => {
  const sete = itemDaLeitura(item(0, 0, { precisa_revisar: true, sugestao: sugestao('feijao', 70, 10, '789-CX') }), produtos);

  it('mantém 7 caixas quando o produto novo tem caixa (com o fator dele)', () => {
    const t = trocarProduto(sete, FEIJAO_PRETO);
    expect(t.produto?.uuid).toBe('preto');
    expect(t.quantidade).toBe(7);
    expect(t.embalagem).toEqual({ ean: '790-CX', fator: 12, unidade: 'CX' });
    expect(unidadesDoItem(t)).toBe(84);
  });

  it('sem embalagem com o mesmo nome, mantém as unidades', () => {
    const t = trocarProduto(sete, OLEO);
    expect(t.quantidade).toBe(70);
    expect(t.embalagem).toEqual({ ean: null, fator: 1, unidade: null });
  });

  it('item sem produto usa a quantidade e a unidade lidas', () => {
    const lido = { ...item(0, 3).lido, quantidade: 5, unidade: 'CX' };
    const sem = itemDaLeitura(item(0, 3, { precisa_revisar: true, lido }), produtos);
    const t = trocarProduto(sem, FEIJAO);
    expect(t.quantidade).toBe(5);
    expect(unidadesDoItem(t)).toBe(50);
    expect(trocarProduto(sem, OLEO).quantidade).toBe(5);
  });
});

describe('payload da revisão', () => {
  it('todo item lido uma vez (incluir ou remover) e o que foi acrescentado em "faltando"', () => {
    const a = itemDaLeitura(item(0, 0, { sugestao: sugestao('feijao', 70, 10, '789-CX') }), produtos);
    const b = { ...itemDaLeitura(item(0, 1, { sugestao: sugestao('oleo', 20) }), produtos), removido: true };
    const c = trocarProduto(itemDaLeitura(item(1, 0, { precisa_revisar: true, sugestao: sugestao('feijao', 30, 10, '789-CX') }), produtos), FEIJAO_PRETO);
    const f = itemAcrescentado(FEIJAO, 1);
    const fRemovido = { ...itemAcrescentado(OLEO, 2), removido: true };
    expect(payloadRevisao([a, b, c, f, fRemovido])).toEqual({
      itens: [
        { pedido: 0, item: 0, acao: 'incluir', produto_uuid: 'feijao', quantidade: 70, codigo_barras_embalagem: '789-CX' },
        { pedido: 0, item: 1, acao: 'remover' },
        { pedido: 1, item: 0, acao: 'incluir', produto_uuid: 'preto', quantidade: 36, codigo_barras_embalagem: '790-CX' },
      ],
      faltando: [{ produto_uuid: 'feijao', quantidade: 10, codigo_barras_embalagem: '789-CX' }],
    });
  });

  it('item sem produto não monta payload (o botão já estava bloqueado)', () => {
    expect(() => payloadRevisao([itemDaLeitura(item(0, 0, { precisa_revisar: true }), produtos)])).toThrow();
  });
});

function erroHttp(status: number, data: unknown = {}): AxiosError {
  return new AxiosError('x', String(status), undefined, undefined, { status, data } as AxiosResponse);
}
const semRede = () => new AxiosError('Network Error', 'ERR_NETWORK');

describe('mensagens de erro', () => {
  it('limite do dia (429) não oferece tentar de novo', () => {
    const e = erroDaLeitura(erroHttp(429, { message: 'Você já usou as 5 leituras de pedido por foto de hoje.' }));
    expect(e).toEqual({ mensagem: 'Você já usou as 5 leituras de pedido por foto de hoje.', podeTentarDeNovo: false, limiteDoDia: true });
  });

  it('sem internet e 5xx oferecem tentar de novo; 422 mostra a validação', () => {
    expect(erroDaLeitura(semRede()).podeTentarDeNovo).toBe(true);
    expect(erroDaLeitura(semRede()).mensagem).toMatch(/Sem internet/);
    expect(erroDaLeitura(erroHttp(503, { message: 'Indisponível.' }))).toMatchObject({ mensagem: 'Indisponível.', podeTentarDeNovo: true });
    expect(erroDaLeitura(erroHttp(422, { errors: { fotos: ['As fotos somam mais de 30 MB.'] } }))).toMatchObject({ mensagem: 'As fotos somam mais de 30 MB.', podeTentarDeNovo: false });
    expect(erroDaLeitura(new TempoEsgotadoLeitura()).mensagem).toMatch(/demorou demais/);
  });
});

describe('polling da leitura', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const leitura = (status: LeituraPedido['status']) => ({ id: 'l1', status }) as LeituraPedido;
  const flush = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };

  it('consulta a cada 3 s e para quando a leitura termina', async () => {
    const buscar = jest.fn().mockResolvedValueOnce(leitura('lendo')).mockResolvedValueOnce(leitura('lida'));
    const aoAtualizar = jest.fn();
    iniciarPolling({ buscar, aoAtualizar, aoFalhar: jest.fn() });
    expect(buscar).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(INTERVALO_INICIAL_MS);
    expect(buscar).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(INTERVALO_INICIAL_MS);
    expect(buscar).toHaveBeenCalledTimes(2);
    expect(aoAtualizar).toHaveBeenLastCalledWith(leitura('lida'));
    await jest.advanceTimersByTimeAsync(INTERVALO_INICIAL_MS * 5);
    expect(buscar).toHaveBeenCalledTimes(2);
  });

  it('sem rede segue tentando e avisa; 404 para com erro', async () => {
    const aoFicarSemRede = jest.fn();
    const aoFalhar = jest.fn();
    const buscar = jest.fn().mockRejectedValueOnce(semRede()).mockRejectedValueOnce(erroHttp(404));
    iniciarPolling({ buscar, aoAtualizar: jest.fn(), aoFalhar, aoFicarSemRede });
    await jest.advanceTimersByTimeAsync(INTERVALO_INICIAL_MS);
    expect(aoFicarSemRede).toHaveBeenCalledWith(true);
    expect(aoFalhar).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(INTERVALO_INICIAL_MS);
    expect(aoFalhar).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(INTERVALO_INICIAL_MS * 3);
    expect(buscar).toHaveBeenCalledTimes(2);
  });

  it('parar (sair da tela) cancela a próxima consulta', async () => {
    const buscar = jest.fn().mockResolvedValue(leitura('lendo'));
    const parar = iniciarPolling({ buscar, aoAtualizar: jest.fn(), aoFalhar: jest.fn() });
    await jest.advanceTimersByTimeAsync(INTERVALO_INICIAL_MS);
    parar();
    await jest.advanceTimersByTimeAsync(INTERVALO_INICIAL_MS * 10);
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('desacelera depois do primeiro minuto e desiste no limite', async () => {
    let agora = 0;
    const buscar = jest.fn().mockResolvedValue(leitura('lendo'));
    const aoFalhar = jest.fn();
    iniciarPolling({ buscar, aoAtualizar: jest.fn(), aoFalhar, agora: () => agora });
    agora = 61_000;
    await jest.advanceTimersByTimeAsync(INTERVALO_INICIAL_MS);
    await flush();
    const antes = buscar.mock.calls.length;
    await jest.advanceTimersByTimeAsync(INTERVALO_INICIAL_MS);
    expect(buscar.mock.calls.length).toBe(antes);
    await jest.advanceTimersByTimeAsync(INTERVALO_DEPOIS_MS - INTERVALO_INICIAL_MS);
    expect(buscar.mock.calls.length).toBe(antes + 1);
    agora = MAXIMO_POLLING_MS;
    await jest.advanceTimersByTimeAsync(INTERVALO_DEPOIS_MS);
    expect(aoFalhar).toHaveBeenCalledWith(expect.any(TempoEsgotadoLeitura));
  });
});

describe('revisão do achado: produto conferido antes de gravar a revisão', () => {
  const produto = (id: string, extra: Partial<ProdutoCatalogo> = {}) =>
    ({ id, descricao: `Produto ${id}`, codigo_barras: null, codigo_externo: `C-${id}`, propriedade: null, ativo: true, status_aprovacao: null, preco_tabela: 10, embalagens: [], ...extra }) as ProdutoCatalogo;
  const bloqueio = (p: ProdutoCatalogo) => (p.preco_tabela == null ? 'Sem preço' : !p.codigo_externo ? 'Sem código do ERP' : null);
  const conf = () => conferenciaDaLeitura({ itens: [item(0, 1, { sugestao: sugestao('a', 2) }), item(0, 2, { sugestao: sugestao('b', 3) }), item(0, 3, { sugestao: sugestao('c', 1) })] } as LeituraPedido, new Map());

  it('produto sem preço ou sem código do ERP vira pendência (bloqueio) e trava o botão', () => {
    const mapa = new Map([produto('a'), produto('b', { preco_tabela: null }), produto('c', { codigo_externo: null })].map((p) => [p.id, p]));
    const r = conferirProdutos(conf(), mapa, bloqueio);
    expect(r.bloqueados).toBe(2);
    expect(r.naoCarregados).toEqual([]);
    expect(r.itens.map((i) => i.bloqueio ?? null)).toEqual([null, 'Sem preço', 'Sem código do ERP']);
    expect(podeIncluir(r.itens)).toBe(false);
    expect(pendencias(r.itens)[0]).toContain('outro produto no lugar de Produto b (sem preço), ou remova');
  });

  it('trocar o produto ou remover o item tira a pendência', () => {
    const mapa = new Map([produto('a'), produto('b', { preco_tabela: null }), produto('c')].map((p) => [p.id, p]));
    const r = conferirProdutos(conf(), mapa, bloqueio);
    const trocado = r.itens.map((i) => (i.bloqueio ? trocarProduto(i, produto('d')) : i));
    expect(podeIncluir(trocado)).toBe(true);
    const removido = r.itens.map((i) => (i.bloqueio ? { ...i, removido: true } : i));
    expect(podeIncluir(removido)).toBe(true);
  });

  it('produto que não carregou do catálogo volta em naoCarregados (para tentar de novo, sem gravar a revisão)', () => {
    const r = conferirProdutos(conf(), new Map([['a', produto('a')]]), bloqueio);
    expect(r.naoCarregados).toEqual(['Produto b', 'Produto c']);
    expect(r.bloqueados).toBe(0);
  });
});

describe('revisão do achado: limite de 8 MB por folha', () => {
  const MB = 1024 * 1024;
  it('folha acima de 8 MB é barrada antes de enviar, dizendo qual', () => {
    expect(erroDoTamanho([2 * MB, 12 * MB])).toBe('A folha 2 passou de 8 MB. Remova e fotografe de novo.');
    expect(erroDoTamanho([9 * MB, 1 * MB, 9 * MB, 9 * MB])).toBe('As folhas 1, 3 e 4 passaram de 8 MB. Remova e fotografe de novo.');
  });
  it('soma acima de 30 MB e folhas dentro do limite', () => {
    expect(erroDoTamanho([7 * MB, 7 * MB, 7 * MB, 7 * MB, 7 * MB])).toContain('30 MB');
    expect(erroDoTamanho([8 * MB, 8 * MB])).toBeNull();
  });
});

