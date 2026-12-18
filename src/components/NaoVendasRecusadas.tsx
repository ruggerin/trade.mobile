import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './base/Texto';
import { useAuth } from '../lib/auth/AuthContext';
import { excluirNaoVendaLocal, listarNaoVendasLocais, voltarNaoVendaLocalParaFila } from '../lib/db/filaNaoVendas';
import { processarFilaEnvio } from '../lib/filaEnvio';
import { useAoAtualizarFilaEnvio } from '../lib/useFilaEnvioAtualizada';
import { cores, espaco, raio, tipografia } from '../theme';

// "Não vendeu" feito sem internet que o servidor recusou (docs/120, lib/filaNaoVendas.ts): o
// motivo da recusa e o que fazer — tentar de novo ou descartar. Some quando não há nenhum.
export function NaoVendasRecusadas() {
  const { usuario } = useAuth();
  const query = useQuery({
    queryKey: ['nao-vendas-fila', usuario?.id],
    queryFn: async () => (await listarNaoVendasLocais(usuario!.id)).filter((n) => n.status === 'ERRO'),
    enabled: !!usuario,
  });
  const recarregar = useCallback(() => void query.refetch(), [query]);
  useAoAtualizarFilaEnvio(recarregar);
  const recusadas = query.data ?? [];
  if (recusadas.length === 0) return null;

  async function tentarDeNovo(id: string) {
    await voltarNaoVendaLocalParaFila(id);
    recarregar();
    if (usuario) void processarFilaEnvio(usuario.id).catch(() => {});
  }

  function descartar(id: string, cliente: string) {
    Alert.alert('Descartar o registro?', `A não venda de ${cliente} sai do aparelho e não vai para o servidor.`, [
      { text: 'Voltar', style: 'cancel' },
      {
        text: 'Descartar',
        style: 'destructive',
        onPress: () => void excluirNaoVendaLocal(id).then(recarregar),
      },
    ]);
  }

  return (
    <View style={s.caixa}>
      <View style={s.titulo}>
        <MaterialCommunityIcons name="alert-circle-outline" size={18} color={cores.erroTexto} />
        <Text style={s.tituloTexto}>{recusadas.length === 1 ? 'Uma não venda foi recusada' : `${recusadas.length} não vendas foram recusadas`}</Text>
      </View>
      {recusadas.map((n) => (
        <View key={n.id} style={s.item}>
          <Text style={s.cliente}>{n.cliente.fantasia}</Text>
          <Text style={s.motivo}>
            {n.motivo.descricao ? `${n.motivo.descricao} · ` : ''}
            {n.erro ?? 'O servidor recusou o registro.'}
          </Text>
          <View style={s.acoes}>
            <Pressable style={s.botao} onPress={() => void tentarDeNovo(n.id)} accessibilityRole="button">
              <Text style={s.botaoTexto}>Tentar de novo</Text>
            </Pressable>
            <Pressable style={[s.botao, s.botaoPerigo]} onPress={() => descartar(n.id, n.cliente.fantasia)} accessibilityRole="button">
              <Text style={[s.botaoTexto, { color: cores.erroTexto }]}>Descartar</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  caixa: { backgroundColor: cores.erroFundo, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.erroBorda, padding: espaco.md, gap: espaco.sm },
  titulo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  tituloTexto: { ...tipografia.destaque, color: cores.erroTexto },
  item: { backgroundColor: cores.fundoCard, borderRadius: raio.md, padding: espaco.md, gap: 4 },
  cliente: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  motivo: { ...tipografia.corpoSecundario, fontSize: 12.5, color: cores.textoSecundario },
  acoes: { flexDirection: 'row', gap: espaco.sm, marginTop: espaco.xs },
  botao: { paddingHorizontal: espaco.md, paddingVertical: 7, borderRadius: raio.sm, backgroundColor: cores.primariaClara },
  botaoPerigo: { backgroundColor: cores.erroFundo },
  botaoTexto: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
});
