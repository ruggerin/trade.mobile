import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '../../components/base/Texto';
import type { NivelConferencia } from '../../lib/conferenciaPedido';
import { cores, espaco, raio, tipografia } from '../../theme';

// Peças da tela do pedido de venda (docs/121), nas cores do tema do app.

export type Icone = keyof typeof MaterialCommunityIcons.glyphMap;

export const NIVEL: Record<NivelConferencia | 'ok', { cor: string; fundo: string; icone: Icone }> = {
  impede: { cor: cores.erroTexto, fundo: cores.erroFundo, icone: 'close-octagon-outline' },
  avisa: { cor: cores.acentoTexto, fundo: cores.acentoClaro, icone: 'alert-outline' },
  info: { cor: cores.primaria, fundo: cores.primariaClara, icone: 'information-outline' },
  ok: { cor: cores.sucesso, fundo: cores.sucessoFundo, icone: 'check' },
};

export function Aviso({ nivel, icone, children }: { nivel: NivelConferencia | 'ok'; icone?: Icone; children: ReactNode }) {
  const n = NIVEL[nivel];
  return (
    <View style={[ui.aviso, { backgroundColor: n.fundo }]}>
      <MaterialCommunityIcons name={icone ?? n.icone} size={18} color={n.cor} />
      <Text style={[ui.avisoTexto, { color: n.cor }]}>{children}</Text>
    </View>
  );
}

export function Grupo({ titulo, children, style }: { titulo?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ gap: espaco.sm }, style]}>
      {!!titulo && <Text style={ui.grupoTitulo}>{titulo}</Text>}
      <View style={ui.lista}>{children}</View>
    </View>
  );
}

/** Linha de lista: rótulo (com subtítulo), valor e, quando tocável, a seta. */
export function Celula({
  rotulo,
  sub,
  valor,
  corValor,
  onPress,
  primeira,
  children,
}: {
  rotulo: string;
  sub?: string | null;
  valor?: ReactNode;
  corValor?: string;
  onPress?: () => void;
  primeira?: boolean;
  children?: ReactNode;
}) {
  const conteudo = (
    <>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={ui.celulaRotulo}>{rotulo}</Text>
        {!!sub && <Text style={ui.celulaSub}>{sub}</Text>}
      </View>
      {valor !== undefined && (
        <Text style={[ui.celulaValor, corValor ? { color: corValor } : null]} numberOfLines={2}>
          {valor}
        </Text>
      )}
      {children}
      {onPress && <MaterialCommunityIcons name="chevron-right" size={20} color={cores.textoTerciario} />}
    </>
  );
  const estilo = [ui.celula, !primeira && ui.celulaDivisor];
  return onPress ? (
    <Pressable style={({ pressed }) => [...estilo, pressed && { backgroundColor: cores.fundo }]} onPress={onPress} accessibilityRole="button">
      {conteudo}
    </Pressable>
  ) : (
    <View style={estilo}>{conteudo}</View>
  );
}

/** Miniatura do produto: as iniciais, no índigo claro do app. */
export function Miniatura({ descricao, tamanho = 44 }: { descricao: string; tamanho?: number }) {
  const iniciais = descricao
    .split(/\s+/)
    .filter((p) => /^[A-Za-zÀ-ú]/.test(p))
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
  return (
    <View style={[ui.miniatura, { width: tamanho, height: tamanho, borderRadius: tamanho / 4 }]}>
      <Text style={[ui.miniaturaTexto, { fontSize: tamanho * 0.34 }]}>{iniciais || '·'}</Text>
    </View>
  );
}

export function Etiqueta({ nivel, children }: { nivel: NivelConferencia | 'ok'; children: ReactNode }) {
  const n = NIVEL[nivel];
  return (
    <View style={[ui.etiqueta, { backgroundColor: n.fundo }]}>
      <Text style={[ui.etiquetaTexto, { color: n.cor }]}>{children}</Text>
    </View>
  );
}

export const ui = StyleSheet.create({
  aviso: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start', padding: espaco.md, borderRadius: raio.md },
  avisoTexto: { ...tipografia.corpoSecundario, flex: 1, fontWeight: '600', lineHeight: 18 },
  grupoTitulo: { ...tipografia.rotulo, color: cores.textoSecundario, paddingHorizontal: espaco.xs },
  lista: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, overflow: 'hidden' },
  celula: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.md, minHeight: 52 },
  celulaDivisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  celulaRotulo: { ...tipografia.corpo, color: cores.texto, fontWeight: '600' },
  celulaSub: { ...tipografia.corpoSecundario, color: cores.textoSecundario, marginTop: 2 },
  celulaValor: { ...tipografia.corpo, color: cores.texto, fontWeight: '700', textAlign: 'right', maxWidth: '55%', fontVariant: ['tabular-nums'] },
  miniatura: { backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  miniaturaTexto: { color: cores.primaria, fontWeight: '800' },
  etiqueta: { alignSelf: 'flex-start', paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  etiquetaTexto: { ...tipografia.legenda },
  numero: { fontVariant: ['tabular-nums'] },
});
