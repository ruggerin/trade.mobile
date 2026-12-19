import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import MapView, { Marker } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChipSituacao } from '../../components/cliente/ChipSituacao';
import { usePedidosNaFila } from '../../components/PedidosNaFila';
import { dataLocal } from '../../lib/acompanhamentos';
import { buscarCarteiraDiasSemCompra } from '../../lib/api/fichaCliente';
import { listarCadastrosNoMapa, type CadastroNoMapa } from '../../lib/api/mapaClientes';
import { listarMinhasNaoVendas } from '../../lib/api/naoVendas';
import { listarOrdensServicoAgenda } from '../../lib/api/ordensServico';
import { listarMeusPedidosVenda } from '../../lib/api/pedidosVenda';
import { listarPontosVenda } from '../../lib/api/pontosVenda';
import { useAuth } from '../../lib/auth/AuthContext';
import { montarCarteira, type ItemCarteira } from '../../lib/carteira';
import { chipsDoCliente, DIAS_SEM_COMPRA_PADRAO, resumoComercial, textoUltimaCompra } from '../../lib/carteiraVendedor';
import { textoDistancia } from '../../lib/correcaoLocalizacao';
import { useLocalizacaoAtual } from '../../lib/location/useLocalizacaoAtual';
import {
  categoriaDoCliente,
  destinosComoChegar,
  distanciaAte,
  estiloPino,
  filtrosDoMapa,
  legendaDoMapa,
  passaNoFiltroDoMapa,
  regiaoDoMapa,
  temCoordenada,
  type EstiloPino,
  type FiltroMapa,
} from '../../lib/mapaClientes';
import { formatarMoeda } from '../../lib/pedidoVenda';
import type { VendasStackParamList } from '../../navigation/VendasStack';
import { cores, espaco, raio, sombraFlutuante, tipografia } from '../../theme';

type Props = NativeStackScreenProps<VendasStackParamList, 'MapaClientes'>;

type Selecionado = { tipo: 'cliente'; item: ItemCarteira } | { tipo: 'cadastro'; cadastro: CadastroNoMapa };

// Clientes no mapa (docs/151, #449; protótipo V2 "Mapa"). Mesmos dados da carteira (cache offline;
// rota, pedidos e não vendas do dia com rede), com o pino na cor da situação mais importante.
// Tocar no pino abre o cartão com crédito, última compra, "Como chegar" (app de mapas do celular) e
// "Abrir cliente". Cliente sem localização não tem pino: o aviso leva à carteira. react-native-maps
// já está no APK (mapa das lojas do promotor), então isto vai por OTA.
export function MapaClientesScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const hoje = useMemo(() => dataLocal(new Date()), []);
  const { usuario } = useAuth();
  const [filtro, setFiltro] = useState<FiltroMapa>('todos');
  const [legenda, setLegenda] = useState(false);
  const [selecionado, setSelecionado] = useState<Selecionado | null>(null);
  const localizacao = useLocalizacaoAtual();
  const posicao = localizacao.coords;

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable style={({ pressed }) => [s.botaoLegenda, pressed && { opacity: 0.8 }]} onPress={() => setLegenda((v) => !v)} accessibilityRole="button" accessibilityLabel="Legenda dos pinos" hitSlop={6}>
          <MaterialCommunityIcons name="information-outline" size={16} color={cores.primaria} />
          <Text style={s.botaoLegendaTexto}>Legenda</Text>
        </Pressable>
      ),
    });
  }, [navigation]);

  const diasQuery = useQuery({ queryKey: ['carteira-dias-sem-compra'], queryFn: buscarCarteiraDiasSemCompra });
  const limiteDias = diasQuery.data ?? DIAS_SEM_COMPRA_PADRAO;
  const clientesQuery = useQuery({ queryKey: ['pontos-venda', 'carteira'], queryFn: () => listarPontosVenda() });
  const rotaQuery = useQuery({ queryKey: ['ordens-servico-agenda', { prazoDe: hoje, prazoAte: hoje }], queryFn: () => listarOrdensServicoAgenda({ prazoDe: hoje, prazoAte: hoje }) });
  const pedidosQuery = useQuery({ queryKey: ['pedidos-venda-hoje', hoje], queryFn: () => listarMeusPedidosVenda({ data_inicio: hoje, data_fim: hoje, per_page: 500 }) });
  const naoVendasQuery = useQuery({ queryKey: ['nao-vendas', hoje], queryFn: () => listarMinhasNaoVendas({ de: hoje, ate: hoje }, usuario?.id) });
  const cadastrosQuery = useQuery({ queryKey: ['mapa-cadastros-pendentes'], queryFn: listarCadastrosNoMapa, retry: false });
  const { pedidos: pedidosNaFila } = usePedidosNaFila();
  const naFila = useMemo(() => new Set(pedidosNaFila.map((p) => p.pontoVenda.id)), [pedidosNaFila]);

  const carteira = useMemo(
    () =>
      montarCarteira({
        clientes: clientesQuery.data?.pontos_venda ?? [],
        ordensHoje: rotaQuery.data ?? [],
        pedidosHoje: pedidosQuery.data?.pedidos_venda ?? [],
        naoVendasHoje: naoVendasQuery.data ?? [],
        naFila,
      }),
    [clientesQuery.data, rotaQuery.data, pedidosQuery.data, naoVendasQuery.data, naFila],
  );
  const todos = useMemo(() => [...carteira.rota, ...carteira.outros], [carteira]);
  const noMapa = useMemo(() => todos.filter((i) => temCoordenada(i.cliente)), [todos]);
  const semLocalizacao = todos.length - noMapa.length;
  const visiveis = noMapa.filter((i) => passaNoFiltroDoMapa(i, filtro, hoje, limiteDias));
  const cadastros = filtro === 'todos' ? (cadastrosQuery.data ?? []) : [];
  const filtros = filtrosDoMapa(limiteDias).map(([id, nome]) => ({ id, nome, qtd: noMapa.filter((i) => passaNoFiltroDoMapa(i, id, hoje, limiteDias)).length }));
  const semSituacaoDoDia = rotaQuery.isError || pedidosQuery.isError || naoVendasQuery.isError;

  // Região inicial: só uma vez, quando chegam clientes (e a posição, se vier logo).
  // Espera o GPS no máximo 3 s; sem ele, enquadra a carteira toda.
  const [regiao, setRegiao] = useState<ReturnType<typeof regiaoDoMapa>>(undefined);
  const [esperouGps, setEsperouGps] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setEsperouGps(true), 3000);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (regiao || noMapa.length === 0) return;
    if (localizacao.carregando && !posicao && !esperouGps) return;
    setRegiao(regiaoDoMapa(noMapa.map((i) => i.cliente as { latitude: number; longitude: number }), posicao));
  }, [noMapa, posicao, localizacao.carregando, regiao, esperouGps]);

  // Pino com desenho próprio: desenha uma vez e para de acompanhar (desempenho no Android).
  const [desenhando, setDesenhando] = useState(true);
  useEffect(() => {
    setDesenhando(true);
    const t = setTimeout(() => setDesenhando(false), 800);
    return () => clearTimeout(t);
  }, [filtro, visiveis.length, cadastros.length]);

  if (clientesQuery.isLoading) return <ActivityIndicator style={{ marginTop: espaco.xl }} size="large" color={cores.primaria} />;
  if (clientesQuery.isError) {
    return (
      <View style={s.centro}>
        <Text style={s.textoSecundario}>Não foi possível carregar a carteira.</Text>
        <Pressable style={s.botaoPrimario} onPress={() => void clientesQuery.refetch()} accessibilityRole="button">
          <Text style={s.botaoPrimarioTexto}>Tentar novamente</Text>
        </Pressable>
      </View>
    );
  }

  const contagem = `${visiveis.length} de ${todos.length} clientes${posicao ? ' · perto de você' : ''}`;

  return (
    <View style={s.tela}>
      <View style={s.topo}>
        <Text style={s.contagem}>{contagem}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filtros} accessibilityRole="tablist">
          {filtros.map((f) => {
            const marcado = filtro === f.id;
            return (
              <Pressable key={f.id} style={[s.filtro, marcado && s.filtroMarcado]} onPress={() => { setFiltro(f.id); setSelecionado(null); }} accessibilityRole="tab" accessibilityState={{ selected: marcado }}>
                <Text style={[s.filtroTexto, marcado && s.filtroTextoMarcado]}>
                  {f.nome}
                  {f.id !== 'todos' ? ` (${f.qtd})` : ''}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {semSituacaoDoDia && <Text style={s.aviso}>Sem conexão: a rota e a situação de hoje aparecem quando a rede voltar.</Text>}
      </View>

      <View style={{ flex: 1 }}>
        {noMapa.length === 0 && cadastros.length === 0 ? (
          <View style={s.centro}>
            <MaterialCommunityIcons name="map-marker-off-outline" size={40} color={cores.textoTerciario} />
            <Text style={s.textoSecundario}>Nenhum cliente da carteira tem localização no cadastro.</Text>
          </View>
        ) : !regiao && noMapa.length > 0 ? (
          <ActivityIndicator style={{ marginTop: espaco.xl }} size="large" color={cores.primaria} />
        ) : (
          <MapView style={StyleSheet.absoluteFill} initialRegion={regiao} userInterfaceStyle="light" showsUserLocation={Boolean(posicao)} onPress={() => setSelecionado(null)} toolbarEnabled={false}>
            {visiveis.map((item) => {
              const categoria = categoriaDoCliente(chipsDoCliente(item, hoje, limiteDias));
              return (
                <Marker
                  key={item.cliente.id}
                  coordinate={{ latitude: item.cliente.latitude as number, longitude: item.cliente.longitude as number }}
                  onPress={(e) => { e.stopPropagation(); setSelecionado({ tipo: 'cliente', item }); }}
                  tracksViewChanges={desenhando}
                  accessibilityLabel={`${item.cliente.fantasia}, ${estiloPino(categoria, limiteDias).rotulo}`}
                >
                  <Pino estilo={estiloPino(categoria, limiteDias)} marcado={selecionado?.tipo === 'cliente' && selecionado.item.cliente.id === item.cliente.id} />
                </Marker>
              );
            })}
            {cadastros.map((c) => (
              <Marker key={`cad-${c.id}`} coordinate={{ latitude: c.latitude, longitude: c.longitude }} onPress={(e) => { e.stopPropagation(); setSelecionado({ tipo: 'cadastro', cadastro: c }); }} tracksViewChanges={desenhando} accessibilityLabel={`${c.fantasia}, aguardando aprovação`}>
                <Pino estilo={estiloPino('cadastro', limiteDias)} marcado={selecionado?.tipo === 'cadastro' && selecionado.cadastro.id === c.id} />
              </Marker>
            ))}
          </MapView>
        )}

        {legenda && (
          <View style={s.legenda} accessibilityLabel="Legenda dos pinos">
            {legendaDoMapa(limiteDias, (cadastrosQuery.data ?? []).length > 0).map((l) => (
              <View key={l.categoria} style={s.legendaLinha}>
                <Pino estilo={l} pequeno />
                <Text style={s.legendaTexto}>{l.rotulo}</Text>
              </View>
            ))}
          </View>
        )}

        {semLocalizacao > 0 && !selecionado && (
          <Pressable style={[s.semLocal, { marginBottom: insets.bottom + espaco.md }]} onPress={() => navigation.navigate('Carteira')} accessibilityRole="button">
            <MaterialCommunityIcons name="map-marker-question-outline" size={18} color={cores.acentoTexto} />
            <Text style={s.semLocalTexto}>
              {semLocalizacao === 1 ? '1 cliente sem localização não aparece no mapa' : `${semLocalizacao} clientes sem localização não aparecem no mapa`}
            </Text>
            <Text style={s.semLocalLink}>Ver lista</Text>
          </Pressable>
        )}

        {selecionado?.tipo === 'cliente' && (
          <CartaoCliente
            item={selecionado.item}
            hoje={hoje}
            limiteDias={limiteDias}
            distancia={distanciaAte(posicao, selecionado.item.cliente)}
            inferior={insets.bottom}
            onAbrir={() => navigation.navigate('Cliente', { cliente: selecionado.item.cliente, ordemServico: selecionado.item.ordemServico ?? undefined })}
            onFechar={() => setSelecionado(null)}
          />
        )}
        {selecionado?.tipo === 'cadastro' && (
          <View style={[s.cartao, { paddingBottom: insets.bottom + espaco.lg }]}>
            <Text style={s.cartaoNome}>{selecionado.cadastro.fantasia}</Text>
            <Text style={s.cartaoSub}>{[selecionado.cadastro.bairro, 'cliente novo · só você vê até aprovar'].filter(Boolean).join(' · ')}</Text>
            <Text style={s.cartaoSub}>{selecionado.cadastro.status_rotulo}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

function Pino({ estilo, marcado, pequeno }: { estilo: EstiloPino; marcado?: boolean; pequeno?: boolean }) {
  const tamanho = pequeno ? 20 : marcado ? 34 : 28;
  return (
    <View
      style={{
        width: tamanho,
        height: tamanho,
        borderRadius: tamanho / 2,
        backgroundColor: estilo.cor,
        borderWidth: 2,
        borderColor: estilo.borda,
        borderStyle: estilo.tracejado ? 'dashed' : 'solid',
        alignItems: 'center',
        justifyContent: 'center',
        ...(pequeno ? null : sombraFlutuante),
      }}
    >
      {estilo.icone && <MaterialCommunityIcons name={estilo.icone} size={pequeno ? 11 : 15} color={estilo.corIcone} />}
    </View>
  );
}

function CartaoCliente({
  item,
  hoje,
  limiteDias,
  distancia,
  inferior,
  onAbrir,
  onFechar,
}: {
  item: ItemCarteira;
  hoje: string;
  limiteDias: number;
  distancia: number | null;
  inferior: number;
  onAbrir: () => void;
  onFechar: () => void;
}) {
  const { cliente } = item;
  const r = resumoComercial(item, hoje, limiteDias);
  const chips = chipsDoCliente(item, hoje, limiteDias);
  const sub = [cliente.bairro, distancia !== null ? `${textoDistancia(distancia)} de você` : null].filter(Boolean).join(' · ');

  function comoChegar() {
    const destinos = destinosComoChegar(cliente);
    if (!destinos) return Alert.alert('Sem endereço', 'O cadastro não tem endereço nem localização deste cliente.');
    const abrir = (url: string) => void Linking.openURL(url).catch(() => Alert.alert('Não deu para abrir', 'Confira se o aplicativo de mapa está instalado.'));
    Alert.alert('Como chegar', cliente.fantasia, [
      { text: 'Google Maps', onPress: () => abrir(destinos.google) },
      { text: 'Waze', onPress: () => abrir(destinos.waze) },
      { text: 'Voltar', style: 'cancel' },
    ]);
  }

  return (
    <View style={[s.cartao, { paddingBottom: inferior + espaco.lg }]} accessibilityLabel={`Cliente ${cliente.fantasia}`}>
      <View style={s.cartaoTopo}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.cartaoNome} numberOfLines={1}>
            {cliente.fantasia}
          </Text>
          {!!sub && <Text style={s.cartaoSub}>{sub}</Text>}
        </View>
        <Pressable onPress={onFechar} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fechar">
          <MaterialCommunityIcons name="close" size={22} color={cores.textoSecundario} />
        </Pressable>
      </View>
      {chips.length > 0 && (
        <View style={s.chips}>
          {chips.map((c) => (
            <ChipSituacao key={c.chave} chip={c} />
          ))}
        </View>
      )}
      <View style={s.linhas}>
        <View style={s.linha}>
          <Text style={s.linhaRotulo}>Crédito disponível</Text>
          <Text style={[s.linhaValor, r.creditoEstourado && { color: cores.erro }]}>{r.creditoDisponivel === null ? '—' : formatarMoeda(r.creditoDisponivel)}</Text>
        </View>
        <View style={s.linha}>
          <Text style={s.linhaRotulo}>Última compra</Text>
          <Text style={s.linhaValor}>{textoUltimaCompra(r.diasSemCompra)}</Text>
        </View>
      </View>
      <View style={s.botoes}>
        <Pressable style={({ pressed }) => [s.botaoSecundario, pressed && { opacity: 0.85 }]} onPress={comoChegar} accessibilityRole="button">
          <MaterialCommunityIcons name="navigation-variant-outline" size={18} color={cores.primaria} />
          <Text style={s.botaoSecundarioTexto}>Como chegar</Text>
        </Pressable>
        <Pressable style={({ pressed }) => [s.botaoPrimario, { flex: 1 }, pressed && { opacity: 0.85 }]} onPress={onAbrir} accessibilityRole="button">
          <Text style={s.botaoPrimarioTexto}>Abrir cliente</Text>
        </Pressable>
      </View>
    </View>
  );
}


const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { backgroundColor: cores.fundoCard, borderBottomWidth: 1, borderBottomColor: cores.borda, paddingTop: espaco.sm, paddingBottom: espaco.sm, gap: espaco.sm },
  contagem: { ...tipografia.corpoSecundario, color: cores.textoSecundario, paddingHorizontal: espaco.lg },
  filtros: { paddingHorizontal: espaco.lg, gap: espaco.sm },
  filtro: { borderWidth: 1, borderColor: cores.bordaForte, borderRadius: raio.pill, paddingHorizontal: espaco.md, paddingVertical: 6, backgroundColor: cores.fundoCard },
  filtroMarcado: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  filtroTexto: { ...tipografia.legenda, fontSize: 13, color: cores.texto },
  filtroTextoMarcado: { color: cores.onPrimaria },
  aviso: { ...tipografia.corpoSecundario, color: cores.acentoTexto, backgroundColor: cores.acentoClaro, paddingHorizontal: espaco.lg, paddingVertical: espaco.xs },
  botaoLegenda: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: espaco.sm, paddingVertical: 4, borderRadius: raio.pill, backgroundColor: cores.primariaClara },
  botaoLegendaTexto: { ...tipografia.legenda, color: cores.primaria },
  legenda: { position: 'absolute', top: espaco.md, right: espaco.md, backgroundColor: cores.fundoCard, borderRadius: raio.md, padding: espaco.md, gap: espaco.sm, borderWidth: 1, borderColor: cores.borda, ...sombraFlutuante },
  legendaLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  legendaTexto: { ...tipografia.corpoSecundario, color: cores.texto },
  semLocal: { position: 'absolute', left: espaco.md, right: espaco.md, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: espaco.sm, backgroundColor: cores.acentoClaro, borderColor: cores.acentoBorda, borderWidth: 1, borderRadius: raio.md, padding: espaco.md },
  semLocalTexto: { ...tipografia.corpoSecundario, color: cores.acentoTexto, flex: 1 },
  semLocalLink: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
  cartao: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, padding: espaco.lg, gap: espaco.md, ...sombraFlutuante },
  cartaoTopo: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  cartaoNome: { ...tipografia.subtitulo, color: cores.texto },
  cartaoSub: { ...tipografia.corpoSecundario, color: cores.textoSecundario, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.xs },
  linhas: { gap: espaco.xs },
  linha: { flexDirection: 'row', justifyContent: 'space-between' },
  linhaRotulo: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  linhaValor: { ...tipografia.corpo, fontWeight: '700', color: cores.texto },
  botoes: { flexDirection: 'row', gap: espaco.sm },
  botaoPrimario: { backgroundColor: cores.primaria, borderRadius: raio.md, paddingVertical: espaco.md, paddingHorizontal: espaco.lg, alignItems: 'center', justifyContent: 'center' },
  botaoPrimarioTexto: { ...tipografia.corpo, fontWeight: '700', color: cores.onPrimaria },
  botaoSecundario: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs, borderWidth: 1, borderColor: cores.primariaBorda, borderRadius: raio.md, paddingVertical: espaco.md, paddingHorizontal: espaco.lg },
  botaoSecundarioTexto: { ...tipografia.corpo, fontWeight: '700', color: cores.primaria },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: espaco.md, padding: espaco.xl },
  textoSecundario: { ...tipografia.corpo, color: cores.textoSecundario, textAlign: 'center' },
});
