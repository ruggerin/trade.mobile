import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../../components/base/Texto';
import { cores, espaco, raio, tipografia } from '../../../theme';
import { Aviso } from '../ui';
import { Botao, pf } from './comum';
import type { PedidoPorFoto } from './usePedidoPorFoto';

type Passo = 'feito' | 'agora' | 'depois';

function LinhaPasso({ estado, texto }: { estado: Passo; texto: string }) {
  return (
    <View style={s.passo}>
      {estado === 'feito' ? (
        <MaterialCommunityIcons name="check-circle" size={20} color={cores.sucesso} accessibilityLabel="Feito" />
      ) : estado === 'agora' ? (
        <ActivityIndicator size="small" color={cores.primaria} accessibilityLabel="Em andamento" />
      ) : (
        <MaterialCommunityIcons name="circle-outline" size={20} color={cores.textoTerciario} accessibilityLabel="Aguardando" />
      )}
      <Text style={[s.passoTexto, estado === 'depois' && { color: cores.textoTerciario }]}>{texto}</Text>
    </View>
  );
}

// "Lendo o pedido…" (protótipo Lendo): o vendedor pode seguir o pedido enquanto lê e é avisado
// quando terminar. Com erro, a mesma tela oferece tentar de novo ou seguir sem a foto.
export function TelaLendo({ porFoto, onContinuar }: { porFoto: PedidoPorFoto; onContinuar: () => void }) {
  const { fase, erro, folhas, texto, leitura, semRede } = porFoto;
  const enviadas = texto !== null ? 'Texto enviado' : `${folhas.length} ${folhas.length === 1 ? 'folha enviada' : 'folhas enviadas'}`;

  if (fase === 'erro' && erro) {
    return (
      <>
        <ScrollView contentContainerStyle={s.centro}>
          <View style={[s.circulo, { backgroundColor: erro.limiteDoDia ? cores.acentoClaro : cores.erroFundo }]}>
            <MaterialCommunityIcons name={erro.limiteDoDia ? 'calendar-alert' : 'alert-circle-outline'} size={36} color={erro.limiteDoDia ? cores.acentoTexto : cores.erroTexto} />
          </View>
          <Text style={s.titulo}>{erro.limiteDoDia ? 'Limite de leituras do dia' : 'Não deu para ler o pedido'}</Text>
          <Text style={s.texto}>{erro.mensagem}</Text>
        </ScrollView>
        <View style={[pf.rodape, { paddingBottom: espaco.lg }]}>
          {erro.podeTentarDeNovo && <Botao rotulo="Tentar de novo" icone="refresh" onPress={porFoto.tentarDeNovo} />}
          {!erro.limiteDoDia && <Botao rotulo={texto !== null ? 'Corrigir o texto' : 'Trocar as fotos'} icone={texto !== null ? 'pencil-outline' : 'camera-outline'} tipo="suave" onPress={porFoto.voltarParaFolhas} />}
          <Botao rotulo="Continuar sem a foto" tipo="contorno" onPress={porFoto.descartar} acessivel="Continuar o pedido sem a foto, escolhendo os produtos" />
        </View>
      </>
    );
  }

  const lendo = fase === 'lendo' && leitura?.status === 'lendo';
  return (
    <>
      <ScrollView contentContainerStyle={s.centro}>
        <View style={s.circulo}>
          <ActivityIndicator size="large" color={cores.primaria} />
        </View>
        <Text style={s.titulo}>Lendo o pedido…</Text>
        <Text style={s.texto}>Costuma levar até 1 minuto. Pode continuar o pedido: avisamos quando terminar.</Text>
        <View style={s.passos}>
          <LinhaPasso estado={fase === 'enviando' ? 'agora' : 'feito'} texto={fase === 'enviando' ? 'Enviando…' : enviadas} />
          <LinhaPasso estado={fase === 'enviando' ? 'depois' : lendo || leitura?.status === 'enviando' ? 'agora' : 'feito'} texto="Lendo a letra das folhas" />
          <LinhaPasso estado={fase === 'enviando' || lendo || leitura?.status === 'enviando' ? 'depois' : 'agora'} texto="Procurando os produtos no catálogo" />
        </View>
        {semRede && <Aviso nivel="avisa" icone="wifi-off">Sem internet agora. Assim que voltar, a consulta continua.</Aviso>}
      </ScrollView>
      <View style={[pf.rodape, { paddingBottom: espaco.lg }]}>
        <Botao rotulo="Continuar o pedido enquanto lê" icone="arrow-left" tipo="suave" onPress={onContinuar} />
      </View>
    </>
  );
}

const s = StyleSheet.create({
  centro: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: espaco.xl, gap: espaco.md },
  circulo: { width: 84, height: 84, borderRadius: raio.pill, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  titulo: { ...tipografia.titulo, color: cores.texto, textAlign: 'center' },
  texto: { ...tipografia.corpo, color: cores.textoSecundario, textAlign: 'center' },
  passos: { alignSelf: 'stretch', gap: espaco.md, padding: espaco.lg, borderRadius: raio.lg, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, marginTop: espaco.md },
  passo: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  passoTexto: { ...tipografia.corpo, color: cores.texto, fontWeight: '600', flex: 1 },
});
