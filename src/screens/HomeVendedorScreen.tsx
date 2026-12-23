import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type NavigationProp, useNavigation } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CartaoComissao } from '../components/CartaoComissao';
import { formatarIndicador, SeloSituacao, Trilho } from '../components/BarraMeta';
import { NaoVendasRecusadas } from '../components/NaoVendasRecusadas';
import { BlocoDoTrade, lojaParaFicha } from '../components/inicio/BlocoDoTrade';
import { BlocoRupturasDoAviso, CHAVE_CARTOES_RUPTURA } from '../components/inicio/BlocoRupturasDoAviso';
import { CartaoAssistente, useAssistenteDisponivel } from '../components/inicio/CartaoAssistente';
import { BlocoMinhasAcoes } from '../components/inicio/BlocoMinhasAcoes';
import { BlocoPrioridades } from '../components/inicio/BlocoPrioridades';
import { Blocos, type BlocoDoInicio } from '../components/inicio/Blocos';
import { CartaoSaldoFlex } from '../components/CartaoSaldoFlex';
import { usePedidosNaFila } from '../components/PedidosNaFila';
import { dataLocal } from '../lib/acompanhamentos';
import { buscarCadastroClienteLigado } from '../lib/api/clientesNovos';
import { buscarComissaoLigada } from '../lib/api/comissaoPrevista';
import { buscarPendenciasCadastro } from '../lib/api/inicioVendedor';
import { buscarMinhasMetas } from '../lib/api/metas';
import { buscarPoliticaSaldoFlex } from '../lib/api/parametros';
import { listarMeusPedidosVenda, listarTodosMeusPedidosVenda } from '../lib/api/pedidosVenda';
import { listarPontosVenda } from '../lib/api/pontosVenda';
import { buscarPontuacaoVendedor } from '../lib/api/pontosVendedor';
import { useAuth } from '../lib/auth/AuthContext';
import { COR_DO_TOM } from '../lib/esteiraPedido';
import { processarFilaEnvio } from '../lib/filaEnvio';
import { useEstaOnline } from '../lib/network';
import { diasUteis, faltaPorDia, indicadorGeral, percentualBarra, periodoDe, situacaoMeta } from '../lib/metas';
import { inicioDaBusca, metaSemanal, pendenciasDoVendedor, transmitido, valorCurto, vendaPorSemana, type Pendencia } from '../lib/painelVendedor';
import { formatarMoeda } from '../lib/pedidoVenda';
import { cartaoInicio, pontosVendedorVisivel } from '../lib/pontosVendedor';
import { modoSupervisor } from '../lib/modoSupervisor';
import { usePendenciasEnvio } from '../lib/useFilaEnvioAtualizada';
import { cadastroLigado, linhasDePendencias, tituloDoBloco, type PendenciaCadastro } from '../lib/pendenciasCadastro';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import { CHAVE_CAIXA, useSino } from '../lib/useComunicados';
import { xpVisivel } from '../lib/xp';
import type { MainTabsParamList } from '../navigation/MainTabs';
import type { VendasStackParamList } from '../navigation/VendasStack';
import { cores, espaco, raio, tipografia } from '../theme';

type Props = NativeStackScreenProps<VendasStackParamList, 'Inicio'>;
type Icone = keyof typeof MaterialCommunityIcons.glyphMap;

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const ALTURA_GRAFICO = 116;

// Início do vendedor em painel (docs/137 §2, Praxis #438, protótipo "Inicio"). No modo vendas não há
// barra de abas nem menu: tudo parte dos atalhos daqui e volta pelo voltar do topo. Pedido novo não
// começa aqui: começa de dentro do cliente ("Iniciar pedido"). Os números saem dos pedidos do vendedor
// (lib/painelVendedor.ts) e da meta do mês (docs/123).
export function HomeVendedorScreen({ navigation }: Props) {
  const abas = useNavigation<NavigationProp<MainTabsParamList>>();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { usuario } = useAuth();
  const online = useEstaOnline();
  const envio = usePendenciasEnvio(usuario?.id);
  const { pedidos: pedidosNaFila } = usePedidosNaFila();
  const [sincronizando, setSincronizando] = useState(false);

  const agora = new Date();
  const hoje = dataLocal(agora);
  const inicioMes = `${hoje.slice(0, 8)}01`;
  const inicio = inicioDaBusca(agora);

  // A carteira continua sendo baixada ao abrir o Início, como antes: é o que deixa a carteira e o
  // "Iniciar pedido" funcionando sem internet (cache do aparelho, docs/122).
  const clientesQuery = useQuery({ queryKey: ['pontos-venda', 'carteira'], queryFn: () => listarPontosVenda() });
  const pedidosQuery = useQuery({
    queryKey: ['pedidos-venda-painel', inicio],
    queryFn: () => listarTodosMeusPedidosVenda({ data_inicio: inicio, data_fim: hoje }),
  });
  // Rascunho e autorização de qualquer data: pendência não some porque virou o mês.
  const abertosQuery = useQuery({
    queryKey: ['pedidos-venda-painel-abertos'],
    queryFn: async () => (await listarMeusPedidosVenda({ status: ['RASCUNHO', 'PENDENTE_AUTORIZACAO'], per_page: 100 })).pedidos_venda,
  });
  const metasQuery = useQuery({ queryKey: ['metas', periodoDe(agora)], queryFn: () => buscarMinhasMetas(periodoDe(agora)), retry: false });
  // Sino (docs/29 + docs/159): comentários e avisos de pedido; com COMUNICADOS ligado, também os
  // comunicados não lidos, e o toque abre a caixa de comunicados.
  const sino = useSino();
  // Cliente novo (docs/147): só com PEDIDO_VENDA_CADASTRO_CLIENTE ligado (do cache sem internet).
  const clienteNovoQuery = useQuery({ queryKey: ['cadastro-cliente-ligado'], queryFn: buscarCadastroClienteLigado, retry: false });
  // Saldo flex e comissão prevista: as flags decidem aqui se a linha existe (as mesmas chaves que os
  // cartões usam, cache compartilhado). Os dois desligados = nenhum bloco, o Início fica como antes.
  const flexQuery = useQuery({ queryKey: ['politica-saldo-flex'], queryFn: buscarPoliticaSaldoFlex });
  const comissaoLigadaQuery = useQuery({ queryKey: ['comissao-ligada'], queryFn: buscarComissaoLigada, retry: false });
  const flexLigado = flexQuery.data?.habilitado === true;
  const comissaoLigada = comissaoLigadaQuery.data === true;
  // Pontos do vendedor (docs/162): só com XP_VENDEDOR = LIGADO (vem com a empresa, sem internet também).
  const pontosVisivel = pontosVendedorVisivel(usuario);
  const pontosQuery = useQuery({ queryKey: ['xp-vendedor', 'eu'], queryFn: buscarPontuacaoVendedor, enabled: pontosVisivel, retry: false });
  // Pendências de cadastro e financeiro (docs/194): só com INICIO_VENDEDOR_PENDENCIAS_CADASTRO ligado
  // (a API responde `ligado: false` desligado, e API antiga sem a rota dá erro: os dois = como antes).
  const cadastroQuery = useQuery({ queryKey: ['inicio-pendencias-cadastro', usuario?.id], queryFn: () => buscarPendenciasCadastro(usuario!.id), enabled: Boolean(usuario), retry: false });
  // Sino (comunicados, comentários, avisos) e "Do trade na sua carteira" também relêem ao puxar e ao
  // voltar para o Início (revisão docs/159). Query desligada pelo parâmetro não é chamada.
  const recarregarSinoEDoTrade = () =>
    Promise.allSettled(
      [CHAVE_CAIXA, ['alertas-carteira'], [CHAVE_CARTOES_RUPTURA], ['inicio-pendencias-cadastro'], ['comentarios-nao-lidos'], ['avisos-pedido'], ['prioridades'], ['prioridades-fila'], ['minhas-acoes'], ['minhas-acoes-fila']].map((queryKey) => queryClient.refetchQueries({ queryKey: [...queryKey] })),
    );
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(
    clientesQuery.refetch,
    pedidosQuery.refetch,
    abertosQuery.refetch,
    metasQuery.refetch,
    recarregarSinoEDoTrade,
    ...(pontosVisivel ? [pontosQuery.refetch] : []),
  );
  const cartaoPontos = pontosVisivel && pontosQuery.data ? cartaoInicio(pontosQuery.data) : null;

  const pedidos = pedidosQuery.data ?? [];
  const metaValor = indicadorGeral(metasQuery.data?.metas ?? [], 'valor');
  const dias = diasUteis(periodoDe(agora), agora, metasQuery.data?.feriados);
  const noHoje = transmitido(pedidos, hoje, hoje);
  const noMes = transmitido(pedidos, inicioMes, hoje);
  const semanas = vendaPorSemana(pedidos, agora);
  const linhaMeta = metaSemanal(metaValor?.previsto, dias.total);
  const pendencias = useMemo(
    () => pendenciasDoVendedor([...(abertosQuery.data ?? []), ...pedidos], pedidosNaFila, new Date()),
    [abertosQuery.data, pedidos, pedidosNaFila],
  );
  const comCadastro = cadastroLigado(cadastroQuery.data);
  const linhas = useMemo(() => linhasDePendencias(pendencias, cadastroQuery.data), [pendencias, cadastroQuery.data]);
  const bloco = tituloDoBloco(comCadastro);
  const notificacoes = sino.total;
  const pendenteEnvio = envio.pendentes + pedidosNaFila.length > 0;
  const semDados = pedidosQuery.isError && !pedidosQuery.data;
  const assistenteDisponivel = useAssistenteDisponivel();
  const primeiroNome = (usuario?.nome ?? '').split(' ')[0];
  const saudacao = agora.getHours() < 12 ? 'Bom dia' : agora.getHours() < 18 ? 'Boa tarde' : 'Boa noite';
  const dataExtenso = agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

  async function sincronizar() {
    if (!usuario || sincronizando) return;
    if (!online) {
      Alert.alert('Sem internet', 'Tudo fica salvo no aparelho e é enviado quando a conexão voltar.');
      return;
    }
    setSincronizando(true);
    try {
      await processarFilaEnvio(usuario.id);
      await queryClient.invalidateQueries();
    } finally {
      setSincronizando(false);
    }
  }

  const ir = {
    carteira: () => navigation.navigate('Carteira'),
    mapa: () => navigation.navigate('MapaClientes'),
    pedidos: () => abas.navigate('Pedidos', { screen: 'PedidosLista', params: { aba: 'aberto' } }),
    produtos: () => navigation.navigate('Produtos'),
    relatorios: () => navigation.navigate('Relatorios'),
    metas: () => navigation.navigate('Metas'),
    // Com os pontos do vendedor ligados o atalho abre "Minha pontuação"; senão, a régua do promotor.
    pontos: () => (pontosVisivel ? navigation.navigate('MinhaPontuacao') : abas.navigate('Pontos')),
    notificacoes: sino.abrir,
    perfil: () => abas.navigate('Perfil'),
  };

  function abrirPendencia(p: Pendencia) {
    if (p.destino === 'fila' || !p.pedidoId) return ir.pedidos();
    if (p.destino === 'continuar') return navigation.navigate('PedidoVenda', { pedidoId: p.pedidoId });
    if (p.destino === 'orcamento') return navigation.navigate('Orcamento', { pedidoId: p.pedidoId });
    return navigation.navigate('AcompanhamentoPedido', { pedidoId: p.pedidoId });
  }

  // Cada pendência de cadastro abre a tela certa (docs/194 §4): o acompanhamento do cliente novo, a
  // ficha do cliente (na aba Financeiro para o limite) ou o mapa dos clientes.
  async function abrirPendenciaCadastro(p: PendenciaCadastro) {
    const d = p.destino;
    if (d.tela === 'ClienteNovoAcompanhar') return navigation.navigate('ClienteNovoAcompanhar', { id: d.id });
    if (d.tela === 'MapaClientes') return navigation.navigate('MapaClientes');
    const loja = await lojaParaFicha(d.cliente_id).catch(() => null);
    if (!loja) {
      Alert.alert('Cliente fora do celular', 'Este cliente ainda não está na carteira baixada neste celular. Sincronize com internet e tente de novo.');
      return;
    }
    navigation.navigate('Cliente', { cliente: loja, ...(d.aba ? { abrirAba: d.aba } : {}) });
  }

  const maiorSemana = Math.max(...semanas.map((s) => s.valor), linhaMeta ?? 0, 1);

  // Blocos do Início V3 (protótipo "Inicio"): cada um aparece só com o recurso ligado na empresa e
  // some sozinho quando não tem o que mostrar: saldo flex e comissão prevista abaixo da meta, "Do
  // trade na sua carteira" e pontos abaixo dos atalhos (integração V3, docs/164).
  const cartoesDaMeta: BlocoDoInicio[] = [
    {
      // Assistente de IA (docs/171): logo abaixo da meta, só com ASSISTENTE_VENDEDOR e a IA ligados.
      chave: 'assistente',
      visivel: assistenteDisponivel,
      conteudo: <CartaoAssistente onAbrir={(pergunta) => navigation.navigate('Assistente', pergunta ? { pergunta } : undefined)} />,
    },
    {
      // Saldo flex (docs/160) e Comissão prevista (docs/163) dividem a linha, como no protótipo; cada
      // um só aparece com o próprio parâmetro (PEDIDO_VENDA_SALDO_FLEX, PEDIDO_VENDA_COMISSAO).
      // Com o flex desligado, a comissão vem sozinha, sem a linha (nada de View vazia no Início).
      chave: 'flex-e-comissao',
      visivel: flexLigado || comissaoLigada,
      conteudo: flexLigado ? (
        <CartaoSaldoFlex
          onPress={() => navigation.navigate('ExtratoFlex')}
          aoLado={comissaoLigada ? <CartaoComissao metade onAbrir={() => navigation.navigate('Comissao')} /> : null}
        />
      ) : (
        <CartaoComissao onAbrir={() => navigation.navigate('Comissao')} />
      ),
    },
  ];
  const blocosDaCarteira: BlocoDoInicio[] = [
    {
      // Aviso de ruptura em cartão (docs/177 §D): só com RUPTURA_AVISO_VENDEDOR_MODO = CARTAO ou AMBOS.
      chave: 'rupturas-aviso',
      conteudo: <BlocoRupturasDoAviso onAbrirCliente={(cliente, destino) => navigation.navigate('Cliente', { cliente, ...destino })} />,
    },
    {
      chave: 'do-trade',
      conteudo: <BlocoDoTrade onAbrirFicha={(cliente) => navigation.navigate('Cliente', { cliente })} onVerTodas={() => navigation.navigate('DoTrade')} />,
    },
    {
      // Minha pontuação (docs/162): só com XP_VENDEDOR = LIGADO e a resposta do servidor (ou cache).
      chave: 'pontos',
      visivel: Boolean(cartaoPontos),
      conteudo: cartaoPontos ? (
        <Pressable
          style={({ pressed }) => [s.cartao, s.cartaoPontos, pressed && s.cartaoPressionado]}
          onPress={ir.pontos}
          accessibilityRole="button"
          accessibilityLabel={`Minha pontuação: ${cartaoPontos.titulo}${cartaoPontos.desafio ? `. ${cartaoPontos.desafio}` : ''}. Abrir`}
        >
          <MaterialCommunityIcons name="trophy-outline" size={26} color={cores.acentoEscuro} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={s.rotulo}>Minha pontuação</Text>
            <Text style={s.pontosTitulo} numberOfLines={1} adjustsFontSizeToFit>
              {cartaoPontos.titulo}
            </Text>
            {cartaoPontos.desafio && (
              <Text style={s.miniRotulo} numberOfLines={2}>
                {cartaoPontos.desafio}
              </Text>
            )}
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={cores.textoSecundario} />
        </Pressable>
      ) : null,
    },
  ];

  return (
    <View style={s.tela}>
      <StatusBar style="light" />
      <View style={[s.topo, { paddingTop: insets.top + espaco.sm }]}>
        {/* Aberto pelo "Minha carteira" do Início do supervisor (docs/149): volta para ele. */}
        {modoSupervisor(usuario) && navigation.canGoBack?.() && <BotaoTopo icone="arrow-left" rotulo="Voltar ao Início do supervisor" onPress={() => navigation.goBack()} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.data} numberOfLines={1}>
            {dataExtenso.charAt(0).toUpperCase() + dataExtenso.slice(1)}
          </Text>
          <Text style={s.ola} numberOfLines={1}>
            {saudacao}
            {primeiroNome ? `, ${primeiroNome}` : ''}
          </Text>
        </View>
        <BotaoTopo icone="sync" rotulo={pendenteEnvio ? 'Sincronizar: há itens na fila' : 'Sincronizar'} onPress={() => void sincronizar()} ponto={pendenteEnvio} girando={sincronizando} />
        <BotaoTopo icone="account-circle-outline" rotulo="Perfil e sincronização" onPress={ir.perfil} />
        <BotaoTopo icone="bell-outline" rotulo={notificacoes ? `Notificações: ${notificacoes} novas` : 'Notificações'} onPress={ir.notificacoes} contador={notificacoes} />
      </View>

      <ScrollView
        contentContainerStyle={[s.corpo, { paddingBottom: insets.bottom + espaco.xl }]}
        refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}
      >
        {!online && (
          <View style={s.semInternet}>
            <MaterialCommunityIcons name="cloud-off-outline" size={16} color={cores.acentoTexto} />
            <Text style={s.semInternetTexto}>
              Sem internet agora. Pode seguir emitindo pedido de dentro do cliente: tudo é enviado quando a conexão voltar. Os números abaixo voltam com a conexão.
            </Text>
          </View>
        )}

        {metaValor ? (
          <Pressable
            style={({ pressed }) => [s.cartao, pressed && s.cartaoPressionado]}
            onPress={ir.metas}
            accessibilityRole="button"
            accessibilityLabel={`Meta de ${MESES[agora.getMonth()]}: ${Math.round(metaValor.percentual ?? 0)}%, ${formatarMoeda(metaValor.realizado)} de ${formatarMoeda(metaValor.previsto)}. Abrir metas`}
          >
            <View style={s.linhaEntre}>
              <Text style={s.rotulo}>Meta de {MESES[agora.getMonth()]}</Text>
              <Text style={s.pct}>{Math.round(metaValor.percentual ?? 0)}%</Text>
            </View>
            <View style={s.linhaBase}>
              <Text style={s.valorGrande}>{formatarIndicador('valor', metaValor.realizado)}</Text>
              <Text style={s.de}>de {formatarIndicador('valor', metaValor.previsto)}</Text>
            </View>
            <Trilho pct={percentualBarra(metaValor)} ritmo={dias.aberto ? dias.ritmo : null} cor={cores.primaria} fundo={cores.primariaMedia} corRitmo={cores.ticket} altura={10} />
            <View style={s.duas}>
              <View style={{ flex: 1 }}>
                <Text style={s.miniRotulo}>Falta</Text>
                <Text style={s.miniValor}>{formatarIndicador('valor', Math.max(0, metaValor.previsto - metaValor.realizado))}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.miniRotulo}>Por dia ({dias.restantes} {dias.restantes === 1 ? 'útil' : 'úteis'})</Text>
                <Text style={s.miniValor}>{faltaPorDia(metaValor, dias) !== null ? formatarIndicador('valor', faltaPorDia(metaValor, dias)!) : '—'}</Text>
              </View>
              <SeloSituacao situacao={situacaoMeta(metaValor, dias)} />
            </View>
          </Pressable>
        ) : (
          metasQuery.isSuccess && <Text style={s.semMeta}>Sem meta de valor para {MESES[agora.getMonth()]}. Quando a meta for cadastrada, ela aparece aqui.</Text>
        )}

        {/* Entrega 3 (docs/172): o que o vendedor faz primeiro de manhã, logo abaixo da meta. Cada
            bloco some com o parâmetro desligado (CARTEIRA_PRIORIZADA, PLANO_ACAO_NO_APP). */}
        <BlocoPrioridades onAbrir={(clienteId) => navigation.navigate('Prioridades', { abrirClienteId: clienteId })} onVerTodas={() => navigation.navigate('Prioridades')} />
        <BlocoMinhasAcoes onAbrir={(acao) => navigation.navigate('AcaoDetalhe', { etapaId: acao.id })} onVerTodas={() => navigation.navigate('MinhasAcoes')} />

        <Blocos lista={cartoesDaMeta} />

        <View style={s.duas}>
          <CartaoNumero rotulo="Transmitido hoje" valor={semDados ? '—' : formatarMoeda(noHoje.valor)} sub={semDados ? 'sem conexão' : `${noHoje.pedidos} ${noHoje.pedidos === 1 ? 'pedido' : 'pedidos'} · ${noHoje.clientes} ${noHoje.clientes === 1 ? 'cliente' : 'clientes'}`} />
          <CartaoNumero
            rotulo="Transmitido no mês"
            valor={semDados ? '—' : formatarMoeda(noMes.valor)}
            sub={semDados ? 'sem conexão' : `${noMes.pedidos} ${noMes.pedidos === 1 ? 'pedido' : 'pedidos'} · ${noMes.clientes} ${noMes.clientes === 1 ? 'cliente' : 'clientes'}`}
            extra={!semDados && noMes.pedidos ? `ticket médio ${formatarMoeda(noMes.valor / noMes.pedidos)}` : null}
          />
        </View>

        {!semDados && (
          <View style={s.cartao}>
            <View style={s.linhaEntre}>
              <Text style={s.rotulo}>Venda por semana</Text>
              {linhaMeta !== null && <Text style={s.miniRotulo}>meta semanal {valorCurto(linhaMeta)}</Text>}
            </View>
            <View
              style={s.grafico}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Venda das últimas ${semanas.length} semanas: ${semanas.map((x) => `${x.atual ? 'esta semana, em andamento' : `semana de ${x.rotulo}`} ${valorCurto(x.valor)}`).join('; ')}`}
            >
              {linhaMeta !== null && <View style={[s.linhaMeta, { bottom: (linhaMeta / maiorSemana) * ALTURA_GRAFICO }]} />}
              {semanas.map((x) => (
                <View key={x.inicio} style={s.coluna}>
                  <Text style={s.colunaValor} numberOfLines={1} adjustsFontSizeToFit>
                    {x.valor ? valorCurto(x.valor).replace('R$ ', '') : '0'}
                  </Text>
                  <View
                    style={[
                      s.barra,
                      { height: Math.max(3, (x.valor / maiorSemana) * ALTURA_GRAFICO) },
                      { backgroundColor: x.atual ? cores.primariaBorda : linhaMeta !== null && x.valor >= linhaMeta ? cores.primariaEscura : cores.primaria },
                    ]}
                  />
                </View>
              ))}
            </View>
            <View style={s.eixo}>
              {semanas.map((x) => (
                <Text key={x.inicio} style={[s.eixoTexto, x.atual && { fontWeight: '800', color: cores.texto }]}>
                  {x.rotulo}
                </Text>
              ))}
            </View>
          </View>
        )}

        <View style={s.atalhos} accessibilityLabel="Atalhos">
          <Atalho icone="account-group-outline" titulo="Carteira" onPress={ir.carteira} />
          <Atalho icone="map-outline" titulo="Mapa" onPress={ir.mapa} />
          <Atalho icone="clipboard-text-outline" titulo="Pedidos" onPress={ir.pedidos} />
          <Atalho icone="chart-bar" titulo="Relatórios" onPress={ir.relatorios} />
          <Atalho icone="package-variant-closed" titulo="Produtos" onPress={ir.produtos} />
          {clienteNovoQuery.data && <Atalho icone="account-plus-outline" titulo="Cliente novo" onPress={() => navigation.navigate('ClientesNovos')} />}
          {(pontosVisivel || xpVisivel(usuario)) && <Atalho icone="trophy-outline" titulo="Pontos" onPress={ir.pontos} />}
        </View>

        <Blocos lista={blocosDaCarteira} />

        <Secao titulo={bloco.titulo} acao={bloco.acao} onAcao={ir.pedidos}>
          {linhas.length === 0 ? (
            <Text style={s.vazio}>
              {semDados && pedidosNaFila.length === 0 ? 'Sem conexão para conferir os pedidos agora.' : comCadastro ? 'Nada pedindo ação. Bom trabalho!' : 'Nenhum pedido pedindo ação. Bom trabalho!'}
            </Text>
          ) : (
            linhas.map((l, i) => {
              const p = l.item;
              const tom = COR_DO_TOM[p.tom];
              return (
                <Pressable
                  key={`${l.origem}:${p.chave}`}
                  style={({ pressed }) => [s.linha, i > 0 && s.divisor, pressed && { backgroundColor: cores.fundo }]}
                  onPress={() => (l.origem === 'pedido' ? abrirPendencia(l.item) : void abrirPendenciaCadastro(l.item))}
                  accessibilityRole="button"
                  accessibilityLabel={`${p.cliente}: ${p.texto}. ${p.selo}`}
                >
                  <View style={[s.bola, { backgroundColor: tom.cor }]} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.linhaTitulo} numberOfLines={1}>
                      {p.cliente}
                    </Text>
                    <Text style={s.linhaSub} numberOfLines={2}>
                      {p.texto}
                    </Text>
                  </View>
                  <View style={[s.tag, { backgroundColor: tom.fundo }]}>
                    <Text style={[s.tagTexto, { color: tom.cor }]}>{p.selo}</Text>
                  </View>
                </Pressable>
              );
            })
          )}
        </Secao>

        <NaoVendasRecusadas />
      </ScrollView>
    </View>
  );
}

function BotaoTopo({ icone, rotulo, onPress, ponto, girando, contador }: { icone: Icone; rotulo: string; onPress: () => void; ponto?: boolean; girando?: boolean; contador?: number }) {
  return (
    <Pressable style={({ pressed }) => [s.botaoTopo, pressed && { backgroundColor: cores.ticketChip }]} onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityLabel={rotulo}>
      <MaterialCommunityIcons name={girando ? 'progress-clock' : icone} size={24} color={cores.ticketTexto} />
      {ponto && <View style={s.ponto} />}
      {!!contador && (
        <View style={s.contador}>
          <Text style={s.contadorTexto}>{contador > 9 ? '9+' : contador}</Text>
        </View>
      )}
    </Pressable>
  );
}

function CartaoNumero({ rotulo, valor, sub, extra }: { rotulo: string; valor: string; sub: string; extra?: string | null }) {
  return (
    <View style={[s.cartao, { flex: 1, gap: 2, alignSelf: 'stretch' }]}>
      <Text style={s.miniRotulo}>{rotulo}</Text>
      <Text style={s.valorMedio} numberOfLines={1} adjustsFontSizeToFit>
        {valor}
      </Text>
      <Text style={s.miniRotulo}>{sub}</Text>
      {!!extra && <Text style={s.miniRotulo}>{extra}</Text>}
    </View>
  );
}

function Atalho({ icone, titulo, onPress }: { icone: Icone; titulo: string; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [s.atalho, pressed && { backgroundColor: cores.primariaClara, borderColor: cores.primariaMedia }]} onPress={onPress} accessibilityRole="button" accessibilityLabel={titulo}>
      <View style={s.atalhoIcone}>
        <MaterialCommunityIcons name={icone} size={22} color={cores.primaria} />
      </View>
      <Text style={s.atalhoTitulo} numberOfLines={1} adjustsFontSizeToFit>
        {titulo}
      </Text>
    </Pressable>
  );
}

function Secao({ titulo, acao, onAcao, children }: { titulo: string; acao: string; onAcao: () => void; children: ReactNode }) {
  return (
    <View style={{ gap: espaco.sm }}>
      <View style={s.secaoTopo}>
        <Text style={s.secaoTitulo}>{titulo}</Text>
        <Pressable onPress={onAcao} hitSlop={8} accessibilityRole="button">
          <Text style={s.secaoAcao}>{acao}</Text>
        </Pressable>
      </View>
      <View style={s.lista}>{children}</View>
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { backgroundColor: cores.ticket, paddingHorizontal: espaco.lg, paddingBottom: espaco.lg, flexDirection: 'row', alignItems: 'center', gap: espaco.xs },
  data: { ...tipografia.corpoSecundario, color: cores.ticketTextoSecundario },
  ola: { ...tipografia.tituloGrande, color: cores.ticketTexto },
  botaoTopo: { width: 44, height: 44, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center' },
  ponto: { position: 'absolute', top: 9, right: 9, width: 10, height: 10, borderRadius: 5, backgroundColor: cores.ticketMeta, borderWidth: 2, borderColor: cores.ticket },
  contador: { position: 'absolute', top: 4, right: 2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: cores.ticketMeta, alignItems: 'center', justifyContent: 'center' },
  contadorTexto: { fontSize: 10, fontWeight: '900', color: cores.onAcento },
  corpo: { padding: espaco.lg, gap: espaco.lg },
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.lg, gap: espaco.sm },
  cartaoPressionado: { backgroundColor: cores.primariaClara, borderColor: cores.primariaMedia },
  cartaoPontos: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, borderColor: cores.acentoBorda },
  pontosTitulo: { fontSize: 17, fontWeight: '800', color: cores.texto },
  linhaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: espaco.sm },
  linhaBase: { flexDirection: 'row', alignItems: 'baseline', gap: espaco.sm, flexWrap: 'wrap' },
  rotulo: { ...tipografia.rotulo, color: cores.textoSecundario },
  pct: { ...tipografia.subtitulo, color: cores.primaria, fontVariant: ['tabular-nums'] },
  valorGrande: { fontSize: 26, fontWeight: '800', letterSpacing: -0.6, color: cores.texto, fontVariant: ['tabular-nums'] },
  valorMedio: { fontSize: 19, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  de: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  duas: { flexDirection: 'row', gap: espaco.md, alignItems: 'center' },
  miniRotulo: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  miniValor: { ...tipografia.destaque, color: cores.texto, fontVariant: ['tabular-nums'] },
  semMeta: { ...tipografia.corpoSecundario, color: cores.textoSecundario, paddingHorizontal: 2 },
  grafico: { height: ALTURA_GRAFICO + 18, flexDirection: 'row', alignItems: 'flex-end', gap: espaco.sm, marginTop: espaco.xs },
  linhaMeta: { position: 'absolute', left: 0, right: 0, height: 0, borderTopWidth: 1.5, borderStyle: 'dashed', borderTopColor: cores.acentoEscuro },
  coluna: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3 },
  colunaValor: { fontSize: 10.5, fontWeight: '700', color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  barra: { alignSelf: 'stretch', borderTopLeftRadius: raio.sm, borderTopRightRadius: raio.sm },
  eixo: { flexDirection: 'row', gap: espaco.sm },
  eixoTexto: { flex: 1, textAlign: 'center', fontSize: 11, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  atalhos: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  atalho: { flexBasis: '30%', flexGrow: 1, alignItems: 'center', gap: espaco.xs, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, paddingVertical: espaco.md, paddingHorizontal: espaco.xs },
  atalhoIcone: { width: 40, height: 40, borderRadius: raio.md, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  atalhoTitulo: { ...tipografia.legenda, fontSize: 12.5, color: cores.texto },
  secaoTopo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 2 },
  secaoTitulo: { ...tipografia.subtitulo, color: cores.texto },
  secaoAcao: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
  lista: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, overflow: 'hidden' },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.md },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  bola: { width: 10, height: 10, borderRadius: 5 },
  linhaTitulo: { ...tipografia.destaque, fontSize: 14.5, color: cores.texto },
  linhaSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  tag: { paddingHorizontal: espaco.sm, paddingVertical: 3, borderRadius: raio.pill },
  tagTexto: { fontSize: 11, fontWeight: '700' },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.lg },
  semInternet: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start', padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.acentoClaro },
  semInternetTexto: { flex: 1, fontSize: 12.5, color: cores.acentoTexto },
});
