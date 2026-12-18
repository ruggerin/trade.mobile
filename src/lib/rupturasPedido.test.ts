// docs/168 — rupturas do trade no pedido do vendedor (regras puras).
jest.mock('./db/consultasCache', () => ({ lerConsultaCache: jest.fn(), salvarConsultaCache: jest.fn() }));
jest.mock('./redeComPrazo', () => ({ redeComPrazo: jest.fn() }));
jest.mock('./db/database', () => ({}));
jest.mock('./api/client', () => ({ apiClient: { get: jest.fn() } }));

import { alertasDaConferencia } from './alertasPedido';
import { conferirPedido, type ContextoConferencia } from './conferenciaPedido';
import type { AlertaAberto } from './encerramentoVisita';
import {
  comMotivo,
  destinoRuptura,
  escolhasDoServidor,
  modoRupturaNaoIncluida,
  motivosDisponiveis,
  pontoRupturas,
  resumoRupturas,
  rupturasDoPedido,
  rupturasParaEnvio,
  tituloRupturas,
  type EscolhasRuptura,
} from './rupturasPedido';

function alerta(id: string, produtoId: string | null, extra: Partial<AlertaAberto> = {}): AlertaAberto {
  return {
    id,
    tipo: 'RUPTURA',
    tipo_registro: { id: 't', descricao: 'Ruptura', icone: null },
    produto: produtoId
      ? { id: produtoId, descricao: `Produto ${produtoId}`, codigo_barras: null, codigo_externo: '10', preco_tabela: 10, desconto_maximo_pct: null, ativo: true, vendavel: true }
      : null,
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

let seq = 0;
const novoUuid = () => `uuid-${++seq}`;
const p = (chave: string, valor: string, ativo = true) => ({ chave, valor, ativo });

beforeEach(() => {
  seq = 0;
});

describe('parâmetro PEDIDO_RUPTURA_NAO_INCLUIDA', () => {
  it('ausente, inativo ou inválido = NADA (comportamento atual)', () => {
    expect(modoRupturaNaoIncluida([])).toBe('NADA');
    expect(modoRupturaNaoIncluida([p('PEDIDO_RUPTURA_NAO_INCLUIDA', 'IMPEDE', false)])).toBe('NADA');
    expect(modoRupturaNaoIncluida([p('PEDIDO_RUPTURA_NAO_INCLUIDA', 'talvez')])).toBe('NADA');
  });

  it('lê os modos, sem diferenciar maiúscula', () => {
    expect(modoRupturaNaoIncluida([p('PEDIDO_RUPTURA_NAO_INCLUIDA', 'info')])).toBe('INFO');
    expect(modoRupturaNaoIncluida([p('PEDIDO_RUPTURA_NAO_INCLUIDA', 'AVISA')])).toBe('AVISA');
    expect(modoRupturaNaoIncluida([p('PEDIDO_RUPTURA_NAO_INCLUIDA', ' IMPEDE ')])).toBe('IMPEDE');
  });
});

describe('motivos', () => {
  it('catálogo vazio usa a lista padrão (só texto)', () => {
    const m = motivosDisponiveis([]);
    expect(m.map((x) => x.descricao)).toEqual(['Sem estoque no CD', 'Cliente não quis', 'Comprou de outro fornecedor']);
    expect(m.every((x) => x.id === null)).toBe(true);
    expect(motivosDisponiveis(null)).toHaveLength(3);
  });

  it('catálogo da empresa: só os ativos; todos inativos volta para a padrão', () => {
    expect(motivosDisponiveis([{ id: 'a', descricao: 'Preço alto' }, { id: 'b', descricao: 'Velho', ativo: false }])).toEqual([{ id: 'a', descricao: 'Preço alto' }]);
    expect(motivosDisponiveis([{ id: 'b', descricao: 'Velho', ativo: false }])[0].id).toBeNull();
  });
});

describe('rupturas do pedido', () => {
  const alertas = [
    alerta('r1', 'oleo'),
    alerta('r2', 'arroz'),
    alerta('r1-velho', 'oleo'), // mesmo produto: fica só a primeira (a mais nova vem antes)
    alerta('r3', 'sabao', { produto: { id: 'sabao', descricao: 'Sabão', codigo_barras: null, codigo_externo: null, preco_tabela: null, desconto_maximo_pct: null, ativo: true, vendavel: false } }),
    alerta('r4', null, { vinculo: { tipo: 'SECAO', secao: 'Mercearia', departamento: null, marca: null } }),
    alerta('v1', 'feijao', { tipo: 'VALIDADE' }),
  ];

  it('só rupturas vendáveis, uma por produto; produto no pedido = INCLUIDO automático', () => {
    const lista = rupturasDoPedido(alertas, new Set(['oleo']), {});
    expect(lista.map((r) => [r.registroId, r.produtoId, r.situacao])).toEqual([
      ['r1', 'oleo', 'INCLUIDO'],
      ['r2', 'arroz', 'NAO_INCLUIDO'],
    ]);
    expect(lista[0].descricao).toBe('Produto oleo');
  });

  it('escolha vale só para quem ficou fora; incluir o produto descarta o motivo', () => {
    const escolhas: EscolhasRuptura = {
      oleo: { uuid: 'u1', motivoId: null, motivo: 'Cliente não quis' },
      arroz: { uuid: 'u2', motivoId: 'm1', motivo: 'Sem estoque no CD' },
    };
    const lista = rupturasDoPedido(alertas, new Set(['oleo']), escolhas);
    expect(lista[0].escolha).toBeNull();
    expect(lista[1].escolha).toEqual(escolhas.arroz);
  });

  it('resumo e título "X de Y no pedido"', () => {
    const lista = rupturasDoPedido([alerta('a', 'a'), alerta('b', 'b'), alerta('c', 'c')], new Set(['a', 'b']), {});
    const r = resumoRupturas(lista);
    expect(r).toEqual({ total: 3, noPedido: 2, fora: 1, semMotivo: 1 });
    expect(tituloRupturas(r)).toBe('Rupturas do trade · 2 de 3 no pedido');
  });
});

describe('conferência (ponto da ruptura sem motivo)', () => {
  const r1 = { total: 3, noPedido: 1, fora: 2, semMotivo: 1 };
  const r2 = { total: 3, noPedido: 0, fora: 3, semMotivo: 2 };
  const ctxBase: ContextoConferencia = {
    total: 0,
    valorMinimo: null,
    minimoDe: null,
    creditoDisponivel: null,
    usaCredito: false,
    clienteBloqueado: false,
    motivoBloqueio: null,
    filialNome: null,
    filialVendeSemEstoque: false,
    faltaPlano: false,
    tipoVenda: null,
  };

  it('NADA ou nenhuma sem motivo = sem ponto', () => {
    expect(pontoRupturas('NADA', r2)).toBeNull();
    expect(pontoRupturas('IMPEDE', { ...r1, semMotivo: 0 })).toBeNull();
  });

  it('INFO / AVISA / IMPEDE viram o nível, com destino na aba Fechar', () => {
    expect(pontoRupturas('INFO', r1)).toEqual({
      nivel: 'info',
      texto: '1 ruptura do trade ficou fora do pedido sem motivo: inclua o produto ou diga por quê.',
      alvo: 'fechar',
      tipo: 'ruptura_nao_incluida',
    });
    expect(pontoRupturas('AVISA', r2)?.nivel).toBe('avisa');
    expect(pontoRupturas('IMPEDE', r2)?.texto).toBe('2 rupturas do trade ficaram fora do pedido sem motivo: inclua os produtos ou diga por quê.');
  });

  it('entra no conferirPedido e no painel "Antes de enviar" com "Ver as rupturas"', () => {
    const pontos = conferirPedido([], { ...ctxBase, rupturas: pontoRupturas('IMPEDE', r1) });
    expect(pontos).toEqual([expect.objectContaining({ nivel: 'impede', tipo: 'ruptura_nao_incluida', alvo: 'fechar' })]);
    const [a] = alertasDaConferencia(pontos, []);
    expect(a.grupo).toBe('impede');
    expect(a.rotulo).toBe('Ruptura do trade');
    expect(a.destino).toBe('fechar');
    expect(a.rotuloIr).toBe('Ver as rupturas');
  });

  it('sem o campo no contexto (telas antigas) nada muda', () => {
    expect(conferirPedido([], ctxBase)).toEqual([]);
  });
});

describe('escolha do motivo', () => {
  const semEstoque = { id: null, descricao: 'Sem estoque no CD' };
  const naoQuis = { id: 'm2', descricao: 'Cliente não quis' };

  it('escolhe, troca mantendo o uuid e desmarca ao tocar de novo', () => {
    const a = comMotivo({}, 'oleo', semEstoque, novoUuid);
    expect(a).toEqual({ oleo: { uuid: 'uuid-1', motivoId: null, motivo: 'Sem estoque no CD' } });
    const b = comMotivo(a, 'oleo', naoQuis, novoUuid);
    expect(b.oleo).toEqual({ uuid: 'uuid-1', motivoId: 'm2', motivo: 'Cliente não quis' });
    expect(comMotivo(b, 'oleo', naoQuis, novoUuid)).toEqual({});
    expect(a.oleo.motivo).toBe('Sem estoque no CD'); // não muta
  });
});

describe('payload do pedido (rupturas[])', () => {
  it('sem ruptura na tela o campo não vai (servidor mantém o que tinha; app antigo igual)', () => {
    expect(rupturasParaEnvio([], novoUuid)).toBeUndefined();
  });

  it('lista inteira: incluída sem motivo, fora com o motivo escolhido ou sem nada', () => {
    const lista = rupturasDoPedido([alerta('r1', 'oleo'), alerta('r2', 'arroz'), alerta('r3', 'cafe')], new Set(['oleo']), {
      oleo: { uuid: 'ignorado', motivoId: null, motivo: 'x' },
      arroz: { uuid: 'u-arroz', motivoId: 'm1', motivo: 'Sem estoque no CD' },
    });
    expect(rupturasParaEnvio(lista, novoUuid)).toEqual([
      { uuid: 'uuid-1', registro_id: 'r1' },
      { uuid: 'u-arroz', registro_id: 'r2', motivo_id: 'm1', motivo: 'Sem estoque no CD' },
      { uuid: 'uuid-2', registro_id: 'r3' },
    ]);
  });

  it('motivo da lista padrão vai só com o texto', () => {
    const lista = rupturasDoPedido([alerta('r2', 'arroz')], new Set(), { arroz: { uuid: 'u', motivoId: null, motivo: 'Cliente não quis' } });
    expect(rupturasParaEnvio(lista, novoUuid)).toEqual([{ uuid: 'u', registro_id: 'r2', motivo: 'Cliente não quis' }]);
  });

  it('pedido já salvo: motivos do servidor voltam para a tela por produto', () => {
    expect(
      escolhasDoServidor([
        { id: 'a1', registro_id: 'r1', produto: { id: 'oleo', descricao: 'Óleo' }, situacao: 'INCLUIDO', motivo_id: null, motivo: null, atendimento: null },
        { id: 'a2', registro_id: 'r2', produto: { id: 'arroz', descricao: 'Arroz' }, situacao: 'NAO_INCLUIDO', motivo_id: 'm1', motivo: 'Sem estoque no CD', atendimento: null },
        { id: 'a3', registro_id: 'r3', produto: { id: 'cafe', descricao: 'Café' }, situacao: 'NAO_INCLUIDO', motivo_id: null, motivo: null, atendimento: null },
      ]),
    ).toEqual({ arroz: { uuid: 'a2', motivoId: 'm1', motivo: 'Sem estoque no CD' } });
    expect(escolhasDoServidor(undefined)).toEqual({});
  });
});

describe('toque no aviso de ruptura (push, docs/168 §5)', () => {
  const agora = new Date('2026-12-12T12:00:00Z');

  it('dentro da validade abre a aba Trade com o produto em destaque', () => {
    expect(destinoRuptura({ produto_id: 'oleo', expira_em: '2026-12-13T12:00:00Z' }, agora)).toEqual({ abrirAba: 'trade', produtoSugeridoId: 'oleo' });
    expect(destinoRuptura({ produto_id: 'oleo' }, agora)).toEqual({ abrirAba: 'trade', produtoSugeridoId: 'oleo' });
  });

  it('vencido abre só o cliente', () => {
    expect(destinoRuptura({ produto_id: 'oleo', expira_em: '2026-12-11T12:00:00Z' }, agora)).toEqual({ produtoSugeridoId: null });
  });
});
