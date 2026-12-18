import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cores, espaco, raio, tipografia } from '../../../theme';
import type { CondicoesDoItem } from '../linhas';
import { pf, Topo } from './comum';
import { TelaConferir } from './TelaConferir';
import { TelaFolhas } from './TelaFolhas';
import { TelaLendo } from './TelaLendo';
import type { PedidoPorFoto } from './usePedidoPorFoto';

// Pedido por foto em tela cheia (docs/134), sobre a tela do pedido: folhas → lendo → conferir.
export function ModalPedidoPorFoto({
  porFoto,
  loja,
  condicoes,
  exigeCodigoErp,
}: {
  porFoto: PedidoPorFoto;
  loja: string;
  condicoes: CondicoesDoItem;
  exigeCodigoErp: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { fase } = porFoto;

  function fecharFolhas() {
    if (!porFoto.folhas.length && !porFoto.texto) return porFoto.descartar();
    Alert.alert('Sair do pedido por foto?', 'As folhas fotografadas ficam guardadas até você sair do pedido.', [
      { text: 'Continuar aqui', style: 'cancel' },
      { text: 'Descartar as folhas', style: 'destructive', onPress: porFoto.descartar },
      { text: 'Sair e guardar', onPress: porFoto.fechar },
    ]);
  }

  return (
    <Modal visible={porFoto.aberto} animationType="slide" presentationStyle="fullScreen" onRequestClose={fase === 'montando' ? fecharFolhas : porFoto.fechar}>
      <KeyboardAvoidingView style={pf.tela} behavior="padding">
        {fase === 'pronta' ? (
          <TelaConferir porFoto={porFoto} condicoes={condicoes} exigeCodigoErp={exigeCodigoErp} />
        ) : (
          <>
            <Topo
              titulo="Pedido por foto"
              sub={loja}
              topo={insets.top}
              onFechar={fase === 'montando' ? fecharFolhas : fase === 'erro' ? porFoto.descartar : porFoto.fechar}
              rotuloFechar={fase === 'montando' ? 'Fechar o pedido por foto' : fase === 'erro' ? 'Fechar e continuar sem a foto' : 'Voltar ao pedido enquanto lê'}
            />
            {fase === 'montando' ? <TelaFolhas porFoto={porFoto} /> : <TelaLendo porFoto={porFoto} onContinuar={porFoto.fechar} />}
          </>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * Faixa na tela do pedido com a leitura em andamento (o vendedor seguiu o pedido enquanto lê) ou
 * pronta para conferir. Some com o modal aberto e quando não há leitura.
 */
export function FaixaLeitura({ porFoto }: { porFoto: PedidoPorFoto }) {
  const { fase, aberto } = porFoto;
  if (aberto || fase === 'montando') return null;
  const pronta = fase === 'pronta';
  const erro = fase === 'erro';
  const texto = pronta
    ? `A leitura terminou: ${porFoto.conferencia.length} ${porFoto.conferencia.length === 1 ? 'item' : 'itens'} para conferir.`
    : erro
      ? 'Não deu para ler o pedido por foto.'
      : 'Lendo o pedido por foto…';
  return (
    <Pressable
      style={[s.faixa, pronta && s.faixaPronta, erro && s.faixaErro]}
      onPress={porFoto.abrir}
      accessibilityRole="button"
      accessibilityLabel={`${texto} ${pronta ? 'Toque para conferir' : 'Toque para ver'}`}
      accessibilityLiveRegion="polite"
    >
      {pronta ? (
        <MaterialCommunityIcons name="camera-outline" size={20} color={cores.sucesso} />
      ) : erro ? (
        <MaterialCommunityIcons name="alert-circle-outline" size={20} color={cores.erroTexto} />
      ) : (
        <ActivityIndicator size="small" color={cores.primaria} />
      )}
      <Text style={[s.texto, pronta && { color: cores.sucessoTexto }, erro && { color: cores.erroTexto }]}>{texto}</Text>
      <Text style={[s.acao, pronta && { color: cores.sucessoTexto }, erro && { color: cores.erroTexto }]}>{pronta ? 'Conferir' : 'Ver'}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  faixa: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, marginHorizontal: espaco.lg, marginTop: espaco.md, padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.primariaClara },
  faixaPronta: { backgroundColor: cores.sucessoFundo },
  faixaErro: { backgroundColor: cores.erroFundo },
  texto: { ...tipografia.corpoSecundario, fontWeight: '600', color: cores.primariaEscura, flex: 1 },
  acao: { ...tipografia.destaque, fontSize: 14, color: cores.primaria },
});
