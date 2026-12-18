import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { quandoComHora, quandoCurto, type Comunicado } from '../../lib/comunicados';
import { cores, espaco, raio, tipografia } from '../../theme';
import { AnexoDoComunicado } from './AnexoDoComunicado';

// Corpo do comunicado (protótipo "ComunicadoImportante"): quem e quando, título, texto, anexo e, quando
// o gestor pediu, "Li e entendi" + "Confirmar leitura". Serve ao detalhe da caixa e à tela que aparece
// antes do Início.
export function ConteudoComunicado({ comunicado, onConfirmar }: { comunicado: Comunicado; onConfirmar: () => void }) {
  const [marcado, setMarcado] = useState(false);
  const c = comunicado;
  const autoria = [c.autor?.nome, quandoCurto(c.publicado_em)].filter(Boolean).join(' · ');

  return (
    <View style={{ gap: espaco.lg }}>
      <View style={{ gap: espaco.xs }}>
        {c.prioridade === 'IMPORTANTE' && (
          <View style={s.importante}>
            <MaterialCommunityIcons name="alert-outline" size={14} color={cores.erroTexto} />
            <Text style={s.importanteTexto}>Importante</Text>
          </View>
        )}
        <Text style={s.titulo}>{c.titulo}</Text>
        {!!autoria && <Text style={s.autoria}>{autoria}</Text>}
        {!c.vigente && <Text style={s.autoria}>Fora da vigência: fica aqui só como histórico.</Text>}
      </View>

      <Text style={s.texto} selectable>
        {c.texto}
      </Text>

      {c.anexo && <AnexoDoComunicado comunicadoId={c.id} anexo={c.anexo} />}

      {c.exige_confirmacao &&
        (c.confirmado_em ? (
          <View style={s.confirmado} accessibilityLiveRegion="polite">
            <MaterialCommunityIcons name="check-circle" size={20} color={cores.sucesso} />
            <Text style={s.confirmadoTexto}>Leitura confirmada {quandoComHora(c.confirmado_em)}</Text>
          </View>
        ) : c.vigente ? (
          <View style={{ gap: espaco.md }}>
            <Pressable
              style={s.caixaMarcar}
              onPress={() => setMarcado((m) => !m)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: marcado }}
              accessibilityLabel="Li e entendi o comunicado"
            >
              <MaterialCommunityIcons name={marcado ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={marcado ? cores.primaria : cores.textoSecundario} />
              <Text style={s.caixaMarcarTexto}>Li e entendi o comunicado</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [s.botao, !marcado && s.botaoDesligado, pressed && marcado && { backgroundColor: cores.primariaEscura }]}
              onPress={onConfirmar}
              disabled={!marcado}
              accessibilityRole="button"
              accessibilityState={{ disabled: !marcado }}
            >
              <Text style={[s.botaoTexto, !marcado && { color: cores.textoTerciario }]}>Confirmar leitura</Text>
            </Pressable>
            <Text style={s.ajuda}>Sem internet a confirmação fica guardada no celular e vai quando o sinal voltar. O gestor vê quem confirmou e quando.</Text>
          </View>
        ) : null)}
    </View>
  );
}

const s = StyleSheet.create({
  importante: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill, backgroundColor: cores.erroFundo },
  importanteTexto: { fontSize: 11, fontWeight: '800', color: cores.erroTexto, textTransform: 'uppercase', letterSpacing: 0.4 },
  titulo: { ...tipografia.titulo, color: cores.texto },
  autoria: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  texto: { ...tipografia.corpo, lineHeight: 22, color: cores.texto },
  confirmado: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.sucessoFundo },
  confirmadoTexto: { ...tipografia.destaque, fontSize: 14, color: cores.sucessoTexto },
  caixaMarcar: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, minHeight: 48, paddingHorizontal: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard },
  caixaMarcarTexto: { ...tipografia.destaque, color: cores.texto },
  botao: { height: 50, borderRadius: raio.md, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center' },
  botaoDesligado: { backgroundColor: cores.borda },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
  ajuda: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
});
