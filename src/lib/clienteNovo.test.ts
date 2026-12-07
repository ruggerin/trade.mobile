import { documentoValido, lerConsulta, mascararDocumento, montarPayload, pendenciasDoPasso, preencherDaReceita, rascunhoVazio, resumoDoCadastro, seloDoStatus, textoRecebimento, tomDoStatus, type ConsultaCnpj, type RascunhoClienteNovo } from './clienteNovo';

// docs/147 — regras puras do cadastro de cliente novo no app.

function preenchido(extra: Partial<RascunhoClienteNovo> = {}): RascunhoClienteNovo {
  return {
    ...rascunhoVazio(),
    cnpj: '11.222.333/0001-81',
    razaoSocial: 'Bom Preço Comércio de Alimentos Ltda',
    fantasia: 'Mercearia Bom Preço',
    endereco: 'Rua Ipixuna',
    numero: '215',
    bairro: 'Coroado',
    cidade: 'Manaus',
    uf: 'am',
    cep: '69082-110',
    contatoNome: 'Dona Socorro',
    contatoTelefone: '(92) 98123-4410',
    dias: ['seg', 'qua', 'sex'],
    das: '07:00',
    ate: '11:30',
    limiteDesejado: '5.000,00',
    gps: { latitude: -3.0893, longitude: -59.9835, precisao: 8, em: '2026-12-07T13:12:00.000Z' },
    fotoUri: 'file:///doc/fila-envio/fachada.jpg',
    ...extra,
  };
}

function consulta(extra: Partial<ConsultaCnpj> = {}): ConsultaCnpj {
  return { cnpj: '11222333000181', cnpj_formatado: '11.222.333/0001-81', lojas: [], cnpj_repetido_permitido: false, cliente_pendente: null, consulta_disponivel: false, receita: null, ...extra };
}

describe('documento', () => {
  it('valida CNPJ e CPF pelos dígitos verificadores', () => {
    expect(documentoValido('11.222.333/0001-81')).toBe(true);
    expect(documentoValido('11.222.333/0001-80')).toBe(false);
    expect(documentoValido('11111111111111')).toBe(false);
    expect(documentoValido('529.982.247-25')).toBe(true);
    expect(documentoValido('123')).toBe(false);
  });

  it('mascara CPF até 11 dígitos e CNPJ depois', () => {
    expect(mascararDocumento('52998224725')).toBe('529.982.247-25');
    expect(mascararDocumento('11222333000181')).toBe('11.222.333/0001-81');
  });
});

describe('passos', () => {
  it('cada passo diz o que falta', () => {
    expect(pendenciasDoPasso(rascunhoVazio(), 0)).toEqual(['CNPJ ou CPF válido', 'Razão social', 'Endereço', 'Cidade', 'UF (2 letras)']);
    expect(pendenciasDoPasso(preenchido(), 0)).toEqual([]);
    expect(pendenciasDoPasso(preenchido({ contatoTelefone: '9812' }), 1)).toEqual(['Celular com DDD']);
    expect(pendenciasDoPasso(preenchido({ das: '25:00' }), 1)).toEqual(['Horário de recebimento (hh:mm)']);
    expect(pendenciasDoPasso(preenchido({ gps: null, fotoUri: null }), 2)).toEqual(['Marcar a posição na porta da loja', 'Foto da fachada']);
  });

  it('monta o corpo do POST com o uuid do aparelho, só dígitos e o limite em número', () => {
    const p = montarPayload(preenchido(), 'uuid-1', new Date('2026-12-07T13:15:00.000Z'));
    expect(p).toMatchObject({
      uuid_aparelho: 'uuid-1',
      cnpj: '11222333000181',
      uf: 'AM',
      cep: '69082110',
      recebimento: { dias: ['seg', 'qua', 'sex'], das: '07:00', ate: '11:30' },
      limite_credito_desejado: 5000,
      latitude: -3.0893,
      precisao_gps: 8,
      inscricao_estadual: null,
      solicitado_em: '2026-12-07T13:15:00.000Z',
    });
    expect(montarPayload(preenchido({ dias: [], das: '', ate: '', limiteDesejado: '' }), 'u').recebimento).toBeNull();
  });
});

describe('consulta do CNPJ (decisão 2)', () => {
  it('já cliente de outro vendedor bloqueia, com a carteira', () => {
    const r = lerConsulta(consulta({ lojas: [{ id: 'l1', fantasia: 'Mercearia Bom Preço', codigo_externo: '11230', vendedores: ['Jonas'] }] }), null);
    expect(r).toEqual({ tipo: 'jaCliente', mensagem: expect.stringContaining('cód. 11230, na carteira de Jonas') });
  });

  it('CNPJ repetido permitido na empresa não bloqueia', () => {
    expect(lerConsulta(consulta({ cnpj_repetido_permitido: true, lojas: [{ id: 'l1', fantasia: 'X', codigo_externo: null }] }), null).tipo).toBe('livre');
  });

  it('cadastro em andamento e CNPJ baixado bloqueiam', () => {
    expect(lerConsulta(consulta({ cliente_pendente: { id: 'c1', status: 'CORRECAO_PEDIDA', status_rotulo: 'Correção pedida' } }), null).tipo).toBe('emAndamento');
    expect(lerConsulta(consulta(), 'BAIXADA').tipo).toBe('baixada');
    expect(lerConsulta(consulta(), 'ATIVA').tipo).toBe('livre');
  });

  it('preenche da Receita só o que vier, sem inventar', () => {
    const r = preencherDaReceita(rascunhoVazio(), { razao_social: 'ACME LTDA', municipio: 'Manaus', situacao_cadastral: 'ATIVA', numero: 12 });
    expect(r.razaoSocial).toBe('ACME LTDA');
    expect(r.cidade).toBe('Manaus');
    expect(r.situacaoCadastral).toBe('ATIVA');
    expect(r.numero).toBe('');
    expect(preencherDaReceita(preenchido(), null)).toEqual(preenchido());
  });
});

describe('acompanhar', () => {
  const base = { motivo_correcao: null, motivo_recusa: null, decidido_por: { nome: 'Marta' }, erp: { codigo_cliente: null }, loja: null };

  it('selo e tom por status', () => {
    expect(seloDoStatus('PENDENTE_APROVACAO')).toBe('Aguardando aprovação');
    expect(seloDoStatus('CORRECAO_PEDIDA')).toBe('Correção pedida');
    expect(seloDoStatus('ENVIADO_ERP')).toBe('Aprovado');
    expect(tomDoStatus('CORRECAO_PEDIDA')).toBe('atencao');
    expect(tomDoStatus('INTEGRADO')).toBe('ok');
    expect(tomDoStatus('RECUSADO')).toBe('erro');
  });

  it('o resumo traz o motivo de quem decidiu', () => {
    expect(resumoDoCadastro({ ...base, status: 'CORRECAO_PEDIDA', motivo_correcao: 'Confirme o sábado' }).texto).toBe('Marta: "Confirme o sábado". Corrija e reenvie.');
    expect(resumoDoCadastro({ ...base, status: 'RECUSADO', motivo_recusa: 'IE suspensa' }).titulo).toBe('Cadastro recusado');
    expect(resumoDoCadastro({ ...base, status: 'INTEGRADO', erp: { codigo_cliente: '11241' } }).texto).toContain('11241');
  });

  it('recebimento por extenso', () => {
    expect(textoRecebimento(['seg', 'qua', 'sex'], '07:00', '11:30')).toBe('Seg, Qua, Sex · 07:00 às 11:30');
    expect(textoRecebimento([], null, null)).toBe('Não informado');
  });
});
