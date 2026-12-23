import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { buscarNotificacoes, ehApiSemCentral, type FiltroNotificacoes, type Notificacao } from '../lib/api/notificacoes';
import { useAuth } from '../lib/auth/AuthContext';
import { desfazerLerTodas, enviarNotificacoesPendentes, listarAcoesLocais, registrarLerTodas, registrarLeitura } from '../lib/filaNotificacoes';
import { agruparPorDia, aplicarAcoesLocais, juntarPaginas, maisNova, type AcaoNotificacao } from '../lib/notificacoes';
import { abrirNotificacao } from '../lib/push';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import { ajustarContador, CHAVE_NOTIFICACOES, chaveConsultaContador, useContadorNotificacoes } from '../lib/useNotificacoes';
import type { HistoricoStackParamList } from '../navigation/HistoricoStack';
import { cores, espaco, raio } from '../theme';
import { FeedNotificacoesAntigo } from './notificacoes/FeedNotificacoesAntigo';

type Props = NativeStackScreenProps<HistoricoStackParamList, 'Notificacoes'>;

type Icone = keyof typeof MaterialCommunityIcons.glyphMap;

// Central de notificações (Praxis #602, protótipo aprovado). Uma caixa só para promotor, vendedor e
// supervisor: abas "Não lidas (n)" e "Todas"; a lida continua em "Todas" (sem o ponto, letra
// normal); separado por dia, mais nova em cima; "Carregar mais" de 30 em 30. Tocar abre o mesmo
// lugar do push (lib/destinoNotificacao.ts). "Marcar todas como lidas" e o toque longo (lida / não
// lida) têm "Desfazer" e funcionam sem internet (lib/filaNotificacoes.ts).
//
// API ainda sem a central (404): mostra o feed de antes (FeedNotificacoesAntigo).

const TEMPO_DESFAZER_MS = 6000;

interface Aviso {
  texto: string;
  desfazer?: () => void;
}

function chaveLista(usuarioId: string | undefined, filtro: FiltroNotificacoes) {
  return [CHAVE_NOTIFICACOES, 'lista', usuarioId, filtro] as const;
}

export function NotificacoesScreen({ navigation }: Props) {
  const { usuario } = useAuth();
  const usuarioId = usuario?.id;
  const queryClient = useQueryClient();
  const [filtro, setFiltro] = useState<FiltroNotificacoes>('nao_lidas');
  // O que a pessoa fez nesta tela: vale por cima do servidor até a tela fechar (a fila manda).
  const [acoesDaTela, setAcoesDaTela] = useState<AcaoNotificacao[]>([]);
  const [folha, setFolha] = useState<Notificacao | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const timerAviso = useRef<ReturnType<typeof setTimeout> | null>(null);

  const contador = useContadorNotificacoes();
  const lista = useInfiniteQuery({
    queryKey: chaveLista(usuarioId, filtro),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      if (!pageParam) {
        // Manda o que ficou na fila (sem esperar: rede lenta não segura a lista). O que ainda não
        // chegou ao servidor vale por cima da resposta, logo abaixo.
        void enviarNotificacoesPendentes(usuarioId!).catch(() => undefined);
      }
      const pagina = await buscarNotificacoes(usuarioId!, filtro, pageParam);
      const pendentes = await listarAcoesLocais(usuarioId!);
      return { ...pagina, notificacoes: aplicarAcoesLocais(pagina.notificacoes, pendentes) };
    },
    getNextPageParam: (ultima) => ultima.proximo_cursor ?? undefined,
    enabled: !!usuarioId,
    retry: false,
  });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(lista.refetch, contador.refetch);

  useEffect(() => () => {
    if (timerAviso.current) clearTimeout(timerAviso.current);
  }, []);

  const todas = useMemo(() => aplicarAcoesLocais(juntarPaginas(lista.data?.pages ?? []), acoesDaTela), [lista.data, acoesDaTela]);
  const visiveis = filtro === 'nao_lidas' ? todas.filter((n) => !n.lida) : todas;
  const secoes = useMemo(() => agruparPorDia(visiveis), [visiveis]);
  const primeira = lista.data?.pages[0];
  const naoLidas = typeof contador.data === 'number' ? contador.data : (primeira?.nao_lidas ?? 0);
  const retencao = primeira?.retencao_dias ?? 90;

  if (lista.isError && ehApiSemCentral(lista.error)) {
    return <FeedNotificacoesAntigo navigation={navigation} />;
  }

  function mostrarAviso(a: Aviso) {
    if (timerAviso.current) clearTimeout(timerAviso.current);
    setAviso(a);
    timerAviso.current = setTimeout(() => setAviso(null), TEMPO_DESFAZER_MS);
  }

  function aplicar(novas: AcaoNotificacao[]) {
    setAcoesDaTela((atuais) => [...atuais, ...novas]);
  }

  function marcar(n: Notificacao, lida: boolean, comDesfazer: boolean) {
    if (!usuarioId || n.lida === lida) return;
    const em = new Date().toISOString();
    aplicar([{ acao: lida ? 'LIDA' : 'NAO_LIDA', alvo: n.id, em }]);
    ajustarContador(queryClient, usuarioId, lida ? -1 : 1);
    void registrarLeitura(usuarioId, n.id, lida, em).catch(() => {});
    if (comDesfazer) {
      mostrarAviso({ texto: lida ? 'Marcada como lida' : 'Marcada como não lida', desfazer: () => marcar({ ...n, lida }, !lida, false) });
    }
  }

  function marcarTodas() {
    if (!usuarioId) return;
    const alvos = todas.filter((n) => !n.lida);
    const ate = maisNova(todas);
    if (!alvos.length || !ate) return;
    const em = new Date().toISOString();
    const antes = queryClient.getQueryData<number | null>(chaveConsultaContador(usuarioId));
    aplicar([{ acao: 'LER_TODAS', alvo: ate, em }]);
    // As carregadas na tela ficam lidas; as que chegaram depois do `ate` continuam.
    ajustarContador(queryClient, usuarioId, -(typeof antes === 'number' ? antes : alvos.length));
    void registrarLerTodas(usuarioId, ate, em).catch(() => {});
    const ids = alvos.map((n) => n.id);
    mostrarAviso({
      texto: alvos.length === 1 ? '1 notificação marcada como lida' : `${alvos.length} notificações marcadas como lidas`,
      desfazer: () => {
        const agora = new Date().toISOString();
        // Tira o "marcar todas" da tela: senão as que vierem no "Carregar mais" (mais velhas que o
        // `ate`) apareceriam lidas e sumiriam da aba "Não lidas", embora continuem não lidas.
        setAcoesDaTela((atuais) => [
          ...atuais.filter((a) => !(a.acao === 'LER_TODAS' && a.alvo === ate && a.em === em)),
          ...ids.map((id) => ({ acao: 'NAO_LIDA' as const, alvo: id, em: agora })),
        ]);
        if (typeof antes === 'number') ajustarContador(queryClient, usuarioId, antes);
        void desfazerLerTodas(usuarioId, ate, ids).catch(() => {});
      },
    });
  }

  async function abrir(n: Notificacao) {
    setFolha(null);
    marcar(n, true, false);
    const abriu = await abrirNotificacao(n.dados).catch(() => false);
    if (!abriu) mostrarAviso({ texto: 'Este aviso não tem outra tela para abrir.' });
  }

  function trocarFiltro(f: FiltroNotificacoes) {
    setFiltro(f);
  }

  const carregando = lista.isLoading;
  const temMais = !!lista.hasNextPage;

  return (
    <View style={s.tela}>
      <View style={s.abas} accessibilityRole="tablist">
        {(
          [
            ['nao_lidas', `Não lidas (${naoLidas > 99 ? '99+' : naoLidas})`],
            ['todas', 'Todas'],
          ] as const
        ).map(([f, rotulo]) => {
          const ativo = filtro === f;
          return (
            <Pressable key={f} style={[s.aba, ativo && s.abaAtiva]} onPress={() => trocarFiltro(f)} accessibilityRole="tab" accessibilityState={{ selected: ativo }}>
              <Text style={[s.abaTexto, ativo && s.abaTextoAtivo]}>{rotulo}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={s.barra}>
        <Text style={s.barraTexto}>{filtro === 'todas' ? 'Lidas e não lidas' : naoLidas ? `${naoLidas} para ver` : ''}</Text>
        <Pressable onPress={marcarTodas} disabled={!todas.some((n) => !n.lida)} accessibilityRole="button" hitSlop={8}>
          <Text style={[s.link, !todas.some((n) => !n.lida) && s.linkDesligado]}>Marcar todas como lidas</Text>
        </Pressable>
      </View>

      {carregando ? (
        <View style={s.centro}>
          <ActivityIndicator color={cores.primaria} />
        </View>
      ) : lista.isError && !lista.data ? (
        <View style={s.centro}>
          <Text style={s.vazioTexto}>Não foi possível carregar agora. Verifique a conexão.</Text>
        </View>
      ) : (
        <SectionList
          sections={secoes}
          keyExtractor={(n) => n.id}
          contentContainerStyle={s.lista}
          stickySectionHeadersEnabled={false}
          refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}
          renderSectionHeader={({ section }) => <Text style={s.tituloSecao}>{section.titulo}</Text>}
          renderItem={({ item }) => <ItemNotificacao n={item} onPress={() => void abrir(item)} onLongPress={() => setFolha(item)} />}
          ListEmptyComponent={
            filtro === 'nao_lidas' ? (
              <View style={s.centro}>
                <View style={s.circulo}>
                  <MaterialCommunityIcons name="check" size={34} color={cores.sucesso} />
                </View>
                <Text style={s.vazioTitulo}>Tudo em dia</Text>
                <Text style={s.vazioTexto}>{'Você não tem notificação nova.\nAs que já leu continuam em "Todas".'}</Text>
                <Pressable style={s.botao} onPress={() => trocarFiltro('todas')} accessibilityRole="button">
                  <Text style={s.botaoTexto}>Ver todas</Text>
                </Pressable>
              </View>
            ) : (
              <View style={s.centro}>
                <Text style={s.vazioTitulo}>Nada por aqui</Text>
                <Text style={s.vazioTexto}>{`Nenhuma notificação nos últimos ${retencao} dias.`}</Text>
              </View>
            )
          }
          ListFooterComponent={
            visiveis.length === 0 ? null : temMais ? (
              <Pressable style={s.carregarMais} onPress={() => void lista.fetchNextPage()} disabled={lista.isFetchingNextPage} accessibilityRole="button">
                <Text style={s.carregarMaisTexto}>{lista.isFetchingNextPage ? 'Carregando...' : 'Carregar mais'}</Text>
              </Pressable>
            ) : filtro === 'todas' ? (
              <View style={s.fim}>
                <Text style={s.fimTitulo}>{`Você viu tudo dos últimos ${retencao} dias`}</Text>
                <Text style={s.fimTexto}>As mais antigas são apagadas sozinhas.</Text>
              </View>
            ) : null
          }
        />
      )}

      {aviso && (
        <View style={s.snackbar} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Text style={s.snackTexto}>{aviso.texto}</Text>
          {aviso.desfazer && (
            <Pressable
              onPress={() => {
                aviso.desfazer?.();
                setAviso(null);
              }}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={s.snackDesfazer}>Desfazer</Text>
            </Pressable>
          )}
        </View>
      )}

      <Modal visible={!!folha} transparent animationType="fade" onRequestClose={() => setFolha(null)}>
        <Pressable style={s.veu} onPress={() => setFolha(null)} accessibilityLabel="Fechar" />
        {folha && (
          <View style={s.folha} accessibilityViewIsModal>
            <View style={s.alca} />
            <Text style={s.folhaPrevia} numberOfLines={2}>
              {folha.titulo}
            </Text>
            <Pressable
              style={({ pressed }) => [s.opcao, pressed && s.opcaoPressionada]}
              onPress={() => {
                const n = folha;
                setFolha(null);
                marcar(n, !n.lida, true);
              }}
              accessibilityRole="button"
            >
              <MaterialCommunityIcons name={folha.lida ? 'circle' : 'check'} size={folha.lida ? 14 : 22} color={folha.lida ? cores.primaria : cores.textoSecundario} style={s.opcaoIcone} />
              <Text style={s.opcaoTexto}>{folha.lida ? 'Marcar como não lida' : 'Marcar como lida'}</Text>
            </Pressable>
            <Pressable style={({ pressed }) => [s.opcao, pressed && s.opcaoPressionada]} onPress={() => void abrir(folha)} accessibilityRole="button">
              <MaterialCommunityIcons name="open-in-new" size={22} color={cores.textoSecundario} style={s.opcaoIcone} />
              <Text style={s.opcaoTexto}>Abrir</Text>
            </Pressable>
          </View>
        )}
      </Modal>
    </View>
  );
}

/** Ícone e cores por tipo — mesmas famílias do protótipo, só com os tokens do tema. */
export function aparencia(n: Pick<Notificacao, 'tipo' | 'dados'> & { dados: { situacao?: string } }): { icone: Icone; fundo: string; cor: string } {
  switch (n.tipo) {
    case 'comentario':
      return { icone: 'comment-text-outline', fundo: cores.primariaClara, cor: cores.primariaEscura };
    case 'pedido':
      return n.dados.situacao === 'ENTREGUE'
        ? { icone: 'package-variant-closed-check', fundo: cores.sucessoFundo, cor: cores.sucesso }
        : { icone: 'truck-delivery-outline', fundo: cores.primariaClara, cor: cores.primaria };
    case 'comunicado':
      return { icone: 'bullhorn-outline', fundo: cores.acentoMedio, cor: cores.acentoEscuro };
    case 'ruptura_loja':
      return { icone: 'alert-outline', fundo: cores.erroFundo, cor: cores.erro };
    case 'acao_plano':
      return { icone: 'clipboard-clock-outline', fundo: cores.acentoClaro, cor: cores.acentoEscuro };
    case 'correcao_localizacao':
      return { icone: 'map-marker-outline', fundo: cores.divisor, cor: cores.texto };
    // docs/192: avisos entre vendedor e supervisor.
    case 'autorizacao_pedido':
      return { icone: 'shield-account-outline', fundo: cores.primariaClara, cor: cores.primariaEscura };
    case 'autorizacao_decidida':
    case 'cliente_novo_decidido':
    case 'limite_decidido':
      return n.dados.situacao === 'RECUSADO'
        ? { icone: 'close-circle-outline', fundo: cores.erroFundo, cor: cores.erro }
        : n.dados.situacao === 'CORRECAO_PEDIDA'
          ? { icone: 'pencil-outline', fundo: cores.acentoMedio, cor: cores.acentoEscuro }
          : { icone: 'check-circle-outline', fundo: cores.sucessoFundo, cor: cores.sucesso };
    case 'desafio_batido':
    case 'liga_subiu':
      return { icone: 'trophy-outline', fundo: cores.acentoClaro, cor: cores.acentoEscuro };
    case 'saida_detectada':
    case 'visita_finalizada_automaticamente':
      return { icone: 'store-clock-outline', fundo: cores.primariaClara, cor: cores.primariaEscura };
    default:
      return { icone: 'bell-outline', fundo: cores.divisor, cor: cores.textoSecundario };
  }
}

function hora(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function ItemNotificacao({ n, onPress, onLongPress }: { n: Notificacao; onPress: () => void; onLongPress: () => void }) {
  const a = aparencia(n as Notificacao & { dados: { situacao?: string } });
  return (
    <Pressable
      style={({ pressed }) => [s.item, !n.lida && s.itemNaoLida, pressed && s.itemPressionado]}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={450}
      accessibilityRole="button"
      accessibilityLabel={`${n.lida ? '' : 'Não lida. '}${n.titulo}`}
      accessibilityHint="Toque e segure para marcar como lida ou não lida"
    >
      <View style={[s.icone, { backgroundColor: a.fundo }]}>
        <MaterialCommunityIcons name={a.icone} size={22} color={a.cor} />
      </View>
      <View style={s.conteudo}>
        <View style={s.linhaTopo}>
          <Text style={[s.titulo, !n.lida && s.tituloNaoLida]} numberOfLines={2}>
            {n.titulo}
          </Text>
          <Text style={s.quando}>{hora(n.em)}</Text>
        </View>
        {!!n.corpo && (
          <Text style={s.corpo} numberOfLines={3}>
            {n.corpo}
          </Text>
        )}
        {n.falta_confirmar && (
          <View style={s.tag}>
            <Text style={s.tagTexto}>Falta confirmar a leitura</Text>
          </View>
        )}
      </View>
      {n.lida ? <View style={s.semPonto} /> : <View style={s.ponto} accessibilityElementsHidden importantForAccessibility="no" />}
    </Pressable>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  abas: { flexDirection: 'row', backgroundColor: cores.fundoCard, borderBottomWidth: 1, borderBottomColor: cores.borda },
  aba: { flex: 1, alignItems: 'center', paddingVertical: espaco.md, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  abaAtiva: { borderBottomColor: cores.primaria },
  abaTexto: { fontSize: 14, fontWeight: '600', color: cores.textoSecundario },
  abaTextoAtivo: { color: cores.primaria },
  barra: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: espaco.md, paddingVertical: espaco.sm },
  barraTexto: { fontSize: 13, color: cores.textoSecundario },
  link: { fontSize: 14, fontWeight: '600', color: cores.primaria },
  linkDesligado: { color: cores.textoTerciario },
  lista: { flexGrow: 1, paddingHorizontal: espaco.sm, paddingBottom: espaco.xxl },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: espaco.xl, paddingTop: espaco.xxl, gap: espaco.sm },
  circulo: { width: 64, height: 64, borderRadius: 32, backgroundColor: cores.sucessoFundo, alignItems: 'center', justifyContent: 'center' },
  vazioTitulo: { fontSize: 16, fontWeight: '700', color: cores.texto },
  vazioTexto: { fontSize: 14, color: cores.textoSecundario, textAlign: 'center', lineHeight: 20 },
  botao: { marginTop: espaco.sm, backgroundColor: cores.primaria, borderRadius: raio.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.sm },
  botaoTexto: { color: cores.onPrimaria, fontWeight: '700', fontSize: 14 },
  tituloSecao: {
    fontSize: 12,
    fontWeight: '700',
    color: cores.textoSecundario,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    paddingHorizontal: espaco.sm,
    paddingTop: espaco.md,
    paddingBottom: espaco.xs,
  },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm, padding: espaco.md, borderRadius: raio.lg, minHeight: 56 },
  itemNaoLida: { backgroundColor: cores.fundoCard },
  itemPressionado: { backgroundColor: cores.primariaClara },
  icone: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  conteudo: { flex: 1, gap: 2 },
  linhaTopo: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  titulo: { flex: 1, fontSize: 14, color: cores.texto, lineHeight: 19, fontWeight: '400' },
  tituloNaoLida: { fontWeight: '700' },
  quando: { fontSize: 12, color: cores.textoTerciario, marginTop: 1 },
  corpo: { fontSize: 13, color: cores.textoSecundario, lineHeight: 18 },
  tag: { alignSelf: 'flex-start', marginTop: espaco.xs, backgroundColor: cores.acentoClaro, borderColor: cores.acentoBorda, borderWidth: 1, borderRadius: raio.sm, paddingHorizontal: espaco.sm, paddingVertical: 2 },
  tagTexto: { fontSize: 12, fontWeight: '600', color: cores.acentoTexto },
  ponto: { width: 10, height: 10, borderRadius: 5, backgroundColor: cores.primaria, marginTop: 5 },
  semPonto: { width: 10 },
  carregarMais: { alignSelf: 'center', marginTop: espaco.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.sm, borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda },
  carregarMaisTexto: { fontSize: 14, fontWeight: '600', color: cores.primaria },
  fim: { alignItems: 'center', paddingVertical: espaco.lg, gap: 2 },
  fimTitulo: { fontSize: 13, fontWeight: '600', color: cores.textoSecundario },
  fimTexto: { fontSize: 12, color: cores.textoTerciario },
  snackbar: {
    position: 'absolute',
    left: espaco.md,
    right: espaco.md,
    bottom: espaco.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: espaco.md,
    backgroundColor: cores.texto,
    borderRadius: raio.md,
    paddingHorizontal: espaco.md,
    paddingVertical: espaco.md,
  },
  snackTexto: { flex: 1, color: cores.branco, fontSize: 14 },
  snackDesfazer: { color: cores.primariaBorda, fontSize: 14, fontWeight: '700' },
  veu: { flex: 1, backgroundColor: cores.veu },
  folha: { backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.lg, borderTopRightRadius: raio.lg, paddingBottom: espaco.xl, paddingTop: espaco.sm },
  alca: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: cores.bordaForte, marginBottom: espaco.sm },
  folhaPrevia: { fontSize: 13, color: cores.textoSecundario, paddingHorizontal: espaco.lg, paddingBottom: espaco.sm },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.md, minHeight: 52 },
  opcaoPressionada: { backgroundColor: cores.fundo },
  opcaoIcone: { width: 22, textAlign: 'center' },
  opcaoTexto: { fontSize: 15, color: cores.texto },
});
