import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { Alert, Image, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../../components/base/Texto';
import { comprimirFolhaPedido } from '../../../lib/compressaoFoto';
import { MAX_CARACTERES_TEXTO, MAX_FOLHAS, type AutorLeitura } from '../../../lib/pedidoPorFoto';
import { tamanhoDoArquivo } from '../../../lib/timeoutEnvio';
import { cores, espaco, raio, tipografia } from '../../../theme';
import { Aviso } from '../ui';
import { Botao, pf } from './comum';
import type { Folha, PedidoPorFoto } from './usePedidoPorFoto';

const AUTORES: { id: AutorLeitura; rotulo: string }[] = [
  { id: 'vendedor', rotulo: 'Eu (vendedor)' },
  { id: 'comprador', rotulo: 'O cliente' },
];

async function folhaDoAsset(a: ImagePicker.ImagePickerAsset): Promise<Folha> {
  const uri = await comprimirFolhaPedido({ uri: a.uri, width: a.width, height: a.height });
  return { uri, bytes: await tamanhoDoArquivo(uri) };
}

// Fotografar as folhas do pedido (protótipo Foto): quem escreveu, as folhas (até 10), câmera,
// galeria (foto do WhatsApp) ou o texto colado. Cada folha é reduzida antes de ir para o servidor.
export function TelaFolhas({ porFoto }: { porFoto: PedidoPorFoto }) {
  const { folhas, texto, autor, erro } = porFoto;
  const [processando, setProcessando] = useState(false);
  const modoTexto = texto !== null;
  const cheio = folhas.length >= MAX_FOLHAS;

  async function incorporar(assets: ImagePicker.ImagePickerAsset[]) {
    if (!assets.length) return;
    setProcessando(true);
    try {
      const novas: Folha[] = [];
      for (const a of assets.slice(0, MAX_FOLHAS - folhas.length)) novas.push(await folhaDoAsset(a));
      porFoto.adicionarFolhas(novas);
    } finally {
      setProcessando(false);
    }
  }

  // Android pode matar o app com a câmera aberta (pouca memória): a foto volta aqui (docs/109).
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let cancelado = false;
    ImagePicker.getPendingResultAsync()
      .then((pendente) => {
        if (cancelado || !pendente || !('assets' in pendente) || pendente.canceled || !pendente.assets?.length) return;
        void incorporar(pendente.assets);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
    // Só na abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fotografar() {
    const permissao = await ImagePicker.requestCameraPermissionsAsync();
    if (permissao.status !== 'granted') {
      Alert.alert('Permissão necessária', 'Ative a permissão de câmera nas configurações do sistema para fotografar o pedido.', [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Abrir configurações', onPress: () => void Linking.openSettings() },
      ]);
      return;
    }
    const r = await ImagePicker.launchCameraAsync({ quality: 0.9 });
    if (!r.canceled) await incorporar(r.assets);
  }

  async function galeria() {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'images',
      allowsMultipleSelection: true,
      selectionLimit: MAX_FOLHAS - folhas.length,
      quality: 0.9,
    });
    if (!r.canceled) await incorporar(r.assets);
  }

  const podeLer = modoTexto ? (texto ?? '').trim().length > 0 : folhas.length > 0;
  const rotuloLer = modoTexto ? 'Ler o texto' : `Ler o pedido (${folhas.length} ${folhas.length === 1 ? 'folha' : 'folhas'})`;

  return (
    <>
      <ScrollView contentContainerStyle={s.conteudo} keyboardShouldPersistTaps="handled">
        <View style={s.bloco}>
          <Text style={pf.rotulo}>Quem escreveu o pedido?</Text>
          <View style={s.dupla}>
            {AUTORES.map((a) => {
              const marcado = autor === a.id;
              return (
                <Pressable
                  key={a.id}
                  style={[s.opcao, marcado && s.opcaoMarcada]}
                  onPress={() => porFoto.setAutor(a.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: marcado }}
                >
                  <Text style={[s.opcaoTexto, marcado && s.opcaoTextoMarcado]}>{a.rotulo}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={pf.ajuda}>Ajuda a leitura a entender a letra de quem escreveu.</Text>
        </View>

        {modoTexto ? (
          <View style={s.bloco}>
            <Text style={pf.rotulo}>Texto do pedido</Text>
            <TextInput
              style={s.texto}
              value={texto ?? ''}
              onChangeText={(v) => porFoto.mudarTexto(v)}
              placeholder="Cole aqui a mensagem do cliente com os itens"
              placeholderTextColor={cores.textoTerciario}
              multiline
              maxLength={MAX_CARACTERES_TEXTO}
              textAlignVertical="top"
              accessibilityLabel="Texto do pedido"
            />
            <Botao rotulo="Usar fotos em vez do texto" icone="camera-outline" tipo="contorno" onPress={() => porFoto.mudarTexto(null)} />
          </View>
        ) : (
          <>
            <View style={s.bloco}>
              <Text style={pf.rotulo}>
                Folhas do pedido ({folhas.length} de {MAX_FOLHAS})
              </Text>
              <View style={s.grade}>
                {folhas.map((f, i) => (
                  <View key={f.uri} style={s.folha}>
                    <Image source={{ uri: f.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={`Folha ${i + 1}`} />
                    <Text style={s.folhaRotulo}>Folha {i + 1}</Text>
                    <Pressable
                      style={s.folhaRemover}
                      onPress={() => porFoto.removerFolha(i)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remover a folha ${i + 1}`}
                      hitSlop={6}
                    >
                      <MaterialCommunityIcons name="close" size={14} color={cores.branco} />
                    </Pressable>
                  </View>
                ))}
                {folhas.length > 0 && !cheio && (
                  <Pressable style={[s.folha, s.folhaMais]} onPress={() => void fotografar()} accessibilityRole="button" accessibilityLabel="Fotografar mais uma folha">
                    <MaterialCommunityIcons name="plus" size={22} color={cores.primariaEscura} />
                    <Text style={s.folhaMaisTexto}>Mais uma folha</Text>
                  </Pressable>
                )}
              </View>
              {folhas.length === 0 && <Text style={pf.ajuda}>Nenhuma folha ainda. Fotografe o papel ou escolha da galeria.</Text>}
            </View>

            <View style={s.dupla}>
              <View style={{ flex: 1 }}>
                <Botao rotulo="Fotografar" icone="camera-outline" tipo="suave" onPress={() => void fotografar()} desabilitado={cheio} carregando={processando} />
              </View>
              <View style={{ flex: 1 }}>
                <Botao rotulo="Galeria" icone="image-outline" tipo="suave" onPress={() => void galeria()} desabilitado={cheio || processando} />
              </View>
            </View>
            <Botao rotulo="Colar texto do WhatsApp" icone="message-text-outline" tipo="contorno" onPress={() => porFoto.mudarTexto('')} />
            <Text style={pf.ajuda}>Foto de cima, com luz, pegando a folha inteira. Uma foto por folha.</Text>
          </>
        )}

        {erro && <Aviso nivel={erro.limiteDoDia ? 'avisa' : 'impede'}>{erro.mensagem}</Aviso>}
      </ScrollView>
      <View style={[pf.rodape, { paddingBottom: espaco.lg }]}>
        <Botao rotulo={rotuloLer} icone="text-recognition" onPress={() => void porFoto.enviar()} desabilitado={!podeLer || processando} />
      </View>
    </>
  );
}

const s = StyleSheet.create({
  conteudo: { padding: espaco.lg, gap: espaco.lg },
  bloco: { gap: espaco.sm },
  dupla: { flexDirection: 'row', gap: espaco.sm },
  opcao: { flex: 1, height: 48, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard, alignItems: 'center', justifyContent: 'center' },
  opcaoMarcada: { borderWidth: 2, borderColor: cores.primaria, backgroundColor: cores.primariaClara },
  opcaoTexto: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  opcaoTextoMarcado: { color: cores.primariaEscura },
  grade: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  folha: { width: '31%', height: 138, borderRadius: raio.md, overflow: 'hidden', backgroundColor: cores.acentoClaro, borderWidth: 1, borderColor: cores.acentoBorda },
  folhaRotulo: { position: 'absolute', left: 8, bottom: 8, ...tipografia.legenda, color: cores.texto, backgroundColor: cores.fundoCard, borderRadius: raio.pill, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  folhaRemover: { position: 'absolute', right: 6, top: 6, width: 28, height: 28, borderRadius: raio.pill, backgroundColor: cores.sobreFoto, alignItems: 'center', justifyContent: 'center' },
  folhaMais: { borderWidth: 2, borderStyle: 'dashed', borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center', gap: 6 },
  folhaMaisTexto: { ...tipografia.legenda, fontSize: 13, color: cores.primariaEscura },
  texto: { ...tipografia.corpo, color: cores.texto, minHeight: 180, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, padding: espaco.md, backgroundColor: cores.fundoCard },
});
