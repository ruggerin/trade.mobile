import { assuntoDoAlerta, DO_TRADE_VAZIO, juntarDoTrade, rotuloAbertas, textoDoAlerta, tomDoTipo, type AlertaDaCarteira, type DoTrade } from './doTrade';

// docs/159 — "Do trade na sua carteira": versão guardada e texto de cada linha (protótipo V3 "Inicio").

function alerta(extra: Partial<AlertaDaCarteira> = {}): AlertaDaCarteira {
  return {
    id: 'a1',
    tipo: 'RUPTURA',
    tipo_registro: { id: 't1', descricao: 'Ruptura', icone: null },
    produto: { id: 'p1', descricao: 'Óleo de Soja 900 ml' },
    vinculo: null,
    observacao: null,
    promotor: 'Ana Souza',
    visita_em: new Date(2026, 11, 5, 10).toISOString(),
    aberto_em: null,
    validade: null,
    dias_para_vencer: null,
    quantidade_gondola: null,
    quantidade_risco: null,
    cliente: { id: 'pv1', fantasia: 'Comercial Aleixo', codigo_externo: '12' },
    ...extra,
  };
}

describe('juntarDoTrade', () => {
  const guardado: DoTrade = { habilitado: true, total: 1, alertas: [alerta()], versao: 'v1', gerado_em: '2026-12-08T08:00:00Z' };

  it('desligado: vazio (o bloco some)', () => {
    expect(juntarDoTrade({ habilitado: false, alertas: [] }, guardado)).toEqual(DO_TRADE_VAZIO);
  });

  it('nada mudou desde a versão guardada: vale a guardada', () => {
    const r = juntarDoTrade({ habilitado: true, alterado: false, versao: 'v1', gerado_em: '2026-12-08T09:00:00Z' }, guardado);
    expect(r).toEqual({ ...guardado, gerado_em: '2026-12-08T09:00:00Z' });
  });

  it('mudou (ou a versão não bate): troca a lista inteira', () => {
    const nova = alerta({ id: 'a2', tipo: 'ALERTA' });
    expect(juntarDoTrade({ habilitado: true, alterado: true, versao: 'v2', total: 5, alertas: [nova] }, guardado)).toEqual({
      habilitado: true, total: 5, alertas: [nova], versao: 'v2', gerado_em: null,
    });
    // `alterado: false` com versão diferente da guardada (cache de outro usuário/limpo): não confia.
    expect(juntarDoTrade({ habilitado: true, alterado: false, versao: 'v9' }, guardado).alertas).toEqual([]);
  });
});

describe('textoDoAlerta', () => {
  it('ruptura: produto, quem viu e quando', () => {
    expect(textoDoAlerta(alerta())).toBe('Óleo de Soja 900 ml · por Ana, 05/12');
    expect(textoDoAlerta(alerta({ promotor: null }))).toBe('Óleo de Soja 900 ml · 05/12');
  });

  it('validade: dias para vencer e quantidade em risco', () => {
    const v = alerta({ tipo: 'VALIDADE', produto: { id: 'p', descricao: 'Iogurte Natural 170 g' }, dias_para_vencer: 4, quantidade_risco: 18 });
    expect(textoDoAlerta(v)).toBe('Iogurte Natural 170 g vence em 4 dias · 18 un.');
    expect(textoDoAlerta({ ...v, dias_para_vencer: 1, quantidade_risco: null })).toBe('Iogurte Natural 170 g vence em 1 dia');
    expect(textoDoAlerta({ ...v, dias_para_vencer: 0 })).toBe('Iogurte Natural 170 g vence hoje · 18 un.');
    expect(textoDoAlerta({ ...v, dias_para_vencer: -2 })).toBe('Iogurte Natural 170 g venceu há 2 dias · 18 un.');
  });

  it('estoque baixo na gôndola', () => {
    expect(textoDoAlerta(alerta({ tipo: 'ESTOQUE_GONDOLA', produto: { id: 'p', descricao: 'Feijão Carioca 1 kg' }, quantidade_gondola: 3 }))).toBe('Feijão Carioca 1 kg · 3 na gôndola');
  });

  it('sem produto: vínculo (marca, seção) ou o nome do formulário', () => {
    expect(assuntoDoAlerta(alerta({ produto: null, vinculo: { tipo: 'MARCA', secao: null, departamento: null, marca: 'Marca X' } }))).toBe('Marca X');
    expect(assuntoDoAlerta(alerta({ produto: null, tipo: 'ALERTA', tipo_registro: { id: 't', descricao: 'Preço acima', icone: null } }))).toBe('Preço acima');
    expect(assuntoDoAlerta(alerta({ produto: null, tipo: 'ALERTA', tipo_registro: null }))).toBe('Alerta');
  });
});

describe('rótulos', () => {
  it('abertas e tom', () => {
    expect(rotuloAbertas(1)).toBe('1 aberta');
    expect(rotuloAbertas(7)).toBe('7 abertas');
    expect(tomDoTipo('RUPTURA')).toBe('erro');
    expect(tomDoTipo('VALIDADE')).toBe('atencao');
  });
});
