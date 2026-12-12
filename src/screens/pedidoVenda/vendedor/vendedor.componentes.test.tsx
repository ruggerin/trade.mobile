// docs/140 — telas do vendedor no pedido: card do produto, painel de alertas, cartão do Fechar e a
// folha do orçamento.

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => {
  const { View } = jest.requireActual('react-native');
  const Icone = (props: { accessibilityLabel?: string }) => <View accessibilityLabel={props.accessibilityLabel} />;
  Icone.glyphMap = {};
  return { MaterialCommunityIcons: Icone };
});

jest.mock('../../../lib/api/produtosAuditoria', () => ({ buscarProdutosParaPedido: jest.fn() }));
jest.mock('../../../lib/api/pedidoVendedor', () => ({ buscarHistoricoCompraProduto: jest.fn() }));

import { act, create, type ReactTestInstance } from 'react-test-renderer';
import type { AlertaPedido } from '../../../lib/alertasPedido';
import type { ProdutoCatalogo } from '../../../types/api';
import { novaLinha } from '../linhas';
import { AbaFecharVendedor } from './AbaFecharVendedor';
import { CardProduto } from './AbaProdutosVendedor';
import { FolhaOrcamento } from './FolhaOrcamento';
import { PainelAlertas } from './PainelAlertas';
import { RupturasDoTrade } from './RupturasDoTrade';
import type { AlertaAberto } from '../../../lib/encerramentoVisita';
import { motivosDisponiveis, rupturasDoPedido } from '../../../lib/rupturasPedido';

const condicoes = { regiaoId: null, coluna: null, filialId: null, regras: undefined };

function textos(raiz: ReactTestInstance): string {
  return raiz
    .findAll((n) => (n.type as unknown) === 'Text')
    .map((n) => (n.children as unknown[]).filter((c) => typeof c === 'string').join(''))
    .join(' | ');
}

function porRotulo(raiz: ReactTestInstance, rotulo: string | RegExp): ReactTestInstance[] {
  return raiz.findAll((n) => {
    const r = n.props.accessibilityLabel;
    return typeof r === 'string' && (typeof rotulo === 'string' ? r === rotulo : rotulo.test(r)) && typeof n.type !== 'string' && !!n.props.onPress;
  });
}

function porTexto(raiz: ReactTestInstance, texto: string): ReactTestInstance {
  const t = raiz.find((n) => (n.type as unknown) === 'Text' && (n.children as unknown[]).join('') === texto);
  let n: ReactTestInstance | null = t;
  while (n && !n.props.onPress) n = n.parent;
  if (!n) throw new Error(`sem botão para ${texto}`);
  return n;
}

const produto = {
  id: 'p1',
  descricao: 'Arroz Tipo 1 5 kg',
  codigo_barras: '7895550201148',
  codigo_externo: '20114',
  propriedade: null,
  ativo: true,
  status_aprovacao: null,
  preco_tabela: 24.9,
  embalagens: [
    { codigo_barras: '7895550201148', descricao: null, unidade: 'UN', fator: 1, padrao: false },
    { codigo_barras: '17895550201148', descricao: 'Fardo com 6 pacotes de 5 kg', unidade: 'FD', fator: 6, padrao: true },
  ],
  por_filial: [{ filial_id: null, estoque_disponivel: 8, estoque_atualizado_em: null, multiplo_venda: null, aceita_fracao: null, venda_bloqueada: false }],
} as ProdutoCatalogo;

describe('card do produto', () => {
  const acoes = { onIncluir: jest.fn(), onSomar: jest.fn(), onAbrir: jest.fn(), onMenu: jest.fn(), onTrocarEmbalagem: jest.fn() };
  beforeEach(() => jest.clearAllMocks());

  it('fora do pedido: código, EAN, embalagem por extenso, preço da embalagem e da unidade, estoque baixo e mix; "+" inclui', () => {
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(
        <CardProduto produto={produto} linha={undefined} escolhida={undefined} condicoes={condicoes} exigeCodigoErp={false} mostrarEstoque doMix aviso={null} {...acoes} />,
      );
    });
    const t = textos(r.root);
    expect(t).toContain('Cód. 20114 · EAN 17895550201148');
    expect(t).toContain('Fardo com 6 pacotes de 5 kg');
    expect(t).toMatch(/R\$\s?149,40/);
    expect(t).toMatch(/R\$\s?24,90 a unidade/);
    expect(t).toContain('Baixo · 8 un (1 emb.)');
    expect(t).toContain('Mix');
    expect(t).toContain('Fora do pedido');
    act(() => porRotulo(r.root, 'Incluir Arroz Tipo 1 5 kg')[0].props.onPress());
    expect(acoes.onIncluir).toHaveBeenCalledWith(produto, expect.objectContaining({ codigo_barras: '17895550201148' }));
    // Menos não faz nada fora do pedido.
    act(() => porRotulo(r.root, 'Diminuir Arroz Tipo 1 5 kg')[0].props.onPress());
    expect(acoes.onSomar).not.toHaveBeenCalled();
  });

  it('sem estoque mostrado pela empresa, nenhuma legenda; sem foto, o ícone', () => {
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(
        <CardProduto produto={produto} linha={undefined} escolhida={undefined} condicoes={condicoes} exigeCodigoErp={false} mostrarEstoque={false} doMix={false} aviso={null} {...acoes} />,
      );
    });
    expect(textos(r.root)).not.toMatch(/estoque|Baixo/i);
    expect(r.root.findAll((n) => n.props.accessibilityLabel === 'Sem foto de Arroz Tipo 1 5 kg' && typeof n.type !== 'string').length).toBeGreaterThan(0);
  });

  it('no pedido: subtotal, somar, trocar embalagem e o aviso que vai para os alertas', () => {
    const linha = { ...novaLinha(produto, condicoes)!, quantidade: '2' };
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(
        <CardProduto produto={produto} linha={linha} escolhida={undefined} condicoes={condicoes} exigeCodigoErp={false} mostrarEstoque doMix={false} aviso="Acima do estoque." {...acoes} />,
      );
    });
    expect(textos(r.root)).toMatch(/R\$\s?298,80/);
    expect(textos(r.root)).toContain('Acima do estoque. Vai aparecer nos alertas ao enviar.');
    // O leitor de tela ouve o número, não só a embalagem.
    expect(r.root.findAll((n) => n.props.accessibilityLabel === 'Quantidade: 2, Fardo com 6 pacotes de 5 kg, de Arroz Tipo 1 5 kg' && (n.type as unknown) === 'Text')).toHaveLength(1);
    act(() => porRotulo(r.root, 'Aumentar Arroz Tipo 1 5 kg')[0].props.onPress());
    expect(acoes.onSomar).toHaveBeenCalledWith('p1', 1);
    act(() => porRotulo(r.root, /^Trocar embalagem/)[0].props.onPress());
    expect(acoes.onTrocarEmbalagem).toHaveBeenCalledWith(produto, linha.embalagens, '17895550201148');
    act(() => porRotulo(r.root, 'Mais opções de Arroz Tipo 1 5 kg')[0].props.onPress());
    expect(acoes.onMenu).toHaveBeenCalledWith(produto);
  });

  it('produto sem código do ERP com a fila ligada fica travado', () => {
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(
        <CardProduto produto={{ ...produto, codigo_externo: null }} linha={undefined} escolhida={undefined} condicoes={condicoes} exigeCodigoErp mostrarEstoque doMix={false} aviso={null} {...acoes} />,
      );
    });
    expect(textos(r.root)).toContain('Sem código do ERP');
    expect(porRotulo(r.root, /^Incluir/)).toHaveLength(0);
  });
});

const alerta = (extra: Partial<AlertaPedido>): AlertaPedido => ({
  chave: Math.random().toString(),
  grupo: 'atencao',
  rotulo: 'Crédito',
  texto: 'Passa do crédito.',
  destino: 'cabecalho',
  rotuloIr: 'Trocar condição',
  rapida: null,
  rotuloRapida: null,
  ...extra,
});

describe('painel de alertas', () => {
  const base = { cliente: 'Comercial Aleixo', total: 2136.9, itens: 5, origem: 'aparelho' as const, resolvidos: [], topo: 0, base: 0, onVoltar: jest.fn(), onIr: jest.fn(), onCorrigir: jest.fn() };

  it('com bloqueio: "Corrigir" e o envio desabilitado; a ação rápida chega à tela', () => {
    const onRapida = jest.fn();
    const onConfirmar = jest.fn();
    const remover = { tipo: 'remover' as const, produtoId: 'f', descricao: 'Farinha' };
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(
        <PainelAlertas
          {...base}
          alertas={[alerta({ grupo: 'impede', rotulo: 'Sem estoque', texto: 'Farinha: sem estoque.', destino: { produtoId: 'f' }, rotuloIr: 'Ir ao item', rapida: remover, rotuloRapida: 'Remover' }), alerta({})]}
          onRapida={onRapida}
          onConfirmar={onConfirmar}
        />,
      );
    });
    const t = textos(r.root);
    expect(t).toContain('Impede o envio');
    expect(t).toContain('Ainda não dá para enviar: 1 ponto em vermelho.');
    expect(t).toContain('Enviar (resolva o ponto em vermelho)');
    expect(t).not.toContain('Enviar assim mesmo');
    act(() => porTexto(r.root, 'Remover').props.onPress());
    expect(onRapida).toHaveBeenCalledWith(remover);
    act(() => porTexto(r.root, 'Ir ao item').props.onPress());
    expect(base.onIr).toHaveBeenCalledWith({ produtoId: 'f' });
    act(() => porTexto(r.root, 'Corrigir').props.onPress());
    expect(base.onCorrigir).toHaveBeenCalled();
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it('com autorização: "Pedir autorização"; só atenção: "Enviar assim mesmo"', () => {
    const onConfirmar = jest.fn();
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<PainelAlertas {...base} alertas={[alerta({ grupo: 'autorizacao', rotulo: 'Preço abaixo do mínimo' }), alerta({})]} onRapida={null} onConfirmar={onConfirmar} />);
    });
    act(() => porTexto(r.root, 'Pedir autorização').props.onPress());
    expect(onConfirmar).toHaveBeenCalledTimes(1);
    act(() => {
      r.update(<PainelAlertas {...base} alertas={[alerta({})]} onRapida={null} onConfirmar={onConfirmar} />);
    });
    act(() => porTexto(r.root, 'Enviar assim mesmo').props.onPress());
    expect(onConfirmar).toHaveBeenCalledTimes(2);
  });

  it('sem conexão (rota de fora do pedido): estado claro, sem rodapé de envio', () => {
    const onTentar = jest.fn();
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<PainelAlertas {...base} alertas={[]} semConexao onRapida={null} onConfirmar={null} onTentar={onTentar} />);
    });
    expect(textos(r.root)).toContain('Sem conexão');
    expect(textos(r.root)).not.toContain('Enviar');
    // O texto manda abrir o pedido: o botão está ali, e "Tentar de novo" busca outra vez.
    act(() => porTexto(r.root, 'Abrir o pedido').props.onPress());
    expect(base.onCorrigir).toHaveBeenCalled();
    act(() => porTexto(r.root, 'Tentar de novo').props.onPress());
    expect(onTentar).toHaveBeenCalled();
  });
});

describe('aba Fechar do vendedor', () => {
  const base = {
    situacao: null,
    editavel: true,
    condicoes: { valor: '35 dias · Boleto', sub: '' },
    onCondicoes: jest.fn(),
    itens: 5,
    volumes: 12,
    valores: { tabela: 2169.3, total: 2136.9, desconto: 32.4, descontoPct: 1.49 },
    observacao: '',
    observacaoEntrega: '',
    onTexto: jest.fn(),
    historico: [],
    orcamento: null,
    onSalvarRascunho: jest.fn(),
    rascunhoDesabilitado: false,
    outrasAcoes: [],
  };

  it('cartão com a contagem por gravidade leva ao painel; resumo com tabela e desconto', () => {
    const onAlertas = jest.fn();
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<AbaFecharVendedor {...base} contagem={{ impede: 1, atencao: 3, autorizacao: 1, total: 5 }} onAlertas={onAlertas} onSalvarOrcamento={null} />);
    });
    const t = textos(r.root);
    expect(t).toContain('5 pontos para ver antes de enviar');
    expect(t).toContain('1 impede o envio · 3 de atenção · 1 vai para autorização');
    expect(t).toContain('Desconto (−1,49%)');
    expect(t).not.toContain('Salvar como orçamento');
    act(() => porRotulo(r.root, /^5 pontos para ver antes de enviar/)[0].props.onPress());
    expect(onAlertas).toHaveBeenCalled();
  });

  it('"Salvar como orçamento" só aparece quando a tela passa a ação (parâmetro ligado)', () => {
    const onSalvarOrcamento = jest.fn();
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<AbaFecharVendedor {...base} contagem={{ impede: 0, atencao: 0, autorizacao: 0, total: 0 }} onAlertas={jest.fn()} onSalvarOrcamento={onSalvarOrcamento} />);
    });
    expect(textos(r.root)).toContain('Tudo certo. O pedido pode ser enviado.');
    act(() => porTexto(r.root, 'Salvar como orçamento').props.onPress());
    expect(onSalvarOrcamento).toHaveBeenCalled();
    act(() => porTexto(r.root, 'Salvar rascunho').props.onPress());
    expect(base.onSalvarRascunho).toHaveBeenCalled();
  });

  it('linha "Comissão prevista" só quando a tela passa a comissão (docs/163)', () => {
    const contagem = { impede: 0, atencao: 0, autorizacao: 0, total: 0 };
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<AbaFecharVendedor {...base} contagem={contagem} onAlertas={jest.fn()} onSalvarOrcamento={null} />);
    });
    expect(textos(r.root)).not.toContain('Comissão prevista');
    act(() => {
      r = create(<AbaFecharVendedor {...base} contagem={contagem} onAlertas={jest.fn()} onSalvarOrcamento={null} comissao={{ valor: 'R$ 91,83', sub: '% do ERP · oficial só depois de faturar' }} />);
    });
    const t = textos(r.root);
    expect(t).toContain('Comissão prevista');
    expect(t).toContain('R$ 91,83');
    expect(t).toContain('% do ERP · oficial só depois de faturar');
  });

  const cartaoComissao = (raiz: ReactTestInstance) =>
    raiz.findAll((n) => typeof n.type !== 'string' && typeof n.props.accessibilityLabel === 'string' && /^Comissão prevista: R\$ 91,83/.test(n.props.accessibilityLabel));

  it('integração V3 (docs/164): com o saldo flex no pedido, a comissão vira o cartão ao lado do "Saldo flex"', () => {
    const contagem = { impede: 0, atencao: 0, autorizacao: 0, total: 0 };
    const flex = { saldoConhecido: true, coberto: true, impedeEnvio: false, liquido: -24, saldoApos: 412.3 };
    const resumo = { porProduto: new Map(), brindes: [], tabela: 3116.58, descontoCampanha: 31.68, seuDesconto: 24, total: 3060.9, aplicadas: [], flex };
    const comissao = { valor: 'R$ 91,83', sub: '% do ERP · oficial só depois de faturar' };
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(
        <AbaFecharVendedor
          {...base}
          contagem={contagem}
          onAlertas={jest.fn()}
          onSalvarOrcamento={null}
          campanhasFlex={{ resumo: resumo as never, onCompletar: null, onExtrato: null }}
          comissao={comissao}
        />,
      );
    });
    const t = textos(r.root);
    expect(t).toContain('Saldo flex');
    expect(t.split('Comissão prevista')).toHaveLength(2);
    expect(cartaoComissao(r.root)).toHaveLength(1);

    // Pedido sem o flex (orçamento, bonificação): volta a ser a linha do Resumo.
    act(() => {
      r = create(
        <AbaFecharVendedor
          {...base}
          contagem={contagem}
          onAlertas={jest.fn()}
          onSalvarOrcamento={null}
          campanhasFlex={{ resumo: { ...resumo, flex: null } as never, onCompletar: null, onExtrato: null }}
          comissao={comissao}
        />,
      );
    });
    expect(cartaoComissao(r.root)).toHaveLength(0);
    expect(textos(r.root)).toContain('Comissão prevista');
  });
});

describe('folha do orçamento', () => {
  it('validade padrão da empresa marcada, troca para 15 dias e salva com a data', () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 7, 10));
    const onSalvar = jest.fn();
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<FolhaOrcamento visivel validadePadrao={7} pontos={5} semInternet={false} salvando={false} jaEhOrcamento={false} onSalvar={onSalvar} onFechar={jest.fn()} />);
    });
    const t = textos(r.root);
    expect(t).toContain('não vai ao ERP');
    expect(t).toContain('Vale até 14/12/2026 (segunda)');
    expect(t).toContain('Os 5 alertas não travam o orçamento.');
    act(() => porTexto(r.root, '15 dias').props.onPress());
    expect(textos(r.root)).toContain('Vale até 22/12/2026 (terça)');
    act(() => porTexto(r.root, 'Salvar orçamento').props.onPress());
    expect(onSalvar).toHaveBeenCalledWith('2026-12-22');
    jest.useRealTimers();
  });
});

describe('RupturasDoTrade (docs/168)', () => {
  const alerta = (id: string, produtoId: string, descricao: string): AlertaAberto => ({
    id,
    tipo: 'RUPTURA',
    tipo_registro: null,
    produto: { id: produtoId, descricao, codigo_barras: null, codigo_externo: null, preco_tabela: 10, desconto_maximo_pct: null, ativo: true, vendavel: true },
    vinculo: null,
    observacao: null,
    foto_url: null,
    promotor: 'Ana',
    visita_id: 'v',
    aberto_em: null,
    visita_em: null,
    expira_em: null,
    validade: null,
    dias_para_vencer: null,
    quantidade_gondola: null,
    quantidade_risco: null,
    ciente_por_mim: false,
    ciente_em: null,
  });
  const motivos = motivosDisponiveis([]);

  function montar(editavel = true) {
    const lista = rupturasDoPedido([alerta('r1', 'oleo', 'Óleo 900 ml'), alerta('r2', 'cafe', 'Café 500 g')], new Set(['oleo']), {});
    const onMotivo = jest.fn();
    const onIncluir = jest.fn();
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<RupturasDoTrade rupturas={lista} motivos={motivos} modo="IMPEDE" editavel={editavel} incluindo={null} onMotivo={onMotivo} onIncluir={onIncluir} />);
    });
    return { r, lista, onMotivo, onIncluir };
  }

  it('título "X de Y no pedido", selo na incluída e motivo pedido na que ficou fora', () => {
    const { r, lista, onMotivo, onIncluir } = montar();
    const t = textos(r.root);
    expect(t).toContain('Rupturas do trade · 1 de 2 no pedido');
    expect(t).toContain('No pedido');
    expect(t).toContain('Por que ficou fora do pedido?');
    expect(t).toContain('Sem estoque no CD');

    act(() => porRotulo(r.root, 'Incluir Café 500 g no pedido')[0].props.onPress());
    expect(onIncluir).toHaveBeenCalledWith(lista[1]);
    expect(porRotulo(r.root, 'Incluir Óleo 900 ml no pedido')).toHaveLength(0);

    const chips = r.root.findAll((n) => n.props.accessibilityRole === 'radio' && typeof n.type !== 'string' && !!n.props.onPress);
    act(() => chips[1].props.onPress());
    expect(onMotivo).toHaveBeenCalledWith(lista[1], { id: null, descricao: 'Cliente não quis' });
  });

  it('pedido já enviado: sem "Incluir no pedido"', () => {
    const { r } = montar(false);
    expect(porRotulo(r.root, /^Incluir /)).toHaveLength(0);
  });

  it('nenhuma ruptura vendável: o bloco some', () => {
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<RupturasDoTrade rupturas={[]} motivos={motivos} modo="NADA" editavel incluindo={null} onMotivo={jest.fn()} onIncluir={jest.fn()} />);
    });
    expect(r.toJSON()).toBeNull();
  });
});
