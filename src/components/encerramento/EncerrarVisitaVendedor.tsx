import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  COLETAS,
  MOTIVOS_RUPTURA,
  avisoRascunho,
  comCiente,
  desfechoInicial,
  desfechoPronto,
  infoAlerta,
  montarDesfecho,
  nomeAlerta,
  opcoesDesfecho,
  podeContinuarCiente,
  progressoCiente,
  resumoCiente,
  semCiente,
  separarOcorrencias,
  situacaoOcorrencia,
  textoFaltaDesfecho,
  textoItens,
  type AlertaAberto,
  type CienteLocal,
  type EncerramentoVisita,
  type EscolhaDesfecho,
  type ModoCiente,
  type PedidoDaVisita,
  type TipoDesfecho,
} from '../../lib/encerramentoVisita';
import { gerarUuidLocal } from '../../lib/uuid';
import type { MotivoNaoCompra } from '../../types/api';
import { cores, espaco, raio, tipografia } from '../../theme';
import { ChipTipo } from './ocorrencias';

// "Encerrar visita" do vendedor (docs/161, protótipo V3 Ciente.dc.html e Desfecho.dc.html).
// Etapa 1 — ciente nas ocorrências do trade (VISITA_CIENTE_OBRIGATORIO AVISA/BLOQUEIA, docs/154).
// Etapa 2 — "Como terminou a visita?" (VISITA_DESFECHO_OBRIGATORIO). Tudo funciona sem internet:
// o resultado vai na visita do aparelho e sobe no check-out pela fila.

export type EtapaEncerramento = 'CIENTE' | 'DESFECHO';

interface Props {
  visible: boolean;
  etapas: EtapaEncerramento[];
  lojaNome: string;
  alertas: AlertaAberto[];
  modo: ModoCiente;
  pedido: PedidoDaVisita;
  motivos: MotivoNaoCompra[];
  /** Catálogo da "Só coleta" (docs/195). Vazio = lista fixa (COLETAS), como antes. */
  motivosColeta?: { id: string; descricao: string }[];
  ciencias: CienteLocal[];
  onCiencias: (c: CienteLocal[]) => void;
  /** "Tempo na loja", "Ações" do resumo. */
  minutos: number;
  textoAcoes: string;
  onCancelar: () => void;
  /** "Prefiro incluir no pedido" / "Continuar e enviar o pedido": fecha e abre o pedido (aba Trade). */
  onAbrirPedido: (aba: 'trade' | null) => void;
  onConcluir: (encerramento: EncerramentoVisita) => void;
  enviando: boolean;
}

export function EncerrarVisitaVendedor(p: Props) {
  const insets = useSafeAreaInsets();
  const [indice, setIndice] = useState(0);
  const [escolha, setEscolha] = useState<EscolhaDesfecho>({ tipo: desfechoInicial(p.pedido), motivo: null, coleta: null, observacao: '' });

  // Reabre do começo; o pedido pode ter mudado (voltou do pedido e enviou).
  useEffect(() => {
    if (!p.visible) return;
    setIndice(0);
    setEscolha((e) => ({ ...e, tipo: desfechoInicial(p.pedido) ?? (e.tipo === 'PEDIDO' ? null : e.tipo) }));
  }, [p.visible, p.pedido.estado]); // eslint-disable-line react-hooks/exhaustive-deps

  const etapa = p.etapas[indice] ?? 'DESFECHO';
  const ultima = indice >= p.etapas.length - 1;
  const noPedido = p.pedido.produtosNoPedido;
  const progresso = useMemo(() => progressoCiente(p.alertas, noPedido, p.ciencias), [p.alertas, noPedido, p.ciencias]);

  function concluir() {
    const desfecho = p.etapas.includes('DESFECHO') ? montarDesfecho(escolha) : null;
    p.onConcluir({ ciencias: p.ciencias, desfecho });
  }

  function avancar() {
    if (ultima) concluir();
    else setIndice((i) => i + 1);
  }

  const titulo =
    p.etapas.length > 1 ? `Encerrar visita · etapa ${indice + 1} de ${p.etapas.length}` : etapa === 'CIENTE' ? 'Encerrar visita · ocorrências' : 'Encerrar visita';

  // Rodapé: BLOQUEIA trava com pendência; AVISA segue e registra o que ficou sem ciente.
  let rodape: { texto: string; ativo: boolean; aviso: string | null };
  if (etapa === 'CIENTE') {
    const pode = podeContinuarCiente(p.modo, progresso.faltam);
    rodape = {
      texto: progresso.faltam === 0 ? 'Continuar' : pode ? `Continuar · ${progresso.faltam} sem ciente (fica registrado)` : `Faltam ${progresso.faltam} para continuar`,
      ativo: pode && !p.enviando,
      aviso:
        p.modo === 'BLOQUEIA'
          ? 'Sua empresa pede ciente em todas as ocorrências para encerrar.'
          : progresso.faltam > 0
            ? 'Dá para seguir: o gestor vê o que ficou sem ciente.'
            : null,
    };
    if (ultima && pode) rodape.texto = progresso.faltam === 0 ? 'Encerrar visita' : `Encerrar · ${progresso.faltam} sem ciente`;
  } else {
    const pronto = desfechoPronto(escolha);
    rodape = { texto: p.enviando ? 'Encerrando...' : 'Encerrar visita', ativo: pronto && !p.enviando, aviso: textoFaltaDesfecho(escolha) };
  }

  return (
    <Modal visible={p.visible} animationType="slide" onRequestClose={p.onCancelar} presentationStyle="fullScreen">
      <KeyboardAvoidingView style={s.tela} behavior="padding">
        <View style={[s.topo, { paddingTop: insets.top + espaco.sm }]}>
          <Pressable
            onPress={() => (indice > 0 ? setIndice((i) => i - 1) : p.onCancelar())}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Voltar"
          >
            <MaterialCommunityIcons name="chevron-left" size={26} color={cores.onPrimaria} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={s.topoTitulo}>{titulo}</Text>
            <Text style={s.topoSub} numberOfLines={1}>
              {p.lojaNome}
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={s.conteudo} keyboardShouldPersistTaps="handled">
          {etapa === 'CIENTE' ? (
            <EtapaCiente {...p} progresso={progresso} />
          ) : (
            <EtapaDesfecho {...p} escolha={escolha} onEscolha={setEscolha} resumoOcorrencias={resumoCiente(progresso)} />
          )}
        </ScrollView>

        <View style={[s.rodape, { paddingBottom: espaco.md + insets.bottom }]}>
          {rodape.aviso ? <Text style={s.rodapeAviso}>{rodape.aviso}</Text> : null}
          <Pressable
            style={[s.botao, !rodape.ativo && s.botaoDesligado]}
            disabled={!rodape.ativo}
            onPress={avancar}
            accessibilityRole="button"
            accessibilityState={{ disabled: !rodape.ativo }}
          >
            <Text style={[s.botaoTexto, !rodape.ativo && { color: cores.textoSecundario }]}>{rodape.texto}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function EtapaCiente(p: Props & { progresso: { total: number; resolvidas: number; faltam: number } }) {
  const noPedido = p.pedido.produtosNoPedido;
  const { atendidas, rupturasFora, outras } = separarOcorrencias(p.alertas, noPedido);
  const semPedido = p.pedido.estado === 'NENHUM';
  const motivoDe = (id: string) => p.ciencias.find((c) => c.registroId === id)?.motivo ?? null;
  const pct = p.progresso.total ? Math.round((p.progresso.resolvidas / p.progresso.total) * 100) : 100;
  const outrasPendentes = outras.filter((a) => situacaoOcorrencia(a, noPedido, p.ciencias) === 'PENDENTE');

  return (
    <View style={{ gap: espaco.lg }}>
      <View style={{ gap: espaco.xs }}>
        <View style={s.linha}>
          <Text style={s.secao}>Ocorrências da loja</Text>
          <Text style={s.contagem}>
            {p.progresso.resolvidas} de {p.progresso.total} resolvidas
          </Text>
        </View>
        <View style={s.trilho}>
          <View style={[s.trilhoCheio, { width: `${pct}%` }]} />
        </View>
        <Text style={s.ajuda}>O trade levantou estas ocorrências. Ao dar ciente fica registrado que você sabia delas nesta visita.</Text>
      </View>

      {atendidas.map((a) => (
        <View key={a.id} style={[s.cartao, s.cartaoOk]}>
          <ChipTipo alerta={a} />
          <Text style={s.nome}>{nomeAlerta(a)}</Text>
          <Text style={s.ok}>Atendida no pedido ✓</Text>
        </View>
      ))}

      {rupturasFora.map((a) => {
        const atual = motivoDe(a.id);
        const jaCiente = a.ciente_por_mim;
        return (
          <View key={a.id} style={[s.cartao, !atual && !jaCiente && s.cartaoPendente]} testID={`ruptura-fora-${a.id}`}>
            <Text style={s.rotuloErro}>Ruptura fora do pedido</Text>
            <Text style={s.nome}>{nomeAlerta(a)}</Text>
            {jaCiente ? (
              <Text style={s.ok}>Ciente ✓</Text>
            ) : (
              <>
                <Text style={s.pergunta}>{semPedido ? 'Sem pedido nesta visita. Por que não comprou?' : 'Por que não entrou no pedido?'}</Text>
                <View style={s.chips}>
                  {MOTIVOS_RUPTURA.map((m) => (
                    <Opcao key={m} rotulo={m} marcada={atual === m} onPress={() => p.onCiencias(comCiente(p.ciencias, a.id, m, gerarUuidLocal))} />
                  ))}
                </View>
                {a.produto?.vendavel && (
                  <Pressable onPress={() => p.onAbrirPedido('trade')} accessibilityRole="link" hitSlop={6}>
                    <Text style={s.link}>{semPedido ? 'Prefiro iniciar o pedido' : 'Prefiro incluir no pedido'}</Text>
                  </Pressable>
                )}
              </>
            )}
          </View>
        );
      })}

      {outras.length > 0 && (
        <View style={{ gap: espaco.sm }}>
          <View style={s.linha}>
            <Text style={s.secao}>Para você saber</Text>
            {outrasPendentes.length > 0 && (
              <Pressable
                onPress={() => p.onCiencias(outrasPendentes.reduce((c, a) => comCiente(c, a.id, null, gerarUuidLocal), p.ciencias))}
                accessibilityRole="button"
                hitSlop={6}
              >
                <Text style={s.link}>Ciente de todas</Text>
              </Pressable>
            )}
          </View>
          {outras.map((a) => {
            const ok = situacaoOcorrencia(a, noPedido, p.ciencias) !== 'PENDENTE';
            const info = infoAlerta(a);
            return (
              <View key={a.id} style={[s.cartao, s.cartaoLinha]}>
                <View style={{ flex: 1, gap: 4 }}>
                  <ChipTipo alerta={a} />
                  <Text style={s.nome}>{nomeAlerta(a)}</Text>
                  {info ? <Text style={s.ajuda}>{info}</Text> : null}
                </View>
                <Pressable
                  style={[s.botaoCiente, ok && s.botaoCienteOk]}
                  disabled={a.ciente_por_mim}
                  onPress={() => p.onCiencias(ok ? semCiente(p.ciencias, a.id) : comCiente(p.ciencias, a.id, null, gerarUuidLocal))}
                  accessibilityRole="button"
                >
                  <Text style={[s.botaoCienteTexto, ok && { color: cores.sucessoTexto }]}>{ok ? 'Ciente ✓' : 'Dar ciente'}</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

function EtapaDesfecho(
  p: Props & { escolha: EscolhaDesfecho; onEscolha: (e: EscolhaDesfecho) => void; resumoOcorrencias: string },
) {
  const { escolha, onEscolha, pedido } = p;
  const opcoes = opcoesDesfecho(pedido);
  const aviso = avisoRascunho(pedido, escolha.tipo);
  const escolher = (tipo: TipoDesfecho) => onEscolha({ ...escolha, tipo, motivo: null, coleta: null, motivoColeta: null });
  const motivosColeta = p.motivosColeta ?? [];
  const textoPedido =
    pedido.estado === 'ENVIADO'
      ? `${pedido.numero ? `${pedido.numero.toLocaleString('pt-BR')} · ` : ''}${textoItens(pedido.itens, pedido.total)}`
      : pedido.estado === 'RASCUNHO'
        ? 'rascunho não enviado'
        : 'nenhum';

  return (
    <View style={{ gap: espaco.lg }}>
      <Text style={s.titulo}>Como terminou a visita?</Text>
      {opcoes.map((o) => {
        const marcada = escolha.tipo === o.tipo;
        return (
          <View key={o.tipo} style={[s.opcao, marcada && s.opcaoMarcada, o.travada && s.opcaoTravada]}>
            <Pressable
              style={s.opcaoTopo}
              disabled={o.travada}
              onPress={() => escolher(o.tipo)}
              accessibilityRole="radio"
              accessibilityState={{ checked: marcada, disabled: o.travada }}
            >
              <View style={[s.radio, marcada && s.radioMarcado]}>{marcada && <View style={s.radioPonto} />}</View>
              <View style={{ flex: 1 }}>
                <Text style={[s.opcaoTitulo, o.travada && { color: cores.textoSecundario }]}>{o.titulo}</Text>
                <Text style={s.ajuda}>{o.sub}</Text>
              </View>
            </Pressable>
            {o.tipo === 'PEDIDO' && pedido.estado !== 'ENVIADO' && (
              <Pressable onPress={() => p.onAbrirPedido(null)} accessibilityRole="link" hitSlop={6}>
                <Text style={s.link}>{pedido.estado === 'RASCUNHO' ? 'Continuar e enviar o pedido' : 'Voltar e iniciar pedido'}</Text>
              </Pressable>
            )}
            {marcada && o.tipo === 'NAO_VENDA' && (
              <View style={{ gap: espaco.sm }}>
                <Text style={s.pergunta}>Por que não vendeu?</Text>
                {p.motivos.length === 0 ? (
                  <Text style={s.ajuda}>Nenhum motivo de não venda no aparelho. Sincronize com internet ou peça ao gestor para cadastrar.</Text>
                ) : (
                  <View style={s.chips}>
                    {p.motivos.map((m) => (
                      <Opcao key={m.id} rotulo={m.descricao} marcada={escolha.motivo?.id === m.id} onPress={() => onEscolha({ ...escolha, motivo: m })} />
                    ))}
                  </View>
                )}
              </View>
            )}
            {marcada && o.tipo === 'COLETA' && (
              <View style={{ gap: espaco.sm }}>
                <Text style={s.pergunta}>Qual foi a coleta?</Text>
                <View style={s.chips}>
                  {motivosColeta.length > 0
                    ? motivosColeta.map((m) => (
                        <Opcao
                          key={m.id}
                          rotulo={m.descricao}
                          marcada={escolha.motivoColeta?.id === m.id}
                          onPress={() => onEscolha({ ...escolha, coleta: null, motivoColeta: { id: m.id, descricao: m.descricao } })}
                        />
                      ))
                    : COLETAS.map((c) => (
                        <Opcao key={c.chave} rotulo={c.rotulo} marcada={escolha.coleta === c.chave} onPress={() => onEscolha({ ...escolha, coleta: c.chave, motivoColeta: null })} />
                      ))}
                </View>
              </View>
            )}
          </View>
        );
      })}

      <View style={{ gap: espaco.xs }}>
        <Text style={s.secao}>Observação (opcional)</Text>
        <TextInput
          style={s.entrada}
          value={escolha.observacao}
          onChangeText={(observacao) => onEscolha({ ...escolha, observacao })}
          placeholder={escolha.tipo === 'COLETA' ? 'Ex.: conferi preço de 12 itens' : 'Ex.: volta a comprar na semana que vem'}
          placeholderTextColor={cores.textoTerciario}
          multiline
          maxLength={500}
        />
      </View>

      {aviso && (
        <View style={s.aviso}>
          <MaterialCommunityIcons name="information-outline" size={18} color={cores.acentoTexto} />
          <Text style={s.avisoTexto}>{aviso}</Text>
        </View>
      )}

      <View style={s.resumo}>
        <Text style={s.secao}>Resumo da visita</Text>
        <Linha rotulo="Tempo na loja" valor={`${p.minutos} min`} />
        <Linha rotulo="Ações" valor={p.textoAcoes} />
        <Linha rotulo="Ocorrências do trade" valor={p.resumoOcorrencias} />
        <Linha rotulo="Pedido" valor={textoPedido} />
      </View>
    </View>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={s.resumoLinha}>
      <Text style={s.ajuda}>{rotulo}</Text>
      <Text style={s.resumoValor}>{valor}</Text>
    </View>
  );
}

function Opcao({ rotulo, marcada, onPress }: { rotulo: string; marcada: boolean; onPress: () => void }) {
  return (
    <Pressable style={[s.chip, marcada && s.chipMarcado]} onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: marcada }}>
      <Text style={[s.chipTexto, marcada && { color: cores.primariaTexto }]}>{rotulo}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, paddingHorizontal: espaco.lg, paddingBottom: espaco.md, backgroundColor: cores.ticket },
  topoTitulo: { ...tipografia.destaque, color: cores.ticketTexto },
  topoSub: { ...tipografia.corpoSecundario, color: cores.ticketTextoSecundario },
  conteudo: { padding: espaco.lg, paddingBottom: espaco.xxl },
  titulo: { ...tipografia.titulo, color: cores.texto },
  secao: { ...tipografia.destaque, color: cores.texto },
  contagem: { ...tipografia.legenda, color: cores.primaria },
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espaco.sm },
  trilho: { height: 6, borderRadius: raio.pill, backgroundColor: cores.divisor, overflow: 'hidden' },
  trilhoCheio: { height: 6, backgroundColor: cores.sucesso },
  ajuda: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  cartao: { gap: espaco.xs, padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda },
  cartaoOk: { borderColor: cores.borda },
  cartaoPendente: { borderColor: cores.erroBorda },
  cartaoLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  nome: { ...tipografia.destaque, color: cores.texto },
  ok: { ...tipografia.legenda, color: cores.sucessoTexto },
  rotuloErro: { ...tipografia.legenda, color: cores.erroTexto },
  pergunta: { ...tipografia.corpoSecundario, color: cores.texto, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  chip: { paddingHorizontal: espaco.md, paddingVertical: espaco.sm, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard },
  chipMarcado: { borderColor: cores.primaria, backgroundColor: cores.primariaClara },
  chipTexto: { ...tipografia.corpoSecundario, color: cores.texto },
  link: { ...tipografia.legenda, fontSize: 13, color: cores.primaria, textDecorationLine: 'underline' },
  botaoCiente: { paddingHorizontal: espaco.md, paddingVertical: espaco.sm, borderRadius: raio.md, backgroundColor: cores.primaria, borderWidth: 1, borderColor: cores.primaria },
  botaoCienteOk: { backgroundColor: cores.sucessoFundo, borderColor: cores.sucesso },
  botaoCienteTexto: { ...tipografia.legenda, color: cores.onPrimaria },
  opcao: { gap: espaco.sm, padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda },
  opcaoMarcada: { borderColor: cores.primaria },
  opcaoTravada: { backgroundColor: cores.fundo },
  opcaoTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  opcaoTitulo: { ...tipografia.destaque, color: cores.texto },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: cores.bordaForte, alignItems: 'center', justifyContent: 'center' },
  radioMarcado: { borderColor: cores.primaria },
  radioPonto: { width: 10, height: 10, borderRadius: 5, backgroundColor: cores.primaria },
  entrada: {
    minHeight: 72, padding: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard,
    ...tipografia.corpo, color: cores.texto, textAlignVertical: 'top',
  },
  aviso: { flexDirection: 'row', gap: espaco.sm, padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.acentoClaro, borderWidth: 1, borderColor: cores.acentoBorda },
  avisoTexto: { ...tipografia.corpoSecundario, color: cores.acentoTexto, flex: 1 },
  resumo: { gap: espaco.sm, padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda },
  resumoLinha: { flexDirection: 'row', justifyContent: 'space-between', gap: espaco.md },
  resumoValor: { ...tipografia.corpoSecundario, color: cores.texto, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  rodape: { gap: espaco.sm, paddingHorizontal: espaco.lg, paddingTop: espaco.md, backgroundColor: cores.fundoCard, borderTopWidth: 1, borderTopColor: cores.borda },
  rodapeAviso: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
  botao: { minHeight: 50, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.primaria },
  botaoDesligado: { backgroundColor: cores.divisor },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
});
