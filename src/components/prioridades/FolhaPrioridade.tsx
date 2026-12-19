import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { lojaParaFicha } from '../inicio/BlocoDoTrade';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { corDoGrupo, formatarTelefone, seloDaAcao, telefoneParaDiscar, type ItemPrioridade, type MarcaLocal } from '../../lib/prioridades';
import { cores, espaco, raio, tipografia } from '../../theme';
import { useAcoesCliente } from '../cliente/useAcoesCliente';

// "Por que hoje" (docs/172 §2.3, protótipo tela 3): folha do cliente com os motivos e os pontos de
// cada um, quatro números e a ação sugerida primeiro. Depois de ligar, "Como foi a ligação?":
// Iniciar pedido, Registrar não venda, "Não atendeu" e "Ligar mais tarde" (essas duas só no
// aparelho, tiram o cliente do topo hoje; decisão 3).

export function FolhaPrioridade({
  item,
  posicao,
  aposLigar,
  onFechar,
  onMarcar,
}: {
  item: ItemPrioridade | null;
  posicao: number | null;
  /** Abre já no "Como foi a ligação?" (o "Ligar" do cartão já discou). */
  aposLigar?: boolean;
  onFechar: () => void;
  onMarcar: (clienteId: string, marca: MarcaLocal['tipo'] | null) => void;
}) {
  const insets = useSafeAreaInsets();
  const [ligou, setLigou] = useState(false);
  const clienteId = item?.cliente.ponto_venda.id ?? null;
  const lojaQuery = useQuery({ queryKey: ['loja-ficha', clienteId], queryFn: () => lojaParaFicha(clienteId!), enabled: !!clienteId });
  const loja = lojaQuery.data ?? null;
  const acoes = useAcoesCliente(loja);

  useEffect(() => setLigou(!!aposLigar), [clienteId, aposLigar]);

  if (!item) return null;
  const c = item.cliente;
  const pv = c.ponto_venda;
  const selo = seloDaAcao(item.tipo);
  const discar = telefoneParaDiscar(pv.telefone);
  const ind = c.indicadores;
  const comLoja = (acao: () => unknown) => () => {
    if (!loja) {
      Alert.alert('Cliente fora do celular', 'Esta loja ainda não está na carteira baixada neste celular. Sincronize com internet e tente de novo.');
      return;
    }
    onFechar();
    acao();
  };

  async function ligar() {
    if (!discar) return;
    await Linking.openURL(`tel:${discar}`).catch(() => Alert.alert('Não deu para ligar', 'Este celular não abriu o discador.'));
    setLigou(true);
  }

  function marcar(tipo: MarcaLocal['tipo']) {
    onMarcar(pv.id, tipo);
    onFechar();
  }

  const indicadores = [
    { rotulo: 'Última compra', valor: ind.ultima_compra ? `${dataCurta(ind.ultima_compra)}${ind.dias_sem_compra !== null ? ` · há ${ind.dias_sem_compra} ${ind.dias_sem_compra === 1 ? 'dia' : 'dias'}` : ''}` : 'Sem compra' },
    { rotulo: 'Ticket médio', valor: ind.ticket_medio !== null ? formatarMoeda(ind.ticket_medio) : '—' },
    { rotulo: 'Mix', valor: ind.mix ? `${ind.mix.comprando} de ${ind.mix.sortimento} produtos` : '—' },
    { rotulo: 'Em atraso', valor: ind.titulos_vencidos_valor ? formatarMoeda(ind.titulos_vencidos_valor) : 'Nada', cor: ind.titulos_vencidos_valor ? cores.erroTexto : undefined },
  ];
  const sub = [pv.codigo_externo, pv.bairro, pv.contato_nome ? `comprador: ${pv.contato_nome}` : null].filter(Boolean).join(' · ');
  const visitarPrimeiro = item.tipo === 'visitar' || !discar;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onFechar} statusBarTranslucent>
      <Pressable style={s.fundo} onPress={onFechar} accessibilityLabel="Fechar e voltar às prioridades" />
      <View style={[s.folha, { paddingBottom: insets.bottom + espaco.lg }]} accessibilityViewIsModal>
        <View style={s.alca} />
        <ScrollView contentContainerStyle={{ gap: espaco.md }} bounces={false}>
          <View style={s.topo}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={s.nome}>{pv.fantasia ?? pv.razao_social ?? 'Cliente'}</Text>
              {!!sub && <Text style={s.sub}>{sub}</Text>}
            </View>
            <View style={{ alignItems: 'flex-end', gap: 3 }}>
              <View style={[s.selo, { backgroundColor: selo.fundo }]}>
                <Text style={[s.seloTexto, { color: selo.texto }]}>{selo.rotulo}</Text>
              </View>
              <Text style={s.sub}>{posicao ? `${posicao}º de hoje · ` : ''}nota {c.score}</Text>
            </View>
          </View>

          <View style={s.porque}>
            <Text style={s.porqueTitulo}>Por que hoje</Text>
            {c.motivos.map((m) => {
              const g = corDoGrupo(m.grupo);
              return (
                <View key={m.codigo} style={s.motivo}>
                  <View style={[s.grupo, { backgroundColor: g.fundo }]}>
                    <Text style={[s.grupoTexto, { color: g.texto }]}>{g.rotulo}</Text>
                  </View>
                  <Text style={s.motivoTexto}>{m.texto}</Text>
                  <Text style={s.pontos}>+{m.pontos}</Text>
                </View>
              );
            })}
          </View>

          <View style={s.grade}>
            {indicadores.map((i) => (
              <View key={i.rotulo} style={s.indicador}>
                <Text style={s.indRotulo}>{i.rotulo}</Text>
                <Text style={[s.indValor, i.cor ? { color: i.cor } : null]} numberOfLines={1} adjustsFontSizeToFit>
                  {i.valor}
                </Text>
              </View>
            ))}
          </View>

          {!ligou ? (
            <View style={{ gap: espaco.sm }}>
              {visitarPrimeiro ? (
                <Botao primario icone="map-marker-outline" rotulo="Iniciar visita" onPress={comLoja(acoes.abrirVisita)} />
              ) : (
                <Botao primario icone="phone-outline" rotulo={`Ligar para ${formatarTelefone(pv.telefone)}`} onPress={() => void ligar()} />
              )}
              <View style={s.linha}>
                {visitarPrimeiro && discar ? (
                  <Botao icone="phone-outline" rotulo="Ligar" onPress={() => void ligar()} />
                ) : !visitarPrimeiro ? (
                  <Botao rotulo="Iniciar visita" onPress={comLoja(acoes.abrirVisita)} />
                ) : null}
                <Botao rotulo="Abrir ficha" onPress={comLoja(acoes.abrirFicha)} />
              </View>
              <Text style={s.nota}>"Iniciar pedido" e "Registrar não venda" continuam na ficha do cliente e na visita.</Text>
            </View>
          ) : (
            <View style={{ gap: espaco.sm }}>
              <Text style={s.comoFoi}>Como foi a ligação?</Text>
              {acoes.emitePedido && <Botao primario rotulo="Vai comprar: Iniciar pedido" onPress={comLoja(acoes.iniciarPedido)} />}
              <Botao rotulo="Não vai comprar: Registrar não venda" onPress={comLoja(acoes.registrarNaoVenda)} />
              <View style={s.linha}>
                <Botao neutro rotulo="Não atendeu" onPress={() => marcar('NAO_ATENDEU')} />
                <Botao neutro rotulo="Ligar mais tarde" onPress={() => marcar('LIGAR_MAIS_TARDE')} />
              </View>
              <Text style={s.nota}>"Não atendeu" e "Ligar mais tarde" ficam só neste celular: o cliente desce na lista de hoje.</Text>
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

function dataCurta(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}`;
}

function Botao({ rotulo, onPress, primario, neutro, icone }: { rotulo: string; onPress: () => void; primario?: boolean; neutro?: boolean; icone?: keyof typeof MaterialCommunityIcons.glyphMap }) {
  const cor = primario ? cores.onPrimaria : neutro ? cores.texto : cores.primariaEscura;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [s.botao, primario ? s.botaoPrimario : neutro ? s.botaoNeutro : s.botaoContorno, pressed && { opacity: 0.85 }]}
    >
      {icone && <MaterialCommunityIcons name={icone} size={18} color={cor} />}
      <Text style={[s.botaoTexto, { color: cor }]}>{rotulo}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: cores.veu },
  folha: { maxHeight: '88%', backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, paddingHorizontal: espaco.lg, paddingTop: espaco.sm, gap: espaco.md },
  alca: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: cores.bordaForte },
  topo: { flexDirection: 'row', gap: espaco.md, alignItems: 'flex-start' },
  nome: { ...tipografia.subtitulo, fontSize: 18, fontWeight: '800', color: cores.texto },
  sub: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  selo: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: raio.pill },
  seloTexto: { fontSize: 12, fontWeight: '700' },
  porque: { backgroundColor: cores.fundo, borderRadius: raio.md + 2, padding: espaco.md, gap: espaco.sm },
  porqueTitulo: { fontSize: 13, fontWeight: '700', color: cores.primariaTexto },
  motivo: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  grupo: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: raio.pill, marginTop: 1 },
  grupoTexto: { fontSize: 11, fontWeight: '700' },
  motivoTexto: { flex: 1, fontSize: 13, lineHeight: 18, color: cores.texto },
  pontos: { fontSize: 12, fontWeight: '600', color: cores.textoSecundario },
  grade: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  indicador: { flexBasis: '47%', flexGrow: 1, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: 10, paddingVertical: espaco.sm, gap: 2 },
  indRotulo: { fontSize: 12, color: cores.textoSecundario },
  indValor: { fontSize: 15, fontWeight: '700', color: cores.texto, fontVariant: ['tabular-nums'] },
  linha: { flexDirection: 'row', gap: espaco.sm },
  botao: { flex: 1, minHeight: 48, borderRadius: raio.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, paddingHorizontal: espaco.md },
  botaoPrimario: { backgroundColor: cores.primaria },
  botaoContorno: { borderWidth: 1, borderColor: cores.primariaMedia },
  botaoNeutro: { borderWidth: 1, borderColor: cores.borda },
  botaoTexto: { ...tipografia.botao, textAlign: 'center' },
  nota: { ...tipografia.corpoSecundario, fontSize: 12, lineHeight: 17, color: cores.textoSecundario },
  comoFoi: { ...tipografia.destaque, color: cores.texto },
});
