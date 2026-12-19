import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type NavigationProp, useNavigation } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PedidosNaFila } from '../../components/PedidosNaFila';
import { acaoPedidoVenda } from '../../lib/api/pedidosVenda';
import { listarPedidosDoVendedor, transformarEmPedido } from '../../lib/api/posVendaPedido';
import { useAuth } from '../../lib/auth/AuthContext';
import {
  filtrosDaAba,
  iconesDoPedido,
  LEGENDA_ICONE,
  pedidosDaAba,
  seloDoPedido,
  tipoDoMenu,
  tituloDoPedido,
  type AbaPedidos,
  type IconePedido,
} from '../../lib/esteiraPedido';
import { useEstaOnline } from '../../lib/network';
import { quandoCurto } from '../../lib/painelVendedor';
import { mensagemErroPedido } from '../../lib/pedidoVenda';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { MainTabsParamList } from '../../navigation/MainTabs';
import type { NavegacaoPosVenda } from '../../navigation/rotasPosVenda';
import type { PedidoVenda } from '../../types/api';
import { cores, espaco, raio, tipografia } from '../../theme';
import { CompartilharPedido } from '../pedidoVenda/CompartilharPedido';
import { AbasTicket, Aviso, Botao, EstadoServidor, moedaBR, Selo, TopoTicket, type Icone } from './ui';

type Props = NativeStackScreenProps<NavegacaoPosVenda & { PedidosLista: { aba?: AbaPedidos } | undefined; AlertasPedido: { pedidoId: string } }, 'PedidosLista'>;

const ICONE: Record<IconePedido, { icone: Icone; cor: string; fundo: string }> = {
  critica: { icone: 'alert-octagon-outline', cor: cores.erroTexto, fundo: cores.erroFundo },
  faltas: { icone: 'package-variant-remove', cor: cores.acentoTexto, fundo: cores.acentoMedio },
  preco: { icone: 'currency-usd', cor: cores.primariaEscura, fundo: cores.primariaMedia },
};

interface OpcaoMenu {
  nome: string;
  icone: Icone;
  forte?: boolean;
  perigo?: boolean;
  acao: () => void;
}

// Pedidos do app do vendedor (docs/137 §3, protótipo "Pedidos"): abas Em aberto / Orçamentos /
// Encerrados / Todos, selo de situação, na linha só ícone com legenda e o menu ⋮ por tipo. Pedido novo
// não nasce aqui: começa de dentro do cliente ("Iniciar pedido"). O modo promotor segue com a lista de
// antes (PedidosVendaListScreen).
export function PedidosVendedorScreen({ navigation, route }: Props) {
  const abas = useNavigation<NavigationProp<MainTabsParamList>>();
  const insets = useSafeAreaInsets();
  const { usuario } = useAuth();
  const online = useEstaOnline();
  const [aba, setAba] = useState<AbaPedidos>(route.params?.aba ?? 'aberto');
  // Sem barra inferior a aba Pedidos continua montada: quando o Início chama de novo com `aba`
  // (atalho "Pedidos", "Ver todos" das pendências), o param muda mas o estado não. Cada navegação
  // traz um objeto de params novo, então segue o pedido mesmo se a aba pedida for a mesma de antes.
  useEffect(() => {
    if (route.params?.aba) setAba(route.params.aba);
  }, [route.params]);
  const [menu, setMenu] = useState<PedidoVenda | null>(null);
  const [espelho, setEspelho] = useState<PedidoVenda | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const query = useQuery({
    queryKey: ['pedidos-venda-vendedor', aba],
    queryFn: () => listarPedidosDoVendedor(filtrosDaAba(aba)),
  });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);
  const pedidos = pedidosDaAba(query.data?.pedidos ?? [], aba);
  // A aba Orçamentos só aparece com PEDIDO_VENDA_ORCAMENTO ligado (docs/136 §1.5). Desligado depois,
  // os orçamentos que já existem continuam na aba Todos.
  const [comOrcamento, setComOrcamento] = useState(false);
  // Guarda o último valor: a troca de aba não pisca a aba enquanto a lista nova carrega.
  if (query.data && query.data.orcamentoHabilitado !== comOrcamento) setComOrcamento(query.data.orcamentoHabilitado);

  const voltarAoInicio = () => abas.navigate('Carteira', { screen: 'Inicio' });

  function abrir(p: PedidoVenda) {
    const tipo = tipoDoMenu(p);
    if (tipo === 'orcamento') navigation.navigate('Orcamento', { pedidoId: p.id });
    else if (tipo === 'rascunho') navigation.navigate('PedidoVenda', { pedidoId: p.id });
    else navigation.navigate('AcompanhamentoPedido', { pedidoId: p.id });
  }

  async function transformar(p: PedidoVenda) {
    if (!online) {
      Alert.alert('Sem conexão', 'Transformar em pedido precisa de internet: o servidor confere preço e estoque de hoje.');
      return;
    }
    setOcupado(true);
    try {
      const r = await transformarEmPedido(p.id);
      navigation.navigate('OQueMudou', {
        origem: 'orcamento',
        pedido: r.pedido_venda,
        mudancas: r.mudancas,
        anterior: { titulo: tituloDoPedido(p), cliente: p.ponto_venda?.fantasia ?? '—', total: p.total, itens: p.total_itens ?? p.itens?.length ?? 0, criadoEm: p.created_at },
      });
      void query.refetch();
    } catch (e) {
      Alert.alert('Não deu para transformar', mensagemErroPedido(e, 'Não foi possível transformar em pedido.'));
    } finally {
      setOcupado(false);
    }
  }

  function cancelarRascunho(p: PedidoVenda) {
    Alert.alert('Cancelar rascunho?', `O rascunho de ${p.ponto_venda?.fantasia ?? 'cliente'} será cancelado e não poderá ser enviado.`, [
      { text: 'Voltar', style: 'cancel' },
      {
        text: 'Cancelar rascunho',
        style: 'destructive',
        onPress: () =>
          void acaoPedidoVenda(p.id, 'cancelar')
            .then(() => query.refetch())
            .catch((e) => Alert.alert('Não deu para cancelar', mensagemErroPedido(e, 'Não foi possível cancelar o rascunho.'))),
      },
    ]);
  }

  function opcoes(p: PedidoVenda): OpcaoMenu[] {
    const duplicar = (nome: string): OpcaoMenu => ({ nome, icone: 'content-copy', forte: true, acao: () => navigation.navigate('DuplicarPedido', { pedidoId: p.id }) });
    const enviarEspelho: OpcaoMenu = { nome: 'Enviar espelho', icone: 'share-variant-outline', acao: () => setEspelho(p) };
    const tipo = tipoDoMenu(p);
    if (tipo === 'orcamento') {
      return [
        { nome: 'Abrir orçamento', icone: 'file-document-outline', acao: () => abrir(p) },
        { nome: 'Transformar em pedido', icone: 'cart-arrow-right', forte: true, acao: () => void transformar(p) },
        enviarEspelho,
        duplicar('Duplicar orçamento'),
      ];
    }
    if (tipo === 'rascunho') {
      return [
        { nome: 'Continuar rascunho', icone: 'file-document-edit-outline', acao: () => abrir(p) },
        { nome: 'Revisar e enviar', icone: 'clipboard-check-outline', acao: () => navigation.navigate('AlertasPedido', { pedidoId: p.id }) },
        duplicar('Duplicar pedido'),
        { nome: 'Cancelar rascunho', icone: 'close-circle-outline', perigo: true, acao: () => cancelarRascunho(p) },
      ];
    }
    return [{ nome: 'Acompanhar pedido', icone: 'progress-check', acao: () => abrir(p) }, duplicar('Duplicar pedido'), enviarEspelho];
  }

  const listaAbas: { id: AbaPedidos; nome: string }[] = [
    { id: 'aberto', nome: 'Em aberto' },
    ...(comOrcamento || aba === 'orc' ? [{ id: 'orc' as const, nome: 'Orçamentos' }] : []),
    { id: 'enc', nome: 'Encerrados' },
    { id: 'todos', nome: 'Todos' },
  ];
  const cabecalhoLista = (
    <View style={{ gap: espaco.md }}>
      {(aba === 'aberto' || aba === 'todos') && <PedidosNaFila onAbrirPedido={(id) => navigation.navigate('PedidoVenda', { pedidoId: id })} />}
      {aba === 'orc' && <Aviso texto="Orçamentos não vão para o ERP. Abra um para mandar o espelho ou transformar em pedido." />}
    </View>
  );

  return (
    <View style={s.tela}>
      <TopoTicket titulo="Pedidos" onVoltar={voltarAoInicio} rotuloVoltar="Voltar ao início">
        <AbasTicket abas={listaAbas} ativa={aba} onEscolher={setAba} />
      </TopoTicket>

      {query.isLoading ? (
        <ActivityIndicator style={{ marginTop: espaco.xl }} size="large" color={cores.primaria} />
      ) : query.isError ? (
        <View style={s.lista}>
          {cabecalhoLista}
          <EstadoServidor online={online} mensagem={mensagemErroPedido(query.error, 'Não foi possível carregar os pedidos.')} onTentar={() => void query.refetch()} />
        </View>
      ) : (
        <FlatList
          data={pedidos}
          keyExtractor={(p) => p.id}
          contentContainerStyle={[s.lista, { paddingBottom: insets.bottom + espaco.xl }]}
          refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}
          ListHeaderComponent={cabecalhoLista}
          ListEmptyComponent={
            <View style={s.vazio}>
              <MaterialCommunityIcons name="clipboard-text-outline" size={40} color={cores.textoTerciario} />
              <Text style={s.vazioTexto}>
                {aba === 'orc' ? 'Nenhum orçamento em aberto.' : 'Nenhum pedido aqui.'} Pedido novo começa de dentro do cliente: abra a carteira e toque em "Iniciar pedido".
              </Text>
              <Botao tipo="secundario" icone="account-group-outline" titulo="Abrir a carteira" onPress={() => abas.navigate('Carteira', { screen: 'Carteira' })} />
            </View>
          }
          ListFooterComponent={pedidos.length > 0 ? <Legenda /> : null}
          renderItem={({ item }) => <LinhaPedido pedido={item} onAbrir={() => abrir(item)} onMenu={() => setMenu(item)} />}
        />
      )}

      <Modal visible={!!menu} transparent animationType="slide" onRequestClose={() => setMenu(null)}>
        <Pressable style={s.vela} onPress={() => setMenu(null)} accessibilityLabel="Fechar o menu" />
        {menu && (
          <View style={[s.folha, { paddingBottom: insets.bottom + espaco.lg }]} accessibilityViewIsModal>
            <Text style={s.folhaTitulo} numberOfLines={1}>
              {tituloDoPedido(menu)} · {menu.ponto_venda?.fantasia ?? '—'}
            </Text>
            {opcoes(menu).map((o) => (
              <Pressable
                key={o.nome}
                style={({ pressed }) => [s.opcao, pressed && { backgroundColor: cores.primariaClara }]}
                onPress={() => {
                  setMenu(null);
                  o.acao();
                }}
                accessibilityRole="menuitem"
              >
                <MaterialCommunityIcons name={o.icone} size={22} color={o.perigo ? cores.erroTexto : cores.primaria} />
                <Text style={[s.opcaoTexto, o.forte && { fontWeight: '800' }, o.perigo && { color: cores.erroTexto }]}>{o.nome}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </Modal>

      {espelho && <CompartilharPedido visivel={!!espelho} pedido={espelho} empresa={usuario?.empresa?.nome_fantasia} onFechar={() => setEspelho(null)} />}

      {ocupado && (
        <View style={s.ocupado} pointerEvents="auto">
          <ActivityIndicator size="large" color={cores.onPrimaria} />
        </View>
      )}
    </View>
  );
}

function LinhaPedido({ pedido, onAbrir, onMenu }: { pedido: PedidoVenda; onAbrir: () => void; onMenu: () => void }) {
  const selo = seloDoPedido(pedido);
  const icones = iconesDoPedido(pedido);
  const titulo = tituloDoPedido(pedido);
  const quando = pedido.orcamento ? `feito em ${quandoCurto(pedido.created_at)}` : quandoCurto(pedido.status === 'RASCUNHO' ? pedido.updated_at : pedido.created_at);
  return (
    <View style={s.linha}>
      <Pressable
        style={({ pressed }) => [s.linhaToque, pressed && { backgroundColor: cores.fundo }]}
        onPress={onAbrir}
        accessibilityRole="button"
        accessibilityLabel={`${titulo}, ${pedido.ponto_venda?.fantasia ?? ''}, ${moedaBR(pedido.total)}, ${selo.texto}${icones.length ? `. ${icones.map((i) => LEGENDA_ICONE[i]).join(', ')}` : ''}`}
      >
        <View style={s.linhaTopo}>
          <Text style={s.cliente} numberOfLines={1}>
            {pedido.ponto_venda?.fantasia ?? '—'}
          </Text>
          <Text style={s.total}>{moedaBR(pedido.total)}</Text>
        </View>
        <View style={s.linhaMeio}>
          <Text style={s.sub} numberOfLines={1}>
            {titulo} · {quando}
          </Text>
          {icones.map((i) => (
            <View key={i} style={[s.icone, { backgroundColor: ICONE[i].fundo }]} accessibilityLabel={LEGENDA_ICONE[i]}>
              <MaterialCommunityIcons name={ICONE[i].icone} size={13} color={ICONE[i].cor} />
            </View>
          ))}
        </View>
        <Selo texto={selo.texto} tom={selo.tom} />
      </Pressable>
      <Pressable style={s.mais} onPress={onMenu} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Mais opções: ${titulo} de ${pedido.ponto_venda?.fantasia ?? 'cliente'}`}>
        <MaterialCommunityIcons name="dots-vertical" size={22} color={cores.textoSecundario} />
      </Pressable>
    </View>
  );
}

function Legenda() {
  return (
    <View style={s.legenda} accessibilityLabel="Legenda dos ícones">
      <Text style={s.legendaTexto}>Ícones:</Text>
      {(Object.keys(ICONE) as IconePedido[]).map((i) => (
        <View key={i} style={s.legendaItem}>
          <View style={[s.icone, { backgroundColor: ICONE[i].fundo }]}>
            <MaterialCommunityIcons name={ICONE[i].icone} size={13} color={ICONE[i].cor} />
          </View>
          <Text style={s.legendaTexto}>{LEGENDA_ICONE[i].replace('Tem ', '').toLowerCase()}</Text>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  lista: { padding: espaco.lg, gap: espaco.md },
  linha: { flexDirection: 'row', backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, overflow: 'hidden' },
  linhaToque: { flex: 1, padding: espaco.md, gap: 6 },
  linhaTopo: { flexDirection: 'row', alignItems: 'baseline', gap: espaco.sm },
  cliente: { ...tipografia.destaque, color: cores.texto, flex: 1 },
  total: { ...tipografia.destaque, color: cores.texto, fontVariant: ['tabular-nums'] },
  linhaMeio: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sub: { ...tipografia.corpoSecundario, fontSize: 12.5, color: cores.textoSecundario, flexShrink: 1 },
  icone: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  mais: { width: 44, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: cores.divisor },
  vazio: { alignItems: 'center', padding: espaco.xl, gap: espaco.md },
  vazioTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
  legenda: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: espaco.md, paddingTop: espaco.sm },
  legendaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendaTexto: { fontSize: 12, color: cores.textoSecundario },
  vela: { flex: 1, backgroundColor: cores.sobreFoto },
  folha: { backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, padding: espaco.lg, gap: espaco.xs },
  folhaTitulo: { ...tipografia.destaque, color: cores.textoSecundario, paddingBottom: espaco.sm },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingVertical: espaco.md, paddingHorizontal: espaco.sm, borderRadius: raio.md, minHeight: 48 },
  opcaoTexto: { ...tipografia.corpo, color: cores.texto, fontWeight: '600' },
  ocupado: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: cores.sobreFoto, alignItems: 'center', justifyContent: 'center' },
});
