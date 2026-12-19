import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '../base/Texto';
import { corDoPrazo, grupoDoPrazo, rotuloPrazo, type AcaoNaTela } from '../../lib/minhasAcoes';
import { useMinhasAcoes } from '../../lib/useMinhasAcoes';
import { cores, espaco, raio, tipografia } from '../../theme';

// "Minhas ações" no Início (docs/172 §3.1, protótipo tela 1): as duas etapas mais urgentes com o
// usuário e "Ver minhas N ações". Some com PLANO_ACAO_NO_APP desligado ou sem nada aberto (tela 8).
// Também no Início do promotor (Agenda), com o mesmo bloco.
export function BlocoMinhasAcoes({ onAbrir, onVerTodas, estilo }: { onAbrir: (acao: AcaoNaTela) => void; onVerTodas: () => void; estilo?: StyleProp<ViewStyle> }) {
  const m = useMinhasAcoes();
  if (!m.ligada || m.abertas.length === 0) return null;
  const atrasadas = m.abertas.filter((a) => grupoDoPrazo(a, m.hoje) === 'atrasadas').length;

  return (
    <View style={[s.bloco, { borderColor: atrasadas ? cores.erroBorda : cores.borda }, estilo]} accessibilityLabel="Minhas ações">
      <View style={s.topo}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={s.titulo}>Minhas ações</Text>
          <Text style={s.sub}>etapas de plano de ação com você</Text>
        </View>
        {atrasadas > 0 && (
          <View style={[s.chip, { backgroundColor: cores.erroFundo }]}>
            <Text style={[s.chipTexto, { color: cores.erroTexto }]}>{atrasadas === 1 ? '1 atrasada' : `${atrasadas} atrasadas`}</Text>
          </View>
        )}
      </View>
      {m.abertas.slice(0, 2).map((a) => {
        const cor = corDoPrazo(grupoDoPrazo(a, m.hoje));
        const prazo = rotuloPrazo(a, m.hoje).split(' · ')[0];
        return (
          <Pressable
            key={a.id}
            onPress={() => onAbrir(a)}
            accessibilityRole="button"
            accessibilityLabel={`${prazo}: ${a.titulo}, ${a.ponto_venda?.fantasia ?? ''}`}
            style={({ pressed }) => [s.linha, pressed && { backgroundColor: cores.fundo }]}
          >
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <View style={s.linhaTopo}>
                <View style={[s.selo, { backgroundColor: cor.fundo }]}>
                  <Text style={[s.seloTexto, { color: cor.texto }]}>{prazo}</Text>
                </View>
                <Text style={s.nome} numberOfLines={1}>
                  {a.titulo}
                </Text>
              </View>
              <Text style={s.loja} numberOfLines={1}>
                {[a.ponto_venda?.fantasia, a.plano ? `plano "${a.plano.titulo}"` : null].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={20} color={cores.textoSecundario} />
          </Pressable>
        );
      })}
      <Pressable onPress={onVerTodas} accessibilityRole="button" style={({ pressed }) => [s.verTodas, pressed && { backgroundColor: cores.fundo }]}>
        <Text style={s.verTodasTexto}>{m.abertas.length === 1 ? 'Ver minha ação ›' : `Ver minhas ${m.abertas.length} ações ›`}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  bloco: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, overflow: 'hidden' },
  topo: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm, paddingHorizontal: 14, paddingTop: espaco.md, paddingBottom: espaco.sm },
  titulo: { ...tipografia.destaque, color: cores.texto },
  sub: { fontSize: 12, color: cores.textoSecundario },
  chip: { paddingHorizontal: espaco.sm, paddingVertical: 3, borderRadius: raio.pill },
  chipTexto: { fontSize: 12, fontWeight: '700' },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, minHeight: 52, borderTopWidth: 1, borderTopColor: cores.divisor },
  linhaTopo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  selo: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: raio.pill },
  seloTexto: { fontSize: 11, fontWeight: '700' },
  nome: { fontSize: 14, fontWeight: '600', color: cores.texto, flexShrink: 1 },
  loja: { fontSize: 12, color: cores.textoSecundario },
  verTodas: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: cores.divisor },
  verTodasTexto: { fontSize: 14, fontWeight: '700', color: cores.primaria },
});
