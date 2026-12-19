import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './base/Texto';
import { buscarPoliticaSaldoFlex } from '../lib/api/parametros';
import { buscarMeuSaldoFlex } from '../lib/api/saldoFlex';
import { formatarMoeda } from '../lib/pedidoVenda';
import { filaParaFlex, liquidoDaFila } from '../lib/saldoFlex';
import { cores, espaco, raio, tipografia } from '../theme';
import { usePedidosNaFila } from './PedidosNaFila';

// Cartão "Saldo flex" do Início do vendedor (docs/160, protótipo V3 "Inicio"). Só aparece com
// PEDIDO_VENDA_SALDO_FLEX ligado. O saldo já desconta os pedidos da fila do aparelho; tocar abre o
// extrato. Sem internet mostra o último saldo guardado. `aoLado` é o ponto de extensão para o cartão
// "Comissão prevista" (docs/156), que divide a linha com ele no protótipo; com o flex desligado o
// Início mostra a comissão sozinha, sem esta linha (docs/164).
export function CartaoSaldoFlex({ onPress, aoLado }: { onPress: () => void; aoLado?: ReactNode }) {
  const politicaQuery = useQuery({ queryKey: ['politica-saldo-flex'], queryFn: buscarPoliticaSaldoFlex });
  const ligado = politicaQuery.data?.habilitado ?? false;
  const saldoQuery = useQuery({ queryKey: ['saldo-flex'], queryFn: buscarMeuSaldoFlex, enabled: ligado, retry: false });
  const { pedidos } = usePedidosNaFila();
  // Desligado (ou carregando a política): nada. Quem monta o Início decide mostrar a comissão sozinha.
  if (!ligado) return null;

  const saldo = saldoQuery.data ? Math.round((saldoQuery.data.saldo + liquidoDaFila(filaParaFlex(pedidos))) * 100) / 100 : null;
  return (
    <View style={s.linha}>
      <Pressable
        style={({ pressed }) => [s.cartao, pressed && { backgroundColor: cores.fundo }]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={saldo === null ? 'Saldo flex. Ver extrato' : `Saldo flex: ${formatarMoeda(saldo)} para dar desconto. Ver extrato`}
      >
        <Text style={s.rotulo}>Saldo flex</Text>
        <Text style={[s.valor, saldo !== null && saldo < 0 && { color: cores.erroTexto }]} numberOfLines={1} adjustsFontSizeToFit>
          {saldo === null ? '—' : formatarMoeda(saldo)}
        </Text>
        <Text style={s.sub}>{saldo === null ? (saldoQuery.isError ? 'sem conexão' : 'carregando') : 'para dar desconto'}</Text>
        <Text style={s.link}>Ver extrato ›</Text>
      </Pressable>
      {aoLado}
    </View>
  );
}

const s = StyleSheet.create({
  linha: { flexDirection: 'row', gap: espaco.md },
  cartao: { flex: 1, backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, padding: espaco.md, gap: 2 },
  rotulo: { ...tipografia.legenda, color: cores.textoSecundario },
  valor: { ...tipografia.subtitulo, color: cores.sucessoTexto, fontVariant: ['tabular-nums'] },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  link: { ...tipografia.legenda, fontSize: 13, color: cores.primaria, marginTop: espaco.xs },
});
