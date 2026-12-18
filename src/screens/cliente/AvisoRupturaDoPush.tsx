import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import type { ErroDaAba, OcorrenciasTrade, OcorrenciaTrade, ProdutoFicha } from '../../lib/api/fichaCliente';
import { cores, espaco, raio, tipografia } from '../../theme';

/**
 * O que a consulta da aba Trade permite dizer sobre o aviso:
 * - 'conferida': a lista veio do servidor depois que a tela abriu (não do aparelho);
 * - 'carregando': ainda buscando;
 * - 'sem_conferir': sem rede, com erro, só com a lista guardada no aparelho ou consulta desligada.
 */
export type EstadoAvisoRuptura = 'conferida' | 'carregando' | 'sem_conferir';

export function estadoDoAvisoRuptura(
  q: { data?: OcorrenciasTrade; isSuccess: boolean; isError: boolean; isFetching: boolean; dataUpdatedAt: number },
  abertoEm: number,
): EstadoAvisoRuptura {
  if (q.isSuccess && !q.isError && q.data && !q.data.doCache && q.dataUpdatedAt >= abertoEm) return 'conferida';
  if (q.isFetching) return 'carregando';
  return 'sem_conferir';
}

// Cartão do topo da aba Trade quando o cliente abre pelo push "Ruptura numa loja da sua carteira"
// (docs/168 §5, Praxis #428): o produto do aviso, com "Incluir no pedido". Só diz que a ruptura já
// saiu da lista (resolvida, produto encontrado depois) com a lista que acabou de vir do servidor;
// sem rede, com erro ou com a lista antiga do aparelho, diz que não deu para conferir.
export function AvisoRupturaDoPush({
  ocorrencia,
  estado,
  erro,
  onTentar,
  onIncluir,
}: {
  ocorrencia: OcorrenciaTrade | null;
  estado: EstadoAvisoRuptura;
  erro: ErroDaAba;
  onTentar: () => void;
  onIncluir: ((produto: ProdutoFicha) => void) | null;
}) {
  const produto = ocorrencia?.produto ?? null;
  const texto = produto
    ? `${produto.descricao} está em ruptura nesta loja.`
    : estado === 'conferida'
      ? 'A ruptura deste aviso não está mais aberta: alguém resolveu ou o produto voltou à gôndola.'
      : estado === 'carregando'
        ? 'Conferindo se a ruptura deste aviso continua aberta...'
        : erro === 'rede'
          ? 'Sem conexão: não deu para conferir a ruptura deste aviso. Ela aparece aqui quando a rede voltar.'
          : 'Não foi possível conferir a ruptura deste aviso agora.';
  return (
    <View style={s.cartao} accessibilityRole="summary">
      <View style={s.topo}>
        <MaterialCommunityIcons name="bell-ring-outline" size={20} color={cores.primaria} />
        <Text style={s.titulo}>Aviso do trade</Text>
      </View>
      <Text style={s.texto}>{texto}</Text>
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
      {!produto && estado === 'sem_conferir' && (
        <Pressable style={({ pressed }) => [s.tentar, pressed && { opacity: 0.85 }]} onPress={onTentar} accessibilityRole="button">
          <Text style={s.tentarTexto}>Tentar de novo</Text>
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
  tentar: { alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center', paddingHorizontal: espaco.lg, borderRadius: raio.sm, backgroundColor: cores.fundoCard },
  tentarTexto: { fontWeight: '700', color: cores.primaria },
});
