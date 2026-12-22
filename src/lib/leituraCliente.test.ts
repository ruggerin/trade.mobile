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
  motivoDoParecido,
  rotuloCurtoDoMes,
  situacaoDoParecido,
  subDosParecidos,
  temEvolucao,
  textoExecucaoTrade,
  textoVariacaoAno,
} from './leituraCliente';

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
