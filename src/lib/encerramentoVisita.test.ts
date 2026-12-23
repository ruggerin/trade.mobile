// docs/161 — visita do vendedor: aba Trade, ciente ao encerrar e desfecho único (regras puras).
jest.mock('./db/consultasCache', () => ({ lerConsultaCache: jest.fn(), salvarConsultaCache: jest.fn() }));
jest.mock('./redeComPrazo', () => ({ redeComPrazo: jest.fn() }));
jest.mock('./db/database', () => ({}));
jest.mock('./api/client', () => ({ apiClient: { get: jest.fn() } }));

import {
  avisoPedidoRecusado,
  avisoRascunho,
  botaoPedidoDaVisita,
  cienciasParaEnvio,
  comCiente,
  desfechoInicial,
  desfechoParaEnvio,
  desfechoPronto,
  etapasEncerramento,
  infoAlerta,
  modoCiente,
  montarDesfecho,
  opcoesDesfecho,
  parametroLigado,
  pedidoDaVisita,
  podeContinuarCiente,
  precisaEtapaCiente,
  progressoCiente,
  resumoCiente,
  rotuloTipo,
  seloDesfecho,
  semCiente,
  separarOcorrencias,
  situacaoOcorrencia,
  textoFaltaDesfecho,
  type AlertaAberto,
  type PedidoDaVisita,
} from './encerramentoVisita';
import { juntarResposta, type AlertasDaLoja } from './api/alertasAbertos';
import type { PedidoVenda } from '../types/api';
import type { PedidoLocal } from './db/filaPedidosVenda';

function alerta(extra: Partial<AlertaAberto> = {}): AlertaAberto {
  return {
    id: 'r-' + Math.random().toString(36).slice(2, 8),
    tipo: 'RUPTURA',
    tipo_registro: { id: 't', descricao: 'Ruptura', icone: null },
    produto: { id: 'oleo', descricao: 'Óleo 900 ml', codigo_barras: null, codigo_externo: '10', preco_tabela: 10, desconto_maximo_pct: null, ativo: true, vendavel: true },
    vinculo: null,
    observacao: null,
    foto_url: null,
    promotor: 'Ana',
    visita_id: 'v',
    aberto_em: null,
    visita_em: '2026-12-05T10:00:00Z',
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

const p = (chave: string, valor: string, ativo = true) => ({ chave, valor, ativo });

describe('parâmetros (padrão desligado)', () => {
  it('ausente, inativo ou falso = desligado', () => {
    expect(parametroLigado([], 'VISITA_DESFECHO_OBRIGATORIO')).toBe(false);
    expect(parametroLigado([p('VISITA_DESFECHO_OBRIGATORIO', 'true', false)], 'VISITA_DESFECHO_OBRIGATORIO')).toBe(false);
    expect(parametroLigado([p('VISITA_DESFECHO_OBRIGATORIO', 'false')], 'VISITA_DESFECHO_OBRIGATORIO')).toBe(false);
    expect(parametroLigado([p('PEDIDO_VENDA_ALERTAS_TRADE', 'true')], 'PEDIDO_VENDA_ALERTAS_TRADE')).toBe(true);
  });

  it('modo do ciente', () => {
    expect(modoCiente([])).toBe('DESLIGADO');
    expect(modoCiente([p('VISITA_CIENTE_OBRIGATORIO', 'avisa')])).toBe('AVISA');
    expect(modoCiente([p('VISITA_CIENTE_OBRIGATORIO', 'BLOQUEIA', false)])).toBe('DESLIGADO');
    expect(modoCiente([p('VISITA_CIENTE_OBRIGATORIO', 'qualquer')])).toBe('DESLIGADO');
  });

  it('etapas: só para o vendedor, cada uma com o seu parâmetro', () => {
    expect(etapasEncerramento({ vendedor: false, desfechoObrigatorio: true, etapaCiente: true })).toEqual([]);
    expect(etapasEncerramento({ vendedor: true, desfechoObrigatorio: false, etapaCiente: false })).toEqual([]);
    expect(etapasEncerramento({ vendedor: true, desfechoObrigatorio: true, etapaCiente: false })).toEqual(['DESFECHO']);
    expect(etapasEncerramento({ vendedor: true, desfechoObrigatorio: true, etapaCiente: true })).toEqual(['CIENTE', 'DESFECHO']);
  });
});

describe('ocorrências e ciente', () => {
  const oleo = alerta({ id: 'oleo' });
  const molho = alerta({ id: 'molho', produto: { ...oleo.produto!, id: 'molho', descricao: 'Molho 340 g' } });
  const validade = alerta({ id: 'iog', tipo: 'VALIDADE', validade: '2026-12-11', dias_para_vencer: 4, quantidade_risco: 18, produto: { ...oleo.produto!, id: 'iog', descricao: 'Iogurte' } });
  const preco = alerta({ id: 'cafe', tipo: 'ALERTA', tipo_registro: { id: 'p', descricao: 'Preço', icone: null }, observacao: 'R$ 19,90 na gôndola' });

  it('rótulo e linha de apoio', () => {
    expect(rotuloTipo(validade)).toBe('Validade');
    expect(rotuloTipo(preco)).toBe('Preço');
    expect(rotuloTipo(alerta({ tipo: 'ESTOQUE_GONDOLA' }))).toBe('Estoque baixo na gôndola');
    expect(infoAlerta(validade)).toBe('18 un. vencem em 4 dias (11/12)');
    expect(infoAlerta(alerta({ tipo: 'ESTOQUE_GONDOLA', quantidade_gondola: 3 }))).toBe('3 na gôndola');
    expect(infoAlerta(preco)).toBe('R$ 19,90 na gôndola');
  });

  it('ruptura no pedido enviado conta como atendida; o resto pede ciente', () => {
    const noPedido = new Set(['oleo']);
    const sep = separarOcorrencias([oleo, molho, validade, preco], noPedido);
    expect(sep.atendidas.map((a) => a.id)).toEqual(['oleo']);
    expect(sep.rupturasFora.map((a) => a.id)).toEqual(['molho']);
    expect(sep.outras.map((a) => a.id)).toEqual(['iog', 'cafe']);
    expect(situacaoOcorrencia(oleo, noPedido, [])).toBe('NO_PEDIDO');
    expect(progressoCiente([oleo, molho, validade, preco], noPedido, [])).toEqual({ total: 4, resolvidas: 1, faltam: 3 });
  });

  it('motivo na ruptura fora do pedido e "Ciente de todas" resolvem; não duplica o mesmo registro', () => {
    let c = comCiente([], 'molho', 'Cliente não quis', () => 'u1');
    c = comCiente(c, 'molho', 'Sem estoque no CD', () => 'u2');
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ uuid: 'u1', motivo: 'Sem estoque no CD' });
    c = [validade, preco].reduce((acc, a) => comCiente(acc, a.id, null, () => `u-${a.id}`), c);
    expect(progressoCiente([oleo, molho, validade, preco], new Set(['oleo']), c).faltam).toBe(0);
    expect(semCiente(c, 'cafe')).toHaveLength(2);
  });

  it('ciente dado antes (ficha ou outra visita) já conta', () => {
    expect(situacaoOcorrencia(alerta({ tipo: 'ALERTA', ciente_por_mim: true }), new Set(), [])).toBe('CIENTE');
  });

  it('AVISA segue com pendência; BLOQUEIA só com tudo resolvido; DESLIGADO não tem etapa', () => {
    expect(podeContinuarCiente('AVISA', 2)).toBe(true);
    expect(podeContinuarCiente('BLOQUEIA', 1)).toBe(false);
    expect(podeContinuarCiente('BLOQUEIA', 0)).toBe(true);
    expect(precisaEtapaCiente('DESLIGADO', [molho], new Set())).toBe(false);
    expect(precisaEtapaCiente('AVISA', [molho], new Set())).toBe(true);
    expect(precisaEtapaCiente('BLOQUEIA', [oleo], new Set(['oleo']))).toBe(false);
    expect(precisaEtapaCiente('BLOQUEIA', [], new Set())).toBe(false);
  });

  it('corpo do envio no check-out (docs/154 §4)', () => {
    expect(cienciasParaEnvio([{ uuid: 'u', registroId: 'r', motivo: null, cienteEm: '2026-12-08T10:00:00.000Z' }])).toEqual([
      { uuid: 'u', registro_id: 'r', ciente_em: '2026-12-08T10:00:00.000Z', criado_offline: true },
    ]);
  });

  it('resumo das ocorrências', () => {
    expect(resumoCiente({ total: 5, resolvidas: 5, faltam: 0 })).toBe('5 vistas · todas com ciente ou motivo');
    expect(resumoCiente({ total: 5, resolvidas: 3, faltam: 2 })).toBe('5 vistas · 2 sem ciente (fica registrado)');
    expect(resumoCiente({ total: 0, resolvidas: 0, faltam: 0 })).toBe('Nenhuma ocorrência aberta');
  });
});

function pedidoServidor(extra: Partial<PedidoVenda>): PedidoVenda {
  return {
    id: 'p1', status: 'APROVADO', total: 3060.9, total_itens: 6, created_at: '2026-12-08T12:41:00Z', visita_id: 'vs',
    itens: [{ produto: { id: 'oleo' } }], numero: 4866, ...extra,
  } as unknown as PedidoVenda;
}

describe('pedido da visita', () => {
  const visita = { localId: 'vl', servidorId: 'vs' };

  it('sem pedido: "Iniciar pedido"', () => {
    const r = pedidoDaVisita([], [], visita);
    expect(r.estado).toBe('NENHUM');
    expect(botaoPedidoDaVisita(r)).toBe('Iniciar pedido');
  });

  it('rascunho: "Continuar pedido · N itens · R$", e não conta como atendido', () => {
    const r = pedidoDaVisita([pedidoServidor({ status: 'RASCUNHO', total: 2136.9, total_itens: 5 })], [], visita);
    expect(r.estado).toBe('RASCUNHO');
    expect(botaoPedidoDaVisita(r)).toMatch(/^Continuar pedido · 5 itens · R\$\s?2\.136,90$/);
    expect(r.produtosNoPedido.size).toBe(0);
  });

  it('enviado (no servidor ou na fila do aparelho) conta; orçamento e cancelado não', () => {
    const r = pedidoDaVisita([pedidoServidor({}), pedidoServidor({ id: 'p2', status: 'CANCELADO', itens: [{ produto: { id: 'molho' } }] } as never)], [], visita);
    expect(r.estado).toBe('ENVIADO');
    expect([...r.produtosNoPedido]).toEqual(['oleo']);
    expect(botaoPedidoDaVisita(r)).toBe('Ver pedido');

    const fila = [{ id: 'f', status: 'PENDENTE', erro: null, visitaLocalId: 'vl', visitaServidorId: null, itens: [{ produto_uuid: 'molho' }], total: 96, criadoEm: '2026-12-08T12:00:00Z', servidorId: null } as unknown as PedidoLocal];
    const naFila = pedidoDaVisita([], fila, visita);
    expect(naFila.estado).toBe('ENVIADO');
    expect(naFila.naFila).toBe(true);
    expect(naFila.produtosNoPedido.has('molho')).toBe(true);

    expect(pedidoDaVisita([pedidoServidor({ orcamento: true })], [], visita).estado).toBe('NENHUM');
  });

  it('pedido recusado pelo servidor (ERRO na fila) não é pedido emitido nem atende a ruptura', () => {
    const recusado = {
      id: 'f', status: 'ERRO', erro: 'Cliente bloqueado.', visitaLocalId: 'vl', visitaServidorId: null,
      itens: [{ produto_uuid: 'molho' }], total: 96, criadoEm: '2026-12-08T12:00:00Z', servidorId: null,
    } as unknown as PedidoLocal;
    const r = pedidoDaVisita([], [recusado], visita);
    expect(r.estado).toBe('NENHUM');
    expect(r.naFila).toBe(false);
    expect(r.produtosNoPedido.size).toBe(0);
    expect(r.recusado).toEqual({ id: 'f', erro: 'Cliente bloqueado.', itens: 1, total: 96 });
    expect(avisoPedidoRecusado(r)).toMatch(/^O servidor recusou um pedido desta visita \(1 item · R\$\s?96,00\): Cliente bloqueado\. Corrija ou descarte em Pedidos\.$/);
    // Desfecho livre: "Não vendeu" e "Só coleta" não ficam travadas.
    expect(opcoesDesfecho(r).filter((o) => o.travada).map((o) => o.tipo)).toEqual(['PEDIDO']);
    // Ruptura do pedido recusado continua pendente: a etapa de ciente aparece.
    const ruptura = { id: 'a', tipo: 'RUPTURA', produto: { id: 'molho' } } as unknown as AlertaAberto;
    expect(precisaEtapaCiente('BLOQUEIA', [ruptura], r.produtosNoPedido)).toBe(precisaEtapaCiente('BLOQUEIA', [ruptura], new Set()));

    // Servidor criou o rascunho mas recusou o envio: aparece como rascunho, com o aviso.
    const comRascunho = pedidoDaVisita([pedidoServidor({ id: 'p9', status: 'RASCUNHO' })], [{ ...recusado, servidorId: 'p9' } as PedidoLocal], visita);
    expect(comRascunho.estado).toBe('RASCUNHO');
    expect(avisoPedidoRecusado(comRascunho)).not.toBeNull();
    expect(avisoPedidoRecusado(pedidoDaVisita([], [], visita))).toBeNull();
  });
});

describe('desfecho', () => {
  const enviado = { estado: 'ENVIADO', numero: 4866, itens: 6, total: 3060.9, naFila: false, rascunho: null, produtosNoPedido: new Set() } as unknown as PedidoDaVisita;
  const rascunho = { estado: 'RASCUNHO', numero: null, itens: 5, total: 2136.9, naFila: false, rascunho: { uuid: 'r', itens: 5, total: 2136.9 }, produtosNoPedido: new Set() } as unknown as PedidoDaVisita;
  const nenhum = { estado: 'NENHUM', numero: null, itens: 0, total: 0, naFila: false, rascunho: null, produtosNoPedido: new Set() } as unknown as PedidoDaVisita;

  it('com pedido enviado "Pedido emitido" vem marcado e as outras travam', () => {
    expect(desfechoInicial(enviado)).toBe('PEDIDO');
    expect(opcoesDesfecho(enviado).map((o) => o.travada)).toEqual([false, true, true]);
  });

  it('com rascunho ou sem pedido, "Pedido emitido" trava (só depois de enviar)', () => {
    expect(desfechoInicial(rascunho)).toBeNull();
    expect(opcoesDesfecho(rascunho)[0]).toMatchObject({ travada: true });
    expect(opcoesDesfecho(nenhum)[0].sub).toBe('Nenhum pedido emitido nesta visita');
  });

  it('não vendeu pede motivo; só coleta pede a coleta', () => {
    const vazio = { tipo: null, motivo: null, coleta: null, observacao: '' };
    expect(desfechoPronto(vazio)).toBe(false);
    expect(textoFaltaDesfecho(vazio)).toBe('Escolha como terminou a visita');
    expect(textoFaltaDesfecho({ ...vazio, tipo: 'NAO_VENDA' })).toBe('Escolha o motivo');
    expect(textoFaltaDesfecho({ ...vazio, tipo: 'COLETA' })).toBe('Escolha a coleta');
    expect(desfechoPronto({ ...vazio, tipo: 'COLETA', coleta: 'COBRANCA' })).toBe(true);
    expect(desfechoPronto({ ...vazio, tipo: 'PEDIDO' })).toBe(true);
  });

  it('rascunho aberto e "não vendeu": avisa que não será enviado e continua salvo', () => {
    expect(avisoRascunho(rascunho, 'NAO_VENDA')).toMatch(/não será enviado.*continua salvo/);
    expect(avisoRascunho(rascunho, 'PEDIDO')).toBeNull();
    expect(avisoRascunho(nenhum, 'COLETA')).toBeNull();
  });

  it('monta, manda e mostra o selo', () => {
    const agora = new Date('2026-12-08T12:00:00.000Z');
    const d = montarDesfecho({ tipo: 'NAO_VENDA', motivo: { id: 'm1', descricao: 'Comprador ausente', ativo: true }, coleta: null, observacao: '  volta segunda ' }, agora)!;
    expect(desfechoParaEnvio(d)).toEqual({ tipo: 'NAO_VENDA', motivo_nao_compra_id: 'm1', observacao: 'volta segunda', em: '2026-12-08T12:00:00.000Z' });
    expect(seloDesfecho(d)).toBe('Não vendeu · Comprador ausente');
    const c = montarDesfecho({ tipo: 'COLETA', motivo: null, coleta: 'LEVANTAMENTO_PRECO', observacao: '' }, agora)!;
    expect(desfechoParaEnvio(c)).toEqual({ tipo: 'COLETA', coleta: 'LEVANTAMENTO_PRECO', em: '2026-12-08T12:00:00.000Z' });
    expect(seloDesfecho(c)).toBe('Só coleta · Levantamento de preço');
    const pe = montarDesfecho({ tipo: 'PEDIDO', motivo: null, coleta: null, observacao: '' }, agora)!;
    expect(seloDesfecho(pe, enviado)).toMatch(/^Pedido emitido · 4\.866 · R\$\s?3\.060,90$/);
    expect(montarDesfecho({ tipo: 'NAO_VENDA', motivo: null, coleta: null, observacao: '' })).toBeNull();
  });
});

describe('lista guardada no aparelho (versão)', () => {
  const guardada: AlertasDaLoja = { versao: 'v1', gerado_em: 'a', janela_dias: 30, ciente_obrigatorio: 'AVISA', total: 1, alertas: [alerta({ id: 'x' })] };

  it('alterado: false mantém a lista e atualiza o cabeçalho', () => {
    const r = juntarResposta({ versao: 'v1', gerado_em: 'b', janela_dias: 30, ciente_obrigatorio: 'BLOQUEIA', mostrar_ao_vendedor: true, alterado: false }, guardada);
    expect(r.alertas.map((a) => a.id)).toEqual(['x']);
    expect(r.ciente_obrigatorio).toBe('BLOQUEIA');
    expect(r.mostrar_ao_vendedor).toBe(true);
  });

  it('alterado: true troca a lista inteira (resolvido some)', () => {
    const r = juntarResposta({ versao: 'v2', gerado_em: 'b', janela_dias: 30, ciente_obrigatorio: 'AVISA', alterado: true, total: 0, alertas: [] }, guardada);
    expect(r.alertas).toEqual([]);
    expect(r.versao).toBe('v2');
  });
});

describe('motivo da visita sem pedido (docs/195, COLETA_MOTIVO_OBRIGATORIO)', () => {
  it('sem o parâmetro nada muda', () => {
    expect(etapasEncerramento({ vendedor: true, desfechoObrigatorio: false, etapaCiente: false })).toEqual([]);
  });
  it('com o parâmetro pede o desfecho só quando não houve pedido enviado', () => {
    expect(etapasEncerramento({ vendedor: true, desfechoObrigatorio: false, etapaCiente: false, motivoSemPedido: true })).toEqual(['DESFECHO']);
    expect(etapasEncerramento({ vendedor: true, desfechoObrigatorio: false, etapaCiente: false, motivoSemPedido: true, pedidoEnviado: true })).toEqual([]);
    expect(etapasEncerramento({ vendedor: false, desfechoObrigatorio: false, etapaCiente: false, motivoSemPedido: true })).toEqual([]);
  });
  it('motivo do catálogo na coleta: pronto, vai motivo_coleta_id e não a lista fixa', () => {
    const e = { tipo: 'COLETA' as const, motivo: null, coleta: null, motivoColeta: { id: 'mc-1', descricao: 'Estoque cheio' }, observacao: '' };
    expect(desfechoPronto(e)).toBe(true);
    const d = montarDesfecho(e, new Date('2026-12-23T12:00:00Z'))!;
    expect(d.detalhe).toBe('Estoque cheio');
    expect(d.coleta).toBeNull();
    expect(desfechoParaEnvio(d)).toEqual({ tipo: 'COLETA', motivo_coleta_id: 'mc-1', em: '2026-12-23T12:00:00.000Z' });
  });
  it('visita guardada antes (sem motivoColetaId) continua enviando como antes', () => {
    const d = { tipo: 'COLETA' as const, motivoNaoCompraId: null, detalhe: 'x', coleta: 'SO_COLETA', observacao: null, em: 'agora' };
    expect(desfechoParaEnvio(d)).toEqual({ tipo: 'COLETA', coleta: 'SO_COLETA', em: 'agora' });
  });
});
