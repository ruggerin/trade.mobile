import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { buscarPedidoVenda } from '../../lib/api/pedidosVenda';
import { transformarEmPedido } from '../../lib/api/posVendaPedido';
import { useAuth } from '../../lib/auth/AuthContext';
import { diasParaVencer, seloOrcamento, tituloDoPedido } from '../../lib/esteiraPedido';
import { useEstaOnline } from '../../lib/network';
import { mensagemErroPedido } from '../../lib/pedidoVenda';
import type { NavegacaoPosVenda } from '../../navigation/rotasPosVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import { CompartilharPedido } from '../pedidoVenda/CompartilharPedido';
import { Aviso, Botao, Cartao, dataDeIso, dataHora, EstadoServidor, LinhaValor, moedaBR, quantidadeDoItem, Rodape, Selo, TopoTicket, ui } from './ui';

type Props = NativeStackScreenProps<NavegacaoPosVenda, 'Orcamento'>;

// Orçamento (docs/137 §5, docs/136, protótipo "Orcamento"): RASCUNHO marcado que nunca vai ao ERP.
// "Transformar em pedido" recalcula no servidor e mostra o que mudou; precisa de internet.
export function OrcamentoScreen({ navigation, route }: Props) {
  const { pedidoId } = route.params;
  const { usuario } = useAuth();
  const online = useEstaOnline();
  const queryClient = useQueryClient();
  const [compartilhando, setCompartilhando] = useState(false);
  const [transformando, setTransformando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['pedido-venda', pedidoId, 'acompanhamento'], queryFn: () => buscarPedidoVenda(pedidoId) });
  const pedido = query.data?.pedido_venda;
  const permissoes = query.data?.permissoes;

  // Já virou pedido (aqui ou no admin): abre o acompanhamento.
  useEffect(() => {
    if (pedido && !(pedido.orcamento && pedido.status === 'RASCUNHO')) navigation.replace('AcompanhamentoPedido', { pedidoId });
  }, [pedido, pedidoId, navigation]);

  if (!pedido) {
    return (
      <View style={ui.tela}>
        <TopoTicket titulo="Orçamento" onVoltar={() => navigation.goBack()} />
        {query.isLoading ? (
          <ActivityIndicator style={{ marginTop: espaco.xl }} size="large" color={cores.primaria} />
        ) : (
          <EstadoServidor online={online} mensagem={mensagemErroPedido(query.error, 'Não foi possível abrir o orçamento.')} onTentar={() => void query.refetch()} />
        )}
      </View>
    );
  }

  const selo = seloOrcamento(pedido);
  const dias = diasParaVencer(pedido.orcamento_validade);
  const vencido = pedido.orcamento_vencido === true || (dias !== null && dias < 0);
  const itens = pedido.itens ?? [];
  const criado = dataHora(pedido.created_at).slice(0, 5);
  const espelho = (pedido.historico ?? []).filter((h) => h.acao === 'ESPELHO_COMPARTILHADO').pop();
  const validadeDias = pedido.orcamento_validade ? diasParaVencer(pedido.orcamento_validade, new Date(pedido.created_at)) : null;
  const podeTransformar = permissoes?.transformar_em_pedido !== false;

  async function transformar() {
    if (!pedido || transformando) return;
    if (!online) {
      setErro('Sem conexão. Transformar em pedido precisa de internet: o servidor confere preço e estoque de hoje.');
      return;
    }
    setErro(null);
    setTransformando(true);
    try {
      const resposta = await transformarEmPedido(pedido.id);
      void queryClient.invalidateQueries({ queryKey: ['pedido-venda', pedidoId] });
      navigation.replace('OQueMudou', {
        origem: 'orcamento',
        pedido: resposta.pedido_venda,
        mudancas: resposta.mudancas,
        anterior: { titulo: tituloDoPedido(pedido), cliente: pedido.ponto_venda?.fantasia ?? '—', total: pedido.total, itens: itens.length, criadoEm: pedido.created_at },
      });
    } catch (e) {
      setErro(mensagemErroPedido(e, 'Não foi possível transformar em pedido.'));
    } finally {
      setTransformando(false);
    }
  }

  return (
    <View style={ui.tela}>
      <TopoTicket
        titulo={pedido.ponto_venda?.fantasia ?? 'Orçamento'}
        sub={`${tituloDoPedido(pedido)} · feito em ${criado}`}
        onVoltar={() => navigation.goBack()}
        rotuloVoltar="Voltar aos pedidos"
        direita={
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={s.totalRotulo}>Total</Text>
            <Text style={s.total}>{moedaBR(pedido.total)}</Text>
          </View>
        }
      >
        <View style={s.selos}>
          <Selo texto={pedido.orcamento_validade && !vencido ? `${selo.texto} (${dataDeIso(pedido.orcamento_validade).slice(0, 5)})` : selo.texto} tom={selo.tom} />
          <View style={s.seloErp}>
            <Text style={s.seloErpTexto}>Não foi para o ERP</Text>
          </View>
        </View>
      </TopoTicket>

      <ScrollView contentContainerStyle={ui.corpo}>
        <Cartao>
          <LinhaValor primeira rotulo="Condição" valor={[pedido.plano_pagamento?.descricao, pedido.cobranca?.descricao].filter(Boolean).join(' · ') || 'Padrão do cliente'} />
          {!!pedido.filial && <LinhaValor rotulo="Filial" valor={pedido.filial.nome} />}
          <LinhaValor
            rotulo="Validade"
            valor={pedido.orcamento_validade ? `${validadeDias !== null && validadeDias >= 0 ? `${validadeDias} dias (${criado} a ${dataDeIso(pedido.orcamento_validade).slice(0, 5)})` : dataDeIso(pedido.orcamento_validade)}` : '—'}
          />
          <LinhaValor rotulo="Espelho enviado" valor={espelho ? dataHora(espelho.created_at) : 'ainda não'} />
        </Cartao>

        <Cartao titulo={`Itens (${itens.length})`}>
          {itens.map((i, n) => (
            <View key={i.id} style={[s.item, n > 0 && s.divisor]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.itemNome} numberOfLines={2}>
                  {i.produto?.descricao ?? 'Produto'}
                </Text>
                <Text style={s.itemSub}>
                  {quantidadeDoItem(i.quantidade, i.fator_embalagem)} × {moedaBR(i.preco)}
                </Text>
              </View>
              <Text style={s.itemTotal}>{moedaBR(i.subtotal)}</Text>
            </View>
          ))}
        </Cartao>

        <Aviso
          texto={
            vencido
              ? 'O orçamento venceu. Ao transformar em pedido, os preços voltam para a tabela de hoje e você vê o que mudou antes de abrir o pedido.'
              : 'Ao transformar em pedido, o preço combinado é mantido; estoque, catálogo e preço mínimo são conferidos pela regra de hoje e você vê o que mudou.'
          }
        />
        {!!erro && <Aviso tom="erro" icone="alert-circle-outline" texto={erro} />}
      </ScrollView>

      <Rodape>
        {podeTransformar && <Botao titulo="Transformar em pedido" icone="cart-arrow-right" onPress={() => void transformar()} ocupado={transformando} />}
        <View style={{ flexDirection: 'row', gap: espaco.sm }}>
          <Botao tipo="secundario" titulo="Enviar espelho" onPress={() => setCompartilhando(true)} />
          {permissoes?.editar !== false && <Botao tipo="secundario" titulo="Editar" onPress={() => navigation.navigate('PedidoVenda', { pedidoId })} />}
          {permissoes?.duplicar !== false && <Botao tipo="secundario" titulo="Duplicar" onPress={() => navigation.navigate('DuplicarPedido', { pedidoId })} />}
        </View>
      </Rodape>

      <CompartilharPedido visivel={compartilhando} pedido={pedido} empresa={usuario?.empresa?.nome_fantasia} onFechar={() => setCompartilhando(false)} />
    </View>
  );
}

const s = StyleSheet.create({
  totalRotulo: { fontSize: 11, color: cores.ticketTextoSecundario },
  total: { ...tipografia.destaque, color: cores.ticketTexto, fontVariant: ['tabular-nums'] },
  selos: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm, paddingBottom: espaco.sm },
  seloErp: { borderRadius: raio.pill, paddingHorizontal: espaco.sm, paddingVertical: 3, borderWidth: 1, borderColor: cores.ticketChipBorda },
  seloErpTexto: { ...tipografia.legenda, fontSize: 11.5, color: cores.ticketTexto },
  item: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingVertical: espaco.md },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  itemNome: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  itemSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  itemTotal: { ...tipografia.destaque, fontSize: 14, color: cores.texto, fontVariant: ['tabular-nums'] },
});
