import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/base/Texto';
import { MiniaturaMaterial, SelosMaterial } from '../../components/materialApoio/PecasMaterial';
import { baixarMaterial, baixarVarios, useProgressoDownloads } from '../../lib/arquivoMaterial';
import {
  agruparPorPasta,
  contagemFiltros,
  filtrarMateriais,
  metaDoMaterial,
  tamanhoLegivel,
  type FiltroMaterial,
  type MaterialApoio,
} from '../../lib/materialApoio';
import { useEstaOnline } from '../../lib/network';
import { useMaterialApoio } from '../../lib/useMaterialApoio';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { MaterialApoioRotas } from '../../navigation/MaterialApoioStack';
import { amber, cores, espaco, neutro, raio, sombraCard, vermelho } from '../../theme';

// Material de apoio (tarefa #604, protótipo aprovado "App do promotor"): lista por pasta com busca,
// filtros Todos / Para ler / No celular, selos e o botão de baixar para usar sem internet.

const FILTROS: { valor: FiltroMaterial; rotulo: string }[] = [
  { valor: 'TODOS', rotulo: 'Todos' },
  { valor: 'PARA_LER', rotulo: 'Para ler' },
  { valor: 'NO_CELULAR', rotulo: 'No celular' },
];

export function MaterialApoioListaScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<MaterialApoioRotas>>();
  const online = useEstaOnline();
  const { query, pastas, materiais, naFila, noCelular, atualizarNoCelular, pendentes } = useMaterialApoio();
  const progresso = useProgressoDownloads();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroMaterial>('TODOS');
  const [perguntarBaixarTudo, setPerguntarBaixarTudo] = useState(false);
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);

  const lista = useMemo(() => filtrarMateriais(materiais, pastas, busca, filtro, noCelular), [materiais, pastas, busca, filtro, noCelular]);
  const secoes = useMemo(() => agruparPorPasta(lista, pastas).map((g) => ({ ...g, data: g.itens })), [lista, pastas]);
  const contagem = useMemo(() => contagemFiltros(materiais, noCelular), [materiais, noCelular]);
  const faltam = useMemo(() => materiais.filter((m) => !m.vencido && !noCelular.has(m.id)), [materiais, noCelular]);

  async function baixar(m: MaterialApoio) {
    if (!online) {
      Alert.alert('Sem internet', 'Baixe quando tiver sinal (de preferência no Wi-Fi).');
      return;
    }
    try {
      await baixarMaterial(m);
    } catch {
      Alert.alert('Não foi possível baixar', 'A internet caiu ou o arquivo não está mais disponível. Tente de novo depois.');
    } finally {
      void atualizarNoCelular();
    }
  }

  async function baixarTudo() {
    setPerguntarBaixarTudo(false);
    const falhas = await baixarVarios(faltam);
    void atualizarNoCelular();
    if (falhas > 0) Alert.alert('Alguns arquivos não baixaram', `${falhas} ${falhas === 1 ? 'arquivo ficou' : 'arquivos ficaram'} sem baixar. Tente de novo quando a internet estiver melhor.`);
  }

  if (query.isLoading) {
    return (
      <View style={s.centro}>
        <ActivityIndicator size="large" color={cores.primaria} />
      </View>
    );
  }

  if (query.isError && !query.data) {
    return (
      <View style={s.centro}>
        <MaterialCommunityIcons name="wifi-off" size={36} color={cores.textoTerciario} />
        <Text style={s.vazioTexto}>Não foi possível carregar o material. Abra de novo quando tiver internet.</Text>
        <Pressable style={s.botaoRetry} onPress={() => void query.refetch()} accessibilityRole="button">
          <Text style={s.botaoRetryTexto}>Tentar novamente</Text>
        </Pressable>
      </View>
    );
  }

  const tamanhoFaltam = faltam.reduce((t, m) => t + (m.arquivo.tamanho ?? 0), 0);

  const cabecalho = (
    <View style={s.cabecalho}>
      {!online && (
        <View style={[s.aviso, s.avisoAmbar]}>
          <MaterialCommunityIcons name="wifi-off" size={18} color={amber[800]} />
          <Text style={[s.avisoTexto, { color: amber[800] }]}>
            <Text style={s.negrito}>Sem internet.</Text> Os arquivos marcados "No celular" abrem normalmente. Os outros precisam de sinal para baixar.
          </Text>
        </View>
      )}
      {pendentes.length > 0 && (
        <View style={[s.aviso, s.avisoVermelho]}>
          <MaterialCommunityIcons name="alert-outline" size={18} color={vermelho[700]} />
          <Text style={[s.avisoTexto, { color: vermelho[700] }]}>
            <Text style={s.negrito}>{pendentes.length > 1 ? `${pendentes.length} arquivos pedem` : '1 arquivo pede'} leitura obrigatória.</Text> Abra e toque em "Li e entendi".
          </Text>
        </View>
      )}
      <View style={s.busca}>
        <MaterialCommunityIcons name="magnify" size={20} color={cores.textoTerciario} />
        <TextInput
          style={s.buscaInput}
          value={busca}
          onChangeText={setBusca}
          placeholder="Buscar por nome, loja ou assunto"
          placeholderTextColor={cores.textoTerciario}
          returnKeyType="search"
          autoCorrect={false}
        />
        {busca.length > 0 && (
          <Pressable onPress={() => setBusca('')} accessibilityRole="button" accessibilityLabel="Limpar busca" hitSlop={8}>
            <MaterialCommunityIcons name="close" size={18} color={cores.textoTerciario} />
          </Pressable>
        )}
      </View>
      <View style={s.filtros}>
        {FILTROS.map((f) => {
          const ativo = filtro === f.valor;
          return (
            <Pressable key={f.valor} testID={`filtro-${f.valor}`} style={[s.filtro, ativo && s.filtroAtivo]} onPress={() => setFiltro(f.valor)} accessibilityRole="button" accessibilityState={{ selected: ativo }}>
              <Text style={[s.filtroTexto, ativo && s.filtroTextoAtivo]}>
                {f.rotulo} <Text style={s.filtroNumero}>{contagem[f.valor]}</Text>
              </Text>
            </Pressable>
          );
        })}
        {faltam.length > 0 && online && (
          <Pressable style={s.baixarTudo} onPress={() => setPerguntarBaixarTudo(true)} accessibilityRole="button">
            <MaterialCommunityIcons name="download" size={16} color={cores.primaria} />
            <Text style={s.baixarTudoTexto}>Baixar tudo</Text>
          </Pressable>
        )}
      </View>
    </View>
  );

  return (
    <View style={s.container}>
      <SectionList
        sections={secoes}
        keyExtractor={(m) => m.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={s.lista}
        ListHeaderComponent={cabecalho}
        refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} colors={[cores.primaria]} />}
        renderSectionHeader={({ section }) => (
          <View style={s.pastaCab}>
            <MaterialCommunityIcons name="folder-outline" size={16} color={neutro[500]} />
            <Text style={s.pastaNome}>{section.nome}</Text>
            <Text style={s.pastaQtd}>{section.data.length}</Text>
          </View>
        )}
        renderItem={({ item }) => (
          <CartaoMaterial
            material={item}
            noCelular={noCelular.has(item.id)}
            naFila={naFila.has(item.id)}
            progresso={progresso.get(item.id)}
            online={online}
            onAbrir={() => navigation.navigate('MaterialApoioDetalhe', { materialId: item.id })}
            onBaixar={() => void baixar(item)}
          />
        )}
        ListEmptyComponent={
          <View style={s.vazio}>
            <MaterialCommunityIcons name={busca ? 'magnify' : 'book-open-variant'} size={36} color={neutro[300]} />
            <Text style={s.vazioTexto}>
              {busca
                ? `Nada encontrado para "${busca}".`
                : filtro === 'PARA_LER'
                  ? 'Tudo lido. Nada pendente.'
                  : filtro === 'NO_CELULAR'
                    ? 'Nenhum arquivo guardado no celular ainda.'
                    : 'Nenhum material publicado para você ainda.'}
            </Text>
          </View>
        }
        ListFooterComponent={materiais.length > 0 ? <Text style={s.rodape}>Puxe para baixo para atualizar</Text> : null}
      />

      <Modal visible={perguntarBaixarTudo} transparent animationType="slide" onRequestClose={() => setPerguntarBaixarTudo(false)}>
        <Pressable style={s.veu} onPress={() => setPerguntarBaixarTudo(false)}>
          <Pressable style={s.folha} onPress={() => {}}>
            <View style={s.alca} />
            <Text style={s.folhaTitulo}>Baixar tudo para usar sem internet?</Text>
            <Text style={s.folhaTexto}>
              {faltam.length === 1 ? 'É 1 arquivo' : `São ${faltam.length} arquivos`}
              {tamanhoFaltam > 0 ? `, cerca de ${tamanhoLegivel(tamanhoFaltam)}` : ''}. Bom fazer isso no Wi-Fi, antes de sair para a rota.
            </Text>
            <Pressable style={[s.botao, s.botaoPrimario]} onPress={() => void baixarTudo()} accessibilityRole="button">
              <MaterialCommunityIcons name="download" size={20} color={cores.branco} />
              <Text style={s.botaoPrimarioTexto}>Baixar agora</Text>
            </Pressable>
            <Pressable style={[s.botao, s.botaoSecundario]} onPress={() => setPerguntarBaixarTudo(false)} accessibilityRole="button">
              <Text style={s.botaoSecundarioTexto}>Agora não</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function CartaoMaterial({
  material: m,
  noCelular,
  naFila,
  progresso,
  online,
  onAbrir,
  onBaixar,
}: {
  material: MaterialApoio;
  noCelular: boolean;
  naFila: boolean;
  progresso: number | undefined;
  online: boolean;
  onAbrir: () => void;
  onBaixar: () => void;
}) {
  const pendenteObrig = m.exige_leitura && !m.confirmado_em && !m.vencido;
  return (
    <View style={s.cartaoLinha}>
      <Pressable
        style={({ pressed }) => [s.cartao, pendenteObrig && s.cartaoObrig, m.vencido && s.cartaoVencido, pressed && s.cartaoPressionado]}
        onPress={onAbrir}
        accessibilityRole="button"
        accessibilityLabel={m.titulo}
      >
        <MiniaturaMaterial material={m} noCelular={noCelular} />
        <View style={s.info}>
          <Text style={s.titulo} numberOfLines={2}>
            {m.titulo}
          </Text>
          <Text style={s.meta}>{metaDoMaterial(m)}</Text>
          <SelosMaterial material={m} noCelular={noCelular} naFila={naFila} />
          {progresso !== undefined && (
            <View style={s.trilho}>
              <View style={[s.trilhoCheio, { width: `${Math.round(progresso * 100)}%` }]} />
            </View>
          )}
        </View>
      </Pressable>
      <View style={s.acaoBaixar}>
        {progresso !== undefined ? (
          <View style={s.botaoBaixar} accessibilityLabel="Baixando">
            <Text style={s.progressoTexto}>{Math.round(progresso * 100)}%</Text>
          </View>
        ) : noCelular ? (
          <View style={[s.botaoBaixar, s.botaoBaixarFeito]} accessibilityLabel="Guardado no celular">
            <MaterialCommunityIcons name="check-circle-outline" size={20} color={cores.sucesso} />
          </View>
        ) : (
          <Pressable
            style={[s.botaoBaixar, !online && s.botaoBaixarOff]}
            onPress={onBaixar}
            accessibilityRole="button"
            accessibilityLabel="Baixar para usar sem internet"
            hitSlop={6}
          >
            <MaterialCommunityIcons name="download" size={20} color={online ? cores.primaria : cores.textoTerciario} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: cores.fundo },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: espaco.xl, gap: espaco.md, backgroundColor: cores.fundo },
  lista: { padding: espaco.lg, paddingBottom: espaco.xxl, gap: espaco.sm },
  cabecalho: { gap: espaco.md, marginBottom: espaco.xs },
  aviso: { flexDirection: 'row', gap: espaco.sm, padding: espaco.md, borderRadius: raio.md, borderWidth: 1, alignItems: 'flex-start' },
  avisoAmbar: { backgroundColor: amber[50], borderColor: amber[200] },
  avisoVermelho: { backgroundColor: vermelho[50], borderColor: vermelho[200] },
  avisoTexto: { flex: 1, fontSize: 13, lineHeight: 18 },
  negrito: { fontWeight: '700' },
  busca: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    backgroundColor: cores.fundoCard,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.md,
    paddingHorizontal: espaco.md,
    minHeight: 46,
  },
  buscaInput: { flex: 1, fontSize: 15, color: cores.texto, paddingVertical: espaco.sm },
  filtros: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm, alignItems: 'center' },
  filtro: {
    paddingHorizontal: espaco.md,
    paddingVertical: 6,
    borderRadius: raio.pill,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.fundoCard,
  },
  filtroAtivo: { backgroundColor: cores.primariaClara, borderColor: cores.primariaBorda },
  filtroTexto: { fontSize: 13, fontWeight: '600', color: neutro[700] },
  filtroTextoAtivo: { color: cores.primariaTexto },
  filtroNumero: { fontWeight: '800' },
  baixarTudo: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto', paddingVertical: 6 },
  baixarTudoTexto: { fontSize: 13, fontWeight: '700', color: cores.primaria },
  pastaCab: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: espaco.md, marginBottom: 2 },
  pastaNome: { flex: 1, fontSize: 13, fontWeight: '700', color: neutro[600], textTransform: 'uppercase', letterSpacing: 0.3 },
  pastaQtd: { fontSize: 12, fontWeight: '700', color: neutro[500] },
  cartaoLinha: { position: 'relative', marginBottom: espaco.sm },
  cartao: {
    flexDirection: 'row',
    gap: espaco.md,
    padding: espaco.md,
    paddingRight: 60,
    backgroundColor: cores.fundoCard,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.borda,
    ...sombraCard,
  },
  cartaoObrig: { borderColor: vermelho[200] },
  cartaoVencido: { opacity: 0.7 },
  cartaoPressionado: { backgroundColor: cores.primariaClara },
  info: { flex: 1, minWidth: 0 },
  titulo: { fontSize: 15, fontWeight: '700', color: cores.texto },
  meta: { fontSize: 12, color: cores.textoSecundario, marginTop: 2 },
  trilho: { height: 4, borderRadius: 2, backgroundColor: neutro[100], marginTop: 6, overflow: 'hidden' },
  trilhoCheio: { height: 4, backgroundColor: cores.primaria },
  acaoBaixar: { position: 'absolute', right: espaco.md, top: 0, bottom: 0, justifyContent: 'center' },
  botaoBaixar: {
    width: 40,
    height: 40,
    borderRadius: raio.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: cores.primariaClara,
  },
  botaoBaixarFeito: { backgroundColor: cores.sucessoFundo },
  botaoBaixarOff: { backgroundColor: neutro[100] },
  progressoTexto: { fontSize: 11, fontWeight: '800', color: cores.primaria },
  vazio: { alignItems: 'center', gap: espaco.md, paddingVertical: espaco.xxl },
  vazioTexto: { fontSize: 15, color: cores.textoSecundario, textAlign: 'center' },
  rodape: { textAlign: 'center', fontSize: 12, color: cores.textoTerciario, marginTop: espaco.md },
  botaoRetry: { paddingHorizontal: espaco.xl, paddingVertical: espaco.md, borderRadius: raio.md, backgroundColor: cores.primaria },
  botaoRetryTexto: { color: cores.branco, fontWeight: '700' },
  veu: { flex: 1, backgroundColor: cores.veu, justifyContent: 'flex-end' },
  folha: {
    backgroundColor: cores.fundoCard,
    borderTopLeftRadius: raio.xl,
    borderTopRightRadius: raio.xl,
    padding: espaco.xl,
    paddingBottom: espaco.xxl,
    gap: espaco.md,
  },
  alca: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: neutro[300] },
  folhaTitulo: { fontSize: 18, fontWeight: '800', color: cores.texto },
  folhaTexto: { fontSize: 14, lineHeight: 20, color: cores.textoSecundario },
  botao: { minHeight: 48, borderRadius: raio.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm },
  botaoPrimario: { backgroundColor: cores.primaria },
  botaoPrimarioTexto: { color: cores.branco, fontSize: 15, fontWeight: '700' },
  botaoSecundario: { borderWidth: 1, borderColor: cores.bordaForte },
  botaoSecundarioTexto: { color: neutro[700], fontSize: 15, fontWeight: '700' },
});
