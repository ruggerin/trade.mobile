import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dataLocal } from '../../lib/acompanhamentos';
import { buscarPedidosLimite, pedirAumentoLimite, type PedidoLimiteCredito } from '../../lib/api/limiteCredito';
import { buscarTitulosCliente } from '../../lib/api/pontosVenda';
import { detalheDoPedidoLimite, pedidoEmAnalise, resumoVencido, SELO_PEDIDO_LIMITE, valorDigitado, valoresDoPedidoLimite } from '../../lib/financeiroCliente';
import { useEstaOnline } from '../../lib/network';
import { formatarMoeda, mensagemErroPedido, paraCampo } from '../../lib/pedidoVenda';
import type { VendasStackParamList } from '../../navigation/VendasStack';
import { cores, espaco, raio, tipografia } from '../../theme';
import type { PontoVenda } from '../../types/api';
import { Aviso } from '../pedidoVenda/ui';

export type LimiteAumentoParams = { cliente: PontoVenda };
type Props = NativeStackScreenProps<VendasStackParamList, 'LimiteAumento'>;

const SOMAS = [2000, 5000, 10000];
export const JUSTIFICATIVA_MINIMA = 10;

// "Pedir aumento de limite" (docs/150, protótipo V2 "LimiteAumento"): situação de hoje (o que o ERP
// mandou), novo limite com atalhos que somam ao limite atual, justificativa obrigatória e o
// histórico deste cliente. Precisa de internet: quem aprova pedido de venda decide no admin.
export function LimiteAumentoScreen({ navigation, route }: Props) {
  const { cliente } = route.params;
  const insets = useSafeAreaInsets();
  const online = useEstaOnline();
  const queryClient = useQueryClient();
  const hoje = useMemo(() => dataLocal(new Date()), []);
  const credito = cliente.credito ?? null;
  const limiteAtual = credito?.limite ?? null;

  const [novo, setNovo] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviado, setEnviado] = useState<PedidoLimiteCredito | null>(null);

  const limiteQuery = useQuery({ queryKey: ['pedidos-limite', cliente.id], queryFn: () => buscarPedidosLimite(cliente.id), retry: false });
  const titulosQuery = useQuery({ queryKey: ['titulos-cliente', cliente.id], queryFn: () => buscarTitulosCliente(cliente.id), retry: false });
  const venc = titulosQuery.data ? resumoVencido(titulosQuery.data.titulos, hoje) : null;
  const vencidoValor = venc ? venc.valor : (credito?.titulos_vencidos ?? null);
  const emAberto = limiteAtual !== null && credito?.disponivel != null ? limiteAtual - credito.disponivel : null;
  const emAnalise = enviado ?? pedidoEmAnalise(limiteQuery.data?.pedidos);
  const historico = (limiteQuery.data?.pedidos ?? []).filter((p) => p.id !== enviado?.id);

  const valorNovo = valorDigitado(novo);
  const problema = !Number.isFinite(valorNovo) || valorNovo <= 0
    ? 'Informe o novo limite.'
    : limiteAtual !== null && valorNovo <= limiteAtual
      ? 'O novo limite precisa ser maior que o limite atual.'
      : justificativa.trim().length < JUSTIFICATIVA_MINIMA
        ? `Escreva a justificativa (pelo menos ${JUSTIFICATIVA_MINIMA} letras): o financeiro decide por ela.`
        : null;
  const podeEnviar = !problema && online && !enviando;

  async function enviar() {
    if (!podeEnviar) return;
    setErro(null);
    setEnviando(true);
    try {
      const pedido = await pedirAumentoLimite(cliente.id, { limite_solicitado: Math.round(valorNovo * 100) / 100, justificativa: justificativa.trim() });
      setEnviado(pedido);
      void queryClient.invalidateQueries({ queryKey: ['pedidos-limite', cliente.id] });
    } catch (e) {
      setErro(mensagemErroPedido(e, 'Não foi possível enviar o pedido de limite. Tente de novo.'));
    } finally {
      setEnviando(false);
    }
  }

  const desabilitado = limiteQuery.data && !limiteQuery.data.pode_pedir;

  return (
    <KeyboardAvoidingView style={s.tela} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.conteudo} keyboardShouldPersistTaps="handled">
        <Text style={s.cliente}>{[cliente.fantasia, cliente.codigo_externo ? `Cód. ${cliente.codigo_externo}` : null].filter(Boolean).join(' · ')}</Text>

        <View style={s.grade} accessibilityLabel="Situação hoje">
          <Quadro rotulo="Limite atual" valor={limiteAtual !== null ? formatarMoeda(limiteAtual) : '—'} sub={limiteAtual === null ? 'o ERP não mandou' : undefined} />
          <Quadro rotulo="Em aberto" valor={emAberto !== null ? formatarMoeda(emAberto) : '—'} cor={emAberto !== null && limiteAtual !== null && emAberto > limiteAtual ? cores.erroTexto : undefined} />
          <Quadro
            rotulo="Vencido agora"
            valor={vencidoValor ? formatarMoeda(vencidoValor) : vencidoValor === 0 ? 'Nenhum' : '—'}
            sub={venc && venc.maiorAtraso > 0 ? `${venc.maiorAtraso} ${venc.maiorAtraso === 1 ? 'dia' : 'dias'} de atraso` : undefined}
            cor={vencidoValor ? cores.erroTexto : undefined}
          />
          <Quadro rotulo="Disponível" valor={credito?.disponivel != null ? formatarMoeda(credito.disponivel) : '—'} cor={(credito?.disponivel ?? 0) < 0 ? cores.erroTexto : undefined} />
        </View>

        {limiteQuery.isLoading ? (
          <ActivityIndicator color={cores.primaria} />
        ) : emAnalise ? (
          <View style={s.analise}>
            <Text style={s.analiseRotulo}>COM O FINANCEIRO</Text>
            <Text style={s.analiseValor}>{valoresDoPedidoLimite(emAnalise)}</Text>
            <Text style={s.analiseTexto}>
              {enviado ? 'Enviado agora. A decisão aparece na aba Financeiro do cliente.' : 'Este cliente já tem um pedido de limite em análise. A decisão aparece na aba Financeiro do cliente.'}
            </Text>
          </View>
        ) : desabilitado ? (
          <Aviso nivel="avisa">Sua empresa não permite pedir aumento de limite pelo aplicativo.</Aviso>
        ) : (
          <View style={s.cartao}>
            <Text style={s.rotulo} nativeID="rotulo-novo">
              Novo limite
            </Text>
            <TextInput
              style={s.campoValor}
              value={novo}
              onChangeText={setNovo}
              keyboardType="decimal-pad"
              placeholder="R$ 0,00"
              placeholderTextColor={cores.textoTerciario}
              accessibilityLabel="Novo limite"
              accessibilityLabelledBy="rotulo-novo"
            />
            {limiteAtual !== null && (
              <View style={s.somas} accessibilityLabel="Somar ao limite atual">
                {SOMAS.map((v) => {
                  const marcado = Number.isFinite(valorNovo) && valorNovo === limiteAtual + v;
                  return (
                    <Pressable
                      key={v}
                      style={[s.soma, marcado && s.somaMarcada]}
                      onPress={() => setNovo(paraCampo(limiteAtual + v, 2))}
                      accessibilityRole="button"
                      accessibilityState={{ selected: marcado }}
                      accessibilityLabel={`Somar ${formatarMoeda(v)} ao limite atual`}
                    >
                      <Text style={[s.somaTexto, marcado && { color: cores.onPrimaria }]}>{`+${formatarMoeda(v).replace(/,00$/, '')}`}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            <Text style={[s.rotulo, { marginTop: espaco.xs }]}>
              Justificativa <Text style={s.obrigatoria}>(obrigatória)</Text>
            </Text>
            <TextInput
              style={s.campoTexto}
              value={justificativa}
              onChangeText={setJustificativa}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              maxLength={2000}
              placeholder="Por que o cliente precisa de mais limite? Ex.: abriu outra loja, aumentou o volume."
              placeholderTextColor={cores.textoTerciario}
              accessibilityLabel="Justificativa"
            />
            <Text style={s.ajuda}>Quem aprova vê o crédito e os títulos do cliente junto. O pedido fica registrado na ficha. Aprovado, o limite muda quando o ERP mandar o valor novo.</Text>
          </View>
        )}

        {!emAnalise && !desabilitado && !online && <Aviso nivel="avisa">Sem internet agora: o pedido de limite precisa de conexão para chegar ao financeiro.</Aviso>}
        {!!erro && <Aviso nivel="impede">{erro}</Aviso>}

        {historico.length > 0 && (
          <View style={s.lista}>
            <Text style={s.listaTitulo}>Histórico deste cliente</Text>
            {historico.map((p) => {
              const selo = SELO_PEDIDO_LIMITE[p.status];
              return (
                <View key={p.id} style={s.linha}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={s.linhaValor}>{valoresDoPedidoLimite(p)}</Text>
                    <Text style={s.linhaSub}>{detalheDoPedidoLimite(p)}</Text>
                  </View>
                  <View style={[s.selo, { backgroundColor: selo.fundo }]}>
                    <Text style={[s.seloTexto, { color: selo.cor }]}>{selo.texto}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      <View style={[s.rodape, { paddingBottom: Math.max(insets.bottom, espaco.md) }]}>
        {emAnalise || desabilitado ? (
          <Pressable style={({ pressed }) => [s.botaoSec, pressed && { opacity: 0.85 }]} onPress={() => navigation.goBack()} accessibilityRole="button">
            <Text style={s.botaoSecTexto}>Voltar ao cliente</Text>
          </Pressable>
        ) : (
          <>
            {!!problema && (novo !== '' || justificativa !== '') && <Text style={s.problema}>{problema}</Text>}
            <Pressable
              style={({ pressed }) => [s.botaoPri, !podeEnviar && s.botaoPriDesligado, pressed && podeEnviar && { backgroundColor: cores.primariaEscura }]}
              onPress={() => void enviar()}
              disabled={!podeEnviar}
              accessibilityRole="button"
              accessibilityState={{ disabled: !podeEnviar, busy: enviando }}
            >
              {enviando ? <ActivityIndicator color={cores.onPrimaria} /> : <Text style={s.botaoPriTexto}>Enviar ao financeiro</Text>}
            </Pressable>
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function Quadro({ rotulo, valor, sub, cor }: { rotulo: string; valor: string; sub?: string; cor?: string }) {
  return (
    <View style={s.quadro}>
      <Text style={s.quadroRotulo}>{rotulo}</Text>
      <Text style={[s.quadroValor, cor ? { color: cor } : null]} numberOfLines={1} adjustsFontSizeToFit>
        {valor}
      </Text>
      {!!sub && <Text style={s.quadroSub}>{sub}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { padding: espaco.lg, gap: espaco.md, paddingBottom: espaco.xl },
  cliente: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  grade: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  quadro: { flexBasis: '46%', flexGrow: 1, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: 10 },
  quadroRotulo: { fontSize: 12, color: cores.textoSecundario },
  quadroValor: { fontSize: 17, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  quadroSub: { fontSize: 11, color: cores.textoSecundario },
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.lg, paddingVertical: espaco.md, gap: espaco.sm },
  rotulo: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  obrigatoria: { fontWeight: '500', color: cores.textoSecundario },
  campoValor: { height: 48, borderWidth: 1, borderColor: cores.primariaBorda, borderRadius: raio.md, paddingHorizontal: espaco.md, fontSize: 18, fontWeight: '700', color: cores.texto, backgroundColor: cores.fundoCard },
  somas: { flexDirection: 'row', gap: 6 },
  soma: { flex: 1, height: 38, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard, alignItems: 'center', justifyContent: 'center' },
  somaMarcada: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  somaTexto: { fontSize: 13, fontWeight: '700', color: cores.texto },
  campoTexto: { minHeight: 100, borderWidth: 1, borderColor: cores.bordaForte, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: 10, fontSize: 14, lineHeight: 20, color: cores.texto, backgroundColor: cores.fundoCard },
  ajuda: { fontSize: 12, color: cores.textoSecundario, lineHeight: 17 },
  analise: { backgroundColor: cores.acentoClaro, borderWidth: 1, borderColor: cores.acentoBorda, borderRadius: raio.lg, padding: espaco.md, paddingHorizontal: espaco.lg, gap: 4 },
  analiseRotulo: { fontSize: 12, fontWeight: '800', color: cores.acentoTexto },
  analiseValor: { fontSize: 16, fontWeight: '700', color: cores.acentoTexto, fontVariant: ['tabular-nums'] },
  analiseTexto: { fontSize: 13, lineHeight: 18, color: cores.acentoTexto },
  lista: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, overflow: 'hidden' },
  listaTitulo: { ...tipografia.destaque, fontSize: 14, color: cores.texto, paddingHorizontal: espaco.lg, paddingTop: espaco.md, paddingBottom: espaco.sm },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: espaco.lg, paddingVertical: 9, borderTopWidth: 1, borderTopColor: cores.divisor },
  linhaValor: { fontSize: 13, fontWeight: '600', color: cores.texto, fontVariant: ['tabular-nums'] },
  linhaSub: { fontSize: 12, color: cores.textoSecundario },
  selo: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: raio.pill },
  seloTexto: { fontSize: 11, fontWeight: '700' },
  rodape: { backgroundColor: cores.fundoCard, borderTopWidth: 1, borderTopColor: cores.borda, paddingHorizontal: espaco.lg, paddingTop: espaco.md, gap: espaco.sm },
  problema: { fontSize: 12, color: cores.textoSecundario, textAlign: 'center' },
  botaoPri: { height: 52, borderRadius: raio.md + 2, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center' },
  botaoPriDesligado: { backgroundColor: cores.primariaBorda },
  botaoPriTexto: { ...tipografia.botao, fontSize: 16, color: cores.onPrimaria },
  botaoSec: { height: 52, borderRadius: raio.md + 2, borderWidth: 1, borderColor: cores.bordaForte, alignItems: 'center', justifyContent: 'center' },
  botaoSecTexto: { fontSize: 16, fontWeight: '700', color: cores.texto },
});
