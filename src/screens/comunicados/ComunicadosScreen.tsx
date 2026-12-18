import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { filtrarCaixa, quandoCurto, resumoDoTexto, seloDoComunicado, tipoDoAnexo, type Comunicado, type FiltroCaixa } from '../../lib/comunicados';
import { useEstaOnline } from '../../lib/network';
import { useCaixaComunicados, useSino } from '../../lib/useComunicados';
import type { HistoricoStackParamList } from '../../navigation/HistoricoStack';
import { cores, espaco, raio, tipografia } from '../../theme';

type Props = NativeStackScreenProps<HistoricoStackParamList, 'Comunicados'>;

// Caixa de comunicados (docs/159, protótipo V3 "Comunicados"): do gestor para a pessoa e a equipe.
// Filtros "Não lidos" e "Todos" (com o histórico). Abre sem internet com a última lista guardada.
// Alertas do trade não entram aqui (ficam no Início e na ficha do cliente); os avisos de pedido e
// os comentários do gestor (docs/29) têm o atalho no topo.
export function ComunicadosScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const online = useEstaOnline();
  const caixa = useCaixaComunicados();
  const sino = useSino();
  // Central de notificações (Praxis #602): o atalho leva a todas, com os comunicados juntos.
  const rotuloAtalho = sino.central ? 'Todas as notificações' : 'Avisos de pedido e comentários';
  const [filtro, setFiltro] = useState<FiltroCaixa>('NAO_LIDOS');
  const todos = caixa.data?.comunicados ?? [];
  const naoLidos = filtrarCaixa(todos, 'NAO_LIDOS');
  const lista = filtro === 'NAO_LIDOS' ? naoLidos : filtrarCaixa(todos, 'TODOS');

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: cores.fundo }}
      contentContainerStyle={[s.corpo, { paddingBottom: insets.bottom + espaco.xl }]}
      refreshControl={<RefreshControl refreshing={caixa.isRefetching} onRefresh={() => void caixa.refetch()} />}
    >
      <Text style={s.sub}>Do gestor para você e a sua equipe</Text>

      <Pressable
        style={({ pressed }) => [s.avisos, pressed && { backgroundColor: cores.primariaClara }]}
        onPress={() => navigation.navigate('Notificacoes')}
        accessibilityRole="button"
        accessibilityLabel={sino.avisos ? `${rotuloAtalho}: ${sino.avisos} novos` : rotuloAtalho}
      >
        <MaterialCommunityIcons name="bell-outline" size={20} color={cores.primaria} />
        <Text style={s.avisosTexto}>{rotuloAtalho}</Text>
        {sino.avisos > 0 && (
          <View style={s.contador}>
            <Text style={s.contadorTexto}>{sino.avisos > 99 ? '99+' : sino.avisos}</Text>
          </View>
        )}
        <MaterialCommunityIcons name="chevron-right" size={20} color={cores.textoTerciario} />
      </Pressable>

      <View style={s.filtros} accessibilityRole="tablist">
        {(['NAO_LIDOS', 'TODOS'] as const).map((f) => {
          const ativo = filtro === f;
          return (
            <Pressable
              key={f}
              style={[s.filtro, ativo && s.filtroAtivo]}
              onPress={() => setFiltro(f)}
              accessibilityRole="tab"
              accessibilityState={{ selected: ativo }}
            >
              <Text style={[s.filtroTexto, ativo && { color: cores.onPrimaria }]}>{f === 'NAO_LIDOS' ? `Não lidos (${naoLidos.length})` : 'Todos'}</Text>
            </Pressable>
          );
        })}
      </View>

      {!online && (
        <View style={s.semInternet}>
          <MaterialCommunityIcons name="cloud-off-outline" size={16} color={cores.acentoTexto} />
          <Text style={s.semInternetTexto}>Sem internet: esta é a última lista baixada. O que você ler ou confirmar vai quando o sinal voltar.</Text>
        </View>
      )}

      {caixa.isLoading ? (
        <ActivityIndicator color={cores.primaria} style={{ marginTop: espaco.xl }} />
      ) : caixa.isError && !caixa.data ? (
        <Text style={s.vazio}>Não foi possível baixar os comunicados agora. Puxe para atualizar quando tiver internet.</Text>
      ) : lista.length === 0 ? (
        <Text style={s.vazio}>{filtro === 'NAO_LIDOS' ? 'Nenhum comunicado sem ler.' : 'Nenhum comunicado ainda.'}</Text>
      ) : (
        lista.map((c) => <CartaoComunicado key={c.id} comunicado={c} onPress={() => navigation.navigate('ComunicadoDetalhe', { comunicadoId: c.id })} />)
      )}
    </ScrollView>
  );
}

function CartaoComunicado({ comunicado: c, onPress }: { comunicado: Comunicado; onPress: () => void }) {
  const selo = seloDoComunicado(c);
  const naoLido = c.lido_em === null;
  const alerta = c.prioridade === 'IMPORTANTE' || (c.exige_confirmacao && c.pendente);
  const anexo = tipoDoAnexo(c.anexo);
  const tomSelo = selo.tom === 'pendente' ? { fundo: cores.acentoClaro, cor: cores.acentoTexto } : selo.tom === 'feito' ? { fundo: cores.sucessoFundo, cor: cores.sucessoTexto } : { fundo: cores.divisor, cor: cores.textoSecundario };
  const icone = alerta && naoLido ? { fundo: cores.erroFundo, cor: cores.erroTexto } : naoLido ? { fundo: cores.primariaClara, cor: cores.primaria } : { fundo: cores.divisor, cor: cores.textoSecundario };

  return (
    <Pressable
      style={({ pressed }) => [s.cartao, naoLido && { borderColor: alerta ? cores.erroBorda : cores.primariaMedia }, pressed && { backgroundColor: cores.primariaClara }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${c.titulo}. ${selo.texto}${c.exige_confirmacao ? '. Exige confirmação' : ''}${anexo ? `. Anexo: ${anexo}` : ''}`}
    >
      <View style={[s.icone, { backgroundColor: icone.fundo }]}>
        <MaterialCommunityIcons name={alerta ? 'alert-outline' : 'bell-outline'} size={20} color={icone.cor} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <View style={s.linhaTopo}>
          <Text style={[s.titulo, { fontWeight: naoLido ? '800' : '600' }]} numberOfLines={2}>
            {c.titulo}
          </Text>
          <Text style={s.quando}>{quandoCurto(c.publicado_em)}</Text>
        </View>
        {!!c.texto && (
          <Text style={s.resumo} numberOfLines={2}>
            {resumoDoTexto(c.texto)}
          </Text>
        )}
        <View style={s.tags}>
          {c.exige_confirmacao && (
            <View style={[s.tag, { backgroundColor: cores.erroFundo }]}>
              <Text style={[s.tagTexto, { color: cores.erroTexto }]}>Exige confirmação</Text>
            </View>
          )}
          {anexo && (
            <View style={[s.tag, { backgroundColor: cores.divisor }]}>
              <MaterialCommunityIcons name={anexo === 'PDF' ? 'file-pdf-box' : 'image-outline'} size={12} color={cores.textoSecundario} />
              <Text style={[s.tagTexto, { color: cores.textoSecundario }]}>{anexo}</Text>
            </View>
          )}
          <View style={[s.tag, { backgroundColor: tomSelo.fundo }]}>
            <Text style={[s.tagTexto, { color: tomSelo.cor }]}>{selo.texto}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  corpo: { padding: espaco.lg, gap: espaco.md },
  sub: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  avisos: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, minHeight: 48, paddingHorizontal: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard },
  avisosTexto: { ...tipografia.destaque, fontSize: 14, color: cores.texto, flex: 1 },
  contador: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: cores.erro, alignItems: 'center', justifyContent: 'center' },
  contadorTexto: { fontSize: 11, fontWeight: '800', color: cores.branco },
  filtros: { flexDirection: 'row', gap: espaco.sm },
  filtro: { paddingHorizontal: espaco.lg, height: 36, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard, alignItems: 'center', justifyContent: 'center' },
  filtroAtivo: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  filtroTexto: { ...tipografia.legenda, fontSize: 13, color: cores.texto },
  semInternet: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start', padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.acentoClaro },
  semInternetTexto: { flex: 1, fontSize: 12.5, color: cores.acentoTexto },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center', paddingVertical: espaco.xl },
  cartao: { flexDirection: 'row', gap: espaco.md, padding: espaco.md, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard },
  icone: { width: 40, height: 40, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center' },
  linhaTopo: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start' },
  titulo: { ...tipografia.destaque, fontSize: 14.5, color: cores.texto, flex: 1 },
  quando: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  resumo: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.xs, marginTop: 2 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  tagTexto: { fontSize: 11, fontWeight: '700' },
});
