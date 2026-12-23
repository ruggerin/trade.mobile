import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../../components/base/Texto';
import {
  contarAlertas,
  rodapeDosAlertas,
  TITULO_GRUPO,
  type AcaoRapida,
  type AlertaPedido,
  type GrupoAlerta,
} from '../../../lib/alertasPedido';
import type { AlvoConferencia } from '../../../lib/conferenciaPedido';
import { formatarMoeda } from '../../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../../theme';

export const COR_GRUPO: Record<GrupoAlerta, { cor: string; forte: string; fundo: string; borda: string }> = {
  impede: { cor: cores.erroTexto, forte: cores.erroForte, fundo: cores.erroFundo, borda: cores.erroBorda },
  atencao: { cor: cores.acento, forte: cores.acentoTexto, fundo: cores.acentoMedio, borda: cores.acentoBorda },
  autorizacao: { cor: cores.primaria, forte: cores.primariaEscura, fundo: cores.primariaMedia, borda: cores.primariaBorda },
};

const GRUPOS: GrupoAlerta[] = ['impede', 'atencao', 'autorizacao'];

// Painel "Antes de enviar" (docs/140, #442; protótipo "13 · Alertas antes de enviar"). Só mostra:
// quem passa os alertas e executa as ações é a tela do pedido (ou a rota AlertasPedido).
export function PainelAlertas({
  cliente,
  total,
  itens,
  alertas,
  origem,
  resolvidos,
  topo,
  base,
  enviando,
  carregando,
  semConexao,
  onVoltar,
  onIr,
  onRapida,
  onCorrigir,
  onConfirmar,
  rotuloSemEnvio,
  onTentar,
  justificativa,
  onJustificativa,
}: {
  cliente: string;
  total: number;
  itens: number;
  alertas: AlertaPedido[];
  origem: 'servidor' | 'aparelho';
  resolvidos: string[];
  topo: number;
  base: number;
  enviando?: boolean;
  carregando?: boolean;
  semConexao?: boolean;
  onVoltar: () => void;
  onIr: (destino: AlvoConferencia) => void;
  // null = sem ação rápida (painel aberto fora da edição do pedido).
  onRapida: ((acao: AcaoRapida) => void) | null;
  onCorrigir: () => void;
  // null = quem vê não pode enviar daqui; `rotuloSemEnvio` explica.
  onConfirmar: (() => void) | null;
  rotuloSemEnvio?: string;
  // Sem conexão: "Tentar de novo" (busca a conferência outra vez). Sem ele, só "Abrir o pedido".
  onTentar?: () => void;
  // docs/192 §4: justificativa para quem autoriza. Só aparece com item para autorização e envio daqui.
  justificativa?: string;
  onJustificativa?: (texto: string) => void;
}) {
  const c = contarAlertas(alertas);
  const rodape = rodapeDosAlertas(c);

  return (
    <View style={[s.tela, { paddingTop: topo }]}>
      <View style={s.topo}>
        <Pressable onPress={onVoltar} hitSlop={10} style={s.voltar} accessibilityRole="button" accessibilityLabel="Voltar ao pedido">
          <MaterialCommunityIcons name="chevron-left" size={26} color={cores.texto} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.titulo}>Antes de enviar</Text>
          <Text style={s.sub} numberOfLines={1}>
            {cliente} · {formatarMoeda(total)} · {itens} {itens === 1 ? 'item' : 'itens'}
          </Text>
        </View>
      </View>

      {carregando ? (
        <ActivityIndicator style={{ marginTop: espaco.xl }} color={cores.primaria} />
      ) : semConexao ? (
        <View style={s.semConexao}>
          <MaterialCommunityIcons name="wifi-off" size={36} color={cores.textoTerciario} />
          <Text style={s.semConexaoTitulo}>Sem conexão</Text>
          <Text style={s.semConexaoTexto}>A conferência deste pedido vem do servidor. Abra o pedido para ver a conferência do aparelho, ou tente de novo com internet.</Text>
          <Pressable style={[s.primario, s.semConexaoBotao]} onPress={onCorrigir} accessibilityRole="button">
            <Text style={s.primarioTexto}>Abrir o pedido</Text>
          </Pressable>
          {!!onTentar && (
            <Pressable style={[s.secundario, s.semConexaoBotao]} onPress={onTentar} accessibilityRole="button">
              <Text style={s.secundarioTexto}>Tentar de novo</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <>
          <View style={s.contagem}>
            {GRUPOS.map((g) => (
              <View key={g} style={[s.caixa, { backgroundColor: COR_GRUPO[g].fundo, borderColor: COR_GRUPO[g].borda }]} accessibilityLabel={`${c[g]} ${TITULO_GRUPO[g].curto}`}>
                <Text style={[s.caixaNumero, { color: COR_GRUPO[g].forte }]}>{c[g]}</Text>
                <Text style={[s.caixaTexto, { color: COR_GRUPO[g].forte }]}>{TITULO_GRUPO[g].curto}</Text>
              </View>
            ))}
          </View>
          <ScrollView contentContainerStyle={{ padding: espaco.lg, gap: espaco.lg }}>
            {origem === 'aparelho' && <Text style={s.origem}>Conferência feita no aparelho. O servidor confere de novo no envio.</Text>}
            {GRUPOS.filter((g) => c[g] > 0).map((g) => (
              <View key={g} style={{ gap: espaco.sm }} accessibilityLabel={TITULO_GRUPO[g].titulo}>
                <View style={s.grupoTopo}>
                  <View style={[s.ponto, { backgroundColor: COR_GRUPO[g].cor }]} />
                  <Text style={[s.grupoTitulo, { color: COR_GRUPO[g].forte }]}>{TITULO_GRUPO[g].titulo}</Text>
                </View>
                <Text style={s.grupoSub}>{TITULO_GRUPO[g].sub}</Text>
                {alertas
                  .filter((a) => a.grupo === g)
                  .map((a) => (
                    <View key={a.chave} style={[s.alerta, { borderColor: COR_GRUPO[g].borda }]}>
                      <View style={[s.tipo, { backgroundColor: COR_GRUPO[g].fundo }]}>
                        <Text style={[s.tipoTexto, { color: COR_GRUPO[g].forte }]}>{a.rotulo}</Text>
                      </View>
                      <Text style={s.alertaTexto}>{a.texto}</Text>
                      {(a.rapida && onRapida) || a.destino ? (
                        <View style={s.acoes}>
                          {a.rapida && onRapida && (
                            <Pressable
                              style={[s.rapida, { borderColor: COR_GRUPO[g].borda }]}
                              onPress={() => onRapida(a.rapida!)}
                              accessibilityRole="button"
                              accessibilityLabel={`${a.rotuloRapida}: ${a.rapida.descricao}`}
                            >
                              <Text style={[s.rapidaTexto, { color: COR_GRUPO[g].forte }]}>{a.rotuloRapida}</Text>
                            </Pressable>
                          )}
                          {a.destino && a.rotuloIr && (
                            <Pressable style={s.ir} onPress={() => onIr(a.destino!)} accessibilityRole="button">
                              <Text style={s.irTexto}>{a.rotuloIr}</Text>
                              <MaterialCommunityIcons name="chevron-right" size={16} color={cores.primaria} />
                            </Pressable>
                          )}
                        </View>
                      ) : null}
                    </View>
                  ))}
              </View>
            ))}
            {c.total === 0 && (
              <View style={s.tudoCerto}>
                <MaterialCommunityIcons name="check-circle-outline" size={20} color={cores.sucesso} />
                <Text style={s.tudoCertoTexto}>Nenhum ponto para ver. O pedido pode ser enviado.</Text>
              </View>
            )}
            {resolvidos.length > 0 && (
              <View style={s.resolvidos}>
                <MaterialCommunityIcons name="check" size={16} color={cores.sucesso} />
                <Text style={s.resolvidosTexto}>Resolvido: {resolvidos.join(' · ')}</Text>
              </View>
            )}
          </ScrollView>
        </>
      )}

      {!carregando && !semConexao && (
        <View style={[s.rodape, { paddingBottom: Math.max(base, espaco.md) }]}>
          <Text style={[s.rodapeTexto, rodape.modo === 'corrigir' && { color: cores.erroForte }]}>{onConfirmar ? rodape.texto : (rotuloSemEnvio ?? rodape.texto)}</Text>
          {onConfirmar && onJustificativa && rodape.modo !== 'corrigir' && c.autorizacao > 0 && (
            <View style={s.justificativa}>
              <Text style={s.justificativaRotulo}>Justificativa para quem autoriza (opcional)</Text>
              <TextInput
                value={justificativa ?? ''}
                onChangeText={onJustificativa}
                placeholder="Ex.: o concorrente fez a R$ 27,90; sem esse preço ele não leva."
                placeholderTextColor={cores.textoTerciario}
                style={s.justificativaCampo}
                multiline
                maxLength={500}
                accessibilityLabel="Justificativa para quem autoriza"
              />
            </View>
          )}
          {rodape.modo === 'corrigir' ? (
            <>
              <Pressable style={s.primario} onPress={onCorrigir} accessibilityRole="button">
                <Text style={s.primarioTexto}>Corrigir</Text>
              </Pressable>
              <View style={[s.primario, s.desabilitado]} accessibilityRole="button" accessibilityState={{ disabled: true }}>
                <Text style={s.desabilitadoTexto}>Enviar (resolva o ponto em vermelho)</Text>
              </View>
            </>
          ) : (
            <>
              {onConfirmar && rodape.botao && (
                <Pressable style={[s.primario, enviando && { opacity: 0.6 }]} onPress={onConfirmar} disabled={enviando} accessibilityRole="button">
                  {enviando ? <ActivityIndicator color={cores.onPrimaria} /> : <Text style={s.primarioTexto}>{rodape.botao}</Text>}
                </Pressable>
              )}
              <Pressable style={s.secundario} onPress={onCorrigir} accessibilityRole="button">
                <Text style={s.secundarioTexto}>{onConfirmar ? 'Corrigir' : 'Abrir o pedido'}</Text>
              </Pressable>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, paddingHorizontal: espaco.md, paddingVertical: espaco.md, backgroundColor: cores.fundoCard, borderBottomWidth: 1, borderBottomColor: cores.borda },
  voltar: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  titulo: { ...tipografia.subtitulo, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  contagem: { flexDirection: 'row', gap: espaco.sm, paddingHorizontal: espaco.lg, paddingTop: espaco.md },
  caixa: { flex: 1, alignItems: 'center', paddingVertical: espaco.sm, borderRadius: raio.md, borderWidth: 1 },
  caixaNumero: { ...tipografia.titulo, fontVariant: ['tabular-nums'] },
  caixaTexto: { ...tipografia.legenda, fontSize: 12 },
  origem: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  grupoTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  ponto: { width: 10, height: 10, borderRadius: 5 },
  grupoTitulo: { ...tipografia.destaque, fontSize: 15 },
  grupoSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, marginTop: -espaco.xs },
  alerta: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, padding: espaco.md, gap: espaco.sm },
  tipo: { alignSelf: 'flex-start', paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  tipoTexto: { ...tipografia.legenda, fontSize: 11 },
  alertaTexto: { ...tipografia.corpo, color: cores.texto, lineHeight: 21 },
  acoes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: espaco.md, flexWrap: 'wrap' },
  rapida: { height: 36, paddingHorizontal: espaco.md, borderRadius: raio.md, borderWidth: 1.5, justifyContent: 'center', backgroundColor: cores.fundoCard },
  rapidaTexto: { ...tipografia.legenda, fontSize: 13 },
  ir: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 36 },
  irTexto: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
  tudoCerto: { flexDirection: 'row', gap: espaco.sm, alignItems: 'center', padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.sucessoFundo },
  tudoCertoTexto: { ...tipografia.corpoSecundario, flex: 1, color: cores.sucessoTexto, fontWeight: '600' },
  resolvidos: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start', padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.sucessoFundo },
  resolvidosTexto: { ...tipografia.corpoSecundario, flex: 1, color: cores.sucessoTexto },
  semConexao: { alignItems: 'center', padding: espaco.xl, gap: espaco.sm },
  semConexaoTitulo: { ...tipografia.destaque, color: cores.texto },
  semConexaoTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
  semConexaoBotao: { alignSelf: 'stretch', marginTop: espaco.xs },
  rodape: { gap: espaco.sm, paddingHorizontal: espaco.lg, paddingTop: espaco.md, backgroundColor: cores.fundoCard, borderTopWidth: 1, borderTopColor: cores.borda },
  rodapeTexto: { ...tipografia.corpoSecundario, fontSize: 13, color: cores.textoSecundario },
  justificativa: { gap: espaco.xs },
  justificativaRotulo: { ...tipografia.legenda, fontSize: 12.5, color: cores.texto },
  justificativaCampo: { minHeight: 56, maxHeight: 110, borderWidth: 1, borderColor: cores.bordaForte, borderRadius: raio.md, padding: espaco.sm, fontSize: 14, color: cores.texto, textAlignVertical: 'top' },
  primario: { height: 50, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.primaria },
  primarioTexto: { ...tipografia.botao, color: cores.onPrimaria },
  desabilitado: { backgroundColor: cores.divisor },
  desabilitadoTexto: { ...tipografia.botao, color: cores.textoTerciario },
  secundario: { height: 46, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: cores.bordaForte },
  secundarioTexto: { ...tipografia.botao, color: cores.texto },
});
