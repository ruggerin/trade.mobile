import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { comAcao, contar, seloDaAcao } from '../../lib/prioridades';
import { usePrioridades } from '../../lib/usePrioridades';
import { cores, espaco, raio, tipografia } from '../../theme';

// "Prioridades de hoje" no Início do vendedor (docs/172 §2.1, protótipo tela 1): logo abaixo da meta,
// os três primeiros com o motivo principal e "Ver as N prioridades". Some com CARTEIRA_PRIORIZADA
// desligado ou sem lista (sem internet e nada guardado hoje).
export function BlocoPrioridades({ onAbrir, onVerTodas }: { onAbrir: (clienteId: string) => void; onVerTodas: () => void }) {
  const p = usePrioridades();
  if (!p.ligada || !p.dados) return null;
  const contagem = contar(p.itens);
  const pendentes = comAcao(p.itens);

  return (
    <View style={s.bloco} accessibilityLabel="Prioridades de hoje">
      <View style={s.topo}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={s.titulo}>Prioridades de hoje</Text>
          <Text style={s.sub}>quem visitar e quem ligar, com o motivo</Text>
        </View>
        <View style={s.chips}>
          <View style={[s.chip, { backgroundColor: cores.primariaClara }]}>
            <Text style={[s.chipTexto, { color: cores.primariaTexto }]}>{contagem.visitar} visitar</Text>
          </View>
          <View style={[s.chip, { backgroundColor: cores.acentoMedio }]}>
            <Text style={[s.chipTexto, { color: cores.acentoTexto }]}>{contagem.ligar} ligar</Text>
          </View>
        </View>
      </View>
      {pendentes.length === 0 ? (
        <Text style={s.vazio}>{contagem.atendido ? 'Carteira em dia: todos com motivo para hoje já foram atendidos.' : 'Nenhum cliente com motivo para hoje.'}</Text>
      ) : (
        pendentes.slice(0, 3).map((i, n) => {
          const selo = seloDaAcao(i.tipo);
          const nome = i.cliente.ponto_venda.fantasia ?? i.cliente.ponto_venda.razao_social ?? 'Cliente';
          const motivo = i.cliente.motivos[0]?.texto ?? i.cliente.acao_motivo ?? '';
          return (
            <Pressable
              key={i.cliente.ponto_venda.id}
              onPress={() => onAbrir(i.cliente.ponto_venda.id)}
              accessibilityRole="button"
              accessibilityLabel={`${n + 1}º, ${nome}, ${selo.rotulo}: ${motivo}`}
              style={({ pressed }) => [s.linha, pressed && { backgroundColor: cores.fundo }]}
            >
              <View style={s.pos}>
                <Text style={s.posTexto}>{n + 1}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <View style={s.linhaTopo}>
                  <Text style={s.nome} numberOfLines={1}>
                    {nome}
                  </Text>
                  <View style={[s.selo, { backgroundColor: selo.fundo }]}>
                    <Text style={[s.seloTexto, { color: selo.texto }]}>{selo.rotulo}</Text>
                  </View>
                </View>
                <Text style={s.motivo} numberOfLines={2}>
                  {motivo}
                </Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={20} color={cores.textoSecundario} />
            </Pressable>
          );
        })
      )}
      <Pressable onPress={onVerTodas} accessibilityRole="button" style={({ pressed }) => [s.verTodas, pressed && { backgroundColor: cores.fundo }]}>
        <Text style={s.verTodasTexto}>{pendentes.length ? `Ver as ${pendentes.length} prioridades ›` : 'Ver a lista de hoje ›'}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  bloco: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.primariaMedia, overflow: 'hidden' },
  topo: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm, paddingHorizontal: 14, paddingTop: espaco.md, paddingBottom: espaco.sm },
  titulo: { ...tipografia.destaque, color: cores.texto },
  sub: { fontSize: 12, color: cores.textoSecundario },
  chips: { flexDirection: 'row', gap: espaco.xs },
  chip: { paddingHorizontal: espaco.sm, paddingVertical: 3, borderRadius: raio.pill },
  chipTexto: { fontSize: 12, fontWeight: '700' },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, paddingHorizontal: 14, paddingVertical: espaco.md, borderTopWidth: 1, borderTopColor: cores.divisor },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, minHeight: 52, borderTopWidth: 1, borderTopColor: cores.divisor },
  pos: { width: 26, height: 26, borderRadius: 13, backgroundColor: cores.divisor, alignItems: 'center', justifyContent: 'center' },
  posTexto: { fontSize: 12, fontWeight: '700', color: cores.texto },
  linhaTopo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nome: { fontSize: 14, fontWeight: '600', color: cores.texto, flexShrink: 1 },
  selo: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: raio.pill },
  seloTexto: { fontSize: 11, fontWeight: '700' },
  motivo: { fontSize: 12, color: cores.textoSecundario },
  verTodas: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: cores.divisor },
  verTodasTexto: { fontSize: 14, fontWeight: '700', color: cores.primaria },
});
