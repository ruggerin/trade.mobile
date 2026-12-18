import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './base/Texto';
import { useAuth } from '../lib/auth/AuthContext';
import { excluirPedidoLocal, listarPedidosLocais, voltarPedidoLocalParaFila, type PedidoLocal } from '../lib/db/filaPedidosVenda';
import { processarFilaEnvio } from '../lib/filaEnvio';
import { formatarMoeda } from '../lib/pedidoVenda';
import { useAoAtualizarFilaEnvio } from '../lib/useFilaEnvioAtualizada';
import { cores, espaco, raio, tipografia } from '../theme';

/** Pedidos de venda fechados sem internet que ainda estão no aparelho (docs/120). */
export function usePedidosNaFila(): { pedidos: PedidoLocal[]; recarregar: () => void } {
  const { usuario } = useAuth();
  const query = useQuery({
    queryKey: ['pedidos-venda-fila', usuario?.id],
    queryFn: () => listarPedidosLocais(usuario!.id),
    enabled: !!usuario,
  });
  const recarregar = useCallback(() => void query.refetch(), [query]);
  // Cada passada da fila pode ter mandado ou recusado algum.
  useAoAtualizarFilaEnvio(recarregar);
  return { pedidos: query.data ?? [], recarregar };
}

export function PedidosNaFila({ onAbrirPedido }: { onAbrirPedido: (pedidoId: string) => void }) {
  const { usuario } = useAuth();
  const { pedidos, recarregar } = usePedidosNaFila();
  if (pedidos.length === 0) return null;

  const tentarDeNovo = async (p: PedidoLocal) => {
    await voltarPedidoLocalParaFila(p.id);
    recarregar();
    if (usuario) void processarFilaEnvio(usuario.id).catch(() => {});
  };
  const descartar = (p: PedidoLocal) =>
    Alert.alert('Descartar pedido?', `O pedido de ${p.pontoVenda.fantasia} sai do aparelho e não será enviado.`, [
      { text: 'Voltar', style: 'cancel' },
      {
        text: 'Descartar',
        style: 'destructive',
        onPress: () => void excluirPedidoLocal(p.id).then(recarregar),
      },
    ]);

  return (
    <View style={styles.bloco}>
      <Text style={styles.titulo}>No aparelho, esperando envio</Text>
      {pedidos.map((p) => (
        <View key={p.id} style={[styles.card, p.status === 'ERRO' && styles.cardErro]}>
          <View style={styles.linha}>
            <MaterialCommunityIcons
              name={p.status === 'ERRO' ? 'alert-circle-outline' : 'cloud-upload-outline'}
              size={20}
              color={p.status === 'ERRO' ? cores.erroTexto : cores.acentoTexto}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.loja} numberOfLines={1}>
                {p.pontoVenda.fantasia}
              </Text>
              <Text style={styles.secundario}>
                {new Date(p.criadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · {p.itens.length}{' '}
                {p.itens.length === 1 ? 'item' : 'itens'}
                {/* Orçamento salvo sem internet (docs/140): a fila só cria, não envia. */}
                {p.orcamento ? ' · Orçamento' : ''}
              </Text>
            </View>
            <Text style={styles.total}>{formatarMoeda(p.total)}</Text>
          </View>
          {p.status === 'ERRO' ? (
            <>
              <Text style={styles.erro}>Recusado: {p.erro}</Text>
              <View style={styles.acoes}>
                {p.servidorId && (
                  <Pressable onPress={() => onAbrirPedido(p.servidorId!)} hitSlop={6}>
                    <Text style={styles.acao}>Abrir e corrigir</Text>
                  </Pressable>
                )}
                <Pressable onPress={() => void tentarDeNovo(p)} hitSlop={6}>
                  <Text style={styles.acao}>Tentar de novo</Text>
                </Pressable>
                <Pressable onPress={() => descartar(p)} hitSlop={6}>
                  <Text style={[styles.acao, { color: cores.erroTexto }]}>Descartar</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <Text style={styles.secundario}>Na fila: vai sozinho quando a internet voltar.</Text>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bloco: { gap: espaco.sm, marginBottom: espaco.md },
  titulo: { ...tipografia.rotulo, color: cores.textoSecundario, textTransform: 'uppercase' },
  card: {
    gap: espaco.sm,
    backgroundColor: cores.acentoClaro,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.acentoBorda,
    padding: espaco.md,
  },
  cardErro: { backgroundColor: cores.erroFundo, borderColor: cores.erroBorda },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  loja: { ...tipografia.destaque, color: cores.texto },
  secundario: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  total: { ...tipografia.subtitulo, color: cores.texto },
  erro: { ...tipografia.corpoSecundario, color: cores.erroTexto },
  acoes: { flexDirection: 'row', gap: espaco.lg },
  acao: { ...tipografia.botao, color: cores.primaria },
});
