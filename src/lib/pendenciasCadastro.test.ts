// docs/194 §4 — pendências de cadastro no Início: desligado fica como antes; ligado junta pelo tom.
import type { Pendencia } from './painelVendedor';
import { linhasDePendencias, tituloDoBloco, type PendenciaCadastro, type PendenciasCadastro } from './pendenciasCadastro';

const pedido = (chave: string, tom: Pendencia['tom']): Pendencia => ({ chave, pedidoId: chave, cliente: chave, texto: '', selo: '', tom, destino: 'acompanhar', ordem: 0 });
const cadastro = (chave: string, tom: PendenciaCadastro['tom']): PendenciaCadastro => ({
  chave, tipo: 'CLIENTE_NOVO', cliente: chave, cliente_id: null, texto: '', selo: '', tom, destino: { tela: 'MapaClientes' }, em: null,
});
const resposta = (itens: PendenciaCadastro[], ligado = true): PendenciasCadastro => ({ ligado, recursos: { cliente_novo: true, limite: true, localizacao: true }, itens });

test('desligado, sem resposta ou API antiga: só os pedidos, no máximo 5, na ordem de antes', () => {
  const pedidos = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((c) => pedido(c, 'info'));
  for (const r of [undefined, null, resposta([cadastro('c1', 'erro')], false)]) {
    expect(linhasDePendencias(pedidos, r).map((l) => l.item.chave)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
  }
  expect(tituloDoBloco(false)).toEqual({ titulo: 'Pedidos com pendência', acao: 'Ver todos' });
});

test('ligado: junta pelo tom (erro primeiro), pedido antes no empate, até 8 linhas', () => {
  const pedidos = [pedido('p-info', 'info'), pedido('p-erro', 'erro')];
  const r = resposta([cadastro('c-neutro', 'neutro'), cadastro('c-erro', 'erro'), cadastro('c-atencao', 'atencao'), cadastro('c-info', 'info')]);
  const linhas = linhasDePendencias(pedidos, r);
  expect(linhas.map((l) => `${l.origem}:${l.item.chave}`)).toEqual([
    'pedido:p-erro', 'cadastro:c-erro', 'cadastro:c-atencao', 'pedido:p-info', 'cadastro:c-info', 'cadastro:c-neutro',
  ]);
  const muitos = linhasDePendencias(Array.from({ length: 6 }, (_, i) => pedido(`p${i}`, 'info')), resposta(Array.from({ length: 6 }, (_, i) => cadastro(`c${i}`, 'neutro'))));
  expect(muitos).toHaveLength(8);
  expect(tituloDoBloco(true)).toEqual({ titulo: 'Pendências', acao: 'Ver pedidos' });
});
