import type { MotivoReposicao, Reposicao } from './api/reposicoes';
import type { Usuario } from '../types/api';
import {
  abertasDaLoja,
  alternarMarca,
  aplicarConclusoesLocais,
  daVisita,
  destaquesDaRota,
  faltaParaConcluir,
  obrigatoriasDaReposicao,
  quandoEntregue,
  resumoConcluida,
  seloReposicaoDoPedido,
  textoPedido,
  textoPrazo,
  textoEncaixe,
  textoRota,
  usaReposicoes,
} from './reposicao';

// Regras de tela da reposição depois da entrega (docs/173 §2, Praxis #429).

const AGORA = new Date(2026, 11, 15, 9, 30); // ter, 15/12 09:30
const MOTIVOS_PADRAO: MotivoReposicao[] = [
  { codigo: 'DEPOSITO', rotulo: 'Ainda no depósito da loja' },
  { codigo: 'SEM_ESPACO', rotulo: 'Sem espaço na gôndola' },
];

function rep(over: Partial<Reposicao> = {}): Reposicao {
  return {
    id: 'r1',
    ponto_venda_id: 'pdv-1',
    ponto_venda: 'Super Bom Preço',
    status: 'ABERTA',
    atrasada: false,
    modo: 'PROXIMA_VISITA',
    continuacao: false,
    entregue_em: new Date(2026, 11, 15, 7, 40).toISOString(),
    prazo: '2026-12-16',
    exige_foto: true,
    pedido: { id: 'p1', numero: '20517', numero_nf: '45812', vendedor: 'Carlos Souza' },
    ordem_servico_id: null,
    usuario: { id: 'u1', nome: 'Ana Lima' },
    concluida_em: null,
    concluida_por: null,
    tem_foto: false,
    itens: [
      { id: 'i1', produto_id: 'x', codigo_externo_produto: '1', descricao: 'Arroz 5kg', quantidade: 12, situacao: null, motivo: null, motivo_texto: null },
      { id: 'i2', produto_id: 'y', codigo_externo_produto: '2', descricao: 'Feijão 1kg', quantidade: 24, situacao: null, motivo: null, motivo_texto: null },
    ],
    ...over,
  };
}

describe('textos da rota e da visita', () => {
  it('bloco da rota: "Repor o que chegou" com pedido, quando e quantos produtos', () => {
    expect(textoRota(rep(), AGORA)).toEqual({ titulo: 'Repor o que chegou', texto: 'Pedido 20517 entregue hoje às 07:40 · 2 produtos' });
    expect(textoRota(rep({ continuacao: true }), AGORA).titulo).toBe('Repor o que ficou da última visita');
  });

  it('atrasada mostra o prazo vencido', () => {
    const r = rep({ atrasada: true, prazo: '2026-12-14', entregue_em: new Date(2026, 11, 11, 16, 5).toISOString() });
    expect(textoRota(r, AGORA)).toEqual({ titulo: 'Repor o que chegou · atrasada', texto: 'Pedido 20517 entregue sex, 11/12 · prazo era ontem' });
  });

  it('prazo e quando entregue em linguagem de gente', () => {
    expect(textoPrazo({ prazo: '2026-12-15', atrasada: false }, AGORA)).toBe('até hoje');
    expect(textoPrazo({ prazo: '2026-12-16', atrasada: false }, AGORA)).toBe('até amanhã, 16/12');
    expect(quandoEntregue(new Date(2026, 11, 14, 16, 5).toISOString(), AGORA)).toBe('ontem às 16:05');
  });

  it('linha do pedido dentro da visita traz vendedor e NF', () => {
    expect(textoPedido(rep(), AGORA)).toContain('Pedido 20517');
    expect(textoPedido(rep(), AGORA)).toContain('NF 45812');
  });
});

describe('concluir', () => {
  it('falta marcar produtos e a foto; pronto quando tudo marcado e com foto', () => {
    const r = rep();
    expect(faltaParaConcluir(r, {}, false).pronto).toBe(false);
    const marcas = { i1: { situacao: 'REPOSTO' as const, motivo: null }, i2: { situacao: 'NAO_DEU' as const, motivo: 'DEPOSITO' } };
    expect(faltaParaConcluir(r, marcas, false)).toEqual({ pronto: false, texto: expect.stringContaining('foto') });
    expect(faltaParaConcluir(r, marcas, true)).toEqual({ pronto: true, texto: 'Concluir reposição' });
    expect(faltaParaConcluir({ ...r, exige_foto: false }, marcas, false).pronto).toBe(true);
  });

  it('"Não deu" já vem com o primeiro motivo; tocar de novo desmarca', () => {
    const marca = alternarMarca(undefined, 'NAO_DEU', MOTIVOS_PADRAO);
    expect(marca).toEqual({ situacao: 'NAO_DEU', motivo: 'DEPOSITO' });
    expect(alternarMarca(marca, 'NAO_DEU', MOTIVOS_PADRAO)).toBeUndefined();
    expect(alternarMarca(marca, 'REPOSTO', MOTIVOS_PADRAO)).toEqual({ situacao: 'REPOSTO', motivo: null });
  });

  it('conclusão na fila do celular aparece feita, com as marcas, antes de subir', () => {
    const [r] = aplicarConclusoesLocais(
      [rep()],
      [
        {
          reposicaoId: 'r1',
          itens: [
            { id: 'i1', situacao: 'REPOSTO', motivo: null },
            { id: 'i2', situacao: 'NAO_DEU', motivo: 'DEPOSITO' },
          ],
          concluidaEm: AGORA.toISOString(),
          status: 'PENDENTE',
          erro: null,
        },
      ],
      'Ana Lima',
    );
    expect(r.status).toBe('CONCLUIDA');
    expect(r.naFila).toBe(true);
    expect(resumoConcluida(r, true)).toBe('Pedido 20517 · 1 de 2 repostos · 1 foto');
    expect(obrigatoriasDaReposicao([r])).toEqual({ total: 1, feitas: 1 });
  });
});

describe('onde aparece', () => {
  it('a visita mostra as abertas da loja e as feitas hoje; a rota só as abertas', () => {
    const feitaHoje = rep({ id: 'r2', status: 'CONCLUIDA', concluida_em: new Date(2026, 11, 15, 8, 0).toISOString() });
    const feitaOntem = rep({ id: 'r3', status: 'CONCLUIDA', concluida_em: new Date(2026, 11, 14, 8, 0).toISOString() });
    const outraLoja = rep({ id: 'r4', ponto_venda_id: 'pdv-2' });
    const lista = [rep(), feitaHoje, feitaOntem, outraLoja];
    expect(daVisita(lista, 'pdv-1', AGORA).map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(abertasDaLoja(lista, 'pdv-1').map((r) => r.id)).toEqual(['r1']);
  });

  it('topo da rota: visita extra fora da lista de hoje e atrasada de loja fora da rota', () => {
    const extra = rep({ id: 'e', ponto_venda_id: 'pdv-9', modo: 'VISITA_EXTRA', ordem_servico_id: 'os-9' });
    const extraNaRota = rep({ id: 'e2', ponto_venda_id: 'pdv-8', modo: 'VISITA_EXTRA', ordem_servico_id: 'os-8' });
    const atrasadaFora = rep({ id: 'a', ponto_venda_id: 'pdv-7', atrasada: true });
    const normalFora = rep({ id: 'n', ponto_venda_id: 'pdv-6' });
    const naRota = rep({ id: 'h', ponto_venda_id: 'pdv-1', atrasada: true });
    const ids = destaquesDaRota([extra, extraNaRota, atrasadaFora, normalFora, naRota], new Set(['pdv-1', 'pdv-8']), new Set(['os-8'])).map((r) => r.id);
    expect(ids.sort()).toEqual(['a', 'e']);
  });
});

describe('no pedido do vendedor', () => {
  const base = { id: 'r1', prazo: '2026-12-16', concluida_em: null, concluida_por: null, tem_foto: false, repostos: 0, total: 3, nao_repostos: [] };

  it('feita: "Reposto por Ana HH:MM"; parcial fica em aviso', () => {
    const concluida = new Date(2026, 11, 15, 10, 2).toISOString();
    expect(seloReposicaoDoPedido({ ...base, status: 'CONCLUIDA', atrasada: false, concluida_em: concluida, concluida_por: 'Ana Lima', repostos: 3 })).toEqual({
      nivel: 'ok',
      texto: 'Reposto por Ana 10:02',
    });
    expect(seloReposicaoDoPedido({ ...base, status: 'CONCLUIDA', atrasada: false, concluida_em: concluida, concluida_por: 'Ana Lima', repostos: 2 }).nivel).toBe('avisa');
  });

  it('aberta mostra o prazo; atrasada em vermelho', () => {
    expect(seloReposicaoDoPedido({ ...base, status: 'ABERTA', atrasada: false })).toEqual({ nivel: 'avisa', texto: 'Repor até 16/12' });
    expect(seloReposicaoDoPedido({ ...base, status: 'ABERTA', atrasada: true })).toEqual({ nivel: 'impede', texto: 'Reposição atrasada' });
  });

  it('reposição é do promotor do trade: o vendedor (também PROMOTOR no banco) não recebe', () => {
    const empresa = { id: 'e', razao_social: 'X', nome_fantasia: 'X', cnpj: '1', ativo: true, pedidos_venda_habilitado: true, trade_habilitado: true };
    const usuario = (permissoes: string[], extra: Partial<Usuario> = {}) =>
      ({ id: '1', nome: 'A', email: 'a@a', user_type: 'PROMOTOR', ativo: true, avatar_url: null, foto_url: null, empresa, perfil: { id: 'p', nome: 'P', permissoes }, ...extra }) as Usuario;

    expect(usaReposicoes(usuario([]))).toBe(true);
    // Promotor que também emite pedido segue no app de trade e repõe.
    expect(usaReposicoes(usuario(['pedidos_venda.criar']))).toBe(true);
    // Vendedor (modo vendedor do perfil): não.
    expect(usaReposicoes(usuario(['pedidos_venda.criar', 'pedidos_venda.modo_vendedor']))).toBe(false);
    // Empresa sem trade, gestor e sem login: não.
    expect(usaReposicoes(usuario([], { empresa: { ...empresa, trade_habilitado: false } }))).toBe(false);
    expect(usaReposicoes(usuario([], { user_type: 'GESTOR' } as Partial<Usuario>))).toBe(false);
    expect(usaReposicoes(null)).toBe(false);
  });
});

describe('encaixe da visita extra na rota (docs/189 §4)', () => {
  it('mostra a sugestão só com encaixe e reposição aberta', () => {
    const encaixe = { depois_de: 2, antes_de: 3, km_a_mais: 1.8, texto: 'entre a 2ª e a 3ª loja · +1,8 km' };
    expect(textoEncaixe(rep({ encaixe }))).toBe('Fora da rota: o app sugere encaixar entre a 2ª e a 3ª loja · +1,8 km.');
    expect(textoEncaixe(rep({ encaixe: null }))).toBeNull();
    expect(textoEncaixe(rep())).toBeNull();
    expect(textoEncaixe(rep({ encaixe, status: 'CONCLUIDA' }))).toBeNull();
  });
});
