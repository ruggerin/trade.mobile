// docs/188 — textos e contas da leitura comercial na ficha do cliente, e o cache da leitura.

const mockGet = jest.fn();
const mockSalvar = jest.fn(async () => {});
const mockLer = jest.fn();
let mockParametros: { chave: string; valor: string; ativo: boolean }[] = [];

jest.mock('./api/client', () => ({ apiClient: { get: (...a: unknown[]) => mockGet(...a) } }));
jest.mock('./db/consultasCache', () => ({
  salvarConsultaCache: (...a: unknown[]) => mockSalvar(...(a as [])),
  lerConsultaCache: (...a: unknown[]) => mockLer(...a),
}));
jest.mock('./api/parametros', () => ({ buscarParametros: jest.fn(async () => mockParametros) }));
jest.mock('./qualidadeRede', () => ({ redeEstaRuim: () => false }));
jest.mock('./db/database', () => ({ ehErroDeRede: (e: { isAxiosError?: boolean; response?: unknown }) => !!e?.isAxiosError && e.response === undefined }));

import { buscarLeituraCliente, buscarLeituraClienteHabilitada, type CompradoNoAno, type ParecidosCompram } from './api/leituraCliente';
import {
  barrasDaEvolucao,
  foraDaCarteiraDaEquipe,
  motivoDoParecido,
  notaDoMesParcial,
  oportunidadesDoCliente,
  produtosDasOportunidades,
  rotuloCompradoNoAno,
  rotuloCurtoDoMes,
  situacaoDoParecido,
  subDosParecidos,
  temEvolucao,
  textoExecucaoTrade,
  textoPeriodoAno,
  textoResponsaveis,
  textoVariacaoAno,
} from './leituraCliente';
import type { MixCliente, OcorrenciaTrade, ProdutoFicha } from './api/fichaCliente';

const ANO: CompradoNoAno = { ano: 2026, de: '2026-01-01', ate: '2026-12-17', anterior_de: '2025-01-01', anterior_ate: '2025-12-17', atual: 2800, anterior: 1500, minimo_pct: 3000, variacao: { tipo: 'diferenca', valor: 1300 } };

describe('comprado no ano', () => {
  it('% quando a base passa do mínimo, com sinal e tom', () => {
    expect(textoVariacaoAno({ ...ANO, variacao: { tipo: 'pct', valor: -18.4 } })).toEqual({ texto: '−18% vs. ano passado', tom: 'queda' });
    expect(textoVariacaoAno({ ...ANO, variacao: { tipo: 'pct', valor: 25 } })).toEqual({ texto: '+25% vs. ano passado', tom: 'alta' });
    expect(textoVariacaoAno({ ...ANO, variacao: { tipo: 'pct', valor: 0.2 } }).tom).toBe('neutro');
  });

  it('base pequena: diferença em R$, nunca %', () => {
    const r = textoVariacaoAno(ANO);
    expect(r.tom).toBe('alta');
    expect(r.texto).toMatch(/^\+R\$\s?1\.300,00 vs\. ano passado$/);
  });

  it('sem o ano passado inteiro ou sem dado do ERP: não compara', () => {
    expect(textoVariacaoAno({ ...ANO, anterior: null, variacao: null }).texto).toBe('sem o ano passado inteiro para comparar');
    expect(textoVariacaoAno({ ...ANO, atual: null, anterior: null, variacao: null }).texto).toBe('o ERP ainda não mandou as compras');
  });
});

describe('ano parcial: o ERP começou a mandar dados dentro do ano', () => {
  const PARCIAL: CompradoNoAno = { ...ANO, parcial_desde: '2026-06-10', anterior: null, variacao: null };
  it('diz desde quando, em vez de parecer o ano inteiro', () => {
    expect(rotuloCompradoNoAno(ANO)).toBe('Comprado no ano (2026)');
    expect(rotuloCompradoNoAno(PARCIAL)).toBe('Comprado desde 10/06');
    expect(textoVariacaoAno(PARCIAL)).toEqual({ texto: 'início dos dados do ERP, sem o ano inteiro', tom: 'neutro' });
    expect(textoPeriodoAno(PARCIAL)).toBe('de 10/06 a 17/12: o ERP só manda as compras desde 10/06/2026');
    expect(textoPeriodoAno(ANO)).toBe('de 01/01 a 17/12, contra o mesmo período de 2025');
  });
  it('o mês do primeiro dado, só em parte, ganha a nota do gráfico', () => {
    const meses = [
      { mes: '2026-05', rotulo: 'mai/26', valor: null, ano_anterior: null, parcial: false },
      { mes: '2026-06', rotulo: 'jun/26', valor: 300, ano_anterior: null, parcial: true },
    ];
    expect(notaDoMesParcial(meses, '2026-06-10')).toBe('jun/26 só tem as compras a partir de 10/06 (início dos dados do ERP)');
    expect(notaDoMesParcial(meses.map((m) => ({ ...m, parcial: false })), '2026-06-10')).toBeNull();
    // Cache antigo, sem o campo: nada de nota.
    expect(notaDoMesParcial([{ mes: '2026-06', rotulo: 'jun/26', valor: 300, ano_anterior: null }], '2026-06-10')).toBeNull();
  });
});

describe('evolução das compras', () => {
  const meses = [
    { mes: '2026-01', rotulo: 'jan/26', valor: 1000, ano_anterior: 2000 },
    { mes: '2026-02', rotulo: 'fev/26', valor: 0, ano_anterior: null },
    { mes: '2026-03', rotulo: 'mar/26', valor: null, ano_anterior: null },
  ];

  it('barras na mesma escala; zero e sem dado ficam sem barra', () => {
    expect(barrasDaEvolucao(meses, 80)).toEqual([{ atual: 40, anterior: 80 }, { atual: 0, anterior: 0 }, { atual: 0, anterior: 0 }]);
  });

  it('sem nenhum mês com dado não desenha o gráfico', () => {
    expect(temEvolucao(meses)).toBe(true);
    expect(temEvolucao([{ mes: '2026-01', rotulo: 'jan/26', valor: null, ano_anterior: null }])).toBe(false);
  });

  it('rótulo do eixo é a inicial do mês', () => {
    expect(rotuloCurtoDoMes('2026-01')).toBe('J');
    expect(rotuloCurtoDoMes('2026-12')).toBe('D');
  });
});

describe('clientes parecidos compram', () => {
  const P: ParecidosCompram = { criterio: 'classe', total_parecidas: 10, abaixo_do_minimo: false, rede_compra_pct: 60, total_produtos: 1, itens: [] };
  it('motivo com a contagem, nunca valor', () => {
    expect(motivoDoParecido({ descricao: 'Café', lojas: 8, parecidas_pct: 80, situacao: 'parou', produto: null }, P)).toBe('8 de 10 lojas parecidas compram');
    expect(motivoDoParecido({ descricao: 'Café', lojas: 1, parecidas_pct: 100, situacao: 'parou', produto: null }, { ...P, total_parecidas: 1 })).toBe('1 de 1 loja parecida compra');
  });
  it('situação e de onde vêm as parecidas', () => {
    expect(situacaoDoParecido({ descricao: 'x', lojas: 1, parecidas_pct: 1, situacao: 'parou', produto: null })).toBe('parou de comprar');
    expect(subDosParecidos(P)).toBe('Lojas parecidas (mesma classe) compram nos últimos 3 meses e este cliente não');
  });
});

describe('execução do trade', () => {
  it('última visita do promotor e rupturas abertas, sem horas', () => {
    expect(textoExecucaoTrade({ ultima_visita: { em: '', dias: 0, promotor: 'P' }, rupturas_abertas: 1, outros_alertas_abertos: 0, dias: 30, presenca_mix_pct: null })).toBe('Promotor esteve hoje · 1 ruptura aberta');
    expect(textoExecucaoTrade({ ultima_visita: null, rupturas_abertas: 0, outros_alertas_abertos: 0, dias: 30, presenca_mix_pct: null })).toBe('Sem visita do promotor registrada · nenhuma ruptura aberta');
    expect(textoExecucaoTrade({ ultima_visita: { em: '', dias: 5, promotor: null }, rupturas_abertas: 3, outros_alertas_abertos: 0, dias: 30, presenca_mix_pct: 72.4 })).toBe('Promotor esteve há 5 dias · 3 rupturas abertas · 72% do mix presente');
  });
});

describe('API e parâmetro', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockLer.mockReset();
    mockSalvar.mockClear();
  });

  it('parâmetro: padrão desligado; só "true" ativo liga', async () => {
    mockParametros = [];
    expect(await buscarLeituraClienteHabilitada()).toBe(false);
    mockParametros = [{ chave: 'CLIENTE_LEITURA_COMERCIAL_APP', valor: 'true', ativo: false }];
    expect(await buscarLeituraClienteHabilitada()).toBe(false);
    mockParametros = [{ chave: 'CLIENTE_LEITURA_COMERCIAL_APP', valor: ' True ', ativo: true }];
    expect(await buscarLeituraClienteHabilitada()).toBe(true);
  });

  it('guarda a resposta e, sem rede, devolve a guardada marcada', async () => {
    mockGet.mockResolvedValue({ data: { leitura: { gerado_em: 'agora' } } });
    expect(await buscarLeituraCliente('pdv-1')).toEqual({ gerado_em: 'agora' });
    expect(mockGet).toHaveBeenCalledWith('/pontos-venda/pdv-1/leitura-cliente');
    expect(mockSalvar).toHaveBeenCalledWith('leitura-cliente:pdv-1', { gerado_em: 'agora' });

    mockGet.mockRejectedValue({ isAxiosError: true });
    mockLer.mockResolvedValue({ gerado_em: 'ontem' });
    expect(await buscarLeituraCliente('pdv-1')).toEqual({ gerado_em: 'ontem', doCache: true });
  });
});

describe('oportunidades neste cliente (Resumo, protótipo V1)', () => {
  const prod = (id: string, descricao: string, extra: Partial<ProdutoFicha> = {}): ProdutoFicha => ({ id, descricao, codigo_barras: null, codigo_externo: null, preco_tabela: 10, desconto_maximo_pct: null, ativo: true, ...extra });
  const OLEO = prod('o', 'Óleo 900 ml');
  const CAFE = prod('c', 'Café 500 g');
  const ARROZ = prod('a', 'Arroz 5 kg');
  const MIX: MixCliente = {
    sortimento_total: 60, comprando: 23, percentual: 38, dias_parou: 45, janela_dias: 365, compra_sempre: [],
    parou_de_comprar: [
      { produto: OLEO, ultima_compra: '2026-10-06', dias_desde_ultima: 72, compras: 9, frequencia_dias: 30 },
      { produto: prod('s', 'Sem preço', { preco_tabela: null }), ultima_compra: '2026-10-01', dias_desde_ultima: 77, compras: 2, frequencia_dias: null },
    ],
    nunca_comprou: [], parou_total: 5,
  };
  const PARECIDOS: ParecidosCompram = {
    criterio: 'classe_ramo', total_parecidas: 10, abaixo_do_minimo: false, rede_compra_pct: 60, total_produtos: 3,
    itens: [{ descricao: 'Café 500 g', lojas: 8, parecidas_pct: 80, situacao: 'fora_do_mix', produto: CAFE }, { descricao: 'Só no ERP', lojas: 6, parecidas_pct: 60, situacao: 'nunca', produto: null }],
  };
  const ruptura = (produto: ProdutoFicha | null, visita_em: string | null, promotor: string | null = null): OcorrenciaTrade => ({ id: `r-${produto?.id}`, tipo: 'RUPTURA', tipo_registro: 'Ruptura', icone: null, produto, observacao: null, promotor, visita_em, ocorrido_em: null });
  const AGORA = new Date(2026, 11, 17, 15, 0);

  it('PAROU, PARECIDOS e RUPTURA, o primeiro de cada, com o motivo', () => {
    const r = oportunidadesDoCliente({ mix: MIX, parecidos: PARECIDOS, ocorrencias: [ruptura(ARROZ, new Date(2026, 11, 16, 10).toISOString())] }, AGORA);
    expect(r).toEqual([
      { tipo: 'parou', etiqueta: 'PAROU', titulo: 'Óleo 900 ml', sub: 'comprava a cada 30 dias · última há 72 dias', total: 5 },
      { tipo: 'parecidos', etiqueta: 'PARECIDOS', titulo: 'Café 500 g', sub: '8 de 10 lojas parecidas compram', total: 3 },
      { tipo: 'ruptura', etiqueta: 'RUPTURA', titulo: 'Arroz 5 kg em falta na gôndola', sub: 'apontado pelo promotor ontem', total: 1 },
    ]);
  });

  it('sem dado de uma fonte, aquela linha não aparece; alerta que não é ruptura não conta', () => {
    const alerta: OcorrenciaTrade = { ...ruptura(ARROZ, null), tipo: 'ALERTA' };
    expect(oportunidadesDoCliente({ mix: undefined, parecidos: { ...PARECIDOS, total_parecidas: 0 }, ocorrencias: [alerta, ruptura(null, null)] }, AGORA)).toEqual([]);
    expect(oportunidadesDoCliente({ ocorrencias: [ruptura(ARROZ, null, 'Paulo')] }, AGORA)[0].sub).toBe('apontado por Paulo');
  });

  it('Montar pedido sugerido: produtos das três leituras, sem repetir e só os que entram no pedido', () => {
    const podeIncluir = (p: ProdutoFicha | null) => !!p && p.ativo && p.preco_tabela !== null && p.preco_tabela > 0;
    const r = produtosDasOportunidades({ mix: MIX, parecidos: PARECIDOS, ocorrencias: [ruptura(ARROZ, null), ruptura(OLEO, null)] }, podeIncluir);
    expect(r.map((p) => p.id)).toEqual(['o', 'c', 'a']);
  });
});

describe('textoResponsaveis (docs/203)', () => {
  it('um, dois e mais nomes; vazio = leitura do vendedor', () => {
    expect(textoResponsaveis(undefined)).toBeNull();
    expect(textoResponsaveis([])).toBeNull();
    expect(textoResponsaveis(['  '])).toBeNull();
    expect(textoResponsaveis(['Ana Souza'])).toBe('Carteira de Ana Souza');
    expect(textoResponsaveis(['Ana Souza', 'Beto Alves'])).toBe('Carteira de Ana Souza e Beto Alves');
    expect(textoResponsaveis(['Ana', 'Beto', 'Carla', 'Davi'])).toBe('Carteira de Ana, Beto e mais 2');
  });
});

// docs/206: o 404 da leitura com o motivo vira aviso; erro de rede e outro 404 não.
describe('cliente fora da carteira da equipe', () => {
  const erro = (response?: object) => Object.assign(new Error('x'), { isAxiosError: true, response });
  it('só o 404 com o motivo da API', () => {
    expect(foraDaCarteiraDaEquipe(erro({ status: 404, data: { motivo: 'fora_da_carteira_da_equipe' } }))).toBe(true);
    expect(foraDaCarteiraDaEquipe(erro({ status: 404, data: { message: 'Not Found' } }))).toBe(false);
    expect(foraDaCarteiraDaEquipe(erro({ status: 403, data: { motivo: 'fora_da_carteira_da_equipe' } }))).toBe(false);
    expect(foraDaCarteiraDaEquipe(erro())).toBe(false);
    expect(foraDaCarteiraDaEquipe(null)).toBe(false);
    expect(foraDaCarteiraDaEquipe(new Error('qualquer'))).toBe(false);
  });
});
