import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CartaoDaResposta } from '../components/assistente/CartoesAssistente';
import { lojaParaFicha } from '../components/inicio/BlocoDoTrade';
import { dataLocal } from '../lib/acompanhamentos';
import {
  avisarGestorAssistente,
  buscarAndamentoAssistente,
  buscarSituacaoAgora,
  ErroAssistente,
  perguntarAssistente,
  type AcaoAssistente,
  type EstadoAssistente,
  type EtapaAndamento,
} from '../lib/api/assistente';
import {
  acoesValidas,
  cartoesConhecidos,
  chaveConversa,
  conversaDoDia,
  destinoDaAcao,
  historicoParaEnvio,
  novoId,
  partesDoTexto,
  passosDaTela,
  SUGESTOES_CLIENTE,
  SUGESTOES_CONVERSA,
  SUGESTOES_SUPERVISOR,
  telaDoEstado,
  textoFonte,
  textoRodapeFonte,
  type ConversaGuardada,
  type MensagemConversa,
} from '../lib/assistente';
import { useAuth } from '../lib/auth/AuthContext';
import { lerConsultaCache, salvarConsultaCache } from '../lib/db/consultasCache';
import type { VendasStackParamList } from '../navigation/VendasStack';
import type { PontoVenda } from '../types/api';
import { cores, espaco, raio, tipografia } from '../theme';

export type AssistenteParams = {
  // Aberto da aba Assistente da ficha: o cliente é o assunto da conversa.
  cliente?: PontoVenda;
  // Pergunta tocada numa sugestão (ou escrita no cartão do Início): já sai enviada.
  pergunta?: string;
  // Aberto do Início do supervisor (docs/198 §2): o assistente responde só sobre a equipe dele.
  escopo?: 'equipe';
};
type Props = NativeStackScreenProps<VendasStackParamList, 'Assistente'>;

const MAX_PERGUNTA = 500;

/** Intervalo entre as consultas dos passos reais da pergunta (docs/198 §3). */
export const INTERVALO_ANDAMENTO_MS = 1500;

// Conversa com o assistente de IA do vendedor (docs/171, protótipo "Conversa" e estados). Só lê:
// as respostas trazem cartões e botões que abrem telas que já existem. A conversa fica no celular até
// o fim do dia; sem internet, nada vai para fila (o estado "sem internet" explica o que funciona).
export function AssistenteScreen({ navigation, route }: Props) {
  const { cliente: clienteParam, pergunta: perguntaInicial, escopo: escopoParam } = route.params ?? {};
  const escopo = escopoParam === 'equipe' ? 'equipe' : 'carteira';
  // O supervisor pergunta da equipe: cliente em foco não existe nesse escopo.
  const cliente = escopo === 'equipe' ? undefined : clienteParam;
  const insets = useSafeAreaInsets();
  const { usuario } = useAuth();
  const queryClient = useQueryClient();
  const hoje = dataLocal(new Date());
  const chave = chaveConversa(usuario?.id ?? 'anon', cliente?.id, escopo);

  const [mensagens, setMensagens] = useState<MensagemConversa[]>([]);
  const [carregada, setCarregada] = useState(false);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [etapas, setEtapas] = useState<EtapaAndamento[]>([]);
  const perguntaEmCurso = useRef<string | null>(null);
  const cancelar = useRef<AbortController | null>(null);
  // Muda a cada "Nova conversa": a pergunta em andamento sabe que a conversa dela acabou.
  const conversaAtual = useRef(0);
  const rolagem = useRef<ScrollView>(null);
  const jaPerguntou = useRef(false);

  const situacaoQuery = useQuery({ queryKey: ['assistente-situacao-agora', escopo], queryFn: () => buscarSituacaoAgora(escopo), retry: false });
  const situacao = situacaoQuery.data;

  useLayoutEffect(() => navigation.setOptions({ headerShown: false }), [navigation]);

  useEffect(() => {
    let vivo = true;
    void lerConsultaCache<ConversaGuardada>(chave)
      .catch(() => null)
      .then((g) => {
        if (!vivo) return;
        setMensagens(conversaDoDia(g, hoje));
        setCarregada(true);
      });
    return () => {
      vivo = false;
    };
  }, [chave, hoje]);

  useEffect(() => {
    if (!carregada) return;
    void salvarConsultaCache(chave, { dia: hoje, mensagens } satisfies ConversaGuardada).catch(() => undefined);
  }, [carregada, chave, hoje, mensagens]);

  // Passos REAIS (docs/198 §3): o servidor diz o que está lendo; a tela só mostra o que ele contou.
  useEffect(() => {
    if (!enviando) return;
    setEtapas([]);
    let vivo = true;
    const consultar = async () => {
      const id = perguntaEmCurso.current;
      if (!id) return;
      const r = await buscarAndamentoAssistente(id);
      if (vivo && perguntaEmCurso.current === id && r.etapas.length > 0) setEtapas(r.etapas);
    };
    const t = setInterval(() => void consultar(), INTERVALO_ANDAMENTO_MS);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [enviando]);

  useEffect(() => {
    if (carregada && perguntaInicial && !jaPerguntou.current) {
      jaPerguntou.current = true;
      void enviar(perguntaInicial);
    }
  }, [carregada, perguntaInicial]); // eslint-disable-line react-hooks/exhaustive-deps

  async function enviar(pergunta: string, base: MensagemConversa[] = mensagens) {
    const limpa = pergunta.trim().slice(0, MAX_PERGUNTA);
    if (!limpa || enviando) return;
    const minha: MensagemConversa = { id: novoId(), papel: 'usuario', texto: limpa, em: new Date().toISOString() };
    const historico = historicoParaEnvio(base);
    setMensagens([...base, minha]);
    setTexto('');
    setEnviando(true);
    const controle = new AbortController();
    cancelar.current = controle;
    perguntaEmCurso.current = minha.id;
    // "Nova conversa" no meio da espera: a resposta (ou o erro) desta pergunta não entra na conversa nova.
    const conversa = conversaAtual.current;
    const mesmaConversa = () => conversaAtual.current === conversa;
    try {
      const resposta = await perguntarAssistente(
        { pergunta: limpa, pergunta_id: minha.id, ponto_venda_uuid: cliente?.id ?? null, historico, ...(escopo === 'equipe' ? { escopo } : {}) },
        controle.signal,
      );
      if (!mesmaConversa()) return;
      setMensagens((atual) => [...atual, { id: novoId(), papel: 'assistente', texto: resposta.texto, em: new Date().toISOString(), resposta }]);
    } catch (err) {
      const erro = err instanceof ErroAssistente ? err : new ErroAssistente('tentar_de_novo', 'Não consegui responder agora. Tente de novo em instantes.');
      if (!mesmaConversa()) return;
      if (controle.signal.aborted) {
        // Cancelada: a pergunta fica, sem resposta, para o vendedor tentar de novo se quiser.
        setMensagens((atual) => [...atual, { id: novoId(), papel: 'assistente', texto: '', em: new Date().toISOString(), erro: { estado: 'tentar_de_novo', mensagem: 'Você cancelou a pergunta.' } }]);
      } else {
        setMensagens((atual) => [...atual, { id: novoId(), papel: 'assistente', texto: '', em: new Date().toISOString(), erro: { estado: erro.estado, mensagem: erro.message } }]);
      }
    } finally {
      cancelar.current = null;
      perguntaEmCurso.current = null;
      setEnviando(false);
      void queryClient.invalidateQueries({ queryKey: ['assistente-situacao-agora', escopo] });
      setTimeout(() => rolagem.current?.scrollToEnd({ animated: true }), 100);
    }
  }

  /** "Tentar de novo": tira a falha e a pergunta dela, e pergunta de novo. */
  function tentarDeNovo(indiceErro: number) {
    const pergunta = mensagens[indiceErro - 1];
    if (!pergunta || pergunta.papel !== 'usuario') return;
    void enviar(pergunta.texto, mensagens.slice(0, indiceErro - 1));
  }

  async function avisarGestor() {
    try {
      const r = await avisarGestorAssistente(escopo);
      Alert.alert('Avisar o gestor', r.message);
    } catch (err) {
      Alert.alert('Avisar o gestor', err instanceof ErroAssistente && err.estado === 'sem_internet' ? 'Sem internet agora. Tente quando a conexão voltar.' : 'Não deu para avisar agora. Tente de novo em instantes.');
    }
  }

  async function abrirCliente(clienteId: string, destino: 'cliente' | 'visita' | 'limite') {
    const loja = cliente?.id === clienteId ? cliente : await lojaParaFicha(clienteId);
    if (!loja) return Alert.alert('Cliente', 'Não achei este cliente no aparelho. Abra a carteira com internet e tente de novo.');
    if (destino === 'visita') return navigation.navigate('PontoVendaCheckin', { pontoVenda: loja });
    if (destino === 'limite') return navigation.navigate('LimiteAumento', { cliente: loja });
    return navigation.navigate('Cliente', { cliente: loja });
  }

  function executarAcao(acao: AcaoAssistente) {
    const destino = destinoDaAcao(acao);
    if (!destino) return;
    if (destino.tipo === 'tela') return navigation.navigate(destino.tela as never);
    void abrirCliente(destino.clienteId, destino.tipo);
  }

  function novaConversa() {
    conversaAtual.current += 1;
    cancelar.current?.abort();
    setMensagens([]);
  }

  const sugestoes = escopo === 'equipe' ? SUGESTOES_SUPERVISOR : cliente ? SUGESTOES_CLIENTE : SUGESTOES_CONVERSA;
  const subtitulo =
    escopo === 'equipe'
      ? `Sua equipe${situacao?.equipe ? ` · ${situacao.equipe} vendedores` : ''} · ${textoFonte(situacao?.fonte_em)}`
      : cliente
        ? `Sobre: ${cliente.fantasia} · ${textoFonte(situacao?.fonte_em)}`
        : `Sua carteira${situacao?.carteira ? ` · ${situacao.carteira} clientes` : ''} · ${textoFonte(situacao?.fonte_em)}`;
  const inicio = escopo === 'equipe' ? 'InicioSupervisor' : 'Inicio';
  const passos = passosDaTela(etapas);
  // Estado que impede perguntar (empresa desligou, teto, limite do dia): aparece antes de digitar.
  const bloqueio: { estado: EstadoAssistente; mensagem: string } | null =
    situacao && !situacao.disponivel
      ? { estado: situacao.estado, mensagem: situacao.mensagem ?? '' }
      : situacao && ['teto', 'limite_dia'].includes(situacao.estado)
        ? { estado: situacao.estado, mensagem: situacao.mensagem ?? '' }
        : null;
  const primeiroNome = (usuario?.nome ?? '').split(' ')[0];

  return (
    <KeyboardAvoidingView style={s.tela} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar style="dark" />
      <View style={[s.topo, { paddingTop: insets.top + espaco.xs }]}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Voltar">
          <MaterialCommunityIcons name="arrow-left" size={24} color={cores.texto} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.tituloTopo}>Assistente</Text>
          <Text style={s.subTopo} numberOfLines={1}>
            {subtitulo}
          </Text>
        </View>
        {mensagens.length > 0 && (
          <Pressable style={({ pressed }) => [s.botaoNova, pressed && s.pressionado]} onPress={novaConversa} accessibilityRole="button">
            <Text style={s.botaoNovaTexto}>Nova conversa</Text>
          </Pressable>
        )}
      </View>

      <ScrollView ref={rolagem} contentContainerStyle={s.conteudo} keyboardShouldPersistTaps="handled" onContentSizeChange={() => rolagem.current?.scrollToEnd({ animated: false })}>
        {mensagens.length === 0 && !enviando && (
          <View style={s.boasVindas}>
            <Text style={s.ola}>{primeiroNome ? `Olá, ${primeiroNome}. ` : 'Olá. '}Em que posso ajudar?</Text>
            <Text style={s.nota}>
              {escopo === 'equipe'
                ? 'Pergunte sobre a sua equipe: venda e meta de cada vendedor, quem não vendeu, autorizações e cortes. Vejo só a sua equipe.'
                : cliente
                  ? `Pergunte sobre ${cliente.fantasia}: compras, mix, títulos, pedidos, campanhas e o trade da loja.`
                  : 'Pergunte do seu jeito ou toque numa sugestão. Eu consulto sua carteira, metas e pedidos.'}{' '}
              {escopo === 'equipe' ? 'Não aprovo, não recuso nem mudo nada no sistema.' : 'Não envio pedido nem mudo nada no sistema.'}
            </Text>
            {!bloqueio &&
              sugestoes.map((sug) => (
                <Pressable key={sug} style={({ pressed }) => [s.sugestao, pressed && s.pressionado]} onPress={() => void enviar(sug)} accessibilityRole="button">
                  <Text style={s.sugestaoTexto}>{sug}</Text>
                  <MaterialCommunityIcons name="arrow-top-right" size={16} color={cores.primariaEscura} />
                </Pressable>
              ))}
            {situacao?.auditoria && <Text style={s.nota}>Sua empresa guarda o texto das perguntas por 90 dias para o gestor.</Text>}
          </View>
        )}

        {mensagens.map((m, i) =>
          m.papel === 'usuario' ? (
            <View key={m.id} style={s.minha}>
              <Text style={s.minhaTexto}>{m.texto}</Text>
            </View>
          ) : m.erro ? (
            <BlocoEstado
              key={m.id}
              estado={m.erro.estado}
              mensagem={m.erro.mensagem}
              onTentar={() => tentarDeNovo(i)}
              onAvisar={() => void avisarGestor()}
              onInicio={() => navigation.navigate(inicio as never)}
              onCarteira={() => navigation.navigate('Carteira')}
            />
          ) : (
            <View key={m.id} style={s.resposta}>
              <Text style={s.respostaTexto}>
                {partesDoTexto(m.texto).map((p, n) => (
                  <Text key={n} style={p.negrito ? s.negrito : undefined}>
                    {p.texto}
                  </Text>
                ))}
              </Text>
              {cartoesConhecidos(m.resposta?.cartoes ?? []).map((c, n) => (
                <CartaoDaResposta key={n} cartao={c} onAbrirCliente={(id) => void abrirCliente(id, 'cliente')} />
              ))}
              {acoesValidas(m.resposta?.acoes ?? []).map((a) => (
                <Pressable key={`${a.tipo}-${a.rotulo}`} style={({ pressed }) => [s.acao, pressed && s.pressionado]} onPress={() => executarAcao(a)} accessibilityRole="button">
                  <Text style={s.acaoTexto}>{a.rotulo}</Text>
                  <MaterialCommunityIcons name="chevron-right" size={18} color={cores.primariaEscura} />
                </Pressable>
              ))}
              {!!m.resposta && !!textoRodapeFonte(m.resposta) && <Text style={s.fonte}>{textoRodapeFonte(m.resposta)}</Text>}
            </View>
          ),
        )}

        {enviando && (
          <View style={s.carregando} accessibilityLiveRegion="polite">
            <View style={{ flex: 1, gap: espaco.xs }}>
              {passos.map((p, n) => (
                <View key={`${n}-${p.texto}`} style={s.passo}>
                  {p.feito ? <MaterialCommunityIcons name="check-circle" size={18} color={cores.sucesso} /> : <ActivityIndicator size="small" color={cores.primaria} />}
                  <Text style={p.feito ? s.passoFeito : s.respostaTexto}>{p.texto}</Text>
                </View>
              ))}
              <Text style={s.nota}>Costuma levar de 3 a 10 segundos. Os passos mostram o que ele está consultando.</Text>
            </View>
            <Pressable onPress={() => cancelar.current?.abort()} hitSlop={8} accessibilityRole="button">
              <Text style={s.cancelar}>Cancelar</Text>
            </Pressable>
          </View>
        )}

        {!!bloqueio && mensagens.length === 0 && (
          <BlocoEstado
            estado={bloqueio.estado}
            mensagem={bloqueio.mensagem}
            onTentar={() => void situacaoQuery.refetch()}
            onAvisar={() => void avisarGestor()}
            onInicio={() => navigation.navigate(inicio as never)}
            onCarteira={() => navigation.navigate('Carteira')}
          />
        )}
      </ScrollView>

      <View style={[s.rodape, { paddingBottom: Math.max(insets.bottom, espaco.sm) }]}>
        <View style={s.entrada}>
          <TextInput
            style={s.input}
            value={texto}
            onChangeText={setTexto}
            placeholder={enviando ? 'Aguarde a resposta…' : cliente ? 'Pergunte sobre este cliente…' : mensagens.length ? 'Pergunte mais…' : 'Sua pergunta'}
            placeholderTextColor={cores.textoTerciario}
            multiline
            maxLength={MAX_PERGUNTA}
            editable={!enviando && !bloqueio}
            accessibilityLabel="Sua pergunta"
          />
          <Pressable
            style={({ pressed }) => [s.enviar, (!texto.trim() || enviando || !!bloqueio) && s.enviarDesligado, pressed && s.pressionado]}
            onPress={() => void enviar(texto)}
            disabled={!texto.trim() || enviando || !!bloqueio}
            accessibilityRole="button"
            accessibilityLabel="Perguntar"
          >
            <MaterialCommunityIcons name="send" size={20} color={cores.onPrimaria} />
          </Pressable>
        </View>
        <Text style={s.dica}>Para falar, use o microfone do teclado. Precisa de internet.</Text>
      </View>
    </KeyboardAvoidingView>
  );
}

function BlocoEstado({
  estado,
  mensagem,
  onTentar,
  onAvisar,
  onInicio,
  onCarteira,
}: {
  estado: EstadoAssistente;
  mensagem: string;
  onTentar: () => void;
  onAvisar: () => void;
  onInicio: () => void;
  onCarteira: () => void;
}) {
  const tela = telaDoEstado(estado, mensagem);
  const botoes: Record<string, [string, () => void]> = {
    tentar: ['Tentar de novo', onTentar],
    avisar_gestor: ['Avisar o gestor', onAvisar],
    inicio: ['Voltar ao início', onInicio],
    carteira: ['Abrir a carteira', onCarteira],
  };
  const principal = tela.botao ? botoes[tela.botao] : null;
  const secundario = tela.secundario ? botoes[tela.secundario] : null;
  return (
    <View style={s.estado} accessibilityRole="alert">
      <MaterialCommunityIcons name={estado === 'sem_internet' ? 'wifi-off' : estado === 'teto' || estado === 'limite_dia' ? 'gauge-full' : 'alert-circle-outline'} size={24} color={cores.acentoEscuro} />
      <Text style={s.estadoTitulo}>{tela.titulo}</Text>
      {!!tela.texto && <Text style={s.respostaTexto}>{tela.texto}</Text>}
      {estado === 'sem_internet' && (
        <Text style={s.nota}>Sem internet continuam funcionando: carteira, ficha do cliente, visita e Emitir pedido. O pedido fica guardado e sobe quando a conexão voltar.</Text>
      )}
      {!!principal && (
        <Pressable style={({ pressed }) => [s.botaoPri, pressed && { backgroundColor: cores.primariaEscura }]} onPress={principal[1]} accessibilityRole="button">
          <Text style={s.botaoPriTexto}>{principal[0]}</Text>
        </Pressable>
      )}
      {!!secundario && (
        <Pressable style={({ pressed }) => [s.botaoSec, pressed && s.pressionado]} onPress={secundario[1]} accessibilityRole="button">
          <Text style={s.botaoSecTexto}>{secundario[0]}</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingBottom: espaco.sm, backgroundColor: cores.fundoCard, borderBottomWidth: 1, borderBottomColor: cores.borda },
  tituloTopo: { ...tipografia.subtitulo, color: cores.texto },
  subTopo: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  botaoNova: { borderWidth: 1, borderColor: cores.borda, borderRadius: raio.pill, paddingHorizontal: espaco.md, paddingVertical: espaco.xs },
  botaoNovaTexto: { ...tipografia.legenda, color: cores.texto },
  conteudo: { padding: espaco.lg, gap: espaco.md, paddingBottom: espaco.xl },
  boasVindas: { gap: espaco.sm },
  ola: { ...tipografia.titulo, color: cores.texto },
  nota: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  sugestao: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.primariaBorda, borderRadius: raio.md, padding: espaco.md },
  sugestaoTexto: { ...tipografia.corpo, color: cores.primariaTexto, flex: 1 },
  minha: { alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: cores.primaria, borderRadius: raio.lg, borderBottomRightRadius: raio.sm, paddingHorizontal: espaco.md, paddingVertical: espaco.sm },
  minhaTexto: { ...tipografia.corpo, color: cores.onPrimaria },
  resposta: { gap: espaco.sm },
  respostaTexto: { ...tipografia.corpo, color: cores.texto },
  negrito: { fontWeight: '700' },
  acao: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: cores.primariaClara, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: espaco.md },
  acaoTexto: { ...tipografia.botao, color: cores.primariaEscura },
  fonte: { ...tipografia.corpoSecundario, color: cores.textoTerciario },
  passo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  passoFeito: { ...tipografia.corpo, color: cores.textoSecundario },
  carregando: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.md, backgroundColor: cores.fundoCard, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, padding: espaco.md },
  cancelar: { ...tipografia.botao, color: cores.primariaEscura },
  estado: { gap: espaco.sm, backgroundColor: cores.acentoClaro, borderWidth: 1, borderColor: cores.acentoBorda, borderRadius: raio.md, padding: espaco.md },
  estadoTitulo: { ...tipografia.destaque, color: cores.acentoTexto },
  botaoPri: { alignItems: 'center', backgroundColor: cores.primaria, borderRadius: raio.md, paddingVertical: espaco.md },
  botaoPriTexto: { ...tipografia.botao, color: cores.onPrimaria },
  botaoSec: { alignItems: 'center', borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard, borderRadius: raio.md, paddingVertical: espaco.md },
  botaoSecTexto: { ...tipografia.botao, color: cores.texto },
  rodape: { backgroundColor: cores.fundoCard, borderTopWidth: 1, borderTopColor: cores.borda, paddingHorizontal: espaco.lg, paddingTop: espaco.sm, gap: espaco.xs },
  entrada: { flexDirection: 'row', alignItems: 'flex-end', gap: espaco.sm },
  input: { ...tipografia.corpo, flex: 1, maxHeight: 120, minHeight: 44, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: espaco.sm, color: cores.texto, backgroundColor: cores.fundo },
  enviar: { width: 44, height: 44, borderRadius: 22, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center' },
  enviarDesligado: { backgroundColor: cores.bordaForte },
  dica: { ...tipografia.legenda, color: cores.textoTerciario, textAlign: 'center' },
  pressionado: { opacity: 0.85 },
});
