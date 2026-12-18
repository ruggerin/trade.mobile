import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { abrirArquivoLocal, anexoBaixado, baixarAnexo } from '../../lib/anexoComunicado';
import { descricaoDoAnexo, tipoDoAnexo, type AnexoComunicado } from '../../lib/comunicados';
import { cores, espaco, raio, tipografia } from '../../theme';

// Cartão do anexo (protótipo "ComunicadoImportante": "Horários de corte por rota · PDF · abre sem
// internet · Abrir"). Baixado uma vez para o aparelho (lib/anexoComunicado.ts); depois abre sem
// internet. Imagem abre aqui mesmo, em tela cheia; PDF, no leitor do celular.
export function AnexoDoComunicado({ comunicadoId, anexo }: { comunicadoId: string; anexo: AnexoComunicado }) {
  const insets = useSafeAreaInsets();
  const [local, setLocal] = useState<string | null>(null);
  const [baixando, setBaixando] = useState(false);
  const [imagemAberta, setImagemAberta] = useState(false);
  const tipo = tipoDoAnexo(anexo);

  useEffect(() => {
    let vivo = true;
    void anexoBaixado(comunicadoId, anexo).then((c) => vivo && setLocal(c));
    return () => {
      vivo = false;
    };
  }, [comunicadoId, anexo]);

  async function abrir() {
    if (baixando) return;
    setBaixando(true);
    try {
      const caminho = local ?? (await baixarAnexo(comunicadoId, anexo));
      setLocal(caminho);
      if (tipo === 'Imagem') setImagemAberta(true);
      else await abrirArquivoLocal(caminho, anexo.mime);
    } catch {
      Alert.alert(
        local ? 'Não foi possível abrir' : 'Anexo ainda não baixado',
        local
          ? 'Este celular não tem um aplicativo para abrir este arquivo.'
          : 'O anexo ainda não foi baixado neste celular. Abra de novo quando tiver internet: depois disso ele abre mesmo sem sinal.',
      );
    } finally {
      setBaixando(false);
    }
  }

  return (
    <>
      {tipo === 'Imagem' && local && (
        <Pressable onPress={() => setImagemAberta(true)} accessibilityRole="imagebutton" accessibilityLabel={`Ver a imagem ${anexo.nome} em tela cheia`}>
          <Image source={{ uri: local }} style={s.miniatura} resizeMode="cover" />
        </Pressable>
      )}
      <View style={s.cartao}>
        <View style={s.icone}>
          <MaterialCommunityIcons name={tipo === 'PDF' ? 'file-pdf-box' : 'image-outline'} size={22} color={cores.primaria} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.nome} numberOfLines={2}>
            {anexo.nome}
          </Text>
          <Text style={s.sub}>
            {descricaoDoAnexo(anexo)} · {local ? 'abre sem internet' : 'baixa ao abrir'}
          </Text>
        </View>
        <Pressable style={({ pressed }) => [s.botao, pressed && { backgroundColor: cores.primariaMedia }]} onPress={() => void abrir()} accessibilityRole="button" accessibilityLabel={`Abrir o anexo ${anexo.nome}`}>
          {baixando ? <ActivityIndicator size="small" color={cores.primaria} /> : <Text style={s.botaoTexto}>Abrir</Text>}
        </Pressable>
      </View>

      <Modal visible={imagemAberta} animationType="fade" onRequestClose={() => setImagemAberta(false)}>
        <View style={[s.tela, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          {local && <Image source={{ uri: local }} style={{ flex: 1 }} resizeMode="contain" />}
          <Pressable style={s.fechar} onPress={() => setImagemAberta(false)} accessibilityRole="button" accessibilityLabel="Fechar a imagem">
            <Text style={s.fecharTexto}>Fechar</Text>
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  miniatura: { width: '100%', height: 180, borderRadius: raio.md, backgroundColor: cores.borda },
  cartao: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard },
  icone: { width: 40, height: 40, borderRadius: raio.sm, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  nome: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  botao: { minWidth: 72, height: 40, paddingHorizontal: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda, alignItems: 'center', justifyContent: 'center' },
  botaoTexto: { ...tipografia.botao, color: cores.primaria },
  tela: { flex: 1, backgroundColor: cores.preto },
  fechar: { alignSelf: 'center', marginVertical: espaco.md, paddingHorizontal: espaco.xl, height: 44, borderRadius: raio.md, backgroundColor: cores.ticketChip, alignItems: 'center', justifyContent: 'center' },
  fecharTexto: { ...tipografia.botao, color: cores.branco },
});
