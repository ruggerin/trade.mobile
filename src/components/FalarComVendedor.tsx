import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Alert, Linking, Pressable, StyleSheet } from 'react-native';
import { paraDiscar, paraWhatsapp } from '../lib/contato';
import { cores, espaco, raio } from '../theme';
import { Text } from './base/Texto';

/**
 * "Falar com o vendedor" na autorização do pedido (docs/192 §5): pergunta WhatsApp ou Ligar e abre o
 * app do celular. O telefone vem do servidor (cadastro do usuário ou, sem ele, o do RCA no ERP); sem
 * telefone que dê para usar, o botão não aparece.
 */
export function FalarComVendedor({ nome, telefone }: { nome: string | null; telefone: string | null | undefined }) {
  const whatsapp = telefone ? paraWhatsapp(telefone) : null;
  const discar = telefone ? paraDiscar(telefone) : null;
  if (!whatsapp && !discar) return null;

  const abrir = (url: string, falha: string) => void Linking.openURL(url).catch(() => Alert.alert('Não deu para abrir', falha));

  function perguntar() {
    Alert.alert(`Falar com ${nome ?? 'o vendedor'}`, telefone ?? undefined, [
      ...(whatsapp ? [{ text: 'WhatsApp', onPress: () => abrir(`https://wa.me/${whatsapp}`, 'Este celular não abriu o WhatsApp.') }] : []),
      ...(discar ? [{ text: 'Ligar', onPress: () => abrir(`tel:${discar}`, 'Este celular não abriu o discador.') }] : []),
      { text: 'Voltar', style: 'cancel' as const },
    ]);
  }

  return (
    <Pressable
      onPress={perguntar}
      style={({ pressed }) => [s.botao, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
      accessibilityLabel={`Falar com ${nome ?? 'o vendedor'}`}
      hitSlop={4}
    >
      <MaterialCommunityIcons name={whatsapp ? 'whatsapp' : 'phone'} size={18} color={cores.primaria} />
      <Text style={s.texto}>Falar com o vendedor</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  botao: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espaco.xs,
    minHeight: 40,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.primariaBorda,
    backgroundColor: cores.fundoCard,
    paddingHorizontal: espaco.md,
  },
  texto: { fontSize: 13.5, fontWeight: '700', color: cores.primaria },
});
