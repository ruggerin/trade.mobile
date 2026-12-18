import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { acoesNaLoja, corDoPrazo, grupoDoPrazo, rotuloPrazo, textoProva, travadaPeloGestor } from '../../lib/minhasAcoes';
import { useMinhasAcoes } from '../../lib/useMinhasAcoes';
import { cores, espaco, raio, tipografia } from '../../theme';
import { ConcluirEtapa, type PedidoParaLigar } from './ConcluirEtapa';

// "Ações nesta loja" dentro da visita (docs/172 §3.4, protótipo tela 7): as etapas de plano de ação
// com o usuário nesta loja, para concluir com foto, observação ou o pedido desta visita. Some com
// PLANO_ACAO_NO_APP desligado ou sem etapa aberta aqui. A que acabou de ser concluída fica visível
// (com "Desfazer") até a fila enviar.
export function AcoesNestaLoja({ pontoVendaId, visitaLocalId, pedidoDaVisita }: { pontoVendaId: string; visitaLocalId: string; pedidoDaVisita: PedidoParaLigar | null }) {
  const m = useMinhasAcoes();
  const naFila = m.concluidas.filter((c) => c.local?.status === 'PENDENTE');
  const acoes = acoesNaLoja([...m.abertas, ...naFila], pontoVendaId);
  const [aberta, setAberta] = useState<string | null>(null);
  if (!m.ligada || acoes.length === 0) return null;
  const expandida = aberta ?? acoes[0].id;

  return (
    <View style={s.bloco} accessibilityLabel="Ações nesta loja">
      <View style={s.topo}>
        <MaterialCommunityIcons name="clipboard-check-outline" size={20} color={cores.primariaEscura} />
        <Text style={s.titulo}>Ações nesta loja</Text>
        <Text style={s.contagem}>{acoes.length}</Text>
      </View>
      {acoes.map((a, i) => {
        const feita = a.status === 'FEITA' || a.status === 'CANCELADA';
        const cor = corDoPrazo(feita ? 'feita' : grupoDoPrazo(a, m.hoje));
        const aqui = a.id === expandida;
        return (
          <View key={a.id} style={[s.item, i > 0 && s.divisor]}>
            <Pressable onPress={() => setAberta(a.id)} accessibilityRole="button" accessibilityState={{ expanded: aqui }} style={{ gap: 4 }}>
              <View style={s.linhaTopo}>
                <View style={[s.selo, { backgroundColor: cor.fundo }]}>
                  <Text style={[s.seloTexto, { color: cor.texto }]}>{feita ? 'Concluída' : rotuloPrazo(a, m.hoje)}</Text>
                </View>
                <Text style={s.etapa}>
                  Etapa {a.ordem} de {a.total_etapas}
                </Text>
              </View>
              <Text style={s.itemTitulo}>{a.titulo}</Text>
              {!!a.descricao && <Text style={s.recado}>Recado do gestor: {a.descricao}</Text>}
              {!aqui && <Text style={s.prova}>{textoProva(a)} ›</Text>}
            </Pressable>
            {aqui && travadaPeloGestor(a) && (
              <View style={s.travada}>
                <Text style={s.travadaTitulo}>O gestor travou esta etapa</Text>
                <Text style={s.recado}>{a.motivo ?? 'Sem motivo.'} Só o gestor destrava, no plano de ação.</Text>
              </View>
            )}
            {aqui && !travadaPeloGestor(a) && (
              <ConcluirEtapa acao={a} naVisita visitaLocalId={visitaLocalId} pedidoDaVisita={pedidoDaVisita} movimentar={m.movimentar} descartar={m.descartar} />
            )}
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  bloco: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.primariaMedia, borderRadius: raio.lg, overflow: 'hidden' },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, paddingHorizontal: 14, paddingTop: espaco.md, paddingBottom: espaco.sm },
  titulo: { ...tipografia.destaque, flex: 1, color: cores.texto },
  contagem: { fontSize: 13, fontWeight: '700', color: cores.primariaEscura },
  item: { paddingHorizontal: 14, paddingVertical: espaco.md, gap: espaco.md },
  divisor: { borderTopWidth: 1, borderTopColor: cores.borda },
  linhaTopo: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  selo: { paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  seloTexto: { fontSize: 11, fontWeight: '700' },
  etapa: { fontSize: 12, color: cores.textoSecundario },
  itemTitulo: { ...tipografia.destaque, lineHeight: 20, color: cores.texto },
  recado: { fontSize: 13, lineHeight: 18, color: cores.textoSecundario },
  prova: { fontSize: 13, fontWeight: '700', color: cores.primariaEscura },
  travada: { backgroundColor: cores.erroFundo, borderRadius: raio.md, padding: espaco.md, gap: 4 },
  travadaTitulo: { fontSize: 14, fontWeight: '700', color: cores.erroTexto },
});
