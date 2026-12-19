import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buscarHistoricoCompraProduto, type CompraDoProduto } from '../../../lib/api/pedidoVendedor';
import { formatarMoeda } from '../../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../../theme';

const numero = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const data = (iso: string) => iso.split('-').reverse().join('/');

/** Resumo honesto das compras: só o que veio do servidor, sem média inventada quando falta dado. */
export function resumoDasCompras(compras: CompraDoProduto[]): string | null {
  if (compras.length === 0) return null;
  const ultimaComPreco = compras.find((c) => c.preco_unitario !== null);
  const partes = [`${compras.length} ${compras.length === 1 ? 'compra' : 'compras'} na lista, a última em ${data(compras[0].data)}.`];
  if (ultimaComPreco) partes.push(`Último preço pago: ${formatarMoeda(ultimaComPreco.preco_unitario)} a unidade.`);
  return partes.join(' ');
}

// Folha "Histórico de compra do cliente" do menu ⋮ do produto (docs/140): as últimas compras do
// produto por este cliente, do ERP e do Horus (GET /pontos-venda/{pv}/produtos/{produto}/compras).
export function HistoricoCompraFolha({
  pontoVenda,
  produto,
  onFechar,
}: {
  pontoVenda: { id: string; fantasia: string };
  produto: { id: string; descricao: string } | null;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const query = useQuery({
    queryKey: ['compras-produto', pontoVenda.id, produto?.id],
    queryFn: () => buscarHistoricoCompraProduto(pontoVenda.id, produto!.id),
    enabled: !!produto,
    retry: false,
  });
  const compras = query.data?.compras ?? [];
  const resumo = resumoDasCompras(compras);

  return (
    <Modal visible={!!produto} transparent animationType="slide" onRequestClose={onFechar} statusBarTranslucent>
      <Pressable style={s.fundo} onPress={onFechar} accessibilityLabel="Fechar histórico" />
      <View style={[s.folha, { paddingBottom: insets.bottom + espaco.lg }]} accessibilityViewIsModal>
        <View style={s.alca} />
        <Text style={s.sobre}>Histórico de compra · {pontoVenda.fantasia}</Text>
        <Text style={s.titulo}>{produto?.descricao}</Text>
        {query.isLoading ? (
          <ActivityIndicator style={{ margin: espaco.xl }} color={cores.primaria} />
        ) : query.isError ? (
          <Text style={s.vazio}>Sem conexão. O histórico de compra precisa de internet na primeira vez; depois fica guardado no aparelho.</Text>
        ) : compras.length === 0 ? (
          <Text style={s.vazio}>O cliente não tem compra deste produto registrada no ERP nem no Horus.</Text>
        ) : (
          <ScrollView style={{ maxHeight: 360 }}>
            <View style={[s.linha, s.cabecalho]}>
              <Text style={[s.col, s.cabecalhoTexto]}>Data</Text>
              <Text style={[s.col, s.cabecalhoTexto, { flex: 1.3 }]}>Pedido</Text>
              <Text style={[s.col, s.cabecalhoTexto, s.direita]}>Qtd. (un)</Text>
              <Text style={[s.col, s.cabecalhoTexto, s.direita]}>Preço (un)</Text>
            </View>
            {compras.map((c, i) => (
              <View key={`${c.data}-${i}`} style={s.linha}>
                <Text style={s.col}>{data(c.data)}</Text>
                <Text style={[s.col, { flex: 1.3 }]} numberOfLines={1}>
                  {c.numero_pedido ? `${c.origem === 'ERP' ? 'ERP' : 'Horus'} ${c.numero_pedido}` : c.origem === 'ERP' ? 'ERP' : 'Horus'}
                </Text>
                <Text style={[s.col, s.direita]}>{numero(c.quantidade)}</Text>
                <Text style={[s.col, s.direita]}>{c.preco_unitario === null ? '—' : formatarMoeda(c.preco_unitario)}</Text>
              </View>
            ))}
          </ScrollView>
        )}
        {resumo && <Text style={s.resumo}>{resumo}</Text>}
        <Pressable style={s.botao} onPress={onFechar} accessibilityRole="button">
          <Text style={s.botaoTexto}>Fechar</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: cores.sobreFoto },
  folha: { backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, paddingHorizontal: espaco.lg, paddingTop: espaco.sm, gap: espaco.sm },
  alca: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: cores.bordaForte, marginBottom: espaco.sm },
  sobre: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  titulo: { ...tipografia.subtitulo, color: cores.texto },
  linha: { flexDirection: 'row', paddingVertical: espaco.sm, borderBottomWidth: 1, borderBottomColor: cores.divisor },
  cabecalho: { borderBottomColor: cores.borda },
  cabecalhoTexto: { ...tipografia.legenda, fontSize: 11, color: cores.textoSecundario },
  col: { ...tipografia.corpoSecundario, flex: 1, color: cores.texto, fontVariant: ['tabular-nums'] },
  direita: { textAlign: 'right' },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, paddingVertical: espaco.lg },
  resumo: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.texto, padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.fundo },
  botao: { height: 48, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.primariaClara },
  botaoTexto: { ...tipografia.botao, color: cores.primaria },
});
