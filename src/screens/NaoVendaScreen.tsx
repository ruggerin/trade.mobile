import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { listarMotivosNaoCompra, registrarNaoVenda } from '../lib/api/naoVendas';
import { mensagemErroPedido } from '../lib/pedidoVenda';
import { gerarUuidLocal } from '../lib/uuid';
import type { VendasStackParamList } from '../navigation/VendasStack';
import { cores, espaco, raio, tipografia } from '../theme';

export type NaoVendaParams = { cliente: { id: string; fantasia: string }; visitaServidorId?: string | null };
type Props = NativeStackScreenProps<VendasStackParamList, 'NaoVenda'>;

// "Passei e não vendeu" (docs/120): motivo do catálogo da empresa (admin › Motivos de não compra) e
// uma observação opcional. Online por enquanto; o uuid_aparelho já deixa o reenvio sem duplicar.
export function NaoVendaScreen({ navigation, route }: Props) {
  const { cliente, visitaServidorId } = route.params;
  const queryClient = useQueryClient();
  const [motivoId, setMotivoId] = useState<string | null>(null);
  const [observacao, setObservacao] = useState('');
  // Um uuid por tela: tocar de novo depois de um erro de rede reenvia o mesmo registro.
  const uuidAparelho = useRef(gerarUuidLocal()).current;
  const registradoEm = useRef(new Date().toISOString()).current;

  const motivosQuery = useQuery({ queryKey: ['motivos-nao-compra'], queryFn: listarMotivosNaoCompra });

  const mutation = useMutation({
    mutationFn: () =>
      registrarNaoVenda({
        ponto_venda_uuid: cliente.id,
        motivo_nao_compra_uuid: motivoId!,
        visita_uuid: visitaServidorId ?? null,
        observacao: observacao.trim() || null,
        uuid_aparelho: uuidAparelho,
        registrado_em: registradoEm,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['nao-vendas'] });
      navigation.goBack();
    },
  });

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.conteudo} keyboardShouldPersistTaps="handled">
      <Text style={styles.cliente}>{cliente.fantasia}</Text>
      <Text style={styles.pergunta}>Por que não vendeu?</Text>

      {motivosQuery.isLoading ? (
        <ActivityIndicator color={cores.primaria} />
      ) : motivosQuery.isError ? (
        <View style={{ gap: espaco.sm }}>
          <Text style={styles.textoSecundario}>Não foi possível carregar os motivos.</Text>
          <Pressable style={styles.botaoTexto} onPress={() => void motivosQuery.refetch()}>
            <Text style={styles.link}>Tentar novamente</Text>
          </Pressable>
        </View>
      ) : motivosQuery.data!.length === 0 ? (
        <Text style={styles.textoSecundario}>
          Nenhum motivo cadastrado. Peça ao gestor para cadastrar em Motivos de não compra.
        </Text>
      ) : (
        <View style={styles.motivos}>
          {motivosQuery.data!.map((m) => {
            const marcado = m.id === motivoId;
            return (
              <Pressable
                key={m.id}
                style={[styles.motivo, marcado && styles.motivoMarcado]}
                onPress={() => setMotivoId(m.id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: marcado }}
              >
                <MaterialCommunityIcons
                  name={marcado ? 'radiobox-marked' : 'radiobox-blank'}
                  size={22}
                  color={marcado ? cores.primaria : cores.textoTerciario}
                />
                <Text style={styles.motivoTexto}>{m.descricao}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <TextInput
        style={styles.observacao}
        value={observacao}
        onChangeText={setObservacao}
        placeholder="Observação (opcional)"
        placeholderTextColor={cores.textoTerciario}
        multiline
        maxLength={1000}
      />

      {mutation.isError && (
        <Text style={styles.erro}>{mensagemErroPedido(mutation.error, 'Não foi possível registrar. Tente novamente.')}</Text>
      )}

      <Pressable
        style={[styles.botao, (!motivoId || mutation.isPending) && styles.botaoDesligado]}
        disabled={!motivoId || mutation.isPending}
        onPress={() => mutation.mutate()}
      >
        {mutation.isPending ? (
          <ActivityIndicator color={cores.onPrimaria} />
        ) : (
          <Text style={styles.botaoLabel}>Registrar não venda</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { padding: espaco.lg, gap: espaco.md, paddingBottom: espaco.xxl },
  cliente: { ...tipografia.titulo, color: cores.texto },
  pergunta: { ...tipografia.subtitulo, color: cores.texto },
  textoSecundario: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  botaoTexto: { alignSelf: 'flex-start' },
  link: { ...tipografia.botao, color: cores.primaria },
  motivos: { gap: espaco.sm },
  motivo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    backgroundColor: cores.fundoCard,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
    padding: espaco.md,
  },
  motivoMarcado: { borderColor: cores.primaria, backgroundColor: cores.primariaClara },
  motivoTexto: { ...tipografia.corpo, color: cores.texto, flex: 1 },
  observacao: {
    minHeight: 90,
    textAlignVertical: 'top',
    backgroundColor: cores.fundoCard,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
    padding: espaco.md,
    color: cores.texto,
  },
  erro: { ...tipografia.corpoSecundario, color: cores.erroTexto },
  botao: { backgroundColor: cores.primaria, borderRadius: raio.md, paddingVertical: 14, alignItems: 'center' },
  botaoDesligado: { opacity: 0.5 },
  botaoLabel: { ...tipografia.botao, color: cores.onPrimaria },
});
