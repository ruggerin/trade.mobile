import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { carregarCamera } from '../lib/camera';
import { avaliarQuadro, chaveDoCodigo, normalizarCodigoLido, TIPOS_LIDOS, type CodigosVistos } from '../lib/leitorCodigoBarras';
import { cores, espaco, raio, tipografia } from '../theme';

// Leitor de código de barras pela câmera (docs/170, Praxis #440): tela cheia com a câmera, a moldura
// para apontar, a lanterna e, no pedido, o modo "vários itens seguidos". Quem decide o que fazer com
// o código é a tela que abriu (onLido); aqui só a câmera, o intervalo entre leituras, a vibração e
// o aviso. Sem o módulo nativo (APK antigo) a tela que abriu nem mostra o botão.

export interface RetornoLeitura {
  ok: boolean;
  titulo: string;
  texto?: string;
}

type Permissao = 'pedindo' | 'ok' | 'negada';

export function LeitorCodigoBarras({
  visivel,
  permiteContinuo,
  ajuda,
  onLido,
  onFechar,
}: {
  visivel: boolean;
  // Pedido: pode ler vários itens seguidos. Consulta de produtos: um por vez.
  permiteContinuo: boolean;
  ajuda: string;
  // Devolve o aviso para mostrar; no modo de um item, a tela que abriu fecha o leitor quando dá certo.
  onLido: (codigo: string, continuo: boolean) => Promise<RetornoLeitura>;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const camera = carregarCamera();
  const [permissao, setPermissao] = useState<Permissao>('pedindo');
  const [lanterna, setLanterna] = useState(false);
  const [continuo, setContinuo] = useState(false);
  const [aviso, setAviso] = useState<RetornoLeitura | null>(null);
  const [lidos, setLidos] = useState(0);
  const [lendo, setLendo] = useState(false);
  const vistos = useRef<CodigosVistos>({});
  const ocupado = useRef(false);

  async function pedirPermissao() {
    if (!camera) return;
    setPermissao('pedindo');
    try {
      const atual = await camera.Camera.getCameraPermissionsAsync();
      const resposta = atual.granted ? atual : await camera.Camera.requestCameraPermissionsAsync();
      setPermissao(resposta.granted ? 'ok' : 'negada');
    } catch {
      setPermissao('negada');
    }
  }

  useEffect(() => {
    if (!visivel) return;
    setAviso(null);
    setLidos(0);
    setLanterna(false);
    vistos.current = {};
    void pedirPermissao();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visivel]);

  async function aoLer(dados: { data: string }) {
    const codigo = normalizarCodigoLido(dados.data);
    // Todo quadro renova o código visto, mesmo sem contar: parado na frente da câmera, conta uma vez.
    const quadro = avaliarQuadro(codigo, Date.now(), vistos.current, ocupado.current);
    vistos.current = quadro.vistos;
    if (!quadro.processar) return;
    ocupado.current = true;
    setLendo(true);
    try {
      const r = await onLido(codigo, continuo);
      vibrar(r.ok);
      setAviso(r);
      if (r.ok) setLidos((n) => n + 1);
    } finally {
      vistos.current = { ...vistos.current, [chaveDoCodigo(codigo)]: Date.now() };
      ocupado.current = false;
      setLendo(false);
    }
  }

  const CameraView = camera?.CameraView;

  return (
    <Modal visible={visivel} animationType="slide" presentationStyle="fullScreen" onRequestClose={onFechar} statusBarTranslucent>
      <View style={s.tela}>
        {CameraView && permissao === 'ok' && (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={lanterna}
            barcodeScannerSettings={{ barcodeTypes: [...TIPOS_LIDOS] }}
            onBarcodeScanned={(r) => void aoLer(r)}
          />
        )}

        <View style={[s.topo, { paddingTop: insets.top + espaco.sm }]}>
          <Pressable style={s.botaoTopo} onPress={onFechar} accessibilityRole="button" accessibilityLabel="Fechar o leitor" hitSlop={8}>
            <MaterialCommunityIcons name="close" size={22} color={cores.branco} />
            <Text style={s.botaoTopoTexto}>Fechar</Text>
          </Pressable>
          {permissao === 'ok' && (
            <Pressable
              style={[s.botaoTopo, lanterna && s.lanternaLigada]}
              onPress={() => setLanterna((l) => !l)}
              accessibilityRole="switch"
              accessibilityState={{ checked: lanterna }}
              accessibilityLabel="Lanterna"
              hitSlop={8}
            >
              <MaterialCommunityIcons name={lanterna ? 'flashlight' : 'flashlight-off'} size={22} color={lanterna ? cores.preto : cores.branco} />
              <Text style={[s.botaoTopoTexto, lanterna && { color: cores.preto }]}>Lanterna</Text>
            </Pressable>
          )}
        </View>

        <View style={s.meio} pointerEvents="none">
          {permissao === 'ok' ? (
            <>
              <View style={s.moldura} />
              <Text style={s.dica}>{ajuda}</Text>
            </>
          ) : null}
        </View>

        <View style={[s.painel, { paddingBottom: insets.bottom + espaco.lg }]}>
          {!camera ? (
            <Bloqueio titulo="Leitor indisponível neste aparelho" texto="Atualize o aplicativo Horus para ler pela câmera. Enquanto isso, digite o código na busca." />
          ) : permissao === 'pedindo' ? (
            <ActivityIndicator color={cores.primaria} />
          ) : permissao === 'negada' ? (
            <>
              <Bloqueio titulo="Sem acesso à câmera" texto="Libere a câmera para o Horus nas configurações do celular e tente de novo." />
              <View style={s.linhaBotoes}>
                <Pressable style={s.botaoSecundario} onPress={() => void Linking.openSettings()} accessibilityRole="button">
                  <Text style={s.botaoSecundarioTexto}>Abrir configurações</Text>
                </Pressable>
                <Pressable style={s.botaoPrimario} onPress={() => void pedirPermissao()} accessibilityRole="button">
                  <Text style={s.botaoPrimarioTexto}>Tentar de novo</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <>
              {permiteContinuo && (
                <Pressable
                  style={s.continuo}
                  onPress={() => setContinuo((c) => !c)}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: continuo }}
                >
                  <MaterialCommunityIcons name={continuo ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={cores.primaria} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.continuoTitulo}>Ler vários itens seguidos</Text>
                    <Text style={s.continuoSub}>Cada leitura soma 1 embalagem no pedido. Desligado: lê um e abre a quantidade.</Text>
                  </View>
                </Pressable>
              )}
              {aviso ? (
                <View style={[s.aviso, aviso.ok ? s.avisoOk : s.avisoErro]} accessibilityLiveRegion="polite">
                  <MaterialCommunityIcons
                    name={aviso.ok ? 'check-circle' : 'alert-circle'}
                    size={22}
                    color={aviso.ok ? cores.sucesso : cores.erroTexto}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[s.avisoTitulo, { color: aviso.ok ? cores.sucessoTexto : cores.erroTexto }]}>{aviso.titulo}</Text>
                    {!!aviso.texto && <Text style={s.avisoTexto}>{aviso.texto}</Text>}
                  </View>
                </View>
              ) : (
                <Text style={s.espera}>{lendo ? 'Procurando no catálogo…' : 'Aponte para o código de barras da embalagem.'}</Text>
              )}
              {continuo && (
                <Pressable style={s.botaoPrimario} onPress={onFechar} accessibilityRole="button">
                  <Text style={s.botaoPrimarioTexto}>{lidos ? `Concluir (${lidos} ${lidos === 1 ? 'leitura' : 'leituras'})` : 'Concluir'}</Text>
                </Pressable>
              )}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

function vibrar(ok: boolean) {
  try {
    Vibration.vibrate(ok ? 40 : [0, 70, 90, 70]);
  } catch {
    // Aparelho sem vibração: só o aviso na tela.
  }
}

function Bloqueio({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <View style={{ gap: espaco.xs }}>
      <Text style={s.avisoTitulo}>{titulo}</Text>
      <Text style={s.avisoTexto}>{texto}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.preto },
  topo: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: espaco.lg, paddingBottom: espaco.sm, backgroundColor: cores.sobreFoto },
  botaoTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs, minHeight: 44, paddingHorizontal: espaco.md, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.branco },
  botaoTopoTexto: { ...tipografia.botao, color: cores.branco },
  lanternaLigada: { backgroundColor: cores.branco },
  meio: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: espaco.md },
  moldura: { width: '80%', height: 150, borderRadius: raio.lg, borderWidth: 3, borderColor: cores.branco },
  dica: { ...tipografia.corpo, color: cores.branco, textAlign: 'center', paddingHorizontal: espaco.xl, backgroundColor: cores.sobreFoto, borderRadius: raio.md, paddingVertical: espaco.xs },
  painel: { backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, padding: espaco.lg, gap: espaco.md },
  continuo: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, minHeight: 48 },
  continuoTitulo: { ...tipografia.destaque, color: cores.texto },
  continuoSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  aviso: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start', padding: espaco.md, borderRadius: raio.md, borderWidth: 1 },
  avisoOk: { backgroundColor: cores.sucessoFundo, borderColor: cores.sucesso },
  avisoErro: { backgroundColor: cores.erroFundo, borderColor: cores.erroBorda },
  avisoTitulo: { ...tipografia.destaque, color: cores.texto },
  avisoTexto: { ...tipografia.corpoSecundario, color: cores.texto },
  espera: { ...tipografia.corpo, color: cores.textoSecundario, textAlign: 'center', paddingVertical: espaco.sm },
  linhaBotoes: { flexDirection: 'row', gap: espaco.sm },
  botaoPrimario: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: raio.md, backgroundColor: cores.primaria, paddingHorizontal: espaco.md },
  botaoPrimarioTexto: { ...tipografia.botao, color: cores.onPrimaria },
  botaoSecundario: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda, paddingHorizontal: espaco.md },
  botaoSecundarioTexto: { ...tipografia.botao, color: cores.primaria },
});
