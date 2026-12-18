import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cores, espaco, raio, tipografia } from '../../theme';

// Peças comuns das telas do supervisor (docs/149): o topo índigo do app do vendedor, com voltar,
// título e, embaixo, os filtros em chips.

export function TopoSupervisor({ titulo, sub, onVoltar, children }: { titulo: string; sub?: string | null; onVoltar: () => void; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[st.topo, { paddingTop: insets.top + espaco.sm }]}>
      <StatusBar style="light" />
      <View style={st.linha}>
        <Pressable onPress={onVoltar} hitSlop={8} style={st.voltar} accessibilityRole="button" accessibilityLabel="Voltar">
          <MaterialCommunityIcons name="arrow-left" size={24} color={cores.ticketTexto} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.titulo} numberOfLines={1}>
            {titulo}
          </Text>
          {!!sub && (
            <Text style={st.sub} numberOfLines={1}>
              {sub}
            </Text>
          )}
        </View>
      </View>
      {children}
    </View>
  );
}

export function Chips<T extends string | number>({ opcoes, valor, onEscolher, rotulo }: { opcoes: { id: T; nome: string }[]; valor: T; onEscolher: (id: T) => void; rotulo: string }) {
  return (
    <View style={st.chips} accessibilityRole="radiogroup" accessibilityLabel={rotulo}>
      {opcoes.map((o) => {
        const ativo = o.id === valor;
        return (
          <Pressable
            key={String(o.id)}
            onPress={() => onEscolher(o.id)}
            style={[st.chip, ativo && st.chipAtivo]}
            accessibilityRole="radio"
            accessibilityState={{ selected: ativo }}
            accessibilityLabel={o.nome}
          >
            <Text style={[st.chipTexto, ativo && st.chipTextoAtivo]}>{o.nome}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function AvisoSemInternet({ texto }: { texto: string }) {
  return (
    <View style={st.aviso}>
      <MaterialCommunityIcons name="cloud-off-outline" size={16} color={cores.acentoTexto} />
      <Text style={st.avisoTexto}>{texto}</Text>
    </View>
  );
}

export function EstadoVazio({ icone, titulo, texto }: { icone: keyof typeof MaterialCommunityIcons.glyphMap; titulo: string; texto: string }) {
  return (
    <View style={st.vazio}>
      <MaterialCommunityIcons name={icone} size={36} color={cores.textoTerciario} />
      <Text style={st.vazioTitulo}>{titulo}</Text>
      <Text style={st.vazioTexto}>{texto}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  topo: { backgroundColor: cores.ticket, paddingHorizontal: espaco.lg, paddingBottom: espaco.md, gap: espaco.md },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  voltar: { width: 40, height: 40, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center', marginLeft: -espaco.sm },
  titulo: { ...tipografia.subtitulo, color: cores.ticketTexto },
  sub: { ...tipografia.corpoSecundario, fontSize: 12.5, color: cores.ticketTextoSecundario },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  chip: { paddingHorizontal: espaco.md, paddingVertical: 7, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.ticketChipBorda, backgroundColor: cores.ticketChip },
  chipAtivo: { backgroundColor: cores.branco, borderColor: cores.branco },
  chipTexto: { fontSize: 13, fontWeight: '700', color: cores.ticketTexto },
  chipTextoAtivo: { color: cores.primariaTexto },
  aviso: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start', padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.acentoClaro },
  avisoTexto: { flex: 1, fontSize: 12.5, color: cores.acentoTexto },
  vazio: { alignItems: 'center', gap: espaco.sm, padding: espaco.xl },
  vazioTitulo: { ...tipografia.destaque, color: cores.texto, textAlign: 'center' },
  vazioTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
});
