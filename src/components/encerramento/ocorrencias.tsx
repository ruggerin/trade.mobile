import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import {
  infoAlerta,
  nomeAlerta,
  origemDasOcorrencias,
  rotuloTipo,
  situacaoOcorrencia,
  type AlertaAberto,
  type CienteLocal,
  type PedidoDaVisita,
  avisoPedidoRecusado,
  botaoPedidoDaVisita,
  textoItens,
  tituloPedidoDaVisita,
} from '../../lib/encerramentoVisita';
import { cores, espaco, raio, tipografia } from '../../theme';

// Peças da visita do vendedor (docs/161): ocorrências do trade e o cartão do pedido. Cores sempre
// dos tokens (mobile/src/theme/cores.ts); o protótipo V3 dá só o layout.

export function coresDoTipo(tipo: AlertaAberto['tipo']): { fundo: string; texto: string } {
  if (tipo === 'RUPTURA') return { fundo: cores.erroFundo, texto: cores.erroTexto };
  if (tipo === 'VALIDADE' || tipo === 'ESTOQUE_GONDOLA') return { fundo: cores.acentoClaro, texto: cores.acentoTexto };
  return { fundo: cores.primariaClara, texto: cores.primariaTexto };
}

export function ChipTipo({ alerta }: { alerta: Pick<AlertaAberto, 'tipo' | 'tipo_registro'> }) {
  const c = coresDoTipo(alerta.tipo);
  return (
    <View style={[s.chip, { backgroundColor: c.fundo }]}>
      <Text style={[s.chipTexto, { color: c.texto }]} numberOfLines={1}>
        {rotuloTipo(alerta)}
      </Text>
    </View>
  );
}

const SELO = {
  PENDENTE: { texto: 'Pendente', fundo: cores.acentoClaro, cor: cores.acentoTexto },
  NO_PEDIDO: { texto: 'No pedido ✓', fundo: cores.sucessoFundo, cor: cores.sucessoTexto },
  CIENTE: { texto: 'Ciente ✓', fundo: cores.sucessoFundo, cor: cores.sucessoTexto },
} as const;

/** Aba "Trade" da visita do vendedor: o que a promotora viu, com o selo de cada ocorrência. */
export function OcorrenciasDaVisita({
  alertas,
  carregando,
  erro,
  noPedido,
  ciencias,
  onVerNoPedido,
}: {
  alertas: AlertaAberto[];
  carregando: boolean;
  erro: boolean;
  noPedido: ReadonlySet<string>;
  ciencias: CienteLocal[];
  onVerNoPedido: (() => void) | null;
}) {
  if (carregando) return <ActivityIndicator style={{ marginTop: espaco.xl }} color={cores.primaria} />;
  if (erro && !alertas.length) {
    return <Text style={s.vazio}>Não deu para buscar as ocorrências do trade agora. Elas aparecem quando a internet voltar.</Text>;
  }
  if (!alertas.length) return <Text style={s.vazio}>Nenhuma ocorrência aberta do trade nesta loja.</Text>;
  const origem = origemDasOcorrencias(alertas);
  const temRuptura = alertas.some((a) => a.tipo === 'RUPTURA' && a.produto?.vendavel);
  return (
    <View style={{ gap: espaco.sm }} testID="ocorrencias-trade">
      <Text style={s.legenda}>{origem ? `${origem} · você dá ciente ao encerrar` : 'Você dá ciente ao encerrar'}</Text>
      {alertas.map((a) => {
        const selo = SELO[situacaoOcorrencia(a, noPedido, ciencias)];
        const info = infoAlerta(a);
        return (
          <View key={a.id} style={s.cartao}>
            <View style={{ flex: 1, gap: 4 }}>
              <ChipTipo alerta={a} />
              <Text style={s.nome} numberOfLines={2}>
                {nomeAlerta(a)}
              </Text>
              {info ? <Text style={s.info}>{info}</Text> : null}
            </View>
            <View style={[s.selo, { backgroundColor: selo.fundo }]}>
              <Text style={[s.seloTexto, { color: selo.cor }]}>{selo.texto}</Text>
            </View>
          </View>
        );
      })}
      {temRuptura && onVerNoPedido && (
        <Pressable style={s.botaoContorno} onPress={onVerNoPedido} accessibilityRole="button">
          <MaterialCommunityIcons name="cart-arrow-down" size={18} color={cores.primaria} />
          <Text style={s.botaoContornoTexto}>Ver no pedido e incluir as rupturas</Text>
        </Pressable>
      )}
    </View>
  );
}

/** O pedido fica sempre dentro da visita: "Continuar pedido · N itens · R$", "Iniciar pedido" ou "Ver pedido". */
// `aviso`: itens que o pedido novo já traz (rascunho do assistente, repetir pedido; docs/171 §5).
// `botao`: texto do botão quando a visita tem itens separados (docs/187: "Continuar pedido · 3 itens · R$").
export function CartaoPedidoDaVisita({ pedido, onAbrir, aviso, botao }: { pedido: PedidoDaVisita; onAbrir: () => void; aviso?: string | null; botao?: string | null }) {
  const enviado = pedido.estado === 'ENVIADO';
  const recusado = avisoPedidoRecusado(pedido);
  return (
    <View style={s.pedido} testID="cartao-pedido-visita">
      {recusado && (
        <View style={s.recusado} testID="pedido-visita-recusado">
          <MaterialCommunityIcons name="alert-circle-outline" size={18} color={cores.erroTexto} />
          <Text style={s.recusadoTexto}>{recusado}</Text>
        </View>
      )}
      {pedido.estado !== 'NENHUM' && (
        <View style={s.pedidoTopo}>
          <MaterialCommunityIcons name={enviado ? 'check-circle' : 'file-document-edit-outline'} size={18} color={enviado ? cores.sucesso : cores.acentoEscuro} />
          <View style={{ flex: 1 }}>
            <Text style={s.pedidoTitulo}>{tituloPedidoDaVisita(pedido)}</Text>
            <Text style={s.pedidoSub}>
              {textoItens(pedido.itens, pedido.total)}
              {pedido.estado === 'RASCUNHO' ? ' · ainda não enviado' : ''}
            </Text>
          </View>
        </View>
      )}
      {!!aviso && (
        <View style={s.pedidoTopo} testID="pedido-visita-aviso">
          <MaterialCommunityIcons name="cart-arrow-down" size={18} color={cores.primaria} />
          <Text style={[s.pedidoSub, { flex: 1 }]}>{aviso}</Text>
        </View>
      )}
      <Pressable
        style={({ pressed }) => [enviado ? s.botaoContorno : s.botaoCheio, pressed && { opacity: 0.85 }]}
        onPress={onAbrir}
        accessibilityRole="button"
      >
        <MaterialCommunityIcons name={enviado ? 'file-document-outline' : 'cart-plus'} size={18} color={enviado ? cores.primaria : cores.onPrimaria} />
        <Text style={enviado ? s.botaoContornoTexto : s.botaoCheioTexto}>{botao || botaoPedidoDaVisita(pedido)}</Text>
      </Pressable>
    </View>
  );
}

export const s = StyleSheet.create({
  chip: { alignSelf: 'flex-start', paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  chipTexto: { ...tipografia.legenda, fontSize: 11 },
  legenda: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center', marginTop: espaco.xl, paddingHorizontal: espaco.lg },
  cartao: {
    flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, borderRadius: raio.md,
    backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda,
  },
  nome: { ...tipografia.destaque, color: cores.texto },
  info: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  selo: { paddingHorizontal: espaco.sm, paddingVertical: 4, borderRadius: raio.pill },
  seloTexto: { ...tipografia.legenda, fontSize: 11 },
  pedido: { gap: espaco.sm, marginTop: espaco.sm },
  pedidoTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  pedidoTitulo: { ...tipografia.destaque, color: cores.texto },
  pedidoSub: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  botaoCheio: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, minHeight: 48,
    borderRadius: raio.md, backgroundColor: cores.primaria, paddingHorizontal: espaco.lg,
  },
  botaoCheioTexto: { ...tipografia.botao, color: cores.onPrimaria },
  botaoContorno: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, minHeight: 48,
    borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara, paddingHorizontal: espaco.lg,
  },
  botaoContornoTexto: { ...tipografia.botao, color: cores.primaria },
  recusado: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm, padding: espaco.sm, borderRadius: raio.md, backgroundColor: cores.erroFundo },
  recusadoTexto: { ...tipografia.corpoSecundario, color: cores.erroTexto, flex: 1 },
});
