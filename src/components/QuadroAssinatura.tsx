import { MaterialCommunityIcons } from '@expo/vector-icons';
import { memo, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { faltaNaAssinatura, montarAssinatura, novoTraco, pontoNormalizado, segmentos, somarPonto, type Ponto } from '../lib/assinatura';
import { cores, espaco, raio, tipografia } from '../theme';
import type { AssinaturaPayload } from '../types/api';

// Assinatura do comprador (docs/170, Praxis #456): o comprador assina com o dedo num quadro e o
// vendedor escreve o nome de quem assinou. O desenho é feito com Views (um traço por trecho), sem
// biblioteca nativa: o app só guarda os pontos, e o servidor desenha a imagem.

const ESPESSURA = 3;

/** Um risco desenhado: cada trecho é uma View girada. Memorizado: riscos prontos não redesenham. */
const Traco = memo(function Traco({ pontos, largura, altura, espessura }: { pontos: Ponto[]; largura: number; altura: number; espessura: number }) {
  return (
    <>
      {segmentos([pontos], largura, altura).map((sg, i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            left: sg.x - (sg.comprimento + espessura) / 2,
            top: sg.y - espessura / 2,
            width: sg.comprimento + espessura,
            height: espessura,
            borderRadius: espessura / 2,
            backgroundColor: cores.texto,
            transform: [{ rotate: `${sg.angulo}rad` }],
          }}
        />
      ))}
    </>
  );
});

/** Desenho da assinatura (só leitura), no tamanho dado. */
export function DesenhoAssinatura({ tracos, largura, proporcao }: { tracos: Ponto[][]; largura: number; proporcao: number }) {
  const altura = largura / (proporcao || 3);
  return (
    <View style={{ width: largura, height: altura }} pointerEvents="none" accessible accessibilityLabel="Assinatura do comprador">
      {tracos.map((t, i) => (
        <Traco key={i} pontos={t} largura={largura} altura={altura} espessura={2} />
      ))}
    </View>
  );
}

/** Folha em tela cheia para colher a assinatura. */
export function ColherAssinatura({
  visivel,
  nomeInicial,
  onConfirmar,
  onFechar,
}: {
  visivel: boolean;
  nomeInicial: string;
  onConfirmar: (assinatura: AssinaturaPayload) => void;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [tracos, setTracos] = useState<Ponto[][]>([]);
  const [nome, setNome] = useState(nomeInicial);
  const [erro, setErro] = useState<string | null>(null);
  const [tamanho, setTamanho] = useState({ largura: 0, altura: 0 });
  const medida = useRef({ largura: 0, altura: 0 });

  useEffect(() => {
    if (!visivel) return;
    setTracos([]);
    setNome(nomeInicial);
    setErro(null);
  }, [visivel, nomeInicial]);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { largura, altura } = medida.current;
        setTracos((t) => novoTraco(t, pontoNormalizado(e.nativeEvent.locationX, e.nativeEvent.locationY, largura, altura)));
      },
      onPanResponderMove: (e) => {
        const { largura, altura } = medida.current;
        setTracos((t) => somarPonto(t, pontoNormalizado(e.nativeEvent.locationX, e.nativeEvent.locationY, largura, altura)));
      },
    }),
  ).current;

  function confirmar() {
    const falta = faltaNaAssinatura(nome, tracos);
    if (falta) return setErro(falta);
    onConfirmar(montarAssinatura(nome, tracos, tamanho.largura / tamanho.altura, new Date()));
  }

  return (
    <Modal visible={visivel} animationType="slide" presentationStyle="fullScreen" onRequestClose={onFechar}>
      <KeyboardAvoidingView style={[s.tela, { paddingTop: insets.top + espaco.sm, paddingBottom: insets.bottom + espaco.lg }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.topo}>
          <Pressable style={s.fechar} onPress={onFechar} accessibilityRole="button" accessibilityLabel="Voltar sem assinar" hitSlop={8}>
            <MaterialCommunityIcons name="arrow-left" size={22} color={cores.texto} />
          </Pressable>
          <Text style={s.titulo}>Assinatura do comprador</Text>
        </View>
        <Text style={s.ajuda}>Entregue o celular ao comprador para assinar com o dedo dentro do quadro.</Text>

        <View
          style={s.quadro}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            medida.current = { largura: width, altura: height };
            setTamanho({ largura: width, altura: height });
          }}
          {...pan.panHandlers}
          accessibilityLabel="Quadro de assinatura"
        >
          <View style={s.linhaBase} pointerEvents="none" />
          {tracos.length === 0 && (
            <Text style={s.marca} pointerEvents="none">
              Assine aqui
            </Text>
          )}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {tracos.map((t, i) => (
              <Traco key={i} pontos={t} largura={tamanho.largura} altura={tamanho.altura} espessura={ESPESSURA} />
            ))}
          </View>
        </View>

        <Pressable style={s.limpar} onPress={() => setTracos([])} disabled={!tracos.length} accessibilityRole="button">
          <MaterialCommunityIcons name="eraser" size={18} color={tracos.length ? cores.primaria : cores.textoTerciario} />
          <Text style={[s.limparTexto, !tracos.length && { color: cores.textoTerciario }]}>Limpar e assinar de novo</Text>
        </Pressable>

        <Text style={s.rotulo}>Nome de quem assinou</Text>
        <TextInput
          style={s.nome}
          value={nome}
          onChangeText={(v) => {
            setNome(v);
            setErro(null);
          }}
          placeholder="Ex.: Maria Souza (compras)"
          placeholderTextColor={cores.textoTerciario}
          maxLength={120}
          autoCapitalize="words"
          accessibilityLabel="Nome de quem assinou"
        />

        {!!erro && <Text style={s.erro}>{erro}</Text>}

        <Pressable style={s.confirmar} onPress={confirmar} accessibilityRole="button">
          <MaterialCommunityIcons name="check" size={20} color={cores.onPrimaria} />
          <Text style={s.confirmarTexto}>Confirmar assinatura</Text>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo, paddingHorizontal: espaco.lg, gap: espaco.md },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  fechar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  titulo: { ...tipografia.subtitulo, color: cores.texto },
  ajuda: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  quadro: { height: 220, borderRadius: raio.lg, borderWidth: 1.5, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard, overflow: 'hidden' },
  linhaBase: { position: 'absolute', left: espaco.xl, right: espaco.xl, bottom: 56, height: 1, backgroundColor: cores.borda },
  marca: { position: 'absolute', left: espaco.xl, bottom: 62, ...tipografia.corpoSecundario, color: cores.textoTerciario },
  limpar: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs, alignSelf: 'flex-start', minHeight: 40 },
  limparTexto: { ...tipografia.legenda, fontSize: 14, color: cores.primaria },
  rotulo: { ...tipografia.rotulo, color: cores.textoSecundario },
  nome: { ...tipografia.corpo, color: cores.texto, height: 48, paddingHorizontal: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard },
  erro: { ...tipografia.corpoSecundario, color: cores.erroTexto },
  confirmar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, height: 52, borderRadius: raio.md, backgroundColor: cores.primaria, marginTop: 'auto' },
  confirmarTexto: { ...tipografia.botao, color: cores.onPrimaria },
});
