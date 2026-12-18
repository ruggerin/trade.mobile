import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { cores, espaco, raio, tipografia } from '../../theme';

// Topo do pedido (docs/121): só quem é o cliente — razão social e código. As condições (filial,
// tipo de venda, plano, cobrança) ficam na aba Cabeçalho; o total fica no rodapé.

export type ChaveCondicao = 'filial' | 'tipo' | 'plano' | 'cobranca';

export function TicketPedido({
  razaoSocial,
  codigo,
  selo,
  semInternet,
  topo,
  onVoltar,
}: {
  razaoSocial: string;
  codigo: string | null;
  selo: { label: string } | null;
  semInternet: boolean;
  topo: number;
  onVoltar: () => void;
}) {
  return (
    <View style={[s.ticket, { paddingTop: topo + espaco.sm }]}>
      <Pressable onPress={onVoltar} hitSlop={10} style={s.voltar} accessibilityRole="button" accessibilityLabel="Voltar">
        <MaterialCommunityIcons name="arrow-left" size={24} color={cores.ticketTexto} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.cliente} numberOfLines={1}>
          {razaoSocial}
        </Text>
        {!!codigo && <Text style={s.codigo}>Código {codigo}</Text>}
      </View>
      {semInternet ? (
        <View style={s.selo}>
          <MaterialCommunityIcons name="cloud-off-outline" size={14} color={cores.ticketChipMarcado} />
          <Text style={[s.seloTexto, { color: cores.ticketChipMarcado }]}>sem internet</Text>
        </View>
      ) : selo ? (
        <View style={s.selo}>
          <Text style={s.seloTexto}>{selo.label}</Text>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  ticket: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, backgroundColor: cores.ticket, paddingHorizontal: espaco.lg, paddingBottom: espaco.md },
  voltar: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', marginLeft: -espaco.sm },
  cliente: { ...tipografia.destaque, color: cores.ticketTexto },
  codigo: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.ticketTextoSecundario, fontVariant: ['tabular-nums'] },
  selo: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: espaco.sm, paddingVertical: 4, borderRadius: raio.pill, backgroundColor: cores.ticketChip },
  seloTexto: { ...tipografia.legenda, color: cores.ticketTexto },
});
