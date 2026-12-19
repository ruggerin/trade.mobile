import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { opcoesDeValidade, textoValidade, validadeEmDias } from '../../../lib/orcamentoPedido';
import { cores, espaco, raio, tipografia } from '../../../theme';

// Folha "Salvar como orçamento" (docs/140, protótipo "12 · Fechar"): validade em 3/7/15/30 dias (a
// da empresa marcada), a data em que vence e o aviso de que o orçamento não vai ao ERP.
export function FolhaOrcamento({
  visivel,
  validadePadrao,
  pontos,
  semInternet,
  salvando,
  jaEhOrcamento,
  onSalvar,
  onFechar,
}: {
  visivel: boolean;
  validadePadrao: number;
  // Quantos alertas o pedido tem agora (não travam o orçamento).
  pontos: number;
  semInternet: boolean;
  salvando: boolean;
  jaEhOrcamento: boolean;
  onSalvar: (validadeIso: string) => void;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [dias, setDias] = useState(validadePadrao);
  useEffect(() => {
    if (visivel) setDias(validadePadrao);
  }, [visivel, validadePadrao]);
  const validade = validadeEmDias(dias);

  return (
    <Modal visible={visivel} transparent animationType="slide" onRequestClose={onFechar} statusBarTranslucent>
      <Pressable style={s.fundo} onPress={onFechar} accessibilityLabel="Fechar" />
      <View style={[s.folha, { paddingBottom: insets.bottom + espaco.lg }]} accessibilityViewIsModal>
        <View style={s.alca} />
        <Text style={s.titulo}>{jaEhOrcamento ? 'Validade do orçamento' : 'Salvar como orçamento'}</Text>
        <Text style={s.texto}>
          O orçamento <Text style={s.forte}>não vai ao ERP</Text>. Você manda o espelho em PDF para o cliente e, quando ele aprovar, toca em{' '}
          <Text style={s.forte}>Transformar em pedido</Text>.
        </Text>
        <Text style={s.rotulo}>Vale por</Text>
        <View style={s.opcoes} accessibilityRole="radiogroup" accessibilityLabel="Validade">
          {opcoesDeValidade(validadePadrao).map((n) => (
            <Pressable
              key={n}
              style={[s.opcao, n === dias && s.opcaoMarcada]}
              onPress={() => setDias(n)}
              accessibilityRole="radio"
              accessibilityState={{ checked: n === dias }}
            >
              <Text style={[s.opcaoTexto, n === dias && s.opcaoTextoMarcado]}>{n} dias</Text>
            </Pressable>
          ))}
        </View>
        <Text style={s.vence}>{textoValidade(validade)}</Text>
        {pontos > 0 && (
          <Text style={s.nota}>
            {pontos === 1 ? 'O alerta não trava' : `Os ${pontos} alertas não travam`} o orçamento. {pontos === 1 ? 'Ele volta' : 'Eles voltam'} a ser conferidos ao transformar em pedido.
          </Text>
        )}
        {semInternet && <Text style={s.nota}>Sem internet: o orçamento fica no aparelho e sobe quando a rede voltar.</Text>}
        <Pressable style={[s.botao, salvando && { opacity: 0.6 }]} onPress={() => onSalvar(validade)} disabled={salvando} accessibilityRole="button">
          {salvando ? <ActivityIndicator color={cores.onPrimaria} /> : <Text style={s.botaoTexto}>Salvar orçamento</Text>}
        </Pressable>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: cores.sobreFoto },
  folha: { backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, paddingHorizontal: espaco.lg, paddingTop: espaco.sm, gap: espaco.md },
  alca: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: cores.bordaForte },
  titulo: { ...tipografia.titulo, color: cores.texto },
  texto: { ...tipografia.corpo, color: cores.textoSecundario, lineHeight: 21 },
  forte: { fontWeight: '700', color: cores.texto },
  rotulo: { ...tipografia.rotulo, color: cores.textoSecundario },
  opcoes: { flexDirection: 'row', gap: espaco.sm, flexWrap: 'wrap' },
  opcao: { flexGrow: 1, minWidth: 70, height: 44, borderRadius: raio.md, borderWidth: 1, borderColor: cores.bordaForte, alignItems: 'center', justifyContent: 'center' },
  opcaoMarcada: { borderColor: cores.primaria, backgroundColor: cores.primariaClara },
  opcaoTexto: { ...tipografia.legenda, fontSize: 14, color: cores.texto },
  opcaoTextoMarcado: { color: cores.primaria },
  vence: { ...tipografia.destaque, color: cores.texto },
  nota: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.acentoTexto, padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.acentoClaro },
  botao: { height: 50, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.primaria },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
});
