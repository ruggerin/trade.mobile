import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { abrirCompartilharPdf, baixarPdfParaCompartilhar, carregarSharing, compartilharArquivoDisponivel, nomeArquivoPedido, tituloCompartilharPdf } from '../../lib/anexoPdf';
import { buscarPedidoPdfAnexo } from '../../lib/api/parametros';
import { gerarLinkEspelho, type LinkEspelhoPedido } from '../../lib/api/pedidosVenda';
import { abrirEspelhoNoCelular, ajudaVerEspelho, linkAindaValido, mensagemDoEspelho, mensagemErroEspelho } from '../../lib/espelhoPedido';
import { useEstaOnline } from '../../lib/network';
import { textoDoPedidoParaCliente } from '../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import type { PedidoVenda } from '../../types/api';
import { Aviso, type Icone } from './ui';

type Opcao = 'espelho' | 'ver' | 'texto';

// iOS: se o Modal não avisar o fim do fechamento (onDismiss), abre assim mesmo depois da animação.
export const ESPERA_FECHAR_FOLHA_MS = 700;

export const AVISO_FALHA_ANEXO = 'Não deu para baixar o PDF agora. Vai o link do espelho, como antes.';

// Último valor lido de PEDIDO_VENDA_PDF_ANEXO: a folha reaberta já começa com ele, sem esperar a
// leitura dos parâmetros (que pode ir à rede) para o toque imediato mandar o arquivo.
let ultimoAnexoLigado = false;

/** Só para os testes: esquece o último valor do parâmetro. */
export function _esquecerAnexoParaTeste(): void {
  ultimoAnexoLigado = false;
}

// "Enviar cópia ao cliente" (docs/135): folha de baixo, no padrão do EscolhaCondicao, com a escolha
// explícita entre o espelho em PDF (link pelo compartilhar do celular; com PEDIDO_VENDA_PDF_ANEXO, o
// próprio arquivo — #585), ver o espelho no navegador e o resumo em texto de antes. Sem internet ou com mudanças não salvas, só o resumo em texto.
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
  // Link de envio ao cliente guardado por pedido enquanto valer: tocar duas vezes não gera dois links
  // no histórico. O de "Ver espelho" (minutos, fora do histórico) nunca é guardado nem reaproveitado
  // para enviar: senão o cliente receberia um link curto e o envio não ficaria registrado.
  const link = useRef<{ pedidoId: string; dados: LinkEspelhoPedido } | null>(null);
  // Compartilhar/navegador só abrem depois que a folha terminou de fechar: no iOS, abrir por cima de um
  // Modal que ainda está saindo faz o compartilhar não aparecer e a promessa não voltar.
  const aposFechar = useRef<(() => Promise<unknown>) | null>(null);
  // PEDIDO_VENDA_PDF_ANEXO (#585): manda o arquivo PDF em vez do link. Só vale com o módulo nativo do
  // compartilhar no APK (Entrega 5); no APK antigo recebendo OTA segue o link, sem aviso.
  const [anexoLigado, setAnexoLigado] = useState(ultimoAnexoLigado);
  const anexar = anexoLigado && compartilharArquivoDisponivel();
  // Cada abertura da folha é uma "rodada": o que ainda estava gerando o link ou baixando o PDF quando o
  // vendedor desistiu (Voltar, toque fora) é descartado ao terminar — não fecha a folha reaberta nem
  // abre o compartilhar de uma ação abandonada.
  const rodada = useRef(0);
  const visivelAgora = useRef(visivel);
  visivelAgora.current = visivel;

  useEffect(() => {
    if (!visivel) return;
    let vivo = true;
    buscarPedidoPdfAnexo()
      .then((v) => {
        ultimoAnexoLigado = v;
        if (vivo) setAnexoLigado(v);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [visivel]);

  function rodarAposFechar() {
    const acao = aposFechar.current;
    aposFechar.current = null;
    if (!acao) return;
    // A folha já fechou: o erro vai num alerta, senão ninguém veria.
    acao().catch((e) => Alert.alert('Enviar cópia ao cliente', mensagemErroEspelho(e)));
  }

  useEffect(() => {
    if (visivel) {
      rodada.current += 1;
      setErro(null);
      setOcupado(null);
      aposFechar.current = null;
      return;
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
    const minha = rodada.current;
    // A folha fechou (ou foi reaberta) enquanto esperava a rede: a ação foi abandonada.
    const abandonada = () => minha !== rodada.current || !visivelAgora.current;
    setErro(null);
    setOcupado(opcao);
    try {
      if (opcao === 'texto') {
        aposFechar.current = () => Share.share({ message: textoDoPedidoParaCliente(pedido, empresa) });
      } else {
        // O link é gerado com a folha aberta (carregando); erro aqui aparece na própria folha.
        const dados = await obterLink(opcao);
        if (abandonada()) return;
        const enviarLink = () => Share.share({ message: mensagemDoEspelho(pedido, empresa, dados) });
        if (opcao === 'ver') {
          aposFechar.current = () => abrirEspelhoNoCelular(dados.url);
        } else {
          const sharing = anexar ? carregarSharing() : null;
          if (sharing) {
            // Baixa com a folha aberta ("Baixando…"); o compartilhar do sistema abre depois que ela fecha.
            // aposFechar só é marcado depois: fechar a folha durante o download não manda nada.
            const caminho = await baixarPdfParaCompartilhar(dados.url, nomeArquivoPedido(pedido));
            if (abandonada()) return;
            aposFechar.current = caminho
              ? () => abrirCompartilharPdf(caminho, tituloCompartilharPdf(pedido), sharing).catch(enviarLink)
              : () => avisarEEnviarLink(enviarLink);
          } else {
            aposFechar.current = enviarLink;
          }
        }
      }
      onFechar();
    } catch (e) {
      if (!abandonada()) setErro(mensagemErroEspelho(e));
    } finally {
      // Não espera o compartilhar voltar: se ele não voltar, a folha não fica travada. A rodada
      // abandonada não mexe no estado da folha reaberta.
      if (minha === rodada.current) setOcupado(null);
    }
  }

  // Download falhou (rede caiu, link recusado): avisa e manda o link, como antes do anexo.
  function avisarEEnviarLink(enviarLink: () => Promise<unknown>): Promise<unknown> {
    return new Promise<void>((pronto) =>
      Alert.alert('Enviar cópia ao cliente', AVISO_FALHA_ANEXO, [{ text: 'Enviar o link', onPress: () => pronto() }], {
        cancelable: false,
      }),
    ).then(enviarLink);
  }

  const opcoes: { id: Opcao; rotulo: string; sub: string; icone: Icone }[] = [
    ...(motivo
      ? []
      : [
          {
            id: 'espelho' as const,
            rotulo: 'Enviar espelho em PDF',
            sub: anexar ? 'Manda o arquivo PDF pelo WhatsApp, e-mail ou outro aplicativo.' : 'Manda um link do PDF pelo WhatsApp, e-mail ou SMS.',
            icone: 'file-pdf-box' as const,
          },
          { id: 'ver' as const, rotulo: 'Ver espelho', sub: ajudaVerEspelho(), icone: 'eye-outline' as const },
        ]),
    { id: 'texto', rotulo: 'Enviar resumo em texto', sub: 'Itens e total escritos na mensagem, sem PDF.', icone: 'text-box-outline' },
  ];

  return (
    <Modal visible={visivel} transparent animationType="slide" onRequestClose={onFechar} onDismiss={rodarAposFechar} statusBarTranslucent>
      <Pressable style={s.fundo} onPress={onFechar} accessibilityLabel="Fechar" />
      <View style={[s.folha, { paddingBottom: insets.bottom + espaco.lg }]} accessibilityViewIsModal>
        <View style={s.alca} />
        <Text style={s.titulo}>Enviar cópia ao cliente</Text>
        <Text style={s.ajuda}>Escolha como o cliente recebe o pedido.</Text>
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
                  <Text style={s.sub}>{carregando ? (o.id === 'espelho' && anexar ? 'Baixando o PDF do espelho…' : 'Gerando o link do espelho…') : o.sub}</Text>
                </View>
                <MaterialCommunityIcons name="chevron-right" size={20} color={cores.textoTerciario} />
              </Pressable>
            );
          })}
        </View>
        <Pressable style={s.voltar} onPress={onFechar} accessibilityRole="button">
          <Text style={s.voltarTexto}>Voltar</Text>
        </Pressable>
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
