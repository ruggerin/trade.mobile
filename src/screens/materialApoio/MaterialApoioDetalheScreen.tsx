import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { MiniaturaMaterial, Selo } from '../../components/materialApoio/PecasMaterial';
import { VisorImagem } from '../../components/materialApoio/VisorImagem';
import { abrirArquivoLocal, baixarMaterial, materialNoCelular, removerMaterial, useProgressoDownloads } from '../../lib/arquivoMaterial';
import { dataLonga, tamanhoLegivel, textoSuaLeitura, tipoDoMaterial, type MaterialApoio } from '../../lib/materialApoio';
import { useEstaOnline } from '../../lib/network';
import { useMaterialApoio } from '../../lib/useMaterialApoio';
import type { MaterialApoioRotas } from '../../navigation/MaterialApoioStack';
import { amber, cores, espaco, neutro, raio, verde } from '../../theme';

// Detalhe do material (tarefa #604, protótipo): o que é, até quando vale, a sua leitura e os
// botões. Abrir registra a leitura (vai pela fila sem internet). PDF abre no leitor do aparelho;
// imagem, no visor do app. "Li e entendi" só depois de abrir, quando a leitura é obrigatória.

export function MaterialApoioDetalheScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<MaterialApoioRotas>>();
  const { params } = useRoute<RouteProp<MaterialApoioRotas, 'MaterialApoioDetalhe'>>();
  const online = useEstaOnline();
  const { query, pastas, materiais, naFila, noCelular, atualizarNoCelular, registrar } = useMaterialApoio();
  const progresso = useProgressoDownloads();
  const m = materiais.find((x) => x.id === params.materialId);
  const [imagem, setImagem] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState(false);

  const nomePasta = m?.pasta_id ? pastas.find((p) => p.id === m.pasta_id)?.nome : undefined;
  useEffect(() => {
    if (nomePasta) navigation.setOptions({ title: nomePasta });
  }, [navigation, nomePasta]);

  if (!m) {
    return (
      <View style={s.centro}>
        {query.isLoading ? (
          <ActivityIndicator size="large" color={cores.primaria} />
        ) : (
          <Text style={s.vazioTexto}>Este material não está mais disponível para você.</Text>
        )}
      </View>
    );
  }
  const material: MaterialApoio = m;

  const pdf = tipoDoMaterial(material) === 'PDF';
  const guardado = noCelular.has(material.id);
  const baixando = progresso.get(material.id);
  const podeConfirmar = material.exige_leitura && !material.confirmado_em;

  async function abrir() {
    if (abrindo) return;
    setAbrindo(true);
    try {
      let caminho = await materialNoCelular(material);
      if (!caminho) {
        if (!online) {
          Alert.alert('Sem internet', 'Este arquivo não está no celular e você está sem internet.');
          return;
        }
        caminho = await baixarMaterial(material);
        void atualizarNoCelular();
      }
      if (!material.lido_em) void registrar(material, 'LIDO');
      if (pdf) await abrirArquivoLocal(caminho, material.arquivo.mime).catch(() => {
        Alert.alert('Não foi possível abrir', 'Este celular não tem um aplicativo para abrir PDF.');
      });
      else setImagem(caminho);
    } catch {
      Alert.alert('Não foi possível baixar', 'A internet caiu ou o arquivo não está mais disponível. Tente de novo depois.');
    } finally {
      setAbrindo(false);
    }
  }

  async function baixar() {
    try {
      await baixarMaterial(material);
    } catch {
      Alert.alert('Não foi possível baixar', 'A internet caiu ou o arquivo não está mais disponível. Tente de novo depois.');
    } finally {
      void atualizarNoCelular();
    }
  }

  async function tirarDoCelular() {
    await removerMaterial(material);
    void atualizarNoCelular();
  }

  function confirmar() {
    void registrar(material, 'CONFIRMAR');
    setImagem(null);
    Alert.alert(
      'Leitura confirmada',
      online ? 'A empresa já vê que você leu.' : 'Sem internet agora: vai para a empresa quando o sinal voltar.',
    );
  }

  return (
    <ScrollView style={s.container} contentContainerStyle={s.corpo}>
      <View style={s.topo}>
        <MiniaturaMaterial material={material} noCelular={guardado} grande />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.titulo}>{material.titulo}</Text>
          <View style={s.selos}>
            {material.novo && <Selo tom="novo" texto="Novo" />}
            {material.exige_leitura && <Selo tom="obrig" texto="Leitura obrigatória" />}
            {material.vencido && <Selo tom="vencido" texto="Vencido" />}
            {guardado && <Selo tom="cel" texto="No celular" />}
          </View>
        </View>
      </View>

      {material.descricao ? <Text style={s.descricao}>{material.descricao}</Text> : null}

      <View style={s.info}>
        <Linha rotulo="Arquivo" valor={[tipoDoMaterial(material), tamanhoLegivel(material.arquivo.tamanho)].filter(Boolean).join(' · ')} />
        <Linha rotulo="Publicado em" valor={dataLonga(material.publicado_em) || '—'} />
        {material.atualizado_em && material.atualizado_em !== material.publicado_em && <Linha rotulo="Atualizado em" valor={dataLonga(material.atualizado_em)} />}
        <Linha rotulo="Vale até" valor={material.validade_fim ? dataLonga(material.validade_fim) : 'Sem prazo'} />
        <Linha rotulo="Sua leitura" valor={textoSuaLeitura(material)} ultima />
      </View>

      {naFila.has(material.id) && (
        <View style={s.aviso}>
          <MaterialCommunityIcons name="wifi-off" size={18} color={amber[800]} />
          <Text style={s.avisoTexto}>
            Sua leitura ficou guardada no celular e <Text style={s.negrito}>vai para a empresa quando voltar a internet</Text>.
          </Text>
        </View>
      )}
      {material.vencido && (
        <View style={s.aviso}>
          <MaterialCommunityIcons name="clock-outline" size={18} color={amber[800]} />
          <Text style={s.avisoTexto}>
            {material.validade_fim ? `Este material venceu em ${dataLonga(material.validade_fim)}.` : 'Este material venceu.'} Ele ainda aparece para consulta, mas pode estar desatualizado.
          </Text>
        </View>
      )}

      {baixando !== undefined ? (
        <View>
          <Text style={s.baixandoTexto}>Baixando… {Math.round(baixando * 100)}%</Text>
          <View style={s.trilho}>
            <View style={[s.trilhoCheio, { width: `${Math.round(baixando * 100)}%` }]} />
          </View>
        </View>
      ) : !guardado && !online ? (
        <View style={[s.botao, s.botaoPrimario, s.botaoDesligado]} accessibilityState={{ disabled: true }}>
          <MaterialCommunityIcons name="wifi-off" size={20} color={cores.branco} />
          <Text style={s.botaoPrimarioTexto}>Precisa de internet para abrir</Text>
        </View>
      ) : (
        <>
          <Pressable style={({ pressed }) => [s.botao, s.botaoPrimario, pressed && { opacity: 0.85 }]} onPress={() => void abrir()} accessibilityRole="button">
            {abrindo ? (
              <ActivityIndicator color={cores.branco} />
            ) : (
              <>
                <MaterialCommunityIcons name={pdf ? 'file-document-outline' : 'image-outline'} size={20} color={cores.branco} />
                <Text style={s.botaoPrimarioTexto}>{pdf ? 'Abrir PDF' : 'Ver imagem'}</Text>
              </>
            )}
          </Pressable>
          {guardado ? (
            <Pressable style={({ pressed }) => [s.botao, s.botaoSecundario, pressed && { opacity: 0.85 }]} onPress={() => void tirarDoCelular()} accessibilityRole="button">
              <MaterialCommunityIcons name="trash-can-outline" size={18} color={neutro[700]} />
              <Text style={s.botaoSecundarioTexto}>
                Tirar do celular{material.arquivo.tamanho ? ` (${tamanhoLegivel(material.arquivo.tamanho)})` : ''}
              </Text>
            </Pressable>
          ) : (
            <Pressable style={({ pressed }) => [s.botao, s.botaoSecundario, s.botaoSecundarioPrimaria, pressed && { opacity: 0.85 }]} onPress={() => void baixar()} accessibilityRole="button">
              <MaterialCommunityIcons name="download" size={20} color={cores.primaria} />
              <Text style={[s.botaoSecundarioTexto, { color: cores.primaria }]}>Baixar para usar sem internet</Text>
            </Pressable>
          )}
        </>
      )}

      {podeConfirmar ? (
        <>
          <Pressable
            style={({ pressed }) => [s.botao, s.botaoVerde, !material.lido_em && s.botaoDesligado, pressed && { opacity: 0.85 }]}
            onPress={confirmar}
            disabled={!material.lido_em}
            accessibilityRole="button"
            accessibilityState={{ disabled: !material.lido_em }}
          >
            <MaterialCommunityIcons name="check-circle-outline" size={20} color={cores.branco} />
            <Text style={s.botaoPrimarioTexto}>Li e entendi</Text>
          </Pressable>
          {!material.lido_em && <Text style={s.dica}>Abra o arquivo primeiro para poder confirmar.</Text>}
        </>
      ) : (
        !material.exige_leitura &&
        !material.lido_em && (
          <Pressable style={({ pressed }) => [s.botao, s.botaoSecundario, s.botaoSecundarioVerde, pressed && { opacity: 0.85 }]} onPress={() => void registrar(material, 'LIDO')} accessibilityRole="button">
            <MaterialCommunityIcons name="check" size={20} color={verde[700]} />
            <Text style={[s.botaoSecundarioTexto, { color: verde[700] }]}>Marcar como lido</Text>
          </Pressable>
        )
      )}

      <VisorImagem
        caminho={imagem}
        titulo={material.titulo}
        semInternet={!online}
        podeConfirmar={podeConfirmar}
        confirmado={Boolean(material.confirmado_em)}
        onConfirmar={confirmar}
        onFechar={() => setImagem(null)}
      />
    </ScrollView>
  );
}

function Linha({ rotulo, valor, ultima = false }: { rotulo: string; valor: string; ultima?: boolean }) {
  return (
    <View style={[s.linha, !ultima && s.linhaDivisor]}>
      <Text style={s.linhaRotulo}>{rotulo}</Text>
      <Text style={s.linhaValor}>{valor}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: cores.fundo },
  corpo: { padding: espaco.lg, gap: espaco.md, paddingBottom: espaco.xxl },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: espaco.xl, backgroundColor: cores.fundo },
  vazioTexto: { fontSize: 15, color: cores.textoSecundario, textAlign: 'center' },
  topo: { flexDirection: 'row', gap: espaco.md, alignItems: 'flex-start' },
  titulo: { fontSize: 19, fontWeight: '800', color: cores.texto },
  selos: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: espaco.sm },
  descricao: { fontSize: 15, lineHeight: 22, color: neutro[700] },
  info: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, paddingHorizontal: espaco.md },
  linha: { flexDirection: 'row', justifyContent: 'space-between', gap: espaco.md, paddingVertical: espaco.md },
  linhaDivisor: { borderBottomWidth: 1, borderBottomColor: cores.divisor },
  linhaRotulo: { fontSize: 13, color: cores.textoSecundario },
  linhaValor: { flex: 1, textAlign: 'right', fontSize: 13, fontWeight: '700', color: cores.texto },
  aviso: {
    flexDirection: 'row',
    gap: espaco.sm,
    padding: espaco.md,
    borderRadius: raio.md,
    borderWidth: 1,
    backgroundColor: amber[50],
    borderColor: amber[200],
  },
  avisoTexto: { flex: 1, fontSize: 13, lineHeight: 18, color: amber[800] },
  negrito: { fontWeight: '700' },
  baixandoTexto: { fontSize: 13, color: cores.textoSecundario, marginBottom: 6 },
  trilho: { height: 6, borderRadius: 3, backgroundColor: neutro[100], overflow: 'hidden' },
  trilhoCheio: { height: 6, backgroundColor: cores.primaria },
  botao: { minHeight: 50, borderRadius: raio.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, paddingHorizontal: espaco.md },
  botaoPrimario: { backgroundColor: cores.primaria },
  botaoPrimarioTexto: { color: cores.branco, fontSize: 15, fontWeight: '700' },
  botaoVerde: { backgroundColor: verde[700] },
  botaoDesligado: { opacity: 0.45 },
  botaoSecundario: { borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard },
  botaoSecundarioPrimaria: { borderColor: cores.primariaBorda },
  botaoSecundarioVerde: { borderColor: verde[600] },
  botaoSecundarioTexto: { color: neutro[700], fontSize: 15, fontWeight: '700' },
  dica: { textAlign: 'center', fontSize: 12, color: cores.textoTerciario, marginTop: -4 },
});
