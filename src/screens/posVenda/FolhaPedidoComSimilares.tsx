import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../components/base/Texto';
import type { UltimaCompra } from '../../lib/api/pedidosVenda';
import type { ContextoSimilares, Similar } from '../../lib/api/similares';
import { useEstaOnline } from '../../lib/network';
import { cores, espaco, raio, tipografia } from '../../theme';
import { pedidoComSimilares, type ItemCortado } from '../pedidoVenda/similares';
import { FolhaSimilares } from '../pedidoVenda/vendedor/FolhaSimilares';
import { Aviso, Botao } from './ui';

const numero = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });

// "Emitir pedido com similares" depois de um corte do ERP (docs/193 §4; protótipo V1 "Acompanhamento"):
// para cada item que ficou fora, o vendedor escolhe um similar com estoque; o pedido novo nasce com os
// similares na quantidade que ficou fora (em unidades). Item sem similar escolhido fica de fora.
export function FolhaPedidoComSimilares({
  visivel,
  cortados,
  contexto,
  ocupado,
  onEmitir,
  onFechar,
}: {
  visivel: boolean;
  cortados: ItemCortado[];
  contexto: ContextoSimilares | null;
  ocupado?: boolean;
  onEmitir: (itens: UltimaCompra['itens']) => void;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const online = useEstaOnline();
  const [escolhas, setEscolhas] = useState<Record<string, Similar | undefined>>({});
  const [escolhendo, setEscolhendo] = useState<ItemCortado | null>(null);
  const itens = pedidoComSimilares(cortados, escolhas);

  return (
    <Modal visible={visivel} transparent animationType="fade" onRequestClose={onFechar} statusBarTranslucent>
      <Pressable style={s.fundo} onPress={onFechar} accessibilityLabel="Fechar" />
      <View style={[s.folha, { paddingBottom: insets.bottom + espaco.lg }]} accessibilityViewIsModal>
        <View style={s.alca} />
        <Text style={s.titulo}>Emitir pedido com similares</Text>
        <Text style={s.ajuda}>Escolha um similar com estoque para cada item que ficou fora. A quantidade é a que o ERP cortou.</Text>
        {!online && <Aviso tom="atencao" icone="cloud-off-outline" texto="Sem internet: os similares só aparecem com internet. Conecte para escolher." />}

        <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: espaco.sm }}>
          {cortados.map((c) => {
            const e = escolhas[c.id];
            return (
              <View key={c.id} style={s.linha}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={s.nome} numberOfLines={2}>
                    {c.descricao}
                  </Text>
                  <Text style={s.sub}>Ficou fora: {numero(c.quantidade)} un</Text>
                  {e ? (
                    <View style={s.escolhido}>
                      <MaterialCommunityIcons name="swap-horizontal" size={14} color={cores.sucessoTexto} />
                      <Text style={s.escolhidoTexto} numberOfLines={2}>
                        {e.produto.descricao}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <View style={{ gap: espaco.xs, alignItems: 'flex-end' }}>
                  <Pressable
                    style={[s.botao, !online && { opacity: 0.5 }]}
                    disabled={!online}
                    onPress={() => setEscolhendo(c)}
                    accessibilityRole="button"
                    accessibilityLabel={`${e ? 'Trocar o similar de' : 'Escolher similar para'} ${c.descricao}`}
                  >
                    <Text style={s.botaoTexto}>{e ? 'Trocar' : 'Escolher similar'}</Text>
                  </Pressable>
                  {e && (
                    <Pressable onPress={() => setEscolhas((a) => ({ ...a, [c.id]: undefined }))} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remover o similar de ${c.descricao}`}>
                      <Text style={s.remover}>Remover</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </ScrollView>

        <Botao
          icone="cart-arrow-right"
          titulo={itens.length ? `Emitir pedido com ${itens.length} ${itens.length === 1 ? 'similar' : 'similares'}` : 'Escolha ao menos um similar'}
          desabilitado={itens.length === 0}
          ocupado={ocupado}
          onPress={() => onEmitir(itens)}
        />
      </View>

      <FolhaSimilares
        produto={escolhendo ? { id: escolhendo.produtoId, descricao: escolhendo.descricao } : null}
        contexto={contexto}
        rotuloAcao="Escolher"
        onEscolher={(x) => {
          const c = escolhendo!;
          setEscolhendo(null);
          setEscolhas((a) => ({ ...a, [c.id]: x }));
        }}
        onFechar={() => setEscolhendo(null)}
      />
    </Modal>
  );
}

const s = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: cores.sobreFoto },
  folha: { backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, paddingHorizontal: espaco.lg, paddingTop: espaco.sm, gap: espaco.sm },
  alca: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: cores.bordaForte, marginBottom: espaco.xs },
  titulo: { ...tipografia.subtitulo, color: cores.texto },
  ajuda: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  linha: { flexDirection: 'row', gap: espaco.md, alignItems: 'center', padding: espaco.sm, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda },
  nome: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  escolhido: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  escolhidoTexto: { ...tipografia.corpoSecundario, fontSize: 12, flex: 1, color: cores.sucessoTexto, fontWeight: '600' },
  botao: { height: 36, paddingHorizontal: espaco.md, justifyContent: 'center', borderRadius: raio.md, borderWidth: 1, borderColor: cores.primaria },
  botaoTexto: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
  remover: { ...tipografia.legenda, fontSize: 12, color: cores.erroTexto },
});
