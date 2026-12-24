import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type NavigationProp, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Trilho } from '../../components/BarraMeta';
import { CartaoAssistente, useAssistenteDisponivel } from '../../components/inicio/CartaoAssistente';
import { buscarInicioSupervisor, type AutorizacaoPendente } from '../../lib/api/equipeVendas';
import { useAuth } from '../../lib/auth/AuthContext';
import { diasUteis } from '../../lib/metas';
import { haQuanto } from '../../lib/modoSupervisor';
import { useEstaOnline } from '../../lib/network';
import { formatarMoeda, podeTirarPedido } from '../../lib/pedidoVenda';
import { useContadorNotificacoes } from '../../lib/useNotificacoes';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { MainTabsParamList } from '../../navigation/MainTabs';
import type { NavegacaoSupervisor } from '../../navigation/rotasSupervisor';
import { cores, espaco, raio, tipografia } from '../../theme';
import { AvisoSemInternet } from './comum';
import { textoDaFalha } from '../../lib/api/rotaAusente';

type Icone = keyof typeof MaterialCommunityIcons.glyphMap;

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Resumo de uma autorização na lista "Esperando você". */
export function resumoAutorizacao(a: AutorizacaoPendente): { titulo: string; sub: string } {
  const abaixo = a.motivos.find((m) => m.tipo === 'PRECO_ABAIXO_MINIMO');
  const motivo = abaixo ? 'Preço abaixo do mínimo' : (a.motivos[0]?.descricao ?? 'Autorização');
  const itens = abaixo ? abaixo.itens.length : a.itens;
  const numero = a.numero ? `pedido ${a.numero}` : 'pedido';
  return {
    titulo: `${motivo} · ${a.cliente.fantasia ?? 'Cliente'}`,
    sub: `${a.vendedor.nome ?? 'Vendedor'} · ${numero} · ${itens} ${itens === 1 ? 'item' : 'itens'}`,
  };
}

// Início do supervisor (docs/149, decisão 4 do protótipo V2 "InicioSupervisor"). Aparece para quem
// tem pedidos_venda.aprovar no app de vendas, sem barra de abas: tudo parte dos atalhos. Mostra só a
// equipe (a carteira do gestor, docs/127). Quem também vende abre a própria carteira em "Minha carteira".
export function InicioSupervisorScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<NavegacaoSupervisor>>();
  const abas = useNavigation<NavigationProp<MainTabsParamList>>();
  const insets = useSafeAreaInsets();
  const { usuario } = useAuth();
  const online = useEstaOnline();
  const query = useQuery({ queryKey: ['equipe-vendas', 'inicio'], queryFn: buscarInicioSupervisor, retry: false });
  // Sino (Praxis #602): só as não lidas da central; a tela mostra o feed antigo se a API não tiver a central.
  const notificacoes = useContadorNotificacoes();
  const naoLidas = typeof notificacoes.data === 'number' ? notificacoes.data : 0;
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch, notificacoes.refetch);

  const agora = new Date();
  const dados = query.data;
  const primeiroNome = (usuario?.nome ?? '').split(' ')[0];
  const saudacao = agora.getHours() < 12 ? 'Bom dia' : agora.getHours() < 18 ? 'Boa tarde' : 'Boa noite';
  const dias = dados ? diasUteis(dados.periodo, agora, dados.feriados) : null;
  const n = dados?.equipe.vendedores ?? 0;
  const semEquipe = !!dados && n === 0 && dados.contadores.autorizacoes === 0;
  const vende = podeTirarPedido(usuario);
  // Assistente da equipe (docs/198 §2): só com ASSISTENTE_SUPERVISOR e a IA ligados e a equipe definida.
  const assistente = useAssistenteDisponivel('equipe');

  return (
    <View style={s.tela}>
      <StatusBar style="light" />
      <View style={[s.topo, { paddingTop: insets.top + espaco.sm }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.data} numberOfLines={1}>
            Supervisor{dados ? ` · ${n} ${n === 1 ? 'vendedor' : 'vendedores'} na equipe` : ''}
          </Text>
          <Text style={s.ola} numberOfLines={1}>
            {saudacao}
            {primeiroNome ? `, ${primeiroNome}` : ''}
          </Text>
        </View>
        <BotaoTopo icone="account-circle-outline" rotulo="Perfil" onPress={() => abas.navigate('Perfil')} />
        <BotaoTopo
          icone="bell-outline"
          rotulo={naoLidas ? `Notificações: ${naoLidas} não lidas` : 'Notificações'}
          onPress={() => abas.navigate('Historico', { screen: 'Notificacoes' })}
          contador={naoLidas}
        />
      </View>

      <ScrollView contentContainerStyle={[s.corpo, { paddingBottom: insets.bottom + espaco.xl }]} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {!online && <AvisoSemInternet texto="Sem internet agora. Os números são os da última vez que o aparelho buscou; aprovar e recusar voltam com a conexão." />}
        {query.isError && !dados && <Text style={s.vazio}>{textoDaFalha(query.error, 'Não foi possível buscar os números da equipe. Puxe para baixo para tentar de novo.')}</Text>}

        {dados && !semEquipe && (
          <View style={s.cartao}>
            <View style={s.linhaEntre}>
              <Text style={s.rotulo}>
                Equipe em {MESES[Number(dados.periodo.slice(5, 7)) - 1]} · {n} {n === 1 ? 'vendedor' : 'vendedores'}
              </Text>
              {dados.mes.percentual_meta !== null && <Text style={s.pct}>{Math.round(dados.mes.percentual_meta)}%</Text>}
            </View>
            <View style={s.linhaBase}>
              <Text style={s.valorGrande}>{formatarMoeda(dados.mes.vendido)}</Text>
              <Text style={s.de}>{dados.mes.meta_valor !== null ? `de ${formatarMoeda(dados.mes.meta_valor)}` : 'sem meta cadastrada no mês'}</Text>
            </View>
            {dados.mes.meta_valor !== null && (
              <Trilho
                pct={Math.min(100, dados.mes.percentual_meta ?? 0)}
                ritmo={dias?.aberto ? dias.ritmo : null}
                cor={cores.primaria}
                fundo={cores.primariaMedia}
                corRitmo={cores.ticket}
                altura={10}
              />
            )}
            <View style={s.tres}>
              <Numero rotulo="Hoje" valor={formatarMoeda(dados.vendido_hoje)} />
              <Numero rotulo="Ticket médio" valor={dados.mes.ticket_medio !== null ? formatarMoeda(dados.mes.ticket_medio) : '—'} />
              <Numero rotulo="Positivação" valor={dados.mes.positivacao_pct !== null ? `${Math.round(dados.mes.positivacao_pct)}%` : '—'} />
            </View>
          </View>
        )}

        {semEquipe && (
          <View style={s.cartao}>
            <Text style={s.semEquipeTitulo}>Nenhum vendedor na sua equipe ainda</Text>
            <Text style={s.semEquipeTexto}>
              Quando houver vendedores com pedido ou meta {dados?.equipe.com_carteira ? 'na sua carteira' : 'na empresa'}, a meta da equipe, o ranking e as autorizações aparecem aqui.
            </Text>
          </View>
        )}

        {assistente && (
          <CartaoAssistente escopo="equipe" onAbrir={(pergunta) => navigation.navigate('Assistente', { escopo: 'equipe', ...(pergunta ? { pergunta } : {}) })} />
        )}

        <View style={s.atalhos} accessibilityLabel="Atalhos">
          <Atalho icone="shield-check-outline" titulo="Autorizações" contador={dados?.contadores.autorizacoes} corContador={cores.acentoEscuro} onPress={() => navigation.navigate('Autorizacoes')} />
          <Atalho icone="account-group-outline" titulo="Equipe" onPress={() => navigation.navigate('Equipe')} />
          <Atalho icone="content-cut" titulo="Cortes e bloqueios" contador={dados?.contadores.cortes} corContador={cores.erro} onPress={() => navigation.navigate('CortesEquipe')} />
          {/* Relatórios (docs/148) e Mapa (docs/151) mostram os números e os clientes de quem consulta, não da equipe:
              por isso só aparecem para quem também vende. A versão da equipe fica para depois (docs/149). */}
          {vende && <Atalho icone="chart-bar" titulo="Relatórios" onPress={() => navigation.navigate('Relatorios')} />}
          {vende && <Atalho icone="map-outline" titulo="Mapa" onPress={() => navigation.navigate('MapaClientes')} />}
          {vende && <Atalho icone="briefcase-outline" titulo="Minha carteira" onPress={() => navigation.navigate('Inicio')} />}
        </View>

        <View style={{ gap: espaco.sm }}>
          <View style={s.secaoTopo}>
            <Text style={s.secaoTitulo}>Esperando você</Text>
            <Pressable onPress={() => navigation.navigate('Autorizacoes')} hitSlop={8} accessibilityRole="button">
              <Text style={s.secaoAcao}>Ver autorizações</Text>
            </Pressable>
          </View>
          <View style={s.lista}>
            {!dados || dados.esperando.length === 0 ? (
              <Text style={s.vazio}>{dados ? 'Nenhum pedido esperando autorização.' : query.isLoading ? 'Carregando…' : 'Sem os dados agora.'}</Text>
            ) : (
              dados.esperando.map((a, i) => {
                const r = resumoAutorizacao(a);
                return (
                  <Pressable
                    key={a.id}
                    style={({ pressed }) => [s.linha, i > 0 && s.divisor, pressed && { backgroundColor: cores.fundo }]}
                    onPress={() => navigation.navigate('Autorizacoes')}
                    accessibilityRole="button"
                    accessibilityLabel={`${r.titulo}. ${r.sub}. ${haQuanto(a.solicitado_em)}`}
                  >
                    <View style={s.bola} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.linhaTitulo} numberOfLines={1}>
                        {r.titulo}
                      </Text>
                      <Text style={s.linhaSub} numberOfLines={1}>
                        {r.sub}
                      </Text>
                    </View>
                    <Text style={s.tempo}>{haQuanto(a.solicitado_em)}</Text>
                  </Pressable>
                );
              })
            )}
          </View>
        </View>

        <Text style={s.nota}>
          Este Início aparece para quem pode aprovar pedidos e mostra só a equipe {dados?.equipe.com_carteira ? 'da sua carteira' : 'da empresa'}.
          {vende ? ' Para emitir os seus pedidos, abra "Minha carteira".' : ''}
        </Text>
      </ScrollView>
    </View>
  );
}

function BotaoTopo({ icone, rotulo, onPress, contador }: { icone: Icone; rotulo: string; onPress: () => void; contador?: number }) {
  return (
    <Pressable style={({ pressed }) => [s.botaoTopo, pressed && { backgroundColor: cores.ticketChip }]} onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityLabel={rotulo}>
      <MaterialCommunityIcons name={icone} size={24} color={cores.ticketTexto} />
      {!!contador && (
        <View style={[s.contador, s.contadorSino]}>
          <Text style={s.contadorTexto}>{contador > 99 ? '99+' : contador}</Text>
        </View>
      )}
    </Pressable>
  );
}

function Numero({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Text style={s.miniRotulo}>{rotulo}</Text>
      <Text style={s.miniValor} numberOfLines={1} adjustsFontSizeToFit>
        {valor}
      </Text>
    </View>
  );
}

function Atalho({ icone, titulo, onPress, contador, corContador }: { icone: Icone; titulo: string; onPress: () => void; contador?: number; corContador?: string }) {
  return (
    <Pressable
      style={({ pressed }) => [s.atalho, pressed && { backgroundColor: cores.primariaClara, borderColor: cores.primariaMedia }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={contador ? `${titulo}: ${contador}` : titulo}
    >
      <View style={s.atalhoIcone}>
        <MaterialCommunityIcons name={icone} size={22} color={cores.primaria} />
        {!!contador && (
          <View style={[s.contador, { backgroundColor: corContador ?? cores.primaria }]}>
            <Text style={s.contadorTexto}>{contador > 99 ? '99+' : contador}</Text>
          </View>
        )}
      </View>
      <Text style={s.atalhoTitulo} numberOfLines={2}>
        {titulo}
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { backgroundColor: cores.ticket, paddingHorizontal: espaco.lg, paddingBottom: espaco.lg, flexDirection: 'row', alignItems: 'center', gap: espaco.xs },
  data: { ...tipografia.corpoSecundario, color: cores.ticketTextoSecundario },
  ola: { ...tipografia.tituloGrande, color: cores.ticketTexto },
  botaoTopo: { width: 44, height: 44, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center' },
  corpo: { padding: espaco.lg, gap: espaco.lg },
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.lg, gap: espaco.sm },
  linhaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: espaco.sm },
  linhaBase: { flexDirection: 'row', alignItems: 'baseline', gap: espaco.sm, flexWrap: 'wrap' },
  rotulo: { ...tipografia.rotulo, color: cores.textoSecundario, flexShrink: 1 },
  pct: { ...tipografia.subtitulo, color: cores.primaria, fontVariant: ['tabular-nums'] },
  valorGrande: { fontSize: 26, fontWeight: '800', letterSpacing: -0.6, color: cores.texto, fontVariant: ['tabular-nums'] },
  de: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  tres: { flexDirection: 'row', gap: espaco.md, marginTop: espaco.xs },
  miniRotulo: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  miniValor: { ...tipografia.destaque, color: cores.texto, fontVariant: ['tabular-nums'] },
  semEquipeTitulo: { ...tipografia.destaque, color: cores.texto },
  semEquipeTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  atalhos: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  atalho: { flexBasis: '30%', flexGrow: 1, alignItems: 'center', gap: espaco.xs, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, paddingVertical: espaco.md, paddingHorizontal: espaco.xs },
  atalhoIcone: { width: 40, height: 40, borderRadius: raio.md, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  atalhoTitulo: { ...tipografia.legenda, fontSize: 12.5, color: cores.texto, textAlign: 'center' },
  contador: { position: 'absolute', top: -6, right: -10, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: cores.fundoCard },
  contadorTexto: { fontSize: 10.5, fontWeight: '900', color: cores.branco },
  contadorSino: { top: 2, right: 0, backgroundColor: cores.erro, borderColor: cores.ticket },
  secaoTopo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 2 },
  secaoTitulo: { ...tipografia.subtitulo, color: cores.texto },
  secaoAcao: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
  lista: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, overflow: 'hidden' },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.md },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  bola: { width: 10, height: 10, borderRadius: 5, backgroundColor: cores.acento },
  linhaTitulo: { ...tipografia.destaque, fontSize: 14.5, color: cores.texto },
  linhaSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  tempo: { fontSize: 11.5, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.lg },
  nota: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, paddingHorizontal: 2 },
});
