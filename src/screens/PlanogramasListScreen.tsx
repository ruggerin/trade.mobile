import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { ImagemAutenticada } from '../components/ImagemAutenticada';
import { listarPlanogramas } from '../lib/api/planogramas';
import { useAuth } from '../lib/auth/AuthContext';
import { entradaMaterial } from '../lib/materialApoio';
import { useMaterialApoio } from '../lib/useMaterialApoio';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import type { PlanogramasStackParamList } from '../navigation/PlanogramasStack';
import type { Planograma } from '../types/api';
import { cores, espaco, raio, sombraCard } from '../theme';

type Props = NativeStackScreenProps<PlanogramasStackParamList, 'PlanogramasLista'>;

// Consulta livre — não amarrada a visita/campanha nenhuma (o promotor pode olhar antes mesmo de
// chegar na loja). Ver docs/22-PLANOGRAMA.md.
export function PlanogramasListScreen({ navigation }: Props) {
  const query = useQuery({ queryKey: ['planogramas'], queryFn: listarPlanogramas });
  const planogramas = query.data ?? [];
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);
  const { usuario } = useAuth();
  const material = useMaterialApoio();

  return (
    <View style={styles.container}>
      {/* Planograma e material de apoio ligados (tarefa #604, protótipo): o material entra como uma
          linha no topo da aba Planogramas. */}
      {entradaMaterial(usuario) === 'dentro_planogramas' && (
        <LinhaMaterial
          total={material.materiais.length}
          novos={material.materiais.filter((m) => m.novo && !m.vencido).length}
          paraLer={material.pendentes.length}
          onPress={() => navigation.navigate('MaterialApoioLista')}
        />
      )}
      {query.isLoading && (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={cores.primaria} />
        </View>
      )}

      {query.isError && (
        <View style={styles.centro}>
          <Text style={styles.erroTexto}>Não foi possível carregar os planogramas.</Text>
          <Pressable style={styles.botaoRetry} onPress={() => void query.refetch()}>
            <Text style={styles.botaoRetryTexto}>Tentar novamente</Text>
          </Pressable>
        </View>
      )}

      {query.isSuccess && planogramas.length === 0 && (
        <View style={styles.centro}>
          <MaterialCommunityIcons name="view-grid-outline" size={40} color={cores.textoTerciario} />
          <Text style={styles.vazioTexto}>Nenhum planograma cadastrado ainda.</Text>
        </View>
      )}

      {query.isSuccess && planogramas.length > 0 && (
        <FlatList
          data={planogramas}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.lista}
          refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} colors={[cores.primaria]} />}
          renderItem={({ item }) => (
            <PlanogramaCard planograma={item} onPress={() => navigation.navigate('PlanogramaDetalhe', { planogramaId: item.id })} />
          )}
        />
      )}
    </View>
  );
}

function LinhaMaterial({ total, novos, paraLer, onPress }: { total: number; novos: number; paraLer: number; onPress: () => void }) {
  const partes = [`${total} ${total === 1 ? 'arquivo' : 'arquivos'}`, novos ? `${novos} ${novos === 1 ? 'novo' : 'novos'}` : '', paraLer ? `${paraLer} para ler` : ''];
  return (
    <Pressable style={({ pressed }) => [styles.linhaMaterial, pressed && styles.cardPressionado]} onPress={onPress} accessibilityRole="button">
      <View style={styles.linhaMaterialIcone}>
        <MaterialCommunityIcons name="book-open-variant" size={24} color={cores.primaria} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.linhaMaterialTitulo}>Material de apoio</Text>
        <Text style={styles.linhaMaterialSub}>{partes.filter(Boolean).join(' · ')}</Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={22} color={cores.primariaEscura} />
    </Pressable>
  );
}

function PlanogramaCard({ planograma, onPress }: { planograma: Planograma; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.card, pressed && styles.cardPressionado]} onPress={onPress}>
      <View style={styles.capa}>
        {/* <Image> com headers falhava calado e deixava o card em branco (docs/75 item 7) — o
            ImagemAutenticada baixa com o header certo e tem estado de carga e de erro. */}
        {planograma.foto_capa_url ? (
          <ImagemAutenticada uri={planograma.foto_capa_url} style={styles.capaImagem} />
        ) : (
          <MaterialCommunityIcons name="image-off-outline" size={28} color={cores.textoTerciario} />
        )}
      </View>
      <Text style={styles.cardDescricao}>{planograma.descricao}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: cores.fundo,
  },
  centro: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: espaco.xl,
    gap: espaco.md,
  },
  erroTexto: {
    fontSize: 15,
    color: cores.textoSecundario,
    textAlign: 'center',
    marginBottom: espaco.md,
  },
  vazioTexto: {
    fontSize: 15,
    color: cores.textoSecundario,
    textAlign: 'center',
  },
  botaoRetry: {
    backgroundColor: cores.primaria,
    borderRadius: raio.sm,
    paddingHorizontal: espaco.lg,
    paddingVertical: 10,
  },
  botaoRetryTexto: {
    color: cores.onPrimaria,
    fontWeight: '600',
  },
  lista: {
    padding: espaco.lg,
    gap: espaco.md,
  },
  card: {
    backgroundColor: cores.fundoCard,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.borda,
    overflow: 'hidden',
    ...sombraCard,
  },
  cardPressionado: {
    backgroundColor: cores.divisor,
  },
  capa: {
    height: 120,
    backgroundColor: cores.divisor,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capaImagem: {
    width: '100%',
    height: '100%',
  },
  linhaMaterial: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    margin: espaco.lg,
    marginBottom: 0,
    padding: espaco.md,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.primariaBorda,
    backgroundColor: cores.primariaClara,
  },
  linhaMaterialIcone: {
    width: 44,
    height: 44,
    borderRadius: raio.md,
    backgroundColor: cores.fundoCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linhaMaterialTitulo: {
    fontSize: 15,
    fontWeight: '700',
    color: cores.primariaTexto,
  },
  linhaMaterialSub: {
    fontSize: 12,
    color: cores.primariaEscura,
    marginTop: 2,
  },
  cardDescricao: {
    fontSize: 15,
    fontWeight: '600',
    color: cores.texto,
    padding: espaco.md,
  },
});
