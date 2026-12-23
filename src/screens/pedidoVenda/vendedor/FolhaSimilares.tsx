import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../components/base/Texto';
import { buscarSimilares, MOTIVO_SIMILAR, type ContextoSimilares, type Similar } from '../../../lib/api/similares';
import { useEstaOnline } from '../../../lib/network';
import { formatarMoeda, mensagemErroPedido } from '../../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../../theme';
import { Miniatura } from '../ui';

const numero = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });

// Folha "Ver similar" (docs/193 §4; protótipo V1 "Produtos no pedido"): os similares que o servidor
// acha (mesma seção, mesma marca ou preço parecido, com estoque e na tabela do cliente). Só com
// internet; sem ela, a folha avisa em vez de mostrar uma lista vazia.
export function FolhaSimilares({
  produto,
  contexto,
  rotuloAcao,
  ajuda,
  onEscolher,
  onFechar,
}: {
  // null = folha fechada.
  produto: { id: string; descricao: string } | null;
  contexto: ContextoSimilares | null;
  // "Trocar" (item no pedido ou cortado) ou "Incluir" (produto fora do pedido).
  rotuloAcao: string;
  ajuda?: string;
  onEscolher: (similar: Similar) => void;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const online = useEstaOnline();
  const query = useQuery({
    queryKey: ['produtos-similares', produto?.id, contexto?.pontoVendaId, contexto?.planoId ?? null, contexto?.filialId ?? null],
    queryFn: () => buscarSimilares(produto!.id, contexto!),
    enabled: !!produto && !!contexto && online,
    retry: false,
    staleTime: 60_000,
  });
  const similares = query.data?.similares ?? [];

  return (
    <Modal visible={!!produto} transparent animationType="fade" onRequestClose={onFechar} statusBarTranslucent>
      <Pressable style={s.fundo} onPress={onFechar} accessibilityLabel="Fechar os similares" />
      <View style={[s.folha, { paddingBottom: insets.bottom + espaco.lg }]} accessibilityViewIsModal>
        <View style={s.alca} />
        <Text style={s.titulo} numberOfLines={2}>
          Similares de {produto?.descricao}
        </Text>
        <Text style={s.ajuda}>{ajuda ?? 'Mesma seção, da mesma marca ou com preço parecido, com estoque e no preço da tabela deste cliente.'}</Text>

        {!online ? (
          <View style={s.aviso} accessibilityRole="alert">
            <MaterialCommunityIcons name="cloud-off-outline" size={18} color={cores.acentoTexto} />
            <Text style={s.avisoTexto}>Sem internet: os similares só aparecem com internet. Conecte e abra de novo.</Text>
          </View>
        ) : query.isLoading ? (
          <ActivityIndicator style={{ marginVertical: espaco.xl }} color={cores.primaria} />
        ) : query.isError ? (
          <View style={{ gap: espaco.sm }}>
            <View style={s.aviso} accessibilityRole="alert">
              <MaterialCommunityIcons name="alert-circle-outline" size={18} color={cores.acentoTexto} />
              <Text style={s.avisoTexto}>{mensagemErroPedido(query.error, 'Não deu para buscar os similares.')}</Text>
            </View>
            <Pressable style={s.botaoSecundario} onPress={() => void query.refetch()} accessibilityRole="button">
              <Text style={s.botaoSecundarioTexto}>Tentar de novo</Text>
            </Pressable>
          </View>
        ) : similares.length === 0 ? (
          <Text style={s.vazio}>Nenhum similar com estoque na tabela deste cliente.</Text>
        ) : (
          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: espaco.sm }}>
            {similares.map((x) => (
              <View key={x.produto.id} style={s.linha}>
                <Miniatura descricao={x.produto.descricao} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={s.nome} numberOfLines={2}>
                    {x.produto.descricao}
                  </Text>
                  <Text style={s.sub} numberOfLines={1}>
                    {[x.produto.codigo_externo ? `Cód. ${x.produto.codigo_externo}` : null, x.produto.marca?.descricao].filter(Boolean).join(' · ')}
                  </Text>
                  <View style={s.selos}>
                    <View style={s.selo}>
                      <Text style={s.seloTexto}>{MOTIVO_SIMILAR[x.motivo]}</Text>
                    </View>
                    <Text style={s.sub}>{numero(x.estoque)} un em estoque</Text>
                  </View>
                </View>
                <View style={{ alignItems: 'flex-end', gap: espaco.xs }}>
                  <Text style={s.preco}>{formatarMoeda(x.preco_tabela)}</Text>
                  <Pressable
                    style={s.botao}
                    onPress={() => onEscolher(x)}
                    accessibilityRole="button"
                    accessibilityLabel={`${rotuloAcao} por ${x.produto.descricao}`}
                  >
                    <Text style={s.botaoTexto}>{rotuloAcao}</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: cores.sobreFoto },
  folha: { backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, paddingHorizontal: espaco.lg, paddingTop: espaco.sm, gap: espaco.sm },
  alca: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: cores.bordaForte, marginBottom: espaco.xs },
  titulo: { ...tipografia.subtitulo, color: cores.texto },
  ajuda: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  aviso: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start', padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.acentoClaro },
  avisoTexto: { ...tipografia.corpoSecundario, flex: 1, color: cores.acentoTexto },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center', paddingVertical: espaco.lg },
  linha: { flexDirection: 'row', gap: espaco.md, alignItems: 'center', padding: espaco.sm, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda },
  nome: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  selos: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, flexWrap: 'wrap' },
  selo: { paddingHorizontal: espaco.sm, height: 20, justifyContent: 'center', borderRadius: raio.pill, backgroundColor: cores.primariaClara },
  seloTexto: { ...tipografia.legenda, fontSize: 11, color: cores.primaria },
  preco: { ...tipografia.destaque, color: cores.texto, fontVariant: ['tabular-nums'] },
  botao: { height: 36, paddingHorizontal: espaco.md, justifyContent: 'center', borderRadius: raio.md, backgroundColor: cores.primaria },
  botaoTexto: { ...tipografia.legenda, fontSize: 13, color: cores.onPrimaria },
  botaoSecundario: { height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda },
  botaoSecundarioTexto: { ...tipografia.legenda, fontSize: 14, color: cores.primaria },
});
