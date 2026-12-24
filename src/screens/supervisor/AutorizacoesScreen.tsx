import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, AppState, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { aprovarPedidoVenda, buscarAutorizacoes, recusarPedidoVenda, type AutorizacaoPendente } from '../../lib/api/equipeVendas';
import { haQuanto, motivoDaRecusa, MOTIVOS_RECUSA, SEGUNDOS_PARA_DESFAZER } from '../../lib/modoSupervisor';
import { useEstaOnline } from '../../lib/network';
import { formatarMoeda, mensagemErroPedido } from '../../lib/pedidoVenda';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { NavegacaoSupervisor } from '../../navigation/rotasSupervisor';
import { cores, espaco, raio, tipografia } from '../../theme';
import { AvisoSemInternet, EstadoVazio, TopoSupervisor } from './comum';
import { FalarComVendedor } from '../../components/FalarComVendedor';
import { textoDaFalha } from '../../lib/api/rotaAusente';
import { buscarLeituraSupervisorHabilitada, CHAVE_LEITURA_SUPERVISOR } from '../../lib/api/leituraCliente';
import { lojaParaFicha } from '../../components/inicio/BlocoDoTrade';

type Decisao = { tipo: 'aprovar' } | { tipo: 'recusar'; motivo: string };

type Estado =
  | { fase: 'pendente' }
  | { fase: 'recusando'; escolhido: string | null; observacao: string }
  | { fase: 'contando'; decisao: Decisao; ate: number }
  | { fase: 'enviando'; decisao: Decisao }
  | { fase: 'feito'; decisao: Decisao }
  | { fase: 'erro'; mensagem: string };

// Autorizações (docs/149, protótipo V2 "Autorizacoes"): a fila de autorização de sempre — cada
// pedido com os itens abaixo do preço mínimo, a justificativa do vendedor, Ver pedido, Recusar (motivo
// obrigatório, o vendedor vê) e Aprovar. O servidor não desfaz uma decisão; por isso ela espera
// alguns segundos no aparelho antes de ir, com "Desfazer". Sair da tela nesse meio envia na hora
// (e avisa se não deu certo); mandar o app para o fundo também envia na hora, para a decisão não
// ficar só na memória do aparelho.
export function AutorizacoesScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<NavegacaoSupervisor>>();
  // Push "Pedido esperando sua autorização" (docs/192): o pedido do aviso vem primeiro.
  const pedidoDoAviso = useRoute<RouteProp<NavegacaoSupervisor, 'Autorizacoes'>>().params?.pedidoId ?? null;
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const online = useEstaOnline();
  const query = useQuery({ queryKey: ['equipe-vendas', 'autorizacoes'], queryFn: buscarAutorizacoes, retry: false });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);
  const [estados, setEstados] = useState<Record<string, Estado>>({});
  const [agora, setAgora] = useState(Date.now());
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pendentesDeEnvio = useRef<Record<string, Decisao>>({});
  // Nome do cliente de cada decisão, para o aviso de falha depois de sair da tela.
  const clientes = useRef<Record<string, string>>({});
  // Leitura comercial do cliente para o supervisor (docs/203): "Ver leitura do cliente" abre a ficha.
  const leituraSupervisor = useQuery({ queryKey: ['parametro', CHAVE_LEITURA_SUPERVISOR], queryFn: buscarLeituraSupervisorHabilitada, staleTime: 5 * 60_000, retry: false });
  const [abrindoCliente, setAbrindoCliente] = useState<string | null>(null);
  async function abrirCliente(id: string) {
    if (abrindoCliente) return;
    setAbrindoCliente(id);
    try {
      const loja = await lojaParaFicha(id);
      if (loja) navigation.navigate('Cliente', { cliente: loja });
      else Alert.alert('Cliente fora do celular', 'Não deu para abrir este cliente agora. Confira a internet e tente de novo.');
    } finally {
      setAbrindoCliente(null);
    }
  }

  useLayoutEffect(() => navigation.setOptions({ headerShown: false }), [navigation]);

  const contando = Object.values(estados).some((e) => e.fase === 'contando');
  useEffect(() => {
    if (!contando) return;
    const t = setInterval(() => setAgora(Date.now()), 500);
    return () => clearInterval(t);
  }, [contando]);

  // Saiu da tela com decisão contando: vai na hora (ele decidiu; só não esperou o desfazer). A tela
  // não existe mais para mostrar o erro: se falhar, avisa num alerta, e o pedido segue na fila.
  useEffect(
    () => () => {
      for (const [id, decisao] of Object.entries(pendentesDeEnvio.current)) {
        clearTimeout(timers.current[id]);
        const cliente = clientes.current[id];
        void (decisao.tipo === 'aprovar' ? aprovarPedidoVenda(id) : recusarPedidoVenda(id, decisao.motivo))
          .catch((err) =>
            Alert.alert(
              decisao.tipo === 'aprovar' ? 'Aprovação não registrada' : 'Recusa não registrada',
              `${cliente ? `Pedido de ${cliente}: ` : ''}${mensagemErroPedido(err, 'não foi possível registrar a decisão.')} O pedido continua esperando autorização: abra Autorizações e decida de novo.`,
            ),
          )
          .finally(() => void queryClient.invalidateQueries({ queryKey: ['equipe-vendas'] }));
      }
    },
    [queryClient],
  );

  // App para o fundo com decisão contando: envia já (o sistema pode fechar o app e a contagem se perderia).
  const enviarRef = useRef<(id: string, decisao: Decisao) => Promise<void>>(async () => {});
  useEffect(() => {
    const assinatura = AppState.addEventListener('change', (estado) => {
      if (estado !== 'background') return;
      for (const [id, decisao] of Object.entries(pendentesDeEnvio.current)) {
        clearTimeout(timers.current[id]);
        void enviarRef.current(id, decisao);
      }
    });
    return () => assinatura.remove();
  }, []);

  const mudar = (id: string, e: Estado) => setEstados((atual) => ({ ...atual, [id]: e }));

  async function enviar(id: string, decisao: Decisao) {
    delete pendentesDeEnvio.current[id];
    mudar(id, { fase: 'enviando', decisao });
    try {
      if (decisao.tipo === 'aprovar') await aprovarPedidoVenda(id);
      else await recusarPedidoVenda(id, decisao.motivo);
      mudar(id, { fase: 'feito', decisao });
      void queryClient.invalidateQueries({ queryKey: ['equipe-vendas', 'inicio'] });
      void queryClient.invalidateQueries({ queryKey: ['pedidos-venda', id] });
    } catch (err) {
      mudar(id, { fase: 'erro', mensagem: mensagemErroPedido(err, 'Não foi possível registrar a decisão. Tente de novo.') });
    }
  }

  enviarRef.current = enviar;

  function decidir(id: string, decisao: Decisao) {
    pendentesDeEnvio.current[id] = decisao;
    const fantasia = query.data?.find((a) => a.id === id)?.cliente.fantasia;
    if (fantasia) clientes.current[id] = fantasia;
    mudar(id, { fase: 'contando', decisao, ate: Date.now() + SEGUNDOS_PARA_DESFAZER * 1000 });
    timers.current[id] = setTimeout(() => void enviar(id, decisao), SEGUNDOS_PARA_DESFAZER * 1000);
  }

  function desfazer(id: string) {
    clearTimeout(timers.current[id]);
    delete pendentesDeEnvio.current[id];
    mudar(id, { fase: 'pendente' });
  }

  const recebida = query.data ?? [];
  const lista = pedidoDoAviso ? [...recebida.filter((a) => a.id === pedidoDoAviso), ...recebida.filter((a) => a.id !== pedidoDoAviso)] : recebida;
  const esperando = lista.filter((a) => {
    const f = estados[a.id]?.fase ?? 'pendente';
    return f === 'pendente' || f === 'recusando' || f === 'erro';
  }).length;

  return (
    <View style={s.tela}>
      <TopoSupervisor
        titulo="Autorizações"
        sub={query.data ? `${esperando} esperando você` : null}
        onVoltar={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={[s.corpo, { paddingBottom: insets.bottom + espaco.xl }]} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {!online && <AvisoSemInternet texto="Sem internet: a lista é a da última busca. Aprovar e recusar precisam de conexão, porque quem confirma é o servidor." />}
        {query.isError && !query.data && <Text style={s.vazio}>{textoDaFalha(query.error, 'Não foi possível buscar as autorizações. Puxe para baixo para tentar de novo.')}</Text>}
        {query.data && lista.length === 0 && (
          <EstadoVazio icone="shield-check-outline" titulo="Nenhum pedido esperando você" texto="Quando um vendedor da equipe pedir autorização, o pedido aparece aqui." />
        )}

        {lista.map((a) => (
          <CartaoAutorizacao
            key={a.id}
            a={a}
            destaque={a.id === pedidoDoAviso}
            estado={estados[a.id] ?? { fase: 'pendente' }}
            agora={agora}
            online={online}
            onVer={() => navigation.navigate('AcompanhamentoPedido', { pedidoId: a.id })}
            onVerCliente={leituraSupervisor.data === true && a.cliente.id ? () => void abrirCliente(a.cliente.id!) : undefined}
            abrindoCliente={abrindoCliente === a.cliente.id}
            onAprovar={() => decidir(a.id, { tipo: 'aprovar' })}
            onRecusar={() => mudar(a.id, { fase: 'recusando', escolhido: null, observacao: '' })}
            onMudarRecusa={(e) => mudar(a.id, e)}
            onConfirmarRecusa={(motivo) => decidir(a.id, { tipo: 'recusar', motivo })}
            onCancelarRecusa={() => mudar(a.id, { fase: 'pendente' })}
            onDesfazer={() => desfazer(a.id)}
            onTentarDeNovo={() => {
              mudar(a.id, { fase: 'pendente' });
              void query.refetch();
            }}
          />
        ))}

        {lista.length > 0 && (
          <Text style={s.nota}>
            O que você decide aqui vale igual ao admin web e volta para o vendedor. Hoje o Horus pede autorização quando um item fica abaixo do preço mínimo (desconto máximo da
            tabela){lista.some((a) => a.motivos.some((m) => m.tipo === 'TIPO_VENDA')) ? ' ou quando o tipo de venda pede' : ''}.
          </Text>
        )}
      </ScrollView>
    </View>
  );
}

function CartaoAutorizacao(p: {
  a: AutorizacaoPendente;
  destaque?: boolean;
  estado: Estado;
  agora: number;
  online: boolean;
  onVer: () => void;
  /** docs/203: só com a leitura do supervisor ligada e o cliente com id. */
  onVerCliente?: () => void;
  abrindoCliente?: boolean;
  onAprovar: () => void;
  onRecusar: () => void;
  onMudarRecusa: (e: Estado) => void;
  onConfirmarRecusa: (motivo: string) => void;
  onCancelarRecusa: () => void;
  onDesfazer: () => void;
  onTentarDeNovo: () => void;
}) {
  const { a, estado } = p;
  const abaixo = a.motivos.find((m) => m.tipo === 'PRECO_ABAIXO_MINIMO');
  const regra = abaixo ? 'Abaixo do preço mínimo' : (a.motivos[0]?.descricao ?? 'Autorização');
  const recusando = estado.fase === 'recusando' ? estado : null;
  const motivo = recusando ? motivoDaRecusa(recusando.escolhido, recusando.observacao) : null;

  return (
    <View style={[s.cartao, p.destaque && { borderColor: cores.primaria }, recusando && { borderColor: cores.erroBorda }]}>
      <View style={s.linhaEntre}>
        <View style={s.selo}>
          <Text style={s.seloTexto}>{regra}</Text>
        </View>
        <Text style={s.tempo}>{haQuanto(a.solicitado_em)}</Text>
      </View>
      <View style={s.linhaEntre}>
        <Text style={s.cliente} numberOfLines={2}>
          {a.cliente.fantasia ?? 'Cliente'}
        </Text>
        <Text style={s.valor}>{formatarMoeda(a.total)}</Text>
      </View>
      <Text style={s.sub}>
        {a.vendedor.nome ?? 'Vendedor'}
        {a.numero ? ` · Pedido ${a.numero}` : ''} · {a.itens} {a.itens === 1 ? 'item' : 'itens'}
      </Text>
      {!!p.onVerCliente && (
        <Pressable onPress={p.onVerCliente} disabled={p.abrindoCliente} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Ver leitura do cliente ${a.cliente.fantasia ?? ''}`.trim()}>
          <Text style={s.verCliente}>{p.abrindoCliente ? 'Abrindo o cliente…' : 'Ver leitura do cliente ›'}</Text>
        </Pressable>
      )}

      {a.motivos.map((m) =>
        m.tipo === 'PRECO_ABAIXO_MINIMO' ? (
          <View key={m.tipo} style={s.detalhes}>
            {m.itens.map((i) => (
              <View key={i.id} style={s.detalhe}>
                <Text style={s.detalheNome} numberOfLines={2}>
                  {i.produto ?? 'Produto'} · {i.quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 3 })}
                </Text>
                <Text style={s.detalheInfo}>
                  {formatarMoeda(i.preco)} (mín. {formatarMoeda(i.preco_minimo)})
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <Text key={m.tipo} style={s.outroMotivo}>
            {m.descricao}
          </Text>
        ),
      )}

      {/* Justificativa opcional do vendedor no envio (docs/192 §4): sem ela, não diz nada. */}
      {!!a.justificativa && <Text style={s.justificativa}>{`Vendedor: ${a.justificativa}`}</Text>}
      {/* docs/192 §5: WhatsApp ou ligar; some sem telefone. */}
      {(estado.fase === 'pendente' || estado.fase === 'recusando') && <FalarComVendedor nome={a.vendedor.nome} telefone={a.vendedor.telefone} />}

      {estado.fase === 'pendente' && (
        <View style={s.botoes}>
          <Botao rotulo="Ver pedido" tipo="neutro" onPress={p.onVer} />
          <Botao rotulo="Recusar" tipo="perigo" onPress={p.onRecusar} desligado={!p.online} />
          <Botao rotulo="Aprovar" tipo="primario" onPress={p.onAprovar} desligado={!p.online} />
        </View>
      )}

      {recusando && (
        <View style={s.recusa}>
          <Text style={s.recusaTitulo}>Por que recusar? (o vendedor vê)</Text>
          <View style={s.motivos}>
            {MOTIVOS_RECUSA.map((m) => {
              const ativo = recusando.escolhido === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => p.onMudarRecusa({ ...recusando, escolhido: m })}
                  style={[s.motivo, ativo && s.motivoAtivo]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: ativo }}
                >
                  <Text style={[s.motivoTexto, ativo && s.motivoTextoAtivo]}>{m}</Text>
                </Pressable>
              );
            })}
          </View>
          <TextInput
            value={recusando.observacao}
            onChangeText={(t) => p.onMudarRecusa({ ...recusando, observacao: t })}
            placeholder={recusando.escolhido === 'Outro' ? 'Escreva o motivo (obrigatório)' : 'Observação (opcional). Ex.: dá para fazer a R$ 28,90.'}
            placeholderTextColor={cores.textoTerciario}
            style={s.campo}
            multiline
            maxLength={500}
            accessibilityLabel="Observação da recusa"
          />
          <View style={s.botoes}>
            <Botao rotulo="Voltar" tipo="neutro" onPress={p.onCancelarRecusa} />
            <Botao rotulo="Confirmar recusa" tipo="perigoCheio" desligado={!motivo || !p.online} onPress={() => motivo && p.onConfirmarRecusa(motivo)} />
          </View>
        </View>
      )}

      {(estado.fase === 'contando' || estado.fase === 'enviando' || estado.fase === 'feito') && (
        <View style={[s.fim, { backgroundColor: estado.decisao.tipo === 'aprovar' ? cores.sucessoFundo : cores.erroFundo }]}>
          <Text style={[s.fimTexto, { color: estado.decisao.tipo === 'aprovar' ? cores.sucesso : cores.erro }]}>
            {estado.decisao.tipo === 'aprovar' ? 'Aprovado' : `Recusado: ${estado.decisao.motivo}`}
            {estado.fase === 'contando' ? ` · vai em ${Math.max(1, Math.ceil((estado.ate - p.agora) / 1000))} s` : estado.fase === 'enviando' ? ' · enviando…' : ' por você agora'}
          </Text>
          {estado.fase === 'contando' && (
            <Pressable onPress={p.onDesfazer} hitSlop={8} accessibilityRole="button" accessibilityLabel="Desfazer a decisão">
              <Text style={s.desfazer}>Desfazer</Text>
            </Pressable>
          )}
        </View>
      )}

      {estado.fase === 'erro' && (
        <View style={[s.fim, { backgroundColor: cores.erroFundo }]}>
          <Text style={[s.fimTexto, { color: cores.erro }]}>{estado.mensagem}</Text>
          <Pressable onPress={p.onTentarDeNovo} hitSlop={8} accessibilityRole="button">
            <Text style={s.desfazer}>Atualizar</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function Botao({ rotulo, tipo, onPress, desligado }: { rotulo: string; tipo: 'neutro' | 'perigo' | 'primario' | 'perigoCheio'; onPress: () => void; desligado?: boolean }) {
  const estilo = { neutro: s.bNeutro, perigo: s.bPerigo, primario: s.bPrimario, perigoCheio: s.bPerigoCheio }[tipo];
  const texto = { neutro: s.tNeutro, perigo: s.tPerigo, primario: s.tCheio, perigoCheio: s.tCheio }[tipo];
  return (
    <Pressable
      onPress={onPress}
      disabled={desligado}
      style={({ pressed }) => [s.botao, estilo, desligado && s.bDesligado, pressed && { opacity: 0.8 }]}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!desligado }}
    >
      <Text style={[s.botaoTexto, texto, desligado && s.tDesligado]}>{rotulo}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { padding: espaco.lg, gap: espaco.md },
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.lg, gap: espaco.sm },
  linhaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: espaco.sm },
  selo: { backgroundColor: cores.acentoMedio, paddingHorizontal: espaco.sm, paddingVertical: 3, borderRadius: raio.pill },
  seloTexto: { fontSize: 11.5, fontWeight: '700', color: cores.acentoTexto },
  tempo: { fontSize: 12, color: cores.textoSecundario },
  cliente: { ...tipografia.destaque, fontSize: 16, color: cores.texto, flex: 1 },
  valor: { ...tipografia.destaque, fontSize: 16, color: cores.texto, fontVariant: ['tabular-nums'] },
  sub: { ...tipografia.corpoSecundario, fontSize: 12.5, color: cores.textoSecundario },
  detalhes: { backgroundColor: cores.fundo, borderRadius: raio.md, padding: espaco.md, gap: espaco.sm },
  detalhe: { gap: 1 },
  detalheNome: { fontSize: 13, fontWeight: '600', color: cores.texto },
  detalheInfo: { fontSize: 12.5, fontWeight: '700', color: cores.erro, fontVariant: ['tabular-nums'] },
  outroMotivo: { fontSize: 13, fontWeight: '600', color: cores.acentoTexto },
  justificativa: { fontSize: 13, color: cores.texto, fontStyle: 'italic' },
  botoes: { flexDirection: 'row', gap: espaco.sm, marginTop: espaco.xs },
  botao: { flex: 1, minHeight: 44, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: espaco.sm, borderWidth: 1 },
  botaoTexto: { fontSize: 14, fontWeight: '700' },
  bNeutro: { backgroundColor: cores.fundoCard, borderColor: cores.bordaForte },
  bPerigo: { backgroundColor: cores.fundoCard, borderColor: cores.erroBorda },
  bPrimario: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  bPerigoCheio: { backgroundColor: cores.erro, borderColor: cores.erro },
  bDesligado: { backgroundColor: cores.borda, borderColor: cores.borda },
  tNeutro: { color: cores.texto },
  tPerigo: { color: cores.erro },
  tCheio: { color: cores.branco },
  tDesligado: { color: cores.textoSecundario },
  recusa: { gap: espaco.sm, borderTopWidth: 1, borderTopColor: cores.divisor, paddingTop: espaco.sm },
  recusaTitulo: { fontSize: 13, fontWeight: '700', color: cores.texto },
  motivos: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  motivo: { paddingHorizontal: espaco.md, paddingVertical: 7, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard },
  motivoAtivo: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  motivoTexto: { fontSize: 13, fontWeight: '600', color: cores.texto },
  motivoTextoAtivo: { color: cores.branco },
  campo: { minHeight: 64, borderWidth: 1, borderColor: cores.bordaForte, borderRadius: raio.md, padding: espaco.md, fontSize: 14, color: cores.texto, textAlignVertical: 'top' },
  fim: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espaco.sm, padding: espaco.md, borderRadius: raio.md },
  fimTexto: { flex: 1, fontSize: 13, fontWeight: '700' },
  desfazer: { fontSize: 13.5, fontWeight: '800', color: cores.primaria },
  verCliente: { fontSize: 13.5, fontWeight: '700', color: cores.primaria },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.lg },
  nota: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, paddingHorizontal: 2 },
});
