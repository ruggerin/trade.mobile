import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { AlvoConferencia, PontoConferencia } from '../../lib/conferenciaPedido';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import type { PedidoVendaHistorico } from '../../types/api';
import { Celula, Grupo, NIVEL } from './ui';

// Fechamento (docs/121): o que impede, o que só avisa, o resumo e as observações. O botão de enviar
// fica no rodapé e trava enquanto houver ponto em vermelho.
export function AbaFechar({
  conferencia,
  onIr,
  situacao,
  condicoes,
  onCondicoes,
  itens,
  volumes,
  total,
  editavel,
  observacao,
  observacaoEntrega,
  onTexto,
  historico,
  acoes,
  fechamentoVisita = null,
}: {
  conferencia: PontoConferencia[];
  onIr: (alvo: AlvoConferencia) => void;
  // Situação do pedido já enviado (ERP, autorização) — vem pronta da tela.
  situacao: ReactNode;
  condicoes: { valor: string; sub: string };
  onCondicoes: () => void;
  itens: number;
  volumes: number;
  total: number;
  editavel: boolean;
  observacao: string;
  observacaoEntrega: string;
  onTexto: (campo: 'obs' | 'entrega', valor: string) => void;
  historico: PedidoVendaHistorico[];
  acoes: { rotulo: string; icone: keyof typeof MaterialCommunityIcons.glyphMap; perigo?: boolean; onPress: () => void; desabilitada?: boolean }[];
  // Endereço de entrega e assinatura do comprador (docs/170); null = parâmetros desligados.
  fechamentoVisita?: ReactNode;
}) {
  const impedem = conferencia.filter((c) => c.nivel === 'impede').length;

  return (
    <ScrollView contentContainerStyle={{ padding: espaco.lg, gap: espaco.xl }} keyboardShouldPersistTaps="handled">
      {situacao}

      {editavel && (
        <Grupo titulo={impedem ? `${impedem} ${impedem === 1 ? 'ponto impede' : 'pontos impedem'} o envio` : 'Conferência'}>
          {conferencia.length === 0 ? (
            <View style={s.ponto}>
              <View style={[s.icone, { backgroundColor: NIVEL.ok.fundo }]}>
                <MaterialCommunityIcons name="check" size={14} color={NIVEL.ok.cor} />
              </View>
              <Text style={s.pontoTexto}>Tudo certo. O pedido pode ser enviado.</Text>
            </View>
          ) : (
            conferencia.map((c, i) => (
              <View key={i} style={[s.ponto, i > 0 && s.divisor]}>
                <View style={[s.icone, { backgroundColor: NIVEL[c.nivel].fundo }]}>
                  <MaterialCommunityIcons name={NIVEL[c.nivel].icone} size={14} color={NIVEL[c.nivel].cor} />
                </View>
                <Text style={s.pontoTexto}>{c.texto}</Text>
                <Pressable style={s.ver} onPress={() => onIr(c.alvo)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Ver: ${c.texto}`}>
                  <Text style={s.verTexto}>Ver</Text>
                </Pressable>
              </View>
            ))
          )}
        </Grupo>
      )}
      {editavel && conferencia.length > 0 && (
        <Text style={s.legenda}>
          {impedem ? 'Os pontos em vermelho precisam ser resolvidos. ' : ''}Os avisos deixam enviar e ficam no histórico do pedido.
        </Text>
      )}

      <Grupo titulo="Resumo">
        <Celula primeira rotulo="Condições" sub={condicoes.sub} valor={condicoes.valor} onPress={editavel ? onCondicoes : undefined} />
        <Celula rotulo="Itens e volumes" valor={`${itens} · ${volumes.toLocaleString('pt-BR', { maximumFractionDigits: 3 })}`} />
        <Celula rotulo="Total do pedido" valor={formatarMoeda(total)} />
      </Grupo>

      <Grupo titulo="Observação do pedido">
        {editavel ? (
          <TextInput
            style={s.texto}
            value={observacao}
            onChangeText={(v) => onTexto('obs', v)}
            placeholder="Vai junto com o pedido para o ERP"
            placeholderTextColor={cores.textoTerciario}
            multiline
            maxLength={2000}
            accessibilityLabel="Observação do pedido"
          />
        ) : (
          <Text style={s.leitura}>{observacao || '—'}</Text>
        )}
      </Grupo>

      <Grupo titulo="Entrega">
        {editavel ? (
          <TextInput
            style={[s.texto, { minHeight: 64 }]}
            value={observacaoEntrega}
            onChangeText={(v) => onTexto('entrega', v)}
            placeholder="Ex.: receber até as 11 h, falar com o Sr. João"
            placeholderTextColor={cores.textoTerciario}
            multiline
            maxLength={500}
            accessibilityLabel="Observação de entrega"
          />
        ) : (
          <Text style={s.leitura}>{observacaoEntrega || '—'}</Text>
        )}
      </Grupo>

      {fechamentoVisita}

      {historico.length > 0 && (
        <Grupo titulo="Histórico">
          {historico.map((h, i) => (
            <View key={h.id} style={[s.historico, i > 0 && s.divisor]}>
              <Text style={s.pontoTexto}>{h.descricao}</Text>
              <Text style={s.historicoData}>
                {new Date(h.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                {h.usuario ? ` · ${h.usuario.nome}` : h.acao.includes('_ERP') ? ' · ERP' : ''}
              </Text>
              {h.motivo && h.acao !== 'MENSAGEM_ERP' && <Text style={[s.historicoData, { fontStyle: 'italic' }]}>Motivo: {h.motivo}</Text>}
            </View>
          ))}
        </Grupo>
      )}

      {acoes.length > 0 && (
        <View style={{ gap: espaco.sm }}>
          {acoes.map((a) => (
            <Pressable
              key={a.rotulo}
              style={[s.acao, a.perigo && s.acaoPerigo, a.desabilitada && { opacity: 0.45 }]}
              onPress={a.onPress}
              disabled={a.desabilitada}
              accessibilityRole="button"
            >
              <MaterialCommunityIcons name={a.icone} size={18} color={a.perigo ? cores.erroTexto : cores.primaria} />
              <Text style={[s.acaoTexto, a.perigo && { color: cores.erroTexto }]}>{a.rotulo}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  ponto: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.md, padding: espaco.md },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  icone: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pontoTexto: { ...tipografia.corpoSecundario, color: cores.texto, flex: 1, lineHeight: 19 },
  ver: { paddingHorizontal: espaco.md, height: 28, justifyContent: 'center', borderRadius: raio.pill, backgroundColor: cores.primariaClara },
  verTexto: { ...tipografia.legenda, color: cores.primaria },
  legenda: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, paddingHorizontal: espaco.xs, marginTop: -espaco.md },
  texto: { ...tipografia.corpo, color: cores.texto, minHeight: 88, padding: espaco.md, textAlignVertical: 'top' },
  leitura: { ...tipografia.corpo, color: cores.texto, padding: espaco.md },
  historico: { padding: espaco.md, gap: 2 },
  historicoData: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  acao: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, height: 48, borderRadius: raio.md, backgroundColor: cores.primariaClara },
  acaoPerigo: { backgroundColor: cores.erroFundo },
  acaoTexto: { ...tipografia.botao, color: cores.primaria },
});
