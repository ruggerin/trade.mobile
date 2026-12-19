import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import { Celula, Grupo, type Icone } from './ui';

export type ResultadoEnvio = 'aprovado' | 'autorizacao' | 'fila';

const TEXTO: Record<ResultadoEnvio, { icone: Icone; titulo: string; texto: string }> = {
  aprovado: { icone: 'check', titulo: 'Pedido enviado', texto: 'Aprovado. Vai para o ERP e volta com o número do pedido.' },
  autorizacao: { icone: 'clock-outline', titulo: 'Enviado para autorização', texto: 'O gestor recebe agora. Você acompanha em Pedidos.' },
  fila: { icone: 'cloud-upload-outline', titulo: 'Na fila do aparelho', texto: 'Sem internet agora. O pedido sobe sozinho quando a rede voltar, sem duplicar.' },
};

// Depois de enviar (docs/121): o resultado, o resumo e o que fazer em seguida.
export function PedidoConcluido({
  resultado,
  cliente,
  total,
  itens,
  condicoes,
  onCopia,
  onVoltar,
}: {
  resultado: ResultadoEnvio;
  cliente: string;
  total: number;
  itens: number;
  condicoes: string;
  onCopia: (() => void) | null;
  onVoltar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const t = TEXTO[resultado];
  return (
    <View style={[s.tela, { paddingBottom: insets.bottom + espaco.lg }]}>
      <View style={[s.topo, { paddingTop: insets.top + espaco.xxl }]}>
        <View style={s.anel}>
          <MaterialCommunityIcons name={t.icone} size={34} color={cores.ticket} />
        </View>
        <Text style={s.titulo}>{t.titulo}</Text>
        <Text style={s.texto}>{t.texto}</Text>
      </View>
      <View style={{ padding: espaco.lg, gap: espaco.lg, flex: 1 }}>
        <Grupo>
          <Celula primeira rotulo={cliente} valor={formatarMoeda(total)} />
          <Celula rotulo={`${itens} ${itens === 1 ? 'item' : 'itens'}`} sub={condicoes} />
        </Grupo>
        <View style={{ flex: 1 }} />
        {onCopia && (
          <Pressable style={[s.botao, s.botaoSuave]} onPress={onCopia} accessibilityRole="button">
            <MaterialCommunityIcons name="share-variant-outline" size={18} color={cores.primaria} />
            <Text style={[s.botaoTexto, { color: cores.primaria }]}>Enviar cópia ao cliente</Text>
          </Pressable>
        )}
        <Pressable style={s.botao} onPress={onVoltar} accessibilityRole="button">
          <Text style={s.botaoTexto}>Voltar</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  tela: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: cores.fundo, zIndex: 10 },
  topo: { backgroundColor: cores.ticket, alignItems: 'center', paddingHorizontal: espaco.xl, paddingBottom: espaco.xl, gap: espaco.sm },
  anel: { width: 72, height: 72, borderRadius: 36, backgroundColor: cores.ticketMeta, alignItems: 'center', justifyContent: 'center', marginBottom: espaco.sm },
  titulo: { ...tipografia.tituloGrande, color: cores.ticketTexto, textAlign: 'center' },
  texto: { ...tipografia.corpo, color: cores.ticketTextoSecundario, textAlign: 'center', maxWidth: 300 },
  botao: { flexDirection: 'row', gap: espaco.sm, height: 52, borderRadius: raio.md, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center' },
  botaoSuave: { backgroundColor: cores.primariaClara },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
});
