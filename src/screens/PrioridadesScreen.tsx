import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { lojaParaFicha } from '../components/inicio/BlocoDoTrade';
import { FolhaPrioridade } from '../components/prioridades/FolhaPrioridade';
import { useEstaOnline } from '../lib/network';
import {
  contar,
  corDoGrupo,
  filtrar,
  hora,
  resumoEmDia,
  seloDaAcao,
  subtituloDaLista,
  telefoneParaDiscar,
  textoDaAcao,
  type FiltroPrioridade,
  type ItemPrioridade,
} from '../lib/prioridades';
import { usePrioridades } from '../lib/usePrioridades';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import type { VendasStackParamList } from '../navigation/VendasStack';
import { cores, espaco, raio, tipografia } from '../theme';

export type PrioridadesParams = { abrirClienteId?: string } | undefined;
type Props = NativeStackScreenProps<VendasStackParamList, 'Prioridades'>;

const FILTROS: { id: FiltroPrioridade; rotulo: string }[] = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'visitar', rotulo: 'Visitar' },
  { id: 'ligar', rotulo: 'Ligar' },
  { id: 'atendido', rotulo: 'Atendidos' },
];

// "Prioridades de hoje" (docs/172 §2, Praxis #453, protótipo da Entrega 3 telas 2 e 4): quem
// visitar e quem ligar hoje, com a nota e os motivos de cada um, e a ação sugerida num botão óbvio.
// A lista vem do servidor; sem internet, a última guardada com a hora dela.
export function PrioridadesScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const online = useEstaOnline();
  const p = usePrioridades();
  const [filtro, setFiltro] = useState<FiltroPrioridade>('todos');
  const [aberto, setAberto] = useState<{ item: ItemPrioridade; aposLigar: boolean } | null>(null);
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(p.recarregar);

  const contagem = contar(p.itens);
  const lista = useMemo(() => filtrar(p.itens, filtro), [p.itens, filtro]);
  const comAcao = contagem.visitar + contagem.ligar;
  const emDia = !!p.dados && comAcao === 0;
  const semLista = !p.carregando && !p.dados;

  // Veio de uma linha do Início: abre a folha do cliente.
  const abrirId = route.params?.abrirClienteId;
  useEffect(() => {
    if (!abrirId) return;
    const item = p.itens.find((i) => i.cliente.ponto_venda.id === abrirId);
    if (item) {
      setAberto({ item, aposLigar: false });
      navigation.setParams({ abrirClienteId: undefined });
    }
  }, [abrirId, p.itens, navigation]);

  async function comLoja(item: ItemPrioridade, ir: (loja: NonNullable<Awaited<ReturnType<typeof lojaParaFicha>>>) => void) {
    const loja = await lojaParaFicha(item.cliente.ponto_venda.id);
    if (loja) ir(loja);
    else Alert.alert('Cliente fora do celular', 'Esta loja ainda não está na carteira baixada neste celular. Sincronize com internet e tente de novo.');
  }

  async function primario(item: ItemPrioridade) {
    if (item.encaixar && item.marca?.tipo !== 'ENCAIXADO') {
      // Decisão 4 do protótipo: lembrete no aparelho; o cliente sobe para o topo de hoje.
      await p.marcar(item.cliente.ponto_venda.id, 'ENCAIXADO');
      Alert.alert('Encaixado na rota de hoje', 'O cliente fica no topo das prioridades de hoje. Quando chegar, toque em "Iniciar visita".');
      return;
    }
    if (item.tipo === 'ligar') {
      const discar = telefoneParaDiscar(item.cliente.ponto_venda.telefone);
      if (discar) await Linking.openURL(`tel:${discar}`).catch(() => undefined);
      setAberto({ item, aposLigar: true });
      return;
    }
    await comLoja(item, (loja) => navigation.navigate('PontoVendaCheckin', { pontoVenda: loja }));
  }

  const posicaoDe = (item: ItemPrioridade) => (item.tipo === 'atendido' ? null : p.itens.indexOf(item) + 1);

  return (
    <View style={s.tela}>
      <StatusBar style="light" />
      <View style={[s.topo, { paddingTop: insets.top + espaco.sm }]}>
        <View style={s.topoLinha}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Voltar ao Início" style={s.voltar}>
            <MaterialCommunityIcons name="chevron-left" size={26} color={cores.ticketTexto} />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.titulo}>Prioridades de hoje</Text>
            <Text style={s.subtitulo} numberOfLines={1}>
              {subtituloDaLista(p.dados, new Date())}
            </Text>
          </View>
          <Pressable onPress={puxarParaAtualizar} accessibilityRole="button" accessibilityLabel="Atualizar a lista" style={s.atualizar}>
            {atualizando ? <ActivityIndicator color={cores.ticketTexto} /> : <MaterialCommunityIcons name="refresh" size={20} color={cores.ticketTexto} />}
          </Pressable>
        </View>
        {!!p.dados && (
          <View style={s.contadores}>
            <Contador valor={contagem.visitar} rotulo="para visitar" />
            <Contador valor={contagem.ligar} rotulo="para ligar" destaque />
            <Contador valor={contagem.atendido} rotulo="já atendidos" />
          </View>
        )}
      </View>

      <ScrollView contentContainerStyle={[s.corpo, { paddingBottom: insets.bottom + espaco.xl }]} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {p.carregando && !p.dados ? (
          <ActivityIndicator color={cores.primaria} style={{ marginTop: espaco.xl }} />
        ) : semLista ? (
          <Vazio
            icone="wifi-off"
            titulo={online ? 'Não deu para calcular agora' : 'Sem conexão'}
            texto="As prioridades são calculadas no servidor, com o histórico de compras. Conecte-se uma vez hoje para ver a lista. A carteira e o pedido continuam funcionando sem internet."
            botao="Abrir a carteira"
            onBotao={() => navigation.navigate('Carteira')}
          />
        ) : emDia && filtro !== 'atendido' ? (
          <Vazio
            icone="check"
            sucesso
            titulo={contagem.atendido ? 'Carteira em dia' : 'Nenhum cliente com motivo para hoje'}
            texto={resumoEmDia(p.itens)}
            botao={contagem.atendido ? 'Ver os atendidos' : undefined}
            onBotao={() => setFiltro('atendido')}
          />
        ) : (
          <>
            {p.dados?.do_aparelho && (
              <View style={s.offline} accessibilityRole="alert">
                <MaterialCommunityIcons name="wifi-off" size={18} color={cores.acentoEscuro} />
                <Text style={s.offlineTexto}>
                  Sem conexão. Esta é a lista das {hora(p.dados.gerado_em)}. Pedido e não venda feitos depois disso aparecem como "na fila".
                </Text>
              </View>
            )}
            <View style={s.filtros} accessibilityRole="tablist">
              {FILTROS.map((f) => {
                const ativo = filtro === f.id;
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => setFiltro(f.id)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: ativo }}
                    style={[s.chip, ativo && s.chipAtivo]}
                  >
                    <Text style={[s.chipTexto, ativo && s.chipTextoAtivo]}>
                      {f.rotulo} {contagem[f.id]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={s.legendaLista}>De {p.dados?.resumo.clientes ?? 0} clientes da carteira · ordem: quem precisa de você hoje primeiro</Text>
            {lista.length === 0 ? (
              <Text style={s.vazioFiltro}>Nenhum cliente neste filtro.</Text>
            ) : (
              lista.map((item) => (
                <Cartao
                  key={item.cliente.ponto_venda.id}
                  item={item}
                  posicao={posicaoDe(item)}
                  onAbrir={() => setAberto({ item, aposLigar: false })}
                  onPrimario={() => void primario(item)}
                  onFicha={() => void comLoja(item, (loja) => navigation.navigate('Cliente', { cliente: loja }))}
                />
              ))
            )}
          </>
        )}
      </ScrollView>

      <FolhaPrioridade
        item={aberto?.item ?? null}
        posicao={aberto ? posicaoDe(aberto.item) : null}
        aposLigar={aberto?.aposLigar}
        onFechar={() => setAberto(null)}
        onMarcar={(id, marca) => void p.marcar(id, marca)}
      />
    </View>
  );
}

function Contador({ valor, rotulo, destaque }: { valor: number; rotulo: string; destaque?: boolean }) {
  return (
    <View style={s.contador}>
      <Text style={[s.contadorValor, destaque && { color: cores.ticketChipMarcado }]}>{valor}</Text>
      <Text style={s.contadorRotulo}>{rotulo}</Text>
    </View>
  );
}

function Cartao({ item, posicao, onAbrir, onPrimario, onFicha }: { item: ItemPrioridade; posicao: number | null; onAbrir: () => void; onPrimario: () => void; onFicha: () => void }) {
  const c = item.cliente;
  const pv = c.ponto_venda;
  const selo = seloDaAcao(item.tipo);
  const atendido = item.tipo === 'atendido';
  const nome = pv.fantasia ?? pv.razao_social ?? 'Cliente';
  const primario =
    item.encaixar && item.marca?.tipo !== 'ENCAIXADO'
      ? { rotulo: 'Encaixar na rota', icone: 'map-marker-plus-outline' as const }
      : item.tipo === 'ligar'
        ? { rotulo: 'Ligar', icone: 'phone-outline' as const }
        : { rotulo: 'Iniciar visita', icone: 'map-marker-outline' as const };
  return (
    <View style={[s.cartao, atendido && s.cartaoAtendido]}>
      <Pressable onPress={onAbrir} accessibilityRole="button" accessibilityLabel={`${posicao ? `${posicao}º, ` : ''}${nome}, ${selo.rotulo}, nota ${c.score}. Ver por que hoje`} style={s.cartaoTopo}>
        <View style={[s.pos, atendido ? { backgroundColor: cores.sucessoFundo } : { backgroundColor: cores.ticket }]}>
          {atendido ? <MaterialCommunityIcons name="check" size={15} color={cores.sucesso} /> : <Text style={s.posTexto}>{posicao}</Text>}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={s.nome}>{nome}</Text>
          <Text style={s.sub} numberOfLines={1}>
            {[pv.codigo_externo, pv.bairro].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <View style={[s.selo, { backgroundColor: selo.fundo }]}>
            <Text style={[s.seloTexto, { color: selo.texto }]}>{selo.rotulo}</Text>
          </View>
          <Text style={s.nota}>nota {c.score}</Text>
        </View>
      </Pressable>
      <View style={{ gap: 5 }}>
        {c.motivos.slice(0, 3).map((m) => (
          <View key={m.codigo} style={s.motivo}>
            <View style={[s.bolinha, { backgroundColor: corDoGrupo(m.grupo).cor }]} />
            <Text style={s.motivoTexto}>{m.texto}</Text>
          </View>
        ))}
      </View>
      {atendido ? (
        <View style={s.atendidoLinha}>
          <MaterialCommunityIcons name="check" size={16} color={cores.sucesso} />
          <Text style={s.atendidoTexto}>{textoDaAcao(item)}</Text>
        </View>
      ) : (
        <>
          <View style={s.botoes}>
            <Pressable onPress={onPrimario} accessibilityRole="button" style={({ pressed }) => [s.botao, s.botaoPrimario, pressed && { backgroundColor: cores.primariaEscura }]}>
              <MaterialCommunityIcons name={primario.icone} size={18} color={cores.onPrimaria} />
              <Text style={[s.botaoTexto, { color: cores.onPrimaria }]}>{primario.rotulo}</Text>
            </Pressable>
            <Pressable onPress={onFicha} accessibilityRole="button" style={({ pressed }) => [s.botao, s.botaoContorno, pressed && { opacity: 0.85 }]}>
              <Text style={[s.botaoTexto, { color: cores.primariaEscura }]}>Abrir cliente</Text>
            </Pressable>
          </View>
          <Text style={[s.apoio, item.naFila && { color: cores.sucessoTexto, fontWeight: '600' }]}>{textoDaAcao(item)}</Text>
        </>
      )}
    </View>
  );
}

function Vazio({ icone, titulo, texto, botao, onBotao, sucesso }: { icone: 'check' | 'wifi-off'; titulo: string; texto: string; botao?: string; onBotao: () => void; sucesso?: boolean }) {
  return (
    <View style={s.vazio}>
      <View style={[s.vazioIcone, { backgroundColor: sucesso ? cores.sucessoFundo : cores.divisor }]}>
        <MaterialCommunityIcons name={icone} size={34} color={sucesso ? cores.sucesso : cores.textoSecundario} />
      </View>
      <Text style={s.vazioTitulo}>{titulo}</Text>
      <Text style={s.vazioTexto}>{texto}</Text>
      {!!botao && (
        <Pressable onPress={onBotao} accessibilityRole="button" style={[s.botao, sucesso ? s.botaoContorno : s.botaoPrimario, { flex: 0, paddingHorizontal: espaco.lg }]}>
          <Text style={[s.botaoTexto, { color: sucesso ? cores.primariaEscura : cores.onPrimaria }]}>{botao}</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { backgroundColor: cores.ticket, paddingHorizontal: espaco.lg, paddingBottom: espaco.lg, gap: espaco.md },
  topoLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  voltar: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -espaco.sm },
  titulo: { fontSize: 18, fontWeight: '700', color: cores.ticketTexto },
  subtitulo: { fontSize: 12, color: cores.ticketTextoSecundario },
  atualizar: { width: 44, height: 44, borderRadius: 22, backgroundColor: cores.ticketChip, alignItems: 'center', justifyContent: 'center' },
  contadores: { flexDirection: 'row', gap: espaco.sm },
  contador: { flex: 1, backgroundColor: cores.ticketChip, borderRadius: raio.md, paddingHorizontal: 10, paddingVertical: espaco.sm, gap: 2 },
  contadorValor: { fontSize: 20, fontWeight: '800', color: cores.ticketTexto, fontVariant: ['tabular-nums'] },
  contadorRotulo: { fontSize: 12, color: cores.ticketTextoSecundario },
  corpo: { padding: espaco.lg, gap: 10 },
  offline: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: cores.acentoClaro, borderWidth: 1, borderColor: cores.acentoBorda, borderRadius: raio.md, padding: espaco.md },
  offlineTexto: { flex: 1, fontSize: 13, lineHeight: 18, color: cores.acentoTexto },
  filtros: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { height: 36, paddingHorizontal: 10, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard, justifyContent: 'center' },
  chipAtivo: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  chipTexto: { fontSize: 13, fontWeight: '600', color: cores.texto },
  chipTextoAtivo: { color: cores.onPrimaria },
  legendaLista: { fontSize: 12, color: cores.textoSecundario },
  vazioFiltro: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center', padding: espaco.xl, borderWidth: 1, borderStyle: 'dashed', borderColor: cores.bordaForte, borderRadius: raio.lg },
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, paddingHorizontal: 14, paddingVertical: espaco.md, gap: 10 },
  cartaoAtendido: { backgroundColor: cores.fundo },
  cartaoTopo: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  pos: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  posTexto: { fontSize: 13, fontWeight: '700', color: cores.ticketTexto },
  nome: { ...tipografia.destaque, color: cores.texto },
  sub: { fontSize: 12, color: cores.textoSecundario },
  selo: { paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  seloTexto: { fontSize: 11, fontWeight: '700' },
  nota: { fontSize: 11, color: cores.textoSecundario },
  motivo: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  bolinha: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
  motivoTexto: { flex: 1, fontSize: 13, lineHeight: 18, color: cores.texto },
  botoes: { flexDirection: 'row', gap: espaco.sm },
  botao: { flex: 1, minHeight: 44, borderRadius: raio.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  botaoPrimario: { backgroundColor: cores.primaria },
  botaoContorno: { borderWidth: 1, borderColor: cores.primariaMedia },
  botaoTexto: { fontSize: 14, fontWeight: '700' },
  apoio: { fontSize: 12, color: cores.textoSecundario },
  atendidoLinha: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  atendidoTexto: { fontSize: 13, fontWeight: '600', color: cores.sucessoTexto },
  vazio: { alignItems: 'center', gap: espaco.md, paddingVertical: espaco.xxl, paddingHorizontal: espaco.lg },
  vazioIcone: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  vazioTitulo: { ...tipografia.titulo, color: cores.texto, textAlign: 'center' },
  vazioTexto: { ...tipografia.corpoSecundario, fontSize: 14, lineHeight: 21, color: cores.textoSecundario, textAlign: 'center', maxWidth: 300 },
});
