// docs/161 — "Encerrar visita" do vendedor: ciente (AVISA/BLOQUEIA) e desfecho, e a aba Trade do pedido.

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => {
  const { View } = jest.requireActual('react-native');
  const Icone = () => <View />;
  Icone.glyphMap = {};
  return { MaterialCommunityIcons: Icone };
});
jest.mock('../../lib/uuid', () => ({ gerarUuidLocal: () => 'uuid-1' }));

import { useState } from 'react';
import { act, create, type ReactTestInstance } from 'react-test-renderer';
import type { AlertaAberto, CienteLocal, EncerramentoVisita, ModoCiente, PedidoDaVisita } from '../../lib/encerramentoVisita';
import { AbaTradePedido } from '../../screens/pedidoVenda/vendedor/AbaTradePedido';
import { EncerrarVisitaVendedor, type EtapaEncerramento } from './EncerrarVisitaVendedor';

function textos(raiz: ReactTestInstance): string {
  return raiz
    .findAll((n) => (n.type as unknown) === 'Text')
    .map((n) => (n.children as unknown[]).filter((c) => typeof c === 'string').join(''))
    .join(' | ');
}

// O Pressable mais próximo de um texto exato.
function tocar(raiz: ReactTestInstance, texto: string) {
  const alvo = raiz.findAll((n) => (n.type as unknown) === 'Text' && (n.children as unknown[]).join('') === texto)[0];
  if (!alvo) throw new Error(`Texto não encontrado: ${texto}\n${textos(raiz)}`);
  let n: ReactTestInstance | null = alvo;
  while (n && !n.props.onPress) n = n.parent;
  if (!n) throw new Error(`Sem toque: ${texto}`);
  act(() => n!.props.onPress());
}

function desabilitado(raiz: ReactTestInstance, texto: string): boolean {
  const alvo = raiz.findAll((n) => (n.type as unknown) === 'Text' && (n.children as unknown[]).join('') === texto)[0];
  let n: ReactTestInstance | null = alvo;
  while (n && !n.props.onPress) n = n.parent;
  return !!n?.props.disabled;
}

const produto = { id: 'molho', descricao: 'Molho 340 g', codigo_barras: null, codigo_externo: '20', preco_tabela: 9, desconto_maximo_pct: null, ativo: true, vendavel: true };
const base: Omit<AlertaAberto, 'id' | 'tipo'> = {
  tipo_registro: null, produto, vinculo: null, observacao: null, foto_url: null, promotor: 'Ana', visita_id: null, aberto_em: null,
  visita_em: '2026-12-05T10:00:00Z', expira_em: null, validade: null, dias_para_vencer: null, quantidade_gondola: null, quantidade_risco: null,
  ciente_por_mim: false, ciente_em: null,
};
const ruptura: AlertaAberto = { ...base, id: 'r1', tipo: 'RUPTURA' };
const preco: AlertaAberto = { ...base, id: 'r2', tipo: 'ALERTA', produto: null, tipo_registro: { id: 't', descricao: 'Preço', icone: null }, observacao: 'R$ 19,90' };

const semPedido = { estado: 'NENHUM', uuid: null, numero: null, itens: 0, total: 0, naFila: false, enviadoEm: null, rascunho: null, produtosNoPedido: new Set<string>() } as PedidoDaVisita;
const rascunho = { ...semPedido, estado: 'RASCUNHO', uuid: 'p', itens: 5, total: 2136.9, rascunho: { uuid: 'p', itens: 5, total: 2136.9 } } as PedidoDaVisita;

function Tela({ etapas, modo, pedido, onConcluir, onAbrirPedido }: { etapas: EtapaEncerramento[]; modo: ModoCiente; pedido: PedidoDaVisita; onConcluir: (e: EncerramentoVisita) => void; onAbrirPedido?: (a: 'trade' | null) => void }) {
  const [ciencias, setCiencias] = useState<CienteLocal[]>([]);
  return (
    <EncerrarVisitaVendedor
      visible
      etapas={etapas}
      lojaNome="Comercial Aleixo"
      alertas={[ruptura, preco]}
      modo={modo}
      pedido={pedido}
      motivos={[{ id: 'm1', descricao: 'Comprador ausente', ativo: true }]}
      ciencias={ciencias}
      onCiencias={setCiencias}
      minutos={40}
      textoAcoes="2 de 3"
      enviando={false}
      onCancelar={() => {}}
      onAbrirPedido={onAbrirPedido ?? (() => {})}
      onConcluir={onConcluir}
    />
  );
}

describe('Encerrar visita do vendedor', () => {
  it('BLOQUEIA: só continua com tudo resolvido; motivo e "Ciente de todas" resolvem; depois o desfecho', () => {
    const onConcluir = jest.fn();
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<Tela etapas={['CIENTE', 'DESFECHO']} modo="BLOQUEIA" pedido={semPedido} onConcluir={onConcluir} />);
    });
    const raiz = r.root;
    expect(textos(raiz)).toContain('Encerrar visita · etapa 1 de 2');
    expect(textos(raiz)).toContain('Sem pedido nesta visita. Por que não comprou?');
    expect(textos(raiz)).toContain('Prefiro iniciar o pedido');
    expect(desabilitado(raiz, 'Faltam 2 para continuar')).toBe(true);

    tocar(raiz, 'Cliente não quis');
    expect(desabilitado(raiz, 'Faltam 1 para continuar')).toBe(true);
    tocar(raiz, 'Ciente de todas');
    expect(textos(raiz)).toContain('2 de 2 resolvidas');
    tocar(raiz, 'Continuar');

    expect(textos(raiz)).toContain('Como terminou a visita?');
    expect(desabilitado(raiz, 'Encerrar visita')).toBe(true);
    tocar(raiz, 'Não vendeu');
    expect(textos(raiz)).toContain('Escolha o motivo');
    tocar(raiz, 'Comprador ausente');
    tocar(raiz, 'Encerrar visita');

    const enc = onConcluir.mock.calls[0][0] as EncerramentoVisita;
    expect(enc.ciencias.map((c) => [c.registroId, c.motivo])).toEqual([
      ['r1', 'Cliente não quis'],
      ['r2', null],
    ]);
    expect(enc.desfecho).toMatchObject({ tipo: 'NAO_VENDA', motivoNaoCompraId: 'm1', detalhe: 'Comprador ausente' });
  });

  it('AVISA: segue com pendência e registra; só a etapa de ciente encerra sem desfecho', () => {
    const onConcluir = jest.fn();
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<Tela etapas={['CIENTE']} modo="AVISA" pedido={semPedido} onConcluir={onConcluir} />);
    });
    tocar(r.root, 'Encerrar · 2 sem ciente');
    expect(onConcluir).toHaveBeenCalledWith({ ciencias: [], desfecho: null });
  });

  it('rascunho aberto: "Pedido emitido" trava, oferece enviar e avisa que o rascunho não será enviado', () => {
    const onAbrirPedido = jest.fn();
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<Tela etapas={['DESFECHO']} modo="DESLIGADO" pedido={rascunho} onConcluir={jest.fn()} onAbrirPedido={onAbrirPedido} />);
    });
    expect(desabilitado(r.root, 'Pedido emitido')).toBe(true);
    tocar(r.root, 'Continuar e enviar o pedido');
    expect(onAbrirPedido).toHaveBeenCalledWith(null);
    tocar(r.root, 'Só coleta');
    expect(textos(r.root)).toMatch(/não será enviado/);
    tocar(r.root, 'Cobrança');
    expect(desabilitado(r.root, 'Encerrar visita')).toBe(false);
  });
});

describe('Aba Trade do pedido', () => {
  it('ruptura vendável: "Incluir no pedido" vira "No pedido ✓"; outras são "para você saber"', () => {
    const onIncluir = jest.fn();
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<AbaTradePedido alertas={[ruptura, preco]} carregando={false} erro={false} noPedido={new Set()} incluindo={null} onIncluir={onIncluir} />);
    });
    expect(textos(r.root)).toContain('Faltando na gôndola');
    expect(textos(r.root)).toContain('Outras ocorrências');
    tocar(r.root, 'Incluir no pedido');
    expect(onIncluir).toHaveBeenCalledWith(ruptura);

    act(() => {
      r.update(<AbaTradePedido alertas={[ruptura, preco]} carregando={false} erro={false} noPedido={new Set(['molho'])} incluindo={null} onIncluir={onIncluir} />);
    });
    expect(textos(r.root)).toContain('No pedido ✓');
    expect(textos(r.root)).not.toContain('Incluir no pedido');
  });
});
