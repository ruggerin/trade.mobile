import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { buscarPedidoSemVisitaPermitido, buscarPedidoVendaSimilares } from '../../lib/api/parametros';
import { buscarAcompanhamentoErp, buscarPedidoVenda, type UltimaCompra } from '../../lib/api/pedidosVenda';
import { buscarPontoVenda } from '../../lib/api/pontosVenda';
import { destinoIniciarPedido, rotaExiste } from '../../lib/navegacaoVendedor';
import { useAuth } from '../../lib/auth/AuthContext';
import { criticasDoPedido, esteiraDoPedido, tituloDoPedido, type TipoCritica } from '../../lib/esteiraPedido';
import { acompanhamentoTemCorte, criticasDoAcompanhamento, itensDaAbaFaltas, quantidadeErp, SELO_SITUACAO_ITEM, textoItensComCorte, type CriticaComProduto } from '../../lib/faltasCortes';
import type { AcompanhamentoErpPedido, ItemAcompanhamentoErp } from '../../types/api';
import { mensagemErroPedido } from '../../lib/pedidoVenda';
import { useEstaOnline } from '../../lib/network';
import type { NavegacaoPosVenda } from '../../navigation/rotasPosVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import { CompartilharPedido } from '../pedidoVenda/CompartilharPedido';
import { itensCortados } from '../pedidoVenda/similares';
import { EsteiraPedido } from './EsteiraPedido';
import { FolhaPedidoComSimilares } from './FolhaPedidoComSimilares';
import { AbasTicket, Aviso, Botao, Cartao, dataDeIso, dataHora, EstadoServidor, LinhaValor, moedaBR, quantidadeDoItem, Rodape, Selo, TopoTicket, ui } from './ui';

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
  const [comSimilares, setComSimilares] = useState(false);
  const [abrindoPedido, setAbrindoPedido] = useState(false);
  // "Emitir pedido com similares" (docs/193 §4): só com PEDIDO_VENDA_SIMILARES ligado.
  const similaresQuery = useQuery({ queryKey: ['pedido-venda-similares'], queryFn: buscarPedidoVendaSimilares });
  const semVisitaQuery = useQuery({ queryKey: ['pedido-sem-visita-permitido', usuario?.id], queryFn: () => buscarPedidoSemVisitaPermitido(usuario) });
  const query = useQuery({ queryKey: ['pedido-venda', pedidoId, 'acompanhamento'], queryFn: () => buscarPedidoVenda(pedidoId) });
  const pedido = query.data?.pedido_venda;
  const permissoes = query.data?.permissoes;
  // Faltas, cortes e críticas do ERP (docs/141 §5, docs/152). Rascunho e orçamento não foram ao ERP.
  const comErp = !!pedido && pedido.status !== 'RASCUNHO';
  const acompQuery = useQuery({
    queryKey: ['pedido-venda', pedidoId, 'acompanhamento-erp'],
    queryFn: () => buscarAcompanhamentoErp(pedidoId),
    enabled: comErp,
  });
  const acomp = comErp ? acompQuery.data : undefined;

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
  // Sem a leitura do acompanhamento (erro), as críticas seguem só do histórico, como antes.
  const criticas: CriticaComProduto[] = acomp ? criticasDoAcompanhamento(pedido.historico, acomp.criticas) : criticasDoPedido(pedido.historico);
  const comCorte = acompanhamentoTemCorte(acomp);
  const itens = pedido.itens ?? [];
  const erp = pedido.erp;
  const numero = [pedido.numero ? `App ${pedido.numero.toLocaleString('pt-BR')}` : null, erp?.numero_pedido ? `ERP ${erp.numero_pedido}` : null].filter(Boolean).join(' · ');
  const previsao = pedido.previsao_entrega ?? erp?.pedido?.data_previsao_entrega ?? null;
  const faturadoTexto = erp?.pedido?.faturado_em ? `em ${dataDeIso(erp.pedido.faturado_em)}` : esteira.faturado ? 'sim' : 'ainda não';
  const rascunho = pedido.status === 'RASCUNHO';
  const cortados = similaresQuery.data && pedido.ponto_venda ? itensCortados(acomp) : [];
  const loja = pedido.ponto_venda;

  // O pedido novo nasce com os similares. Onde a empresa exige a visita, abre o check-in e os itens
  // seguem para o pedido da visita (como o "Repetir este pedido" da ficha, docs/171 §5).
  async function emitirComSimilares(repetirItens: UltimaCompra['itens']) {
    if (!loja || repetirItens.length === 0) return;
    const destino = destinoIniciarPedido(semVisitaQuery.data);
    if (destino === 'PedidoVenda' || !rotaExiste(navigation as never, 'PontoVendaCheckin')) {
      setComSimilares(false);
      navigation.navigate('PedidoVenda', { pontoVenda: { id: loja.id, fantasia: loja.fantasia }, repetirItens });
      return;
    }
    setAbrindoPedido(true);
    try {
      const pontoVenda = await buscarPontoVenda(loja.id);
      setComSimilares(false);
      (navigation as never as { navigate: (r: string, p: object) => void }).navigate('PontoVendaCheckin', { pontoVenda, pedidoInicial: { repetirItens } });
    } catch (e) {
      Alert.alert('Não deu para abrir a visita', mensagemErroPedido(e, 'Confira a internet e tente de novo.'));
    } finally {
      setAbrindoPedido(false);
    }
  }

  return (
    <View style={ui.tela}>
      <TopoTicket
        titulo={tituloDoPedido(pedido)}
        sub={`${pedido.ponto_venda?.fantasia ?? '—'} · ${moedaBR(pedido.total)}`}
        onVoltar={() => navigation.goBack()}
        rotuloVoltar="Voltar aos pedidos"
      >
        <EsteiraPedido
          esteira={esteira}
          corte={acomp && comCorte ? { texto: `Ficou fora: ${moedaBR(acomp.resumo.valor_cortado)} · ${textoItensComCorte(acomp)}`, onAbrir: () => setAba('faltas') } : null}
        />
        <AbasTicket
          abas={[
            { id: 'detalhes', nome: 'Detalhes' },
            { id: 'itens', nome: `Itens (${itens.length})` },
            { id: 'faltas', nome: acomp && acomp.resumo.itens_com_corte > 0 ? `Faltas e cortes (${acomp.resumo.itens_com_corte})` : 'Faltas e cortes' },
            { id: 'criticas', nome: criticas.length ? `Críticas (${criticas.length})` : 'Críticas' },
          ]}
          ativa={aba}
          onEscolher={setAba}
        />
      </TopoTicket>

      <ScrollView contentContainerStyle={ui.corpo}>
        {aba === 'criticas' && comErp && acompQuery.isError && (
          <Aviso tom="neutro" icone="cloud-alert-outline" texto="Não foi possível buscar as críticas do ERP no servidor. Abaixo, só o que está no histórico do pedido." />
        )}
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
              {!!acomp && comCorte && <LinhaValor rotulo="Ficou fora (cortes)" valor={`${moedaBR(acomp.resumo.valor_cortado)} · ${textoItensComCorte(acomp)}`} />}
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
          <AbaFaltas
            acomp={acomp}
            carregando={comErp && acompQuery.isLoading}
            falhou={comErp && acompQuery.isError}
            onTentar={() => void acompQuery.refetch()}
            faturado={esteira.faturado}
            semErp={!erp?.situacao}
          />
        )}
        {aba === 'faltas' && cortados.length > 0 && (
          <Botao icone="swap-horizontal" titulo="Emitir pedido com similares" onPress={() => setComSimilares(true)} />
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
                    {!!c.produto && <Text style={s.itemSub}>Produto: {c.produto}</Text>}
                    <Text style={s.itemSub}>{c.quando ? dataHora(c.quando) : '—'}</Text>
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

      {cortados.length > 0 && loja && (
        <FolhaPedidoComSimilares
          visivel={comSimilares}
          cortados={cortados}
          contexto={{ pontoVendaId: loja.id, planoId: pedido.plano_pagamento?.id ?? null, filialId: pedido.filial?.id ?? null }}
          ocupado={abrindoPedido}
          onEmitir={(itens) => void emitirComSimilares(itens)}
          onFechar={() => setComSimilares(false)}
        />
      )}

      <CompartilharPedido visivel={compartilhando} pedido={pedido} empresa={usuario?.empresa?.nome_fantasia} onFechar={() => setCompartilhando(false)} />
    </View>
  );
}

// Aba "Faltas e cortes" (docs/152): por item, pedido × atendido × faturado × ficou fora, situação, motivo
// e a NF quando o usuário pode ver. Sem retorno do ERP, o estado vazio honesto (nada inventado).
function AbaFaltas({ acomp, carregando, falhou, onTentar, faturado, semErp }: {
  acomp: AcompanhamentoErpPedido | undefined;
  carregando: boolean;
  falhou: boolean;
  onTentar: () => void;
  faturado: boolean;
  semErp: boolean;
}) {
  if (carregando) return <ActivityIndicator style={{ marginTop: espaco.xl }} size="large" color={cores.primaria} />;
  if (falhou) {
    return (
      <View style={{ gap: espaco.md }}>
        <Aviso tom="neutro" icone="cloud-alert-outline" texto="Não foi possível buscar as faltas e cortes no servidor." />
        <Botao tipo="secundario" icone="refresh" titulo="Tentar de novo" onPress={onTentar} />
      </View>
    );
  }
  if (!acomp || !acomp.tem_retorno_itens) {
    if (semErp) return <Text style={s.vazio}>Esta empresa não recebe do ERP o que foi atendido de cada item.</Text>;
    return (
      <View style={{ gap: espaco.md }}>
        {!faturado && <Aviso texto="Faltas e cortes aparecem aqui quando o ERP informar o que atendeu de cada item, normalmente depois da importação ou do faturamento." />}
        <Aviso
          icone="database-off-outline"
          tom="neutro"
          texto="O ERP ainda não mandou ao Horus o que atendeu de cada item deste pedido. Quando mandar, cada falta e cada corte aparecem aqui, com a quantidade pedida, a atendida, a faturada e o valor que ficou fora."
        />
      </View>
    );
  }

  const itens = itensDaAbaFaltas(acomp);
  const algumFaturado = acomp.itens.some((i) => i.quantidade_faturada !== null);
  return (
    <View style={{ gap: espaco.md }}>
      <Cartao>
        <LinhaValor primeira rotulo="Pedido" valor={moedaBR(acomp.resumo.valor_pedido)} />
        <LinhaValor rotulo="Ficou fora" valor={moedaBR(acomp.resumo.valor_cortado)} />
        <LinhaValor rotulo="Itens com corte" valor={textoItensComCorte(acomp)} />
      </Cartao>
      {!algumFaturado && <Aviso texto="Ainda sem nota fiscal: o atendido é o que o ERP tem hoje no pedido dele e pode mudar até o faturamento." />}
      <Cartao titulo="Item a item (em unidades)">
        {itens.map((i, n) => (
          <LinhaFalta key={i.id} item={i} primeira={n === 0} />
        ))}
      </Cartao>
    </View>
  );
}

function LinhaFalta({ item, primeira }: { item: ItemAcompanhamentoErp; primeira: boolean }) {
  const selo = SELO_SITUACAO_ITEM[item.situacao];
  const fora = (item.quantidade_cortada ?? 0) > 0;
  const colunas: { rotulo: string; valor: string; forte?: boolean }[] = [
    { rotulo: 'Pedido', valor: quantidadeErp(item.quantidade_pedida) },
    { rotulo: 'Atendido', valor: quantidadeErp(item.quantidade_atendida) },
    { rotulo: 'Faturado', valor: quantidadeErp(item.quantidade_faturada) },
    { rotulo: 'Ficou fora', valor: quantidadeErp(item.quantidade_cortada), forte: fora },
  ];
  return (
    <View style={[s.falta, !primeira && s.divisor]}>
      <View style={s.faltaTopo}>
        <Text style={[s.itemNome, { flex: 1 }]} numberOfLines={2}>
          {item.descricao ?? 'Produto'}
        </Text>
        <Selo texto={selo.texto} tom={selo.tom} />
      </View>
      <View style={s.grade} accessible accessibilityLabel={colunas.map((c) => `${c.rotulo}: ${c.valor}`).join(', ')}>
        {colunas.map((c) => (
          <View key={c.rotulo} style={s.celula}>
            <Text style={s.celulaRotulo}>{c.rotulo}</Text>
            <Text style={[s.celulaValor, c.forte && { color: cores.erroTexto }]}>{c.valor}</Text>
          </View>
        ))}
      </View>
      {fora && <Text style={s.itemSub}>Valor que ficou fora: {moedaBR((item.quantidade_cortada ?? 0) * item.preco)}</Text>}
      {!!item.motivo && <Text style={s.motivo}>Motivo: {item.motivo}</Text>}
      {!!item.numero_nf && <Text style={s.itemSub}>NF {item.numero_nf}{item.data_nf ? ` · ${dataDeIso(item.data_nf)}` : ''}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  falta: { paddingVertical: espaco.md, gap: 6 },
  faltaTopo: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  grade: { flexDirection: 'row', backgroundColor: cores.fundo, borderRadius: raio.sm, paddingVertical: 6 },
  celula: { flex: 1, alignItems: 'center', gap: 2 },
  celulaRotulo: { fontSize: 11, color: cores.textoSecundario, fontWeight: '600' },
  celulaValor: { ...tipografia.destaque, fontSize: 14, color: cores.texto, fontVariant: ['tabular-nums'] },
  motivo: { ...tipografia.corpoSecundario, fontSize: 13, color: cores.texto },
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
