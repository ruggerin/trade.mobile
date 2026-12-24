import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { buscarSituacaoAssistente, type EscopoAssistente } from '../../lib/api/assistente';
import { SUGESTOES_INICIO, SUGESTOES_INICIO_SUPERVISOR } from '../../lib/assistente';
import { useAuth } from '../../lib/auth/AuthContext';
import { cores, espaco, raio, tipografia } from '../../theme';

/**
 * O assistente aparece? (docs/171): só com ASSISTENTE_VENDEDOR e a IA ligados, e só para o vendedor.
 * Sem internet vale a última situação guardada (o cartão não some no carro sem sinal).
 */
export function useAssistenteDisponivel(escopo: EscopoAssistente = 'carteira'): boolean {
  const { usuario } = useAuth();
  const query = useQuery({
    queryKey: ['assistente-situacao', usuario?.id, escopo],
    queryFn: () => buscarSituacaoAssistente(escopo),
    enabled: !!usuario?.id,
    retry: false,
    staleTime: 5 * 60_000,
  });
  return query.data?.disponivel === true;
}

// Cartão "Pergunte ao assistente" do Início do vendedor (protótipo "Inicio"): logo abaixo da meta.
// Sem botão flutuante nem menu inferior: tocar abre a conversa; a sugestão já sai perguntada.
// No Início do supervisor (docs/198 §2, ASSISTENTE_SUPERVISOR) o mesmo cartão fala da equipe.
export function CartaoAssistente({ onAbrir, escopo = 'carteira' }: { onAbrir: (pergunta?: string) => void; escopo?: EscopoAssistente }) {
  const sugestoes = escopo === 'equipe' ? SUGESTOES_INICIO_SUPERVISOR : SUGESTOES_INICIO;
  return (
    <View style={s.cartao}>
      <View style={s.cabeca}>
        <MaterialCommunityIcons name="robot-outline" size={22} color={cores.primaria} />
        <View style={{ flex: 1 }}>
          <View style={s.linhaTitulo}>
            <Text style={s.titulo}>Pergunte ao assistente</Text>
            <View style={s.novo}>
              <Text style={s.novoTexto}>Novo</Text>
            </View>
          </View>
          <Text style={s.sub}>{escopo === 'equipe' ? 'Sobre a sua equipe, metas, autorizações e cortes' : 'Sobre seus clientes, metas e pedidos'}</Text>
        </View>
      </View>
      <Pressable style={({ pressed }) => [s.campo, pressed && s.pressionado]} onPress={() => onAbrir()} accessibilityRole="button" accessibilityLabel="Escrever pergunta ao assistente">
        <Text style={s.campoTexto}>Escreva sua pergunta…</Text>
        <MaterialCommunityIcons name="send" size={18} color={cores.primaria} />
      </Pressable>
      <View style={s.sugestoes}>
        {sugestoes.map((sug) => (
          <Pressable key={sug} style={({ pressed }) => [s.sugestao, pressed && s.pressionado]} onPress={() => onAbrir(sug)} accessibilityRole="button">
            <Text style={s.sugestaoTexto}>{sug}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  cartao: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.primariaBorda, padding: espaco.lg, gap: espaco.md },
  cabeca: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start' },
  linhaTitulo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  titulo: { ...tipografia.destaque, color: cores.texto },
  novo: { backgroundColor: cores.primariaMedia, borderRadius: raio.pill, paddingHorizontal: espaco.sm, paddingVertical: 1 },
  novoTexto: { ...tipografia.legenda, color: cores.primariaTexto },
  sub: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  campo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: espaco.md, backgroundColor: cores.fundo },
  campoTexto: { ...tipografia.corpo, color: cores.textoTerciario },
  sugestoes: { gap: espaco.xs },
  sugestao: { backgroundColor: cores.primariaClara, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: espaco.sm },
  sugestaoTexto: { ...tipografia.corpoSecundario, color: cores.primariaTexto },
  pressionado: { opacity: 0.85 },
});
