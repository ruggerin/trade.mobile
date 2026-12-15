import type { AcaoAssistente, ItemRascunho } from './api/assistente';
import {
  acoesValidas,
  cartoesConhecidos,
  chaveConversa,
  conversaDoDia,
  destinoDaAcao,
  historicoParaEnvio,
  partesDoTexto,
  rascunhoDoCartao,
  telaDoEstado,
  textoFonte,
  textoQuantosItens,
  textoRodapeFonte,
  type MensagemConversa,
} from './assistente';

// docs/171: montagem das ações e do rascunho do pedido que o assistente sugere.

const produto = (id: string, descricao: string, preco: number) => ({ id, descricao, codigo_barras: null, codigo_externo: id.toUpperCase(), preco_tabela: preco, desconto_maximo_pct: null });

const ITENS: ItemRascunho[] = [
  { produto: produto('arroz', 'Arroz Tipo 1 5kg', 24.9), quantidade: 22, detalhe: 'Costuma levar 20 un. (+10%)' },
  { produto: produto('feijao', 'Feijão Carioca 1kg', 8.5), quantidade: 24, detalhe: null },
  { produto: produto('oleo', 'Óleo de Soja 900 ml', 7.2), quantidade: 0, detalhe: null },
];

describe('rascunho do pedido a partir do cartão de produtos', () => {
  it('leva os itens no formato do "Repetir a última compra", sem o detalhe do assistente', () => {
    expect(rascunhoDoCartao(ITENS)).toEqual([
      { produto: produto('arroz', 'Arroz Tipo 1 5kg', 24.9), quantidade: 22 },
      { produto: produto('feijao', 'Feijão Carioca 1kg', 8.5), quantidade: 24 },
    ]);
  });

  it('só os marcados, e quantidade zero fica de fora', () => {
    expect(rascunhoDoCartao(ITENS, new Set(['feijao', 'oleo'])).map((i) => i.produto.id)).toEqual(['feijao']);
    expect(rascunhoDoCartao(ITENS, new Set())).toEqual([]);
  });

  it('não muda o cartão (o vendedor pode marcar de novo)', () => {
    const copia = rascunhoDoCartao(ITENS);
    copia[0].produto.descricao = 'mexido';
    expect(ITENS[0].produto.descricao).toBe('Arroz Tipo 1 5kg');
  });

  it('quantidade fracionada fica com 3 casas', () => {
    expect(rascunhoDoCartao([{ ...ITENS[0], quantidade: 2.50049 }])[0].quantidade).toBe(2.5);
  });

  it('texto do botão', () => {
    expect(textoQuantosItens(1)).toBe('1 item');
    expect(textoQuantosItens(4)).toBe('4 itens');
  });
});

describe('ações do assistente', () => {
  const acoes: AcaoAssistente[] = [
    { tipo: 'iniciar_visita', rotulo: 'Iniciar visita', ponto_venda_id: 'pv-1', cliente: 'Mercado Silva' },
    { tipo: 'abrir_cliente', rotulo: 'Abrir cliente', ponto_venda_id: 'pv-1', cliente: 'Mercado Silva' },
    { tipo: 'abrir_tela', rotulo: 'Ver minhas metas', tela: 'Metas' },
    { tipo: 'abrir_tela', rotulo: 'Tela nova', tela: 'TelaQueNaoExiste' },
    { tipo: 'abrir_tela', rotulo: 'Ver metas de novo', tela: 'Metas' },
    { tipo: 'pedir_limite', rotulo: 'Pedir limite de crédito', ponto_venda_id: 'pv-1', cliente: 'Mercado Silva' },
  ];

  it('cada ação leva a uma tela que já existe', () => {
    expect(acoes.map(destinoDaAcao)).toEqual([
      { tipo: 'visita', clienteId: 'pv-1' },
      { tipo: 'cliente', clienteId: 'pv-1' },
      { tipo: 'tela', tela: 'Metas' },
      null,
      { tipo: 'tela', tela: 'Metas' },
      { tipo: 'limite', clienteId: 'pv-1' },
    ]);
  });

  it('descarta tela desconhecida e botão repetido', () => {
    expect(acoesValidas(acoes).map((a) => a.rotulo)).toEqual(['Iniciar visita', 'Abrir cliente', 'Ver minhas metas', 'Pedir limite de crédito']);
  });

  it('cartão de tipo novo (servidor mais novo) não quebra a tela', () => {
    const cartoes = [{ tipo: 'recusa', rotulo: 'Fora do que posso ver' }, { tipo: 'grafico_novo' }] as never;
    expect(cartoesConhecidos(cartoes)).toEqual([{ tipo: 'recusa', rotulo: 'Fora do que posso ver' }]);
  });
});

describe('conversa do dia', () => {
  const msg = (papel: 'usuario' | 'assistente', texto: string, erro = false): MensagemConversa => ({
    id: texto,
    papel,
    texto,
    em: '2026-12-15T13:40:00Z',
    ...(erro ? { erro: { estado: 'sem_internet' as const, mensagem: 'sem rede' } } : {}),
  });

  it('guarda por usuário e assunto, e some no dia seguinte', () => {
    expect(chaveConversa(7)).toBe('assistente:conversa:7:inicio');
    expect(chaveConversa(7, 'pv-1')).toBe('assistente:conversa:7:pv-1');
    const guardada = { dia: '2026-12-15', mensagens: [msg('usuario', 'oi')] };
    expect(conversaDoDia(guardada, '2026-12-15')).toHaveLength(1);
    expect(conversaDoDia(guardada, '2026-12-16')).toEqual([]);
    expect(conversaDoDia(null, '2026-12-16')).toEqual([]);
  });

  it('histórico sem as falas que deram erro e só as últimas 12', () => {
    const mensagens = [msg('usuario', 'pergunta sem rede', true), ...Array.from({ length: 14 }, (_, i) => msg(i % 2 ? 'assistente' : 'usuario', `fala ${i}`))];
    const h = historicoParaEnvio(mensagens);
    expect(h).toHaveLength(12);
    expect(h[0]).toEqual({ papel: 'usuario', texto: 'fala 2' });
    expect(h.some((f) => f.texto === 'pergunta sem rede')).toBe(false);
  });
});

describe('textos', () => {
  const agora = new Date(2026, 11, 15, 10, 0);

  it('hora dos dados', () => {
    expect(textoFonte(new Date(2026, 11, 15, 9, 40).toISOString(), agora)).toBe('dados de 09:40');
    expect(textoFonte(new Date(2026, 11, 14, 18, 5).toISOString(), agora)).toBe('dados de ontem, 18:05');
    expect(textoFonte(new Date(2026, 11, 12, 9, 40).toISOString(), agora)).toBe('dados de 12/12, 09:40');
    expect(textoFonte(null, agora)).toBe('dados do Horus');
  });

  it('rodapé da fonte', () => {
    expect(textoRodapeFonte({ fontes: ['títulos em aberto vindos do ERP', 'carteira priorizada'], fonte_em: new Date(2026, 11, 15, 9, 40).toISOString() }, agora)).toBe(
      'Fonte: Títulos em aberto vindos do ERP, carteira priorizada, dados de 09:40.',
    );
    expect(textoRodapeFonte({ fontes: [], fonte_em: null }, agora)).toBeNull();
  });

  it('negrito', () => {
    expect(partesDoTexto('Faltam **R$ 161.260** para a meta.')).toEqual([
      { texto: 'Faltam ', negrito: false },
      { texto: 'R$ 161.260', negrito: true },
      { texto: ' para a meta.', negrito: false },
    ]);
    expect(partesDoTexto('sem destaque')).toEqual([{ texto: 'sem destaque', negrito: false }]);
  });

  it('estados do protótipo', () => {
    expect(telaDoEstado('sem_internet', 'x')).toMatchObject({ titulo: 'O assistente precisa de internet', botao: 'tentar', secundario: 'carteira' });
    expect(telaDoEstado('teto', 'x')).toMatchObject({ titulo: 'O limite de uso deste mês acabou', botao: 'avisar_gestor', secundario: 'inicio' });
    expect(telaDoEstado('avisar_gestor', 'x').botao).toBe('avisar_gestor');
    expect(telaDoEstado('tentar_de_novo', 'x').botao).toBe('tentar');
    expect(telaDoEstado('desligado', 'x').botao).toBe('inicio');
  });
});
