import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../../components/base/Texto';
import { cores, espaco, raio, tipografia } from '../../../theme';
import type { Icone } from '../ui';

// Peças comuns das telas do pedido por foto (docs/134), nas cores do tema do app.

export function Topo({
  titulo,
  sub,
  topo,
  onFechar,
  rotuloFechar = 'Fechar',
  icone = 'close',
  direita,
}: {
  titulo: string;
  sub?: string | null;
  topo: number;
  onFechar: () => void;
  rotuloFechar?: string;
  icone?: Icone;
  direita?: ReactNode;
}) {
  return (
    <View style={[pf.topo, { paddingTop: topo + espaco.md }]}>
      <Pressable style={pf.topoBotao} onPress={onFechar} accessibilityRole="button" accessibilityLabel={rotuloFechar} hitSlop={8}>
        <MaterialCommunityIcons name={icone} size={20} color={cores.texto} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={pf.topoTitulo} numberOfLines={1}>
          {titulo}
        </Text>
        {!!sub && (
          <Text style={pf.topoSub} numberOfLines={1}>
            {sub}
          </Text>
        )}
      </View>
      {direita}
    </View>
  );
}

export function Botao({
  rotulo,
  onPress,
  icone,
  tipo = 'primario',
  desabilitado,
  carregando,
  acessivel,
}: {
  rotulo: string;
  onPress: () => void;
  icone?: Icone;
  tipo?: 'primario' | 'suave' | 'contorno' | 'perigo';
  desabilitado?: boolean;
  carregando?: boolean;
  acessivel?: string;
}) {
  const cor = tipo === 'primario' ? cores.onPrimaria : tipo === 'perigo' ? cores.erroTexto : tipo === 'contorno' ? cores.texto : cores.primariaEscura;
  return (
    <Pressable
      style={[pf.botao, pf[`botao_${tipo}`], (desabilitado || carregando) && pf.botaoDesabilitado]}
      onPress={onPress}
      disabled={desabilitado || carregando}
      accessibilityRole="button"
      accessibilityLabel={acessivel ?? rotulo}
      accessibilityState={{ disabled: !!(desabilitado || carregando) }}
    >
      {carregando ? (
        <ActivityIndicator color={cor} />
      ) : (
        <>
          {icone && <MaterialCommunityIcons name={icone} size={20} color={cor} />}
          <Text style={[pf.botaoTexto, { color: cor }]}>{rotulo}</Text>
        </>
      )}
    </Pressable>
  );
}

export const pf = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingBottom: espaco.md, backgroundColor: cores.fundoCard, borderBottomWidth: 1, borderBottomColor: cores.borda },
  topoBotao: { width: 40, height: 40, borderRadius: raio.pill, backgroundColor: cores.divisor, alignItems: 'center', justifyContent: 'center' },
  topoTitulo: { ...tipografia.subtitulo, color: cores.texto },
  topoSub: { ...tipografia.legenda, color: cores.textoSecundario },
  rotulo: { ...tipografia.rotulo, color: cores.textoSecundario, letterSpacing: 0.5 },
  ajuda: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  botao: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, minHeight: 52, paddingHorizontal: espaco.lg, borderRadius: raio.md },
  botao_primario: { backgroundColor: cores.primaria },
  botao_suave: { backgroundColor: cores.primariaClara },
  botao_contorno: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda },
  botao_perigo: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.erroBorda },
  botaoDesabilitado: { opacity: 0.45 },
  botaoTexto: { ...tipografia.botao },
  rodape: { paddingHorizontal: espaco.lg, paddingTop: espaco.md, gap: espaco.sm, backgroundColor: cores.fundoCard, borderTopWidth: 1, borderTopColor: cores.borda },
});
