import type { Tom } from './esteiraPedido';

// Cadastro de cliente novo pelo vendedor (docs/147, Praxis #468; servidor no docs/143). Regras
// puras da tela, sem React nem rede: documento, passos, payload, leitura da consulta do CNPJ e o
// que a tela "Acompanhar" mostra para cada status.

export type StatusClienteNovo = 'PENDENTE_APROVACAO' | 'CORRECAO_PEDIDA' | 'APROVADO' | 'RECUSADO' | 'ENVIADO_ERP' | 'INTEGRADO' | 'ERRO_ERP';

export const DIAS_RECEBIMENTO = [
  { id: 'seg', nome: 'Seg' },
  { id: 'ter', nome: 'Ter' },
  { id: 'qua', nome: 'Qua' },
  { id: 'qui', nome: 'Qui' },
  { id: 'sex', nome: 'Sex' },
  { id: 'sab', nome: 'Sáb' },
] as const;
export type DiaRecebimento = (typeof DIAS_RECEBIMENTO)[number]['id'] | 'dom';

/** O que o vendedor preenche nos 4 passos. Tudo texto, como nos campos; a conversão é no payload. */
export interface RascunhoClienteNovo {
  cnpj: string;
  razaoSocial: string;
  fantasia: string;
  inscricaoEstadual: string;
  situacaoCadastral: string | null;
  cnae: string;
  cnaeDescricao: string;
  endereco: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  cep: string;
  pontoReferencia: string;
  contatoNome: string;
  contatoTelefone: string;
  email: string;
  dias: DiaRecebimento[];
  das: string;
  ate: string;
  ramo: { id: string; descricao: string } | null;
  plano: { id: string; descricao: string } | null;
  cobranca: { id: string; descricao: string } | null;
  limiteDesejado: string;
  observacao: string;
  gps: { latitude: number; longitude: number; precisao: number | null; em: string } | null;
  fotoUri: string | null;
  fotoEm: string | null;
  // docs/195: rede escolhida (PEDIDO_VENDA_CADASTRO_REDE) e foto do cartão CNPJ
  // (PEDIDO_VENDA_CADASTRO_FOTO_CNPJ), com o que a IA leu nela quando havia internet e IA.
  rede?: { id: string; descricao: string } | null;
  cartaoUri?: string | null;
  cartaoEm?: string | null;
  cartaoLeitura?: LeituraCartaoCnpj | null;
}

/** POST /clientes-pendentes/ler-cartao-cnpj (docs/195). `lida: false` = foto só como anexo. */
export interface LeituraCartaoCnpj {
  lida: boolean;
  motivo: string | null;
  mensagem: string | null;
  cnpj: string | null;
  cnpj_formatado: string | null;
  razao_social: string | null;
  fantasia: string | null;
  provedor: string | null;
  modelo: string | null;
}

/**
 * Leitura da IA no rascunho (docs/195): CNPJ e razão social lidos entram para o vendedor conferir;
 * a fantasia só se ele ainda não escreveu. `mudouCnpj` = a consulta do CNPJ tem de rodar de novo.
 */
export function aplicarLeituraCartao(r: RascunhoClienteNovo, l: LeituraCartaoCnpj): { rascunho: RascunhoClienteNovo; mudouCnpj: boolean } {
  if (!l.lida) return { rascunho: { ...r, cartaoLeitura: l }, mudouCnpj: false };
  const cnpj = l.cnpj ? mascararDocumento(l.cnpj) : r.cnpj;
  const mudouCnpj = apenasDigitos(cnpj) !== apenasDigitos(r.cnpj);
  return {
    rascunho: {
      ...r,
      cnpj,
      situacaoCadastral: mudouCnpj ? null : r.situacaoCadastral,
      razaoSocial: l.razao_social ?? r.razaoSocial,
      fantasia: r.fantasia.trim() ? r.fantasia : (l.fantasia ?? r.fantasia),
      cartaoLeitura: l,
    },
    mudouCnpj,
  };
}

/** Corpo de `cartao_cnpj_leitura` no envio da foto: só o que a IA leu (o servidor guarda para quem aprova). */
export function leituraParaEnvio(l: LeituraCartaoCnpj | null | undefined): Record<string, string> | null {
  if (!l || !l.lida) return null;
  return Object.fromEntries(
    Object.entries({ lida: '1', cnpj: l.cnpj, razao_social: l.razao_social, fantasia: l.fantasia, provedor: l.provedor, modelo: l.modelo }).filter(
      (e): e is [string, string] => typeof e[1] === 'string' && e[1] !== '',
    ),
  );
}

export function rascunhoVazio(): RascunhoClienteNovo {
  return {
    cnpj: '', razaoSocial: '', fantasia: '', inscricaoEstadual: '', situacaoCadastral: null, cnae: '', cnaeDescricao: '',
    endereco: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', cep: '', pontoReferencia: '',
    contatoNome: '', contatoTelefone: '', email: '', dias: [], das: '', ate: '',
    ramo: null, plano: null, cobranca: null, limiteDesejado: '', observacao: '',
    gps: null, fotoUri: null, fotoEm: null,
    rede: null, cartaoUri: null, cartaoEm: null, cartaoLeitura: null,
  };
}

export function apenasDigitos(v: string): string {
  return v.replace(/\D/g, '');
}

/** CNPJ (14) ou CPF (11) com os dígitos verificadores certos — o mesmo do servidor. */
export function documentoValido(valor: string): boolean {
  const d = apenasDigitos(valor);
  if (!/^(\d{11}|\d{14})$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const n = d.split('').map(Number);
  if (d.length === 11) {
    for (let t = 9; t < 11; t++) {
      let soma = 0;
      for (let i = 0; i < t; i++) soma += n[i] * (t + 1 - i);
      if (n[t] !== ((10 * soma) % 11) % 10) return false;
    }
    return true;
  }
  for (const t of [12, 13]) {
    const pesos = t === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((acc, p, i) => acc + n[i] * p, 0);
    const resto = soma % 11;
    if (n[t] !== (resto < 2 ? 0 : 11 - resto)) return false;
  }
  return true;
}

/** Máscara enquanto digita: CPF até 11 dígitos, CNPJ depois. */
export function mascararDocumento(v: string): string {
  const d = apenasDigitos(v).slice(0, 14);
  if (d.length <= 11) {
    return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
  }
  return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
}

export function mascararHora(v: string): string {
  const d = apenasDigitos(v).slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
}

function horaValida(v: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(v);
  return !!m && Number(m[1]) < 24 && Number(m[2]) < 60;
}

export type Passo = 0 | 1 | 2 | 3;
export const PASSOS = ['CNPJ', 'Contato', 'Local', 'Revisar'] as const;

/** O que falta para sair do passo (lista vazia = pode seguir). Campos obrigatórios do servidor. */
export function pendenciasDoPasso(r: RascunhoClienteNovo, passo: Passo): string[] {
  const falta: string[] = [];
  if (passo === 0) {
    if (!documentoValido(r.cnpj)) falta.push('CNPJ ou CPF válido');
    if (!r.razaoSocial.trim()) falta.push('Razão social');
    if (!r.endereco.trim()) falta.push('Endereço');
    if (!r.cidade.trim()) falta.push('Cidade');
    if (!/^[A-Za-z]{2}$/.test(r.uf.trim())) falta.push('UF (2 letras)');
    const cep = apenasDigitos(r.cep);
    if (cep && cep.length !== 8) falta.push('CEP com 8 dígitos');
  }
  if (passo === 1) {
    if (!r.contatoNome.trim()) falta.push('Nome do comprador');
    if (apenasDigitos(r.contatoTelefone).length < 10) falta.push('Celular com DDD');
    if (r.email.trim() && !/^\S+@\S+\.\S+$/.test(r.email.trim())) falta.push('E-mail válido');
    if ((r.das || r.ate) && !(horaValida(r.das) && horaValida(r.ate))) falta.push('Horário de recebimento (hh:mm)');
    if (r.limiteDesejado.trim() && !Number.isFinite(numeroDoTexto(r.limiteDesejado))) falta.push('Limite em reais');
  }
  if (passo === 2) {
    if (!r.gps) falta.push('Marcar a posição na porta da loja');
    if (!r.fotoUri) falta.push('Foto da fachada');
  }
  return falta;
}

export function numeroDoTexto(v: string): number {
  const limpo = v.replace(/[^\d,.-]/g, '');
  const normalizado = limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo;
  return normalizado ? Number(normalizado) : NaN;
}

/**
 * Corpo do POST /clientes-pendentes (docs/143 §3 + docs/147). `corrigindo` = correção pedida pelo
 * escritório: a rede vai sempre (null = "Nenhuma (loja única)"), senão a rede antiga ficava.
 */
export function montarPayload(r: RascunhoClienteNovo, uuidAparelho: string, agora: Date = new Date(), opcoes: { corrigindo?: boolean } = {}): Record<string, unknown> {
  const texto = (v: string) => (v.trim() ? v.trim() : null);
  const limite = numeroDoTexto(r.limiteDesejado);
  const recebimento = r.dias.length || r.das || r.ate ? { dias: r.dias, das: r.das || null, ate: r.ate || null } : null;
  return {
    uuid_aparelho: uuidAparelho,
    cnpj: apenasDigitos(r.cnpj),
    razao_social: r.razaoSocial.trim(),
    fantasia: texto(r.fantasia),
    inscricao_estadual: texto(r.inscricaoEstadual),
    situacao_cadastral: r.situacaoCadastral,
    cnae: texto(apenasDigitos(r.cnae)),
    cnae_descricao: texto(r.cnaeDescricao),
    endereco: r.endereco.trim(),
    numero: texto(r.numero),
    complemento: texto(r.complemento),
    bairro: texto(r.bairro),
    cidade: r.cidade.trim(),
    uf: r.uf.trim().toUpperCase(),
    cep: texto(apenasDigitos(r.cep)),
    ponto_referencia: texto(r.pontoReferencia),
    contato_nome: texto(r.contatoNome),
    contato_telefone: texto(r.contatoTelefone),
    telefone: texto(r.contatoTelefone),
    email: texto(r.email),
    recebimento,
    ramo_atividade_uuid: r.ramo?.id ?? null,
    plano_pagamento_uuid: r.plano?.id ?? null,
    cobranca_uuid: r.cobranca?.id ?? null,
    limite_credito_desejado: Number.isFinite(limite) ? limite : null,
    observacao: texto(r.observacao),
    latitude: r.gps?.latitude ?? null,
    longitude: r.gps?.longitude ?? null,
    precisao_gps: r.gps?.precisao ?? null,
    // docs/195: no envio, só quando o vendedor escolheu (sem o parâmetro o campo nem aparece). Na
    // correção vai sempre, para tirar a rede; sem o parâmetro o servidor ignora o campo.
    ...(r.rede ? { rede_loja_uuid: r.rede.id } : opcoes.corrigindo ? { rede_loja_uuid: null } : {}),
    solicitado_em: agora.toISOString(),
  };
}

/** O que o servidor diz do CNPJ antes de preencher (GET /clientes-pendentes/cnpj/{cnpj}). */
export interface ConsultaCnpj {
  cnpj: string;
  cnpj_formatado: string;
  lojas: { id: string; fantasia: string; codigo_externo: string | null; vendedores?: string[] }[];
  cnpj_repetido_permitido: boolean;
  cliente_pendente: { id: string; status: StatusClienteNovo; status_rotulo: string } | null;
  consulta_disponivel: boolean;
  receita: Record<string, unknown> | null;
}

export type ResultadoConsulta =
  | { tipo: 'livre' }
  | { tipo: 'jaCliente'; mensagem: string }
  | { tipo: 'emAndamento'; mensagem: string; cadastroId: string }
  | { tipo: 'baixada'; mensagem: string };

/**
 * Decisão 2 do protótipo V2: CNPJ baixado ou já cliente (de outro vendedor ou não) bloqueia na hora.
 * Sem rede, segue e o servidor confere no envio (a fila mostra a recusa).
 */
export function lerConsulta(c: ConsultaCnpj, situacaoCadastral: string | null): ResultadoConsulta {
  if (c.cliente_pendente) {
    return { tipo: 'emAndamento', cadastroId: c.cliente_pendente.id, mensagem: `Já existe um cadastro deste CNPJ em andamento (${c.cliente_pendente.status_rotulo}).` };
  }
  if (c.lojas.length && !c.cnpj_repetido_permitido) {
    const l = c.lojas[0];
    const codigo = l.codigo_externo ? `, cód. ${l.codigo_externo}` : '';
    const vendedores = l.vendedores?.length ? `, na carteira de ${l.vendedores.join(', ')}` : '';
    return { tipo: 'jaCliente', mensagem: `Este CNPJ já é cliente: ${l.fantasia}${codigo}${vendedores}. Peça ao supervisor para passar o cliente para você.` };
  }
  if (situacaoBaixada(situacaoCadastral)) {
    return { tipo: 'baixada', mensagem: 'CNPJ baixado na Receita. Não dá para cadastrar: confira o número com o cliente; se ele abriu outra empresa, use o CNPJ novo.' };
  }
  return { tipo: 'livre' };
}

export function situacaoBaixada(situacao: string | null | undefined): boolean {
  const s = (situacao ?? '').trim().toUpperCase();
  return s === 'BAIXADA' || s === 'BAIXADO';
}

/**
 * Dados da Receita, quando o servidor tiver provedor (docs/143 §6: hoje `consulta_disponivel` é
 * sempre false). Lê só chaves conhecidas, sem inventar: o que não vier fica para o vendedor digitar.
 */
export function preencherDaReceita(r: RascunhoClienteNovo, receita: Record<string, unknown> | null): RascunhoClienteNovo {
  if (!receita) return r;
  const t = (...chaves: string[]) => {
    for (const k of chaves) {
      const v = receita[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
  };
  return {
    ...r,
    razaoSocial: t('razao_social') || r.razaoSocial,
    fantasia: t('fantasia', 'nome_fantasia') || r.fantasia,
    situacaoCadastral: t('situacao_cadastral', 'situacao') || r.situacaoCadastral,
    cnae: t('cnae', 'cnae_fiscal') || r.cnae,
    cnaeDescricao: t('cnae_descricao', 'cnae_fiscal_descricao') || r.cnaeDescricao,
    endereco: t('endereco', 'logradouro') || r.endereco,
    numero: t('numero') || r.numero,
    complemento: t('complemento') || r.complemento,
    bairro: t('bairro') || r.bairro,
    cidade: t('cidade', 'municipio') || r.cidade,
    uf: t('uf') || r.uf,
    cep: t('cep') || r.cep,
  };
}

// ——— Acompanhar ———

export function tomDoStatus(status: StatusClienteNovo | 'NA_FILA' | 'ERRO_ENVIO'): Tom {
  if (status === 'APROVADO' || status === 'ENVIADO_ERP' || status === 'INTEGRADO' || status === 'ERRO_ERP') return 'ok';
  if (status === 'RECUSADO' || status === 'ERRO_ENVIO') return 'erro';
  if (status === 'NA_FILA') return 'neutro';
  return 'atencao';
}

/** Selo curto da lista e do topo do Acompanhar. ERRO_ERP é problema do escritório: para o vendedor, aprovado. */
export function seloDoStatus(status: StatusClienteNovo): string {
  switch (status) {
    case 'PENDENTE_APROVACAO': return 'Aguardando aprovação';
    case 'CORRECAO_PEDIDA': return 'Correção pedida';
    case 'RECUSADO': return 'Recusado';
    case 'INTEGRADO': return 'Aprovado';
    default: return 'Aprovado';
  }
}

export interface CadastroParaResumo {
  status: StatusClienteNovo;
  motivo_correcao: string | null;
  motivo_recusa: string | null;
  decidido_por: { nome: string } | null;
  erp: { codigo_cliente: string | null };
  loja: { codigo_externo: string | null } | null;
}

/** Título e texto do cartão principal do Acompanhar. */
export function resumoDoCadastro(c: CadastroParaResumo): { titulo: string; texto: string } {
  const quem = c.decidido_por?.nome ? `${c.decidido_por.nome}: ` : '';
  switch (c.status) {
    case 'PENDENTE_APROVACAO':
      return { titulo: 'Na fila do escritório', texto: 'Só você vê este cliente até aprovarem.' };
    case 'CORRECAO_PEDIDA':
      return { titulo: 'O escritório pediu uma correção', texto: `${quem}"${c.motivo_correcao ?? ''}". Corrija e reenvie.` };
    case 'RECUSADO':
      return { titulo: 'Cadastro recusado', texto: `${quem}"${c.motivo_recusa ?? ''}".` };
    case 'ERRO_ERP':
      return { titulo: 'Aprovado, acertando com o ERP', texto: 'O ERP recusou algum dado e o escritório está corrigindo. O pedido pode ser feito e vai ao ERP quando o código chegar.' };
    case 'INTEGRADO':
      return { titulo: 'Cliente liberado para pedido', texto: `Cadastrado no ERP com o código ${c.erp.codigo_cliente ?? c.loja?.codigo_externo ?? ''}.` };
    default:
      return { titulo: 'Cliente liberado para pedido', texto: 'Aprovado. O código do ERP chega em seguida; o pedido pode ser feito e vai ao ERP quando o código chegar.' };
  }
}

/** Título de cada linha do histórico. */
export function tituloDoHistorico(status: StatusClienteNovo, texto: string | null): string {
  switch (status) {
    case 'PENDENTE_APROVACAO': return texto ?? 'Enviado para aprovação';
    case 'CORRECAO_PEDIDA': return 'Correção pedida';
    case 'APROVADO': return texto ?? 'Aprovado';
    case 'RECUSADO': return 'Recusado';
    case 'ENVIADO_ERP': return 'Enviado ao ERP';
    case 'INTEGRADO': return 'Cadastrado no ERP';
    case 'ERRO_ERP': return 'O ERP recusou; o escritório está vendo';
  }
}

/** O texto da linha do histórico que vira detalhe (o motivo), sem repetir o título. */
export function detalheDoHistorico(status: StatusClienteNovo, texto: string | null): string | null {
  if (status === 'PENDENTE_APROVACAO' || status === 'APROVADO' || status === 'ERRO_ERP') return null;
  return texto;
}

export function textoRecebimento(dias: string[] | undefined, das: string | null | undefined, ate: string | null | undefined): string {
  const nomes = DIAS_RECEBIMENTO.filter((d) => dias?.includes(d.id)).map((d) => d.nome);
  const horario = das && ate ? `${das} às ${ate}` : '';
  return [nomes.join(', '), horario].filter(Boolean).join(' · ') || 'Não informado';
}
