import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buscarEmailCliente } from '../../lib/api/parametros';
import { gerarLinkEspelho, type LinkEspelhoPedido } from '../../lib/api/pedidosVenda';
import { podeEnviarPorEmail, SEM_INTERNET_EMAIL, type ConfigEmailCliente } from '../../lib/emailPedido';
import { abrirEspelhoNoCelular, ajudaVerEspelho, linkAindaValido, mensagemDoEspelho, mensagemErroEspelho } from '../../lib/espelhoPedido';
import { useEstaOnline } from '../../lib/network';
import { textoDoPedidoParaCliente } from '../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import type { PedidoVenda } from '../../types/api';
import { EnviarEmailPedido } from './EnviarEmailPedido';
import { Aviso, type Icone } from './ui';

type Opcao = 'espelho' | 'ver' | 'texto' | 'email';

// iOS: se o Modal não avisar o fim do fechamento (onDismiss), abre assim mesmo depois da animação.
export const ESPERA_FECHAR_FOLHA_MS = 700;

// "Enviar cópia ao cliente" (docs/135): folha de baixo, no padrão do EscolhaCondicao, com a escolha
// explícita entre o espelho em PDF (link pelo compartilhar do celular), ver o espelho no navegador
// e o resumo em texto de antes. Sem internet ou com mudanças não salvas, só o resumo em texto.
export function CompartilharPedido({
  visivel,
  pedido,
  empresa,
  semEspelhoMotivo,
  onFechar,
}: {
  visivel: boolean;
  pedido: PedidoVenda;
  empresa: string | null | undefined;
  // Ex.: mudanças não salvas — o espelho sai do servidor e mostraria a versão anterior.
  semEspelhoMotivo?: string | null;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const online = useEstaOnline();
  const [ocupado, setOcupado] = useState<Opcao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // "Enviar por e-mail" (docs/176): a opção depende dos parâmetros da empresa; o formulário abre na
  // própria folha (um segundo Modal por cima não abre direito no iOS).
  const [configEmail, setConfigEmail] = useState<ConfigEmailCliente | null>(null);
  const [etapa, setEtapa] = useState<'opcoes' | 'email'>('opcoes');
  // Link de envio ao cliente guardado por pedido enquanto valer: tocar duas vezes não gera dois links
  // no histórico. O de "Ver espelho" (minutos, fora do histórico) nunca é guardado nem reaproveitado
  // para enviar: senão o cliente receberia um link curto e o envio não ficaria registrado.
  const link = useRef<{ pedidoId: string; dados: LinkEspelhoPedido } | null>(null);
  // Compartilhar/navegador só abrem depois que a folha terminou de fechar: no iOS, abrir por cima de um
  // Modal que ainda está saindo faz o compartilhar não aparecer e a promessa não voltar.
  const aposFechar = useRef<(() => Promise<unknown>) | null>(null);

  function rodarAposFechar() {
    const acao = aposFechar.current;
    aposFechar.current = null;
    if (!acao) return;
    // A folha já fechou: o erro vai num alerta, senão ninguém veria.
    acao().catch((e) => Alert.alert('Enviar cópia ao cliente', mensagemErroEspelho(e)));
  }

  useEffect(() => {
    if (visivel) {
      setErro(null);
      setEtapa('opcoes');
      aposFechar.current = null;
      let vivo = true;
      buscarEmailCliente()
        .then((c) => vivo && setConfigEmail(c))
        .catch(() => vivo && setConfigEmail(null));
      return () => {
        vivo = false;
      };
    }
    if (!aposFechar.current) return;
    // Android não tem o problema (o compartilhar é outra tela do sistema): abre na hora.
    if (Platform.OS !== 'ios') {
      rodarAposFechar();
      return;
    }
    const t = setTimeout(rodarAposFechar, ESPERA_FECHAR_FOLHA_MS);
    return () => clearTimeout(t);
  }, [visivel]);

  const motivo = semEspelhoMotivo
    ? semEspelhoMotivo
    : !online
      ? 'Sem internet agora: o espelho em PDF precisa de conexão para gerar o link. Dá para enviar o resumo em texto.'
      : null;

  function linkGuardado(): LinkEspelhoPedido | null {
    const atual = link.current;
    return atual && atual.pedidoId === pedido.id && linkAindaValido(atual.dados) ? atual.dados : null;
  }

  async function obterLink(opcao: 'espelho' | 'ver'): Promise<LinkEspelhoPedido> {
    // Já mandou ao cliente nesta folha: ver usa o mesmo link (já está no histórico).
    const guardado = linkGuardado();
    if (guardado) return guardado;
    if (opcao === 'ver') return gerarLinkEspelho(pedido.id, 'ver');
    const dados = await gerarLinkEspelho(pedido.id, 'compartilhar');
    link.current = { pedidoId: pedido.id, dados };
    return dados;
  }

  async function escolher(opcao: Opcao) {
    if (ocupado) return;
    setErro(null);
    if (opcao === 'email') {
      // Só com internet (docs/176 §5): sem rede, avisa e não guarda nada.
      if (!online) setErro(SEM_INTERNET_EMAIL);
      else setEtapa('email');
      return;
    }
    setOcupado(opcao);
    try {
      if (opcao === 'texto') {
        aposFechar.current = () => Share.share({ message: textoDoPedidoParaCliente(pedido, empresa) });
      } else {
        // O link é gerado com a folha aberta (carregando); erro aqui aparece na própria folha.
        const dados = await obterLink(opcao);
        aposFechar.current =
          opcao === 'espelho'
            ? () => Share.share({ message: mensagemDoEspelho(pedido, empresa, dados) })
            : () => abrirEspelhoNoCelular(dados.url);
      }
      onFechar();
    } catch (e) {
      setErro(mensagemErroEspelho(e));
    } finally {
      // Não espera o compartilhar voltar: se ele não voltar, a folha não fica travada.
      setOcupado(null);
    }
  }

  const orcamento = !!pedido.orcamento;
  const opcoes: { id: Opcao; rotulo: string; sub: string; icone: Icone }[] = [
    ...(motivo
      ? []
      : [
          {
            id: 'espelho' as const,
            rotulo: orcamento ? 'Enviar orçamento em PDF' : 'Enviar espelho em PDF',
            sub: 'Manda um link do PDF pelo WhatsApp, e-mail ou SMS.',
            icone: 'file-pdf-box' as const,
          },
          { id: 'ver' as const, rotulo: orcamento ? 'Ver orçamento' : 'Ver espelho', sub: ajudaVerEspelho(), icone: 'eye-outline' as const },
        ]),
    // Com mudanças não salvas o PDF sairia com a versão anterior: sem e-mail, como sem o link.
    ...(!semEspelhoMotivo && podeEnviarPorEmail(pedido, configEmail)
      ? [
          {
            id: 'email' as const,
            rotulo: 'Enviar por e-mail',
            sub: online ? 'O servidor manda o PDF anexo para o e-mail do cliente, com cópia para você.' : 'Precisa de internet.',
            icone: 'email-outline' as const,
          },
        ]
      : []),
    { id: 'texto', rotulo: 'Enviar resumo em texto', sub: 'Itens e total escritos na mensagem, sem PDF.', icone: 'text-box-outline' },
  ];

  return (
    <Modal visible={visivel} transparent animationType="slide" onRequestClose={onFechar} onDismiss={rodarAposFechar} statusBarTranslucent>
      <Pressable style={s.fundo} onPress={onFechar} accessibilityLabel="Fechar" />
      <View style={[s.folha, { paddingBottom: insets.bottom + espaco.lg }]} accessibilityViewIsModal>
        <View style={s.alca} />
        {etapa === 'email' ? (
          <EnviarEmailPedido pedido={pedido} onVoltar={() => setEtapa('opcoes')} onFechar={onFechar} />
        ) : (
          <>
            <Text style={s.titulo}>Enviar cópia ao cliente</Text>
            <Text style={s.ajuda}>Escolha como o cliente recebe {orcamento ? 'o orçamento' : 'o pedido'}.</Text>
            {!!motivo && <Aviso nivel="avisa">{motivo}</Aviso>}
            {!!erro && <Aviso nivel="impede">{erro}</Aviso>}
            <View style={{ gap: espaco.sm }}>
              {opcoes.map((o) => {
                const carregando = ocupado === o.id;
                return (
                  <Pressable
                    key={o.id}
                    style={({ pressed }) => [s.opcao, !!ocupado && !carregando && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}
                    onPress={() => void escolher(o.id)}
                    disabled={!!ocupado}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !!ocupado, busy: carregando }}
                  >
                    <View style={s.icone}>
                      {carregando ? <ActivityIndicator color={cores.primaria} /> : <MaterialCommunityIcons name={o.icone} size={22} color={cores.primaria} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.rotulo}>{o.rotulo}</Text>
                      <Text style={s.sub}>{carregando ? 'Gerando o link do espelho…' : o.sub}</Text>
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={20} color={cores.textoTerciario} />
                  </Pressable>
                );
              })}
            </View>
            <Pressable style={s.voltar} onPress={onFechar} accessibilityRole="button">
              <Text style={s.voltarTexto}>Voltar</Text>
            </Pressable>
          </>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: 'rgba(17,24,39,0.45)' },
  folha: { backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, paddingHorizontal: espaco.lg, paddingTop: espaco.sm, gap: espaco.sm },
  alca: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: cores.bordaForte, marginBottom: espaco.sm },
  titulo: { ...tipografia.titulo, color: cores.texto },
  ajuda: { ...tipografia.corpoSecundario, color: cores.textoSecundario, marginBottom: espaco.sm },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda },
  icone: { width: 40, height: 40, borderRadius: 20, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  rotulo: { ...tipografia.destaque, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, color: cores.textoSecundario, marginTop: 2 },
  voltar: { height: 48, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center', marginTop: espaco.xs },
  voltarTexto: { ...tipografia.botao, color: cores.primaria },
});
