import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { buscarPedidoVenda } from '../../lib/api/pedidosVenda';
import { useAuth } from '../../lib/auth/AuthContext';
import { criticasDoPedido, esteiraDoPedido, tituloDoPedido, type TipoCritica } from '../../lib/esteiraPedido';
import { mensagemErroPedido } from '../../lib/pedidoVenda';
import { useEstaOnline } from '../../lib/network';
import type { NavegacaoPosVenda } from '../../navigation/rotasPosVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import { CompartilharPedido } from '../pedidoVenda/CompartilharPedido';
import { EsteiraPedido } from './EsteiraPedido';
import { AbasTicket, Aviso, Botao, Cartao, dataDeIso, dataHora, EstadoServidor, LinhaValor, moedaBR, quantidadeDoItem, Rodape, TopoTicket, ui } from './ui';

type Props = NativeStackScreenProps<NavegacaoPosVenda, 'AcompanhamentoPedido'>;
type Aba = 'detalhes' | 'itens' | 'faltas' | 'criticas';

const TOM_CRITICA: Record<TipoCritica, { cor: string; fundo: string }> = {
  INFO: { cor: cores.primariaEscura, fundo: cores.primariaClara },
  ALERTA: { cor: cores.acentoTexto, fundo: cores.acentoMedio },
  ERRO: { cor: cores.erroTexto, fundo: cores.erroFundo },
};

// Acompanhamento em esteira (docs/137 §5, Praxis #436, protótipo "Acompanhamento"). Só leitura: as ações
// que já existiam no pedido (cancelar, reenviar ao ERP) seguem no pedido completo, aberto por aqui.
export function AcompanhamentoPedidoScreen({ navigation, route }: Props) {
  const { pedidoId } = route.params;
  const { usuario } = useAuth();
  const online = useEstaOnline();
  const [aba, setAba] = useState<Aba>('detalhes');
  const [compartilhando, setCompartilhando] = useState(false);
  const query = useQuery({ queryKey: ['pedido-venda', pedidoId, 'acompanhamento'], queryFn: () => buscarPedidoVenda(pedidoId) });
  const pedido = query.data?.pedido_venda;
  const permissoes = query.data?.permissoes;

  // Orçamento tem tela própria.
  useEffect(() => {
    if (pedido?.orcamento && pedido.status === 'RASCUNHO') navigation.replace('Orcamento', { pedidoId });
  }, [pedido, pedidoId, navigation]);

  if (!pedido) {
    return (
      <View style={ui.tela}>
        <TopoTicket titulo="Pedido" onVoltar={() => navigation.goBack()} />
        {query.isLoading ? (
          <ActivityIndicator style={{ marginTop: espaco.xl }} size="large" color={cores.primaria} />
        ) : (
          <EstadoServidor online={online} mensagem={mensagemErroPedido(query.error, 'Não foi possível abrir o pedido.')} onTentar={() => void query.refetch()} />
        )}
      </View>
    );
  }

  const esteira = esteiraDoPedido(pedido);
  const criticas = criticasDoPedido(pedido.historico);
  const itens = pedido.itens ?? [];
  const erp = pedido.erp;
  const numero = [pedido.numero ? `App ${pedido.numero.toLocaleString('pt-BR')}` : null, erp?.numero_pedido ? `ERP ${erp.numero_pedido}` : null].filter(Boolean).join(' · ');
  const previsao = pedido.previsao_entrega ?? erp?.pedido?.data_previsao_entrega ?? null;
  const faturadoTexto = erp?.pedido?.faturado_em ? `em ${dataDeIso(erp.pedido.faturado_em)}` : esteira.faturado ? 'sim' : 'ainda não';
  const rascunho = pedido.status === 'RASCUNHO';

  return (
    <View style={ui.tela}>
      <TopoTicket
        titulo={tituloDoPedido(pedido)}
        sub={`${pedido.ponto_venda?.fantasia ?? '—'} · ${moedaBR(pedido.total)}`}
        onVoltar={() => navigation.goBack()}
        rotuloVoltar="Voltar aos pedidos"
      >
        <EsteiraPedido esteira={esteira} />
        <AbasTicket
          abas={[
            { id: 'detalhes', nome: 'Detalhes' },
            { id: 'itens', nome: `Itens (${itens.length})` },
            { id: 'faltas', nome: 'Faltas e cortes' },
            { id: 'criticas', nome: criticas.length ? `Críticas (${criticas.length})` : 'Críticas' },
          ]}
          ativa={aba}
          onEscolher={setAba}
        />
      </TopoTicket>

      <ScrollView contentContainerStyle={ui.corpo}>
        {aba === 'detalhes' && (
          <>
            <Cartao>
              {!!numero && <LinhaValor primeira rotulo="Número" valor={numero} />}
              <LinhaValor primeira={!numero} rotulo="Emissão" valor={dataHora(pedido.created_at)} />
              {(pedido.plano_pagamento || pedido.cobranca) && (
                <LinhaValor rotulo="Condição" valor={[pedido.plano_pagamento?.descricao, pedido.cobranca?.descricao].filter(Boolean).join(' · ')} />
              )}
              {!!pedido.filial && <LinhaValor rotulo="Filial" valor={pedido.filial.nome} />}
              {!!pedido.tipo_venda && <LinhaValor rotulo="Tipo de venda" valor={pedido.tipo_venda.descricao} />}
              {!!previsao && <LinhaValor rotulo="Previsão de entrega" valor={dataDeIso(previsao)} />}
              {!!pedido.vendedor && <LinhaValor rotulo="Vendedor" valor={pedido.vendedor.nome} />}
            </Cartao>
            <Cartao>
              <LinhaValor primeira rotulo="Pedido" valor={moedaBR(pedido.total)} />
              <LinhaValor rotulo="Faturado" valor={faturadoTexto} />
              {!!erp?.pedido?.numero_nf && <LinhaValor rotulo="Nota fiscal" valor={erp.pedido.numero_nf} />}
              {!!erp?.pedido?.entregue_em && <LinhaValor rotulo="Entregue" valor={dataHora(erp.pedido.entregue_em)} />}
            </Cartao>
            <Botao
              tipo="secundario"
              icone="file-document-outline"
              titulo={rascunho ? 'Continuar o rascunho' : 'Abrir o pedido completo'}
              onPress={() => navigation.navigate('PedidoVenda', { pedidoId })}
            />
          </>
        )}

        {aba === 'itens' &&
          (itens.length === 0 ? (
            <Text style={s.vazio}>Nenhum item.</Text>
          ) : (
            <Cartao>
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
          ))}

        {aba === 'faltas' && (
          <View style={{ gap: espaco.md }}>
            {!esteira.faturado && <Aviso texto="O pedido ainda não foi faturado. Faltas e cortes aparecem aqui depois do faturamento." />}
            <Aviso
              icone="database-off-outline"
              tom="neutro"
              texto="O ERP ainda não manda ao Horus o que foi faturado item a item. Quando mandar, cada falta e cada corte aparecem aqui, com a quantidade pedida, a faturada e o valor que ficou fora."
            />
          </View>
        )}

        {aba === 'criticas' &&
          (criticas.length === 0 ? (
            <Text style={s.vazio}>{erp?.situacao ? 'Nenhuma mensagem do ERP até agora.' : 'Esta empresa não recebe mensagens do ERP pelo Horus.'}</Text>
          ) : (
            <Cartao>
              {criticas.map((c, n) => (
                <View key={c.id} style={[s.critica, n > 0 && s.divisor]}>
                  <View style={[s.tipo, { backgroundColor: TOM_CRITICA[c.tipo].fundo }]}>
                    <Text style={[s.tipoTexto, { color: TOM_CRITICA[c.tipo].cor }]}>{c.tipo === 'INFO' ? 'Info' : c.tipo === 'ALERTA' ? 'Alerta' : 'Erro'}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.criticaTexto}>{c.texto}</Text>
                    <Text style={s.itemSub}>{dataHora(c.quando)}</Text>
                  </View>
                </View>
              ))}
            </Cartao>
          ))}
      </ScrollView>

      <Rodape>
        <View style={{ flexDirection: 'row', gap: espaco.sm }}>
          {permissoes?.duplicar !== false && (
            <Botao icone="content-copy" titulo="Duplicar pedido" tipo={rascunho ? 'secundario' : 'principal'} onPress={() => navigation.navigate('DuplicarPedido', { pedidoId })} />
          )}
          <Botao icone="share-variant-outline" titulo="Enviar espelho" tipo="secundario" onPress={() => setCompartilhando(true)} />
        </View>
        {!online && (
          <View style={s.offline}>
            <MaterialCommunityIcons name="cloud-off-outline" size={14} color={cores.acentoTexto} />
            <Text style={s.offlineTexto}>Sem conexão: duplicar e o espelho em PDF precisam de internet.</Text>
          </View>
        )}
      </Rodape>

      <CompartilharPedido visivel={compartilhando} pedido={pedido} empresa={usuario?.empresa?.nome_fantasia} onFechar={() => setCompartilhando(false)} />
    </View>
  );
}

const s = StyleSheet.create({
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center', padding: espaco.lg },
  item: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingVertical: espaco.md },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  itemNome: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  itemSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  itemTotal: { ...tipografia.destaque, fontSize: 14, color: cores.texto, fontVariant: ['tabular-nums'] },
  critica: { flexDirection: 'row', gap: espaco.md, paddingVertical: espaco.md, alignItems: 'flex-start' },
  tipo: { borderRadius: raio.sm, paddingHorizontal: 6, paddingVertical: 2, minWidth: 48, alignItems: 'center' },
  tipoTexto: { fontSize: 11, fontWeight: '800' },
  criticaTexto: { ...tipografia.corpoSecundario, color: cores.texto },
  offline: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  offlineTexto: { fontSize: 12, color: cores.acentoTexto, flex: 1 },
});
