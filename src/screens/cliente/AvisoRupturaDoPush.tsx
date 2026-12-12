import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { OcorrenciaTrade, ProdutoFicha } from '../../lib/api/fichaCliente';
import { cores, espaco, raio, tipografia } from '../../theme';

// Cartão do topo da aba Trade quando o cliente abre pelo push "Ruptura numa loja da sua carteira"
// (docs/168 §5, Praxis #428): o produto do aviso, com "Incluir no pedido". Se a ruptura já saiu da
// lista (resolvida, produto encontrado depois), diz isso em vez de sumir calado.
export function AvisoRupturaDoPush({
  ocorrencia,
  carregando,
  onIncluir,
}: {
  ocorrencia: OcorrenciaTrade | null;
  carregando: boolean;
  onIncluir: ((produto: ProdutoFicha) => void) | null;
}) {
  if (carregando) return null;
  const produto = ocorrencia?.produto ?? null;
  return (
    <View style={s.cartao} accessibilityRole="summary">
      <View style={s.topo}>
        <MaterialCommunityIcons name="bell-ring-outline" size={20} color={cores.primaria} />
        <Text style={s.titulo}>Aviso do trade</Text>
      </View>
      <Text style={s.texto}>
        {produto ? `${produto.descricao} está em ruptura nesta loja.` : 'A ruptura deste aviso não está mais aberta: alguém resolveu ou o produto voltou à gôndola.'}
      </Text>
      {produto && onIncluir && (
        <Pressable
          style={({ pressed }) => [s.botao, pressed && { backgroundColor: cores.primariaEscura }]}
          onPress={() => onIncluir(produto)}
          accessibilityRole="button"
          accessibilityLabel={`Incluir ${produto.descricao} no pedido`}
        >
          <MaterialCommunityIcons name="plus" size={18} color={cores.onPrimaria} />
          <Text style={s.botaoTexto}>Incluir no pedido</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  cartao: { backgroundColor: cores.primariaClara, borderColor: cores.primariaBorda, borderWidth: 1, borderRadius: raio.lg, padding: espaco.md, gap: espaco.sm },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  titulo: { ...tipografia.destaque, color: cores.primaria },
  texto: { ...tipografia.corpo, color: cores.texto },
  botao: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.xs, minHeight: 48, borderRadius: raio.md, backgroundColor: cores.primaria },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
});
