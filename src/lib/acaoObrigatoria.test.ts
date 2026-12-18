import type { SortimentoPontoVenda, TipoRegistro } from '../types/api';
import {
  acaoConcluida,
  acaoValeNestaVisita,
  entraNasAcoes,
  formulariosDaOsForaDaPessoa,
  obrigatoriasQueTravam,
  obrigatorioParaMim,
  produtosDaListaGuiada,
  progressoLista,
  juntarUltimosRegistros,
  valeParaMim,
} from './acaoObrigatoria';

// docs/40-ACAO-OBRIGATORIA-LOJA-REDE.md §4.
const tipo = (over: Partial<TipoRegistro>) =>
  ({ acao_obrigatoria: true, escopo_acao: 'LOJA_REDE', campanha_auditoria_uuid: null, ...over }) as TipoRegistro;
const pdv = (id: string, rede: string | null) => ({
  id,
  rede_loja: rede ? { id: rede, descricao: rede } : null,
  tem_contrato_ativo: false,
});
const semCampanha = new Set<string>();

describe('acaoValeNestaVisita — LOJA_REDE', () => {
  it('sem nada nas duas listas dispara em qualquer PDV', () => {
    expect(acaoValeNestaVisita(tipo({}), pdv('l1', null), semCampanha)).toBe(true);
    expect(acaoValeNestaVisita(tipo({ pontos_venda_uuids: [], redes_lojas_uuids: [] }), pdv('l2', 'r9'), semCampanha)).toBe(true);
  });

  it('só rede: dispara em PDV daquela rede, não em PDV de outra rede nem sem rede', () => {
    const t = tipo({ redes_lojas_uuids: ['atacadao'] });
    expect(acaoValeNestaVisita(t, pdv('l1', 'atacadao'), semCampanha)).toBe(true);
    expect(acaoValeNestaVisita(t, pdv('l2', 'mundial'), semCampanha)).toBe(false);
    expect(acaoValeNestaVisita(t, pdv('l3', null), semCampanha)).toBe(false);
  });

  it('só loja: dispara só naquela loja, mesmo com outra loja da mesma rede', () => {
    const t = tipo({ pontos_venda_uuids: ['l1'] });
    expect(acaoValeNestaVisita(t, pdv('l1', 'atacadao'), semCampanha)).toBe(true);
    expect(acaoValeNestaVisita(t, pdv('l2', 'atacadao'), semCampanha)).toBe(false);
  });

  it('rede e loja preenchidas: basta bater em qualquer uma (OR)', () => {
    const t = tipo({ redes_lojas_uuids: ['atacadao'], pontos_venda_uuids: ['avulsa-mundial'] });
    expect(acaoValeNestaVisita(t, pdv('qualquer-atacadao', 'atacadao'), semCampanha)).toBe(true);
    expect(acaoValeNestaVisita(t, pdv('avulsa-mundial', 'mundial'), semCampanha)).toBe(true);
    expect(acaoValeNestaVisita(t, pdv('outra-mundial', 'mundial'), semCampanha)).toBe(false);
  });

  it('não obrigatória nunca vira Ação, e os outros escopos seguem como antes', () => {
    expect(acaoValeNestaVisita(tipo({ acao_obrigatoria: false }), pdv('l1', null), semCampanha)).toBe(false);
    expect(acaoValeNestaVisita(tipo({ escopo_acao: 'SEMPRE' }), pdv('l1', null), semCampanha)).toBe(true);
    expect(acaoValeNestaVisita(tipo({ escopo_acao: 'CONTRATO' }), { ...pdv('l1', null), tem_contrato_ativo: true }, semCampanha)).toBe(true);
    expect(acaoValeNestaVisita(tipo({ escopo_acao: 'CAMPANHA', campanha_auditoria_uuid: 'c1' }), pdv('l1', null), new Set(['c1']))).toBe(true);
    expect(acaoValeNestaVisita(tipo({ escopo_acao: null }), pdv('l1', null), semCampanha)).toBe(false);
  });
});

describe('ação com lista predefinida de produtos', () => {
  const lista = [
    { id: 'a', descricao: 'A', codigo_barras: null, codigo_externo: null },
    { id: 'b', descricao: 'B', codigo_barras: null, codigo_externo: null },
  ];
  const comLista = { granularidade_padrao: 'PRODUTO' as const, produtos_predefinidos: lista };

  it('só conta como feita com todos os produtos coletados', () => {
    expect(acaoConcluida(comLista, [{ produtoAuditoriaUuid: 'a' }])).toBe(false);
    expect(acaoConcluida(comLista, [{ produtoAuditoriaUuid: 'a' }, { produtoAuditoriaUuid: 'b' }])).toBe(true);
    // Produto repetido ou fora da lista não conta a mais.
    expect(progressoLista(comLista, ['a', 'a', 'x'])).toEqual({ feitos: 1, total: 2 });
  });

  it('sem lista (ou granularidade que não é PRODUTO), um registro basta como antes', () => {
    expect(acaoConcluida({ granularidade_padrao: null, produtos_predefinidos: [] }, [{ produtoAuditoriaUuid: null }])).toBe(true);
    expect(acaoConcluida({ granularidade_padrao: 'LINHA', produtos_predefinidos: lista }, [{ produtoAuditoriaUuid: null }])).toBe(true);
    expect(progressoLista({ granularidade_padrao: 'PRODUTO', produtos_predefinidos: [] }, [])).toBeNull();
  });
});

// docs/80-MONITORAMENTO-LINHA-AUSENTE.md §5.1 e §5.4.
describe('acaoValeNestaVisita — LINHA_AUSENTE e filtro por ramo', () => {
  const linha = (over: Partial<TipoRegistro> = {}) =>
    tipo({
      escopo_acao: 'LINHA_AUSENTE',
      escopo_tipo_vinculo: 'SECAO',
      escopo_secao: { id: 'batata', descricao: 'Batatas Palha', departamento_uuid: 'snacks' },
      ...over,
    });
  const produto = (secao: string, departamento = 'snacks', marca: string | null = null, status: 'PENDENTE' | null = null) =>
    ({
      id: `i-${secao}-${status}`,
      tipo_item: 'PRODUTO',
      produto: { secao_uuid: secao, departamento_uuid: departamento, marca_uuid: marca },
      status_aprovacao: status,
    }) as unknown as SortimentoPontoVenda;
  const recorte = (tipo_item: 'SECAO' | 'DEPARTAMENTO' | 'MARCA', id: string, departamento?: string) =>
    ({
      id: `r-${id}`,
      tipo_item,
      produto: null,
      secao: tipo_item === 'SECAO' ? { id, descricao: id, departamento_uuid: departamento } : null,
      departamento: tipo_item === 'DEPARTAMENTO' ? { id, descricao: id } : null,
      marca: tipo_item === 'MARCA' ? { id, descricao: id } : null,
      status_aprovacao: null,
    }) as unknown as SortimentoPontoVenda;
  const loja = pdv('l1', null);

  it('vale quando o Mix existe e não tem a linha', () => {
    expect(acaoValeNestaVisita(linha(), loja, semCampanha, [produto('chips')])).toBe(true);
  });

  it('não vale com Mix vazio ou ainda não carregado', () => {
    expect(acaoValeNestaVisita(linha(), loja, semCampanha, [])).toBe(false);
    expect(acaoValeNestaVisita(linha(), loja, semCampanha, undefined)).toBe(false);
  });

  it('produto da seção, a seção inteira ou o departamento dela cobrem a linha', () => {
    expect(acaoValeNestaVisita(linha(), loja, semCampanha, [produto('chips'), produto('batata')])).toBe(false);
    expect(acaoValeNestaVisita(linha(), loja, semCampanha, [recorte('SECAO', 'batata', 'snacks')])).toBe(false);
    expect(acaoValeNestaVisita(linha(), loja, semCampanha, [recorte('DEPARTAMENTO', 'snacks')])).toBe(false);
  });

  it('item pendente não conta como linha presente', () => {
    expect(acaoValeNestaVisita(linha(), loja, semCampanha, [produto('chips'), produto('batata', 'snacks', null, 'PENDENTE')])).toBe(true);
  });

  it('recorte por departamento e por marca', () => {
    const porDepartamento = linha({ escopo_tipo_vinculo: 'DEPARTAMENTO', escopo_secao: null, escopo_departamento: { id: 'snacks', descricao: 'Snacks' } });
    expect(acaoValeNestaVisita(porDepartamento, loja, semCampanha, [produto('amaciante', 'limpeza')])).toBe(true);
    expect(acaoValeNestaVisita(porDepartamento, loja, semCampanha, [recorte('SECAO', 'chips', 'snacks')])).toBe(false);

    const porMarca = linha({ escopo_tipo_vinculo: 'MARCA', escopo_secao: null, escopo_marca: { id: 'm1', descricao: 'Marca' } });
    expect(acaoValeNestaVisita(porMarca, loja, semCampanha, [produto('batata', 'snacks', 'm2')])).toBe(true);
    expect(acaoValeNestaVisita(porMarca, loja, semCampanha, [produto('batata', 'snacks', 'm1')])).toBe(false);
    expect(acaoValeNestaVisita(porMarca, loja, semCampanha, [recorte('MARCA', 'm1')])).toBe(false);
  });

  it('filtro por ramo vale em qualquer escopo; loja sem ramo passa', () => {
    const sempre = tipo({ escopo_acao: 'SEMPRE', ramos_atividade_uuids: ['supermercado'] });
    const comRamo = (ramo: string | null) => ({ ...loja, ramo_atividade: ramo ? { id: ramo, descricao: ramo } : null });
    expect(acaoValeNestaVisita(sempre, comRamo('supermercado'), semCampanha)).toBe(true);
    expect(acaoValeNestaVisita(sempre, comRamo('drogaria'), semCampanha)).toBe(false);
    expect(acaoValeNestaVisita(sempre, comRamo(null), semCampanha)).toBe(true);
    expect(acaoValeNestaVisita(linha({ ramos_atividade_uuids: ['supermercado'] }), comRamo('drogaria'), semCampanha, [produto('chips')])).toBe(false);
  });
});

// docs/80-MONITORAMENTO-LINHA-AUSENTE.md §5.2 — intervalo entre cobranças.
describe('acaoValeNestaVisita — intervalo em dias', () => {
  const sempre = (intervalo_dias: number) => tipo({ id: 'f1', escopo_acao: 'SEMPRE', intervalo_dias });
  const agora = new Date(2026, 9, 15, 9, 0);
  const inicioVisita = new Date(2026, 9, 15, 8, 30).toISOString();
  const ultimo = (ano: number, mes: number, dia: number, hora = 10) => ({ f1: new Date(ano, mes, dia, hora).toISOString() });
  const loja = pdv('l1', null);

  it('0 = toda visita, mesmo com registro ontem', () => {
    expect(acaoValeNestaVisita(sempre(0), loja, semCampanha, undefined, { ultimosRegistros: ultimo(2026, 9, 14), inicioVisita, agora })).toBe(true);
  });

  it('7 dias: some até completar os dias de calendário e volta no 7º dia', () => {
    expect(acaoValeNestaVisita(sempre(7), loja, semCampanha, undefined, { ultimosRegistros: ultimo(2026, 9, 9), inicioVisita, agora })).toBe(false);
    expect(acaoValeNestaVisita(sempre(7), loja, semCampanha, undefined, { ultimosRegistros: ultimo(2026, 9, 8), inicioVisita, agora })).toBe(true);
  });

  it('1 dia: registro de ontem à noite já libera hoje', () => {
    expect(acaoValeNestaVisita(sempre(1), loja, semCampanha, undefined, { ultimosRegistros: ultimo(2026, 9, 14, 23), inicioVisita, agora })).toBe(true);
  });

  it('registro desta mesma visita não esconde a Ação, e sem histórico ela vale', () => {
    const destaVisita = { f1: new Date(2026, 9, 15, 8, 45).toISOString() };
    expect(acaoValeNestaVisita(sempre(7), loja, semCampanha, undefined, { ultimosRegistros: destaVisita, inicioVisita, agora })).toBe(true);
    expect(acaoValeNestaVisita(sempre(7), loja, semCampanha, undefined, { ultimosRegistros: {}, inicioVisita, agora })).toBe(true);
  });
});

// docs/80 §5.6 — registro de outra visita ainda na fila do celular também conta pro intervalo.
describe('juntarUltimosRegistros', () => {
  it('fica com o mais recente de cada formulário entre servidor e fila', () => {
    expect(
      juntarUltimosRegistros(
        { a: '2026-10-01T10:00:00Z', b: '2026-10-10T10:00:00Z' },
        { a: '2026-10-09T10:00:00Z', c: '2026-10-05T10:00:00Z' },
        undefined,
      ),
    ).toEqual({ a: '2026-10-09T10:00:00Z', b: '2026-10-10T10:00:00Z', c: '2026-10-05T10:00:00Z' });
  });
});

// docs/85 §7 — "Cada produto" com a lista vinda do Mix da loja (checklist de presença).
describe('lista guiada pelo Mix da loja', () => {
  const item = (id: string, propriedade: string | null, extra: Partial<SortimentoPontoVenda> = {}): SortimentoPontoVenda =>
    ({
      id: `s-${id}`,
      tipo_item: 'PRODUTO',
      produto: { id, descricao: `Produto ${id}`, imagem_url: null, codigo_barras: null, propriedade, produto_chave: false, secao_uuid: null, secao_descricao: null, departamento_uuid: null, departamento_descricao: null },
      usuario: null,
      status_aprovacao: null,
      ...extra,
    }) as SortimentoPontoVenda;
  const mix = [
    item('b', 'PROPRIA'),
    item('a', null),
    item('c', 'CONCORRENTE'),
    item('d', 'PROPRIA', { status_aprovacao: 'PENDENTE' } as Partial<SortimentoPontoVenda>),
    { ...item('x', 'PROPRIA'), tipo_item: 'SECAO', produto: null } as SortimentoPontoVenda,
  ];
  const presenca = { granularidade_padrao: 'PRODUTO' as const, produtos_predefinidos: [{ id: 'fixo', descricao: 'Fixo', codigo_barras: null, codigo_externo: null }], lista_produtos_origem: 'MIX_LOJA' as const };

  it('usa só os nossos produtos do Mix (sem concorrente nem pendente), ignorando a lista fixa', () => {
    expect(produtosDaListaGuiada(presenca, mix).map((p) => p.id)).toEqual(['a', 'b']);
    expect(produtosDaListaGuiada({ ...presenca, lista_produtos_origem: 'FIXA' }, mix).map((p) => p.id)).toEqual(['fixo']);
    expect(produtosDaListaGuiada({ ...presenca, granularidade_padrao: 'MARCA' }, mix)).toEqual([]);
  });

  it('a Ação só fica feita com todo o Mix conferido; sem Mix, um registro basta', () => {
    expect(progressoLista(presenca, ['a'], mix)).toEqual({ feitos: 1, total: 2 });
    expect(acaoConcluida(presenca, [{ produtoAuditoriaUuid: 'a' }, { produtoAuditoriaUuid: 'b' }], mix)).toBe(true);
    expect(acaoConcluida(presenca, [{ produtoAuditoriaUuid: 'a' }], [])).toBe(true);
  });
});

describe('escopo CONTRATO por contrato específico (chamado #32)', () => {
  const semCampanha = new Set<string>();
  const contrato = (id: string, tipo_id: string) => ({ id, tipo: null, tipo_id, titulo: 'x', vigencia_fim: null });
  const loja = { ...pdv('l1', null), tem_contrato_ativo: true, contratos_ativos: [contrato('c1', 't1')] };

  it('sem contrato nem tipo escolhido vale qualquer contrato vigente', () => {
    expect(acaoValeNestaVisita(tipo({ escopo_acao: 'CONTRATO' }), loja, semCampanha)).toBe(true);
  });

  it('com contratos escolhidos só vale se a loja tiver um deles', () => {
    expect(acaoValeNestaVisita(tipo({ escopo_acao: 'CONTRATO', contratos_uuids: ['c1'] }), loja, semCampanha)).toBe(true);
    expect(acaoValeNestaVisita(tipo({ escopo_acao: 'CONTRATO', contratos_uuids: ['c9'] }), loja, semCampanha)).toBe(false);
  });

  it('com tipo escolhido vale qualquer contrato vigente do tipo', () => {
    expect(acaoValeNestaVisita(tipo({ escopo_acao: 'CONTRATO', tipos_contrato_uuids: ['t1'] }), loja, semCampanha)).toBe(true);
    expect(acaoValeNestaVisita(tipo({ escopo_acao: 'CONTRATO', tipos_contrato_uuids: ['t2'] }), loja, semCampanha)).toBe(false);
  });

  it('loja sem contrato vigente não cobra', () => {
    expect(acaoValeNestaVisita(tipo({ escopo_acao: 'CONTRATO', contratos_uuids: ['c1'] }), { ...loja, tem_contrato_ativo: false }, semCampanha)).toBe(false);
  });
});

describe('"para quem" do formulário (docs/145)', () => {
  it('formulário de outro perfil não vira Ação; ausente ou true continua como antes', () => {
    const sempre = (over: Partial<TipoRegistro>) => tipo({ escopo_acao: 'SEMPRE', ...over });
    expect(acaoValeNestaVisita(sempre({ vale_para_mim: false }), pdv('l1', null), semCampanha)).toBe(false);
    expect(acaoValeNestaVisita(sempre({ vale_para_mim: true }), pdv('l1', null), semCampanha)).toBe(true);
    expect(acaoValeNestaVisita(sempre({}), pdv('l1', null), semCampanha)).toBe(true);
  });

  it('valeParaMim só tira com false explícito (servidor ou cache antigo sem o campo = vale)', () => {
    expect(valeParaMim({ vale_para_mim: false })).toBe(false);
    expect(valeParaMim({ vale_para_mim: true })).toBe(true);
    expect(valeParaMim({})).toBe(true);
  });
});

// Chamado #91 (docs/180): "Obrigatório para" — perfis/promotores para quem o formulário trava o fim.
describe('obrigatório para a pessoa', () => {
  const formulario = (over: Partial<TipoRegistro>) =>
    ({ id: 'f1', descricao: 'Pesquisa de preço', acao_obrigatoria: false, escopo_acao: null, granularidade_padrao: null, ...over }) as TipoRegistro;

  it('só true explícito vale; servidor ou cache antigo sem o campo = como antes', () => {
    expect(obrigatorioParaMim(formulario({}))).toBe(false);
    expect(obrigatorioParaMim(formulario({ obrigatorio_para_mim: false }))).toBe(false);
    expect(obrigatorioParaMim(formulario({ obrigatorio_para_mim: true }))).toBe(true);
  });

  it('sem Ação: entra nas Ações de toda visita de quem está na lista, e de mais ninguém', () => {
    expect(entraNasAcoes(formulario({ obrigatorio_para_mim: true }), pdv('l1', null), semCampanha)).toBe(true);
    expect(entraNasAcoes(formulario({ obrigatorio_para_mim: false }), pdv('l1', null), semCampanha)).toBe(false);
    expect(entraNasAcoes(formulario({}), pdv('l1', null), semCampanha)).toBe(false);
  });

  it('com Ação: continua com o escopo dela (só trava onde a Ação aparece)', () => {
    const t = formulario({ acao_obrigatoria: true, escopo_acao: 'LOJA_REDE', redes_lojas_uuids: ['atacadao'], obrigatorio_para_mim: true });
    expect(entraNasAcoes(t, pdv('l1', 'atacadao'), semCampanha)).toBe(true);
    expect(entraNasAcoes(t, pdv('l2', 'mundial'), semCampanha)).toBe(false);
    // Ação de sempre, sem "obrigatório para": entra como antes.
    expect(entraNasAcoes(formulario({ acao_obrigatoria: true, escopo_acao: 'SEMPRE' }), pdv('l1', null), semCampanha)).toBe(true);
  });

  it('trava só o que é obrigatório para a pessoa e ainda não tem registro', () => {
    const obrigatoria = formulario({ id: 'f1', obrigatorio_para_mim: true });
    const feita = formulario({ id: 'f2', obrigatorio_para_mim: true });
    const acaoComum = formulario({ id: 'f3', acao_obrigatoria: true, escopo_acao: 'SEMPRE' });
    const registros = new Map([['f2', [{ produtoAuditoriaUuid: null }]]]);
    expect(obrigatoriasQueTravam([obrigatoria, feita, acaoComum], registros).map((t) => t.id)).toEqual(['f1']);
  });

  it('com lista guiada, trava até a lista inteira estar feita', () => {
    const lista = formulario({
      id: 'f4',
      obrigatorio_para_mim: true,
      granularidade_padrao: 'PRODUTO',
      lista_produtos_origem: 'FIXA',
      produtos_predefinidos: [
        { id: 'p1', descricao: 'A', codigo_barras: null, codigo_externo: null },
        { id: 'p2', descricao: 'B', codigo_barras: null, codigo_externo: null },
      ],
    });
    expect(obrigatoriasQueTravam([lista], new Map([['f4', [{ produtoAuditoriaUuid: 'p1' }]]])).map((t) => t.id)).toEqual(['f4']);
    expect(obrigatoriasQueTravam([lista], new Map([['f4', [{ produtoAuditoriaUuid: 'p1' }, { produtoAuditoriaUuid: 'p2' }]]]))).toEqual([]);
  });
});

describe('formulariosDaOsForaDaPessoa (docs/180)', () => {
  it('tira da lista da OS o formulário que já trava como "obrigatório para" a pessoa', () => {
    const os = [
      { tipo_registro: { id: 'ponta' }, obrigatorio: true },
      { tipo_registro: { id: 'preco' }, obrigatorio: true },
    ];
    expect(formulariosDaOsForaDaPessoa(os, [{ id: 'ponta' }]).map((f) => f.tipo_registro.id)).toEqual(['preco']);
    expect(formulariosDaOsForaDaPessoa(os, [])).toEqual(os);
  });
});
