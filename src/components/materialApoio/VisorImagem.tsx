import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cores, espaco, neutro, raio, verde } from '../../theme';

// Imagem do Material de apoio em tela cheia (protótipo: fundo escuro, "Toque na imagem para
// ampliar", "Li e entendi" no rodapé quando a leitura é obrigatória). O arquivo já está no aparelho,
// então funciona sem internet. Sem biblioteca nova: o toque alterna entre a imagem inteira e
// preenchendo a tela.
export function VisorImagem({
  caminho,
  titulo,
  semInternet,
  podeConfirmar,
  confirmado,
  onConfirmar,
  onFechar,
}: {
  caminho: string | null;
  titulo: string;
  semInternet: boolean;
  podeConfirmar: boolean;
  confirmado: boolean;
  onConfirmar: () => void;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [ampliada, setAmpliada] = useState(false);

  return (
    <Modal visible={caminho !== null} animationType="fade" onRequestClose={onFechar}>
      <View style={[s.tela, { paddingTop: insets.top, paddingBottom: insets.bottom + espaco.md }]}>
        <View style={s.topo}>
          <Pressable onPress={onFechar} style={s.fechar} accessibilityRole="button" accessibilityLabel="Fechar a imagem" hitSlop={8}>
            <MaterialCommunityIcons name="close" size={24} color={cores.branco} />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.titulo} numberOfLines={1}>
              {titulo}
            </Text>
            <Text style={s.sub}>
              {ampliada ? 'Toque para ver a imagem inteira' : 'Toque na imagem para ampliar'}
              {semInternet ? ' · sem internet' : ''}
            </Text>
          </View>
        </View>
        <Pressable style={s.corpo} onPress={() => setAmpliada((a) => !a)} accessibilityRole="imagebutton" accessibilityLabel={titulo}>
          {caminho && <Image source={{ uri: caminho }} style={s.imagem} resizeMode={ampliada ? 'cover' : 'contain'} />}
        </Pressable>
        <View style={s.rodape}>
          {podeConfirmar ? (
            <Pressable style={({ pressed }) => [s.botao, s.botaoVerde, pressed && { opacity: 0.85 }]} onPress={onConfirmar} accessibilityRole="button">
              <MaterialCommunityIcons name="check-circle-outline" size={18} color={cores.branco} />
              <Text style={s.botaoTexto}>Li e entendi</Text>
            </Pressable>
          ) : (
            <Pressable style={({ pressed }) => [s.botao, s.botaoClaro, pressed && { opacity: 0.85 }]} onPress={onFechar} accessibilityRole="button">
              <MaterialCommunityIcons name={confirmado ? 'check-circle-outline' : 'check'} size={18} color={cores.branco} />
              <Text style={s.botaoTexto}>{confirmado ? 'Leitura confirmada' : 'Lido · fechar'}</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  tela: {
    flex: 1,
    backgroundColor: neutro[900],
  },
  topo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    paddingHorizontal: espaco.lg,
    paddingVertical: espaco.md,
  },
  fechar: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titulo: {
    color: cores.branco,
    fontSize: 15,
    fontWeight: '700',
  },
  sub: {
    color: neutro[400],
    fontSize: 12,
    marginTop: 2,
  },
  corpo: {
    flex: 1,
    overflow: 'hidden',
  },
  imagem: {
    flex: 1,
    width: '100%',
  },
  rodape: {
    paddingHorizontal: espaco.lg,
    paddingTop: espaco.md,
  },
  botao: {
    minHeight: 48,
    borderRadius: raio.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espaco.sm,
  },
  botaoVerde: {
    backgroundColor: verde[700],
  },
  botaoClaro: {
    backgroundColor: cores.ticketChip,
  },
  botaoTexto: {
    color: cores.branco,
    fontSize: 15,
    fontWeight: '700',
  },
});
