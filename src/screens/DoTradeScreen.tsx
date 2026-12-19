import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { estilosDoTrade, LinhaDoTrade, useAbrirFichaDoAlerta, useDoTrade } from '../components/inicio/BlocoDoTrade';
import { rotuloAbertas } from '../lib/doTrade';
import type { VendasStackParamList } from '../navigation/VendasStack';
import { cores, espaco, tipografia } from '../theme';

type Props = NativeStackScreenProps<VendasStackParamList, 'DoTrade'>;

// "Ver todas" do bloco "Do trade na sua carteira" (docs/159): a lista inteira que o servidor mandou
// (até 100, as mais novas), na mesma ordem. Tocar abre a ficha do cliente.
export function DoTradeScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const doTrade = useDoTrade();
  const abrir = useAbrirFichaDoAlerta((cliente) => navigation.navigate('Cliente', { cliente }));
  const dados = doTrade.data;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: cores.fundo }}
      contentContainerStyle={[s.corpo, { paddingBottom: insets.bottom + espaco.xl }]}
      refreshControl={<RefreshControl refreshing={doTrade.isRefetching} onRefresh={() => void doTrade.refetch()} />}
    >
      {doTrade.isLoading ? (
        <ActivityIndicator color={cores.primaria} style={{ marginTop: espaco.xl }} />
      ) : !dados?.habilitado ? (
        <Text style={s.vazio}>Este recurso não está ligado para a sua empresa.</Text>
      ) : (
        <>
          <Text style={s.sub}>
            {rotuloAbertas(dados.total)} nas lojas da sua carteira{dados.total > dados.alertas.length ? ` · mostrando as ${dados.alertas.length} mais recentes` : ''}
          </Text>
          <View style={estilosDoTrade.lista}>
            {dados.alertas.length === 0 ? (
              <Text style={s.vazio}>Nenhuma ocorrência aberta nas lojas da sua carteira.</Text>
            ) : (
              dados.alertas.map((a, i) => <LinhaDoTrade key={a.id} alerta={a} primeira={i === 0} onPress={() => void abrir(a)} />)
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  corpo: { padding: espaco.lg, gap: espaco.md },
  sub: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.lg, textAlign: 'center' },
});
