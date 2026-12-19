import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import type { ErroDaAba } from '../../lib/api/fichaCliente';
import type { PedidosLimiteCliente } from '../../lib/api/limiteCredito';
import type { ResumoTitulos, TituloCliente } from '../../lib/api/pontosVenda';
import {
  dataBr,
  detalheDoPedidoLimite,
  pedidoEmAnalise,
  resumoVencido,
  rotuloDoTitulo,
  SELO_PEDIDO_LIMITE,
  seloDoTitulo,
  valoresDoPedidoLimite,
} from '../../lib/financeiroCliente';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import type { PontoVenda } from '../../types/api';

// Aba Financeiro da ficha do cliente (docs/150, protótipo V2 "ClienteFinanceiro"): vencido em
// destaque, crédito com "Pedir aumento de limite", títulos em aberto com os dias de atraso e
// "Compartilhar título", e o histórico dos pedidos de limite. Sem linha digitável nem PDF do boleto
// (o ERP ainda não manda): o compartilhar envia o texto do título.
export function AbaFinanceiro({
  cliente,
  hoje,
  titulos,
  carregando,
  erro,
  onTentar,
  limite,
  onPedirAumento,
  onCompartilhar,
}: {
  cliente: PontoVenda;
  hoje: string;
  titulos: { titulos: TituloCliente[]; resumo: ResumoTitulos } | undefined;
  carregando: boolean;
  erro: ErroDaAba;
  onTentar: () => void;
  limite: PedidosLimiteCliente | undefined;
  /** null = a empresa não liga o pedido de limite ou o usuário não emite pedido. */
  onPedirAumento: (() => void) | null;
  onCompartilhar: (titulo: TituloCliente) => void;
}) {
  const credito = cliente.credito ?? null;
  const lista = titulos?.titulos ?? [];
  // Com a lista: vencido contado hoje no aparelho. Sem a lista (ERP não integrou os títulos ou sem
  // conexão na primeira vez): o resumo que vem com o crédito.
  const venc = titulos ? resumoVencido(lista, hoje) : { valor: credito?.titulos_vencidos ?? 0, quantidade: credito?.titulos_vencidos_qtd ?? 0, maiorAtraso: 0 };
  const aberto = lista.reduce((t, x) => t + x.valor, 0);
  const emAnalise = pedidoEmAnalise(limite?.pedidos);
  const usado = credito?.limite != null && credito.disponivel != null ? credito.limite - credito.disponivel : null;
  const pct = credito?.limite && usado !== null ? Math.max(0, Math.min(100, (usado / credito.limite) * 100)) : 0;
  const estourado = (credito?.disponivel ?? 0) < 0;

  return (
    <>
      {venc.valor > 0 ? (
        <View style={s.vencido} accessibilityLabel={`Vencido ${formatarMoeda(venc.valor)}`}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.vencidoRotulo}>VENCIDO</Text>
            <Text style={s.vencidoValor}>{formatarMoeda(venc.valor)}</Text>
            {venc.quantidade > 0 && (
              <Text style={s.vencidoSub}>
                {`${venc.quantidade} ${venc.quantidade === 1 ? 'título' : 'títulos'}${venc.maiorAtraso > 0 ? ` · maior atraso ${venc.maiorAtraso} ${venc.maiorAtraso === 1 ? 'dia' : 'dias'}` : ''}`}
              </Text>
            )}
          </View>
          <MaterialCommunityIcons name="alert-circle-outline" size={28} color={cores.erroTexto} />
        </View>
      ) : (
        (titulos || credito) && (
          <View style={s.emDia}>
            <MaterialCommunityIcons name="check-circle-outline" size={20} color={cores.sucessoTexto} />
            <Text style={s.emDiaTexto}>Nenhum título vencido</Text>
          </View>
        )
      )}

      {credito ? (
        <View style={s.cartao}>
          <View style={s.linhaTopo}>
            <Text style={s.cartaoTitulo}>Crédito</Text>
            <Text style={[s.disponivel, estourado && { color: cores.erroTexto }]}>{credito.disponivel !== null ? `disponível ${formatarMoeda(credito.disponivel)}` : 'disponível —'}</Text>
          </View>
          {!!credito.limite && (
            <View
              style={[s.medidor, estourado && { backgroundColor: cores.erroMedio }]}
              accessibilityRole="progressbar"
              accessibilityLabel="Limite usado"
              accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
            >
              <View style={{ width: `${pct}%`, backgroundColor: estourado ? cores.erro : cores.primaria }} />
            </View>
          )}
          <Text style={s.legenda}>
            {credito.limite != null
              ? usado !== null
                ? `Em aberto ${formatarMoeda(usado)} de um limite de ${formatarMoeda(credito.limite)}`
                : `Limite ${formatarMoeda(credito.limite)}`
              : 'O ERP não mandou o limite deste cliente.'}
          </Text>
          <Text style={s.legenda}>{`Atualizado pelo ERP em ${new Date(credito.atualizado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.`}</Text>
          {emAnalise ? (
            <View style={s.analise}>
              <Text style={s.analiseRotulo}>PEDIDO DE LIMITE EM ANÁLISE</Text>
              <Text style={s.analiseTexto}>{valoresDoPedidoLimite(emAnalise)}</Text>
            </View>
          ) : (
            !!onPedirAumento && (
              <Pressable style={({ pressed }) => [s.botaoLimite, pressed && { opacity: 0.85 }]} onPress={onPedirAumento} accessibilityRole="button">
                <Text style={s.botaoLimiteTexto}>Pedir aumento de limite</Text>
              </Pressable>
            )
          )}
        </View>
      ) : (
        <Text style={s.vazio}>O ERP ainda não mandou o crédito deste cliente.</Text>
      )}

      {carregando ? (
        <ActivityIndicator color={cores.primaria} />
      ) : !titulos ? (
        <View style={s.cartao}>
          <Text style={s.vazio}>
            {erro === 'rede'
              ? 'Sem conexão: os títulos aparecem quando a rede voltar.'
              : 'Não foi possível carregar os títulos. O servidor não respondeu como esperado; tente de novo.'}
          </Text>
          <Pressable style={s.tentar} onPress={onTentar} accessibilityRole="button">
            <Text style={s.tentarTexto}>Tentar de novo</Text>
          </Pressable>
        </View>
      ) : (
        <View style={s.lista}>
          <Text style={s.listaTitulo}>{lista.length ? `Títulos em aberto (${lista.length}) · ${formatarMoeda(aberto)}` : 'Títulos em aberto'}</Text>
          {lista.length === 0 && <Text style={s.vazio}>Nenhum título em aberto que o ERP tenha mandado.</Text>}
          {lista.map((t) => {
            const selo = seloDoTitulo(t, hoje);
            return (
              <View key={t.codigo_externo} style={s.titulo}>
                <View style={s.tituloLinha}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={s.tituloDoc}>{rotuloDoTitulo(t)}</Text>
                    <Text style={s.tituloSub}>{`${selo.vencido ? 'Venceu em' : 'Vence em'} ${dataBr(t.vencimento)}${t.cobranca ? ` · ${t.cobranca}` : ''}`}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 3 }}>
                    <Text style={[s.tituloValor, selo.vencido && { color: cores.erroTexto }]}>{formatarMoeda(t.valor)}</Text>
                    <View style={[s.selo, { backgroundColor: selo.fundo }]}>
                      <Text style={[s.seloTexto, { color: selo.cor }]}>{selo.texto}</Text>
                    </View>
                  </View>
                </View>
                <Pressable
                  style={({ pressed }) => [s.compartilhar, pressed && { opacity: 0.85 }]}
                  onPress={() => onCompartilhar(t)}
                  accessibilityRole="button"
                  accessibilityLabel={`Compartilhar título ${rotuloDoTitulo(t)}`}
                >
                  <MaterialCommunityIcons name="share-variant-outline" size={16} color={cores.texto} />
                  <Text style={s.compartilharTexto}>Compartilhar título</Text>
                </Pressable>
              </View>
            );
          })}
          {lista.length > 0 && <Text style={s.nota}>O ERP ainda não manda a linha digitável nem o PDF do boleto: o compartilhar envia documento, valor e vencimento.</Text>}
        </View>
      )}

      {!!limite && limite.pedidos.length > 0 && (
        <View style={s.lista}>
          <Text style={s.listaTitulo}>Pedidos de aumento de limite</Text>
          {limite.pedidos.map((p) => {
            const selo = SELO_PEDIDO_LIMITE[p.status];
            return (
              <View key={p.id} style={s.historico}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.tituloDoc}>{valoresDoPedidoLimite(p)}</Text>
                  <Text style={s.tituloSub}>{detalheDoPedidoLimite(p)}</Text>
                </View>
                <View style={[s.selo, { backgroundColor: selo.fundo }]}>
                  <Text style={[s.seloTexto, { color: selo.cor }]}>{selo.texto}</Text>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </>
  );
}

const s = StyleSheet.create({
  vencido: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, paddingHorizontal: espaco.lg, borderRadius: raio.lg, backgroundColor: cores.erroFundo, borderWidth: 1, borderColor: cores.erroBorda },
  vencidoRotulo: { ...tipografia.rotulo, fontSize: 12, color: cores.erroForte },
  vencidoValor: { fontSize: 22, fontWeight: '800', color: cores.erroTexto, fontVariant: ['tabular-nums'] },
  vencidoSub: { fontSize: 12, color: cores.erroForte },
  emDia: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, padding: espaco.md, borderRadius: raio.lg, backgroundColor: cores.sucessoFundo },
  emDiaTexto: { ...tipografia.destaque, fontSize: 14, color: cores.sucessoTexto },
  cartao: { padding: espaco.lg, paddingVertical: espaco.md, gap: espaco.sm, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg },
  linhaTopo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: espaco.sm },
  cartaoTitulo: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  disponivel: { fontSize: 13, fontWeight: '700', color: cores.texto, fontVariant: ['tabular-nums'] },
  medidor: { flexDirection: 'row', height: 8, borderRadius: raio.pill, backgroundColor: cores.divisor, overflow: 'hidden' },
  legenda: { fontSize: 12, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  botaoLimite: { height: 44, borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center', marginTop: espaco.xs },
  botaoLimiteTexto: { fontSize: 14, fontWeight: '700', color: cores.primariaEscura },
  analise: { padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.acentoClaro, borderWidth: 1, borderColor: cores.acentoBorda, gap: 2, marginTop: espaco.xs },
  analiseRotulo: { fontSize: 11, fontWeight: '800', color: cores.acentoTexto },
  analiseTexto: { fontSize: 14, fontWeight: '700', color: cores.acentoTexto, fontVariant: ['tabular-nums'] },
  lista: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, overflow: 'hidden' },
  listaTitulo: { ...tipografia.destaque, fontSize: 14, color: cores.texto, paddingHorizontal: espaco.lg, paddingTop: espaco.md, paddingBottom: espaco.sm },
  titulo: { paddingHorizontal: espaco.lg, paddingVertical: 10, borderTopWidth: 1, borderTopColor: cores.divisor, gap: espaco.sm },
  tituloLinha: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tituloDoc: { fontSize: 13, fontWeight: '600', color: cores.texto },
  tituloSub: { fontSize: 12, color: cores.textoSecundario },
  tituloValor: { fontSize: 14, fontWeight: '700', color: cores.texto, fontVariant: ['tabular-nums'] },
  selo: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: raio.pill },
  seloTexto: { fontSize: 11, fontWeight: '700' },
  compartilhar: { height: 40, borderRadius: raio.sm + 2, borderWidth: 1, borderColor: cores.bordaForte, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  compartilharTexto: { fontSize: 13, fontWeight: '700', color: cores.texto },
  nota: { fontSize: 12, color: cores.textoSecundario, paddingHorizontal: espaco.lg, paddingVertical: espaco.md, borderTopWidth: 1, borderTopColor: cores.divisor },
  historico: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: espaco.lg, paddingVertical: 9, borderTopWidth: 1, borderTopColor: cores.divisor },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.md, textAlign: 'center' },
  tentar: { alignSelf: 'center', paddingHorizontal: espaco.lg, height: 40, justifyContent: 'center', borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda },
  tentarTexto: { fontSize: 14, fontWeight: '700', color: cores.primariaEscura },
});
