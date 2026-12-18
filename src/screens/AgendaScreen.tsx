import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type NavigationProp, useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BotaoNotificacoes } from '../components/BotaoNotificacoes';
import { FaixaSaidaDetectada } from '../components/FaixaSaidaDetectada';
import { obterUltimaSincronizacao } from '../lib/db/database';
import { listarOrdensServicoAgenda } from '../lib/api/ordensServico';
import {
  buscarPromotorVeAgendaOutrosDias,
  buscarRoteiroPorSequencia,
  lerPromotorVeAgendaOutrosDiasDoCache,
  promotorVeAgendaOutrosDiasConhecido,
} from '../lib/api/parametros';
import { janelaAgenda } from '../lib/prazoAgenda';
import { buscarAgendaPrevista, type VisitaPrevista } from '../lib/api/agendaPrevista';
import { ddmm, inicioDaSemana, ordensDoDia, rotuloDoDia, somarDias, tipoDoDia } from '../lib/agendaDias';
import { FaixaSemana, type MarcaDia } from '../components/FaixaSemana';
import { buscarPontuacaoHoje } from '../lib/api/xp';
import { formatarXp, xpVisivel } from '../lib/xp';
import { planogramaLigado } from '../lib/planograma';
import { entradaMaterial } from '../lib/materialApoio';
import { useMaterialApoio } from '../lib/useMaterialApoio';
import { buscarPontoVenda, listarPontosVenda } from '../lib/api/pontosVenda';
import { useAuth } from '../lib/auth/AuthContext';
import { useEstaOnline } from '../lib/network';
import { usePendenciasEnvio } from '../lib/useFilaEnvioAtualizada';
import { buscarVisitaEmAndamento } from '../lib/visitaLocal';
import { aplicarConclusoesLocais, useOsConcluidasLocal } from '../lib/osConcluida';
import { useSelosEnvio, visitaParaAbrirDoCompromisso, type SeloEnvio } from '../lib/statusEnvioVisita';
import { SeloEnvioVisita } from '../components/SeloEnvioVisita';
import { BlocoMinhasAcoes } from '../components/inicio/BlocoMinhasAcoes';
import type { AgendaStackParamList } from '../navigation/AgendaStack';
import type { MainTabsParamList } from '../navigation/MainTabs';
import type { OrdemServico, StatusOrdemServico } from '../types/api';
import { amber, cores, espaco, primaria, neutro, raio, sombraCard, tipografia, verde, vermelho } from '../theme';
import { antesDaVez, compararRoteiro, exigeSequencia, filaDoDia, mensagemAntesDaVez } from '../lib/rotaObrigatoria';
import { BlocoReposicaoRota, CartaoDestaqueReposicao } from '../components/reposicao/ReposicaoRota';
import { abertasDaLoja, destaquesDaRota, type ReposicaoNaTela } from '../lib/reposicao';
import { useReposicoes } from '../lib/useReposicoes';

type Props = NativeStackScreenProps<AgendaStackParamList, 'AgendaLista'>;


interface Grupo {
  titulo: string;
  itens: OrdemServico[];
}

function agrupar(ordensServico: OrdemServico[], porSequencia: boolean): Grupo[] {
  const ordenados = [...ordensServico].sort((a, b) => a.prazo_fim.localeCompare(b.prazo_fim));
  // Por sequência (ROTEIRO_ORDEM), cada dia na ordem do roteiro: 1ª, 2ª, 3ª loja.
  if (porSequencia) {
    ordenados.sort((a, b) => {
      const dia = a.prazo_fim.slice(0, 10);
      return dia.localeCompare(b.prazo_fim.slice(0, 10)) || compararRoteiro(dia, true)(a, b);
    });
  }
  return ordenados.length > 0 ? [{ titulo: 'dia', itens: ordenados }] : [];
}

/** Bolinha do dia na faixa da semana (tarefa #308). */
function marcaDaOs(os: OrdemServico, passado: boolean): MarcaDia {
  if (os.status === 'CONCLUIDA') return 'feita';
  if (os.status === 'EM_ANDAMENTO') return 'andamento';
  return passado && os.status === 'PENDENTE' ? 'nao_realizada' : 'prevista';
}

const STATUS_INFO: Record<StatusOrdemServico, { label: string; cor: string } | null> = {
  PENDENTE: null, // sem selo — só o quadrado colorido, item futuro normal
  EM_ANDAMENTO: { label: 'Em andamento', cor: primaria[600] },
  CONCLUIDA: { label: 'Realizada', cor: verde[600] },
  CANCELADA: { label: 'Cancelada', cor: neutro[500] },
  AGUARDANDO_APROVACAO: { label: 'Aguardando aprovação', cor: amber[600] },
  REAGENDAMENTO_SOLICITADO: { label: 'Reagendamento solicitado', cor: amber[600] },
  CANCELAMENTO_SOLICITADO: { label: 'Cancelamento solicitado', cor: amber[600] },
};

// "Atrasada" nunca é gravado — é PENDENTE + prazo_fim no passado, calculado aqui na exibição,
// mesmo padrão do admin web. Ver docs/07-ORDEM-DE-SERVICO.md.
function statusExibicao(os: OrdemServico): { label: string; cor: string } | null {
  if (os.status === 'PENDENTE' && os.prazo_fim < new Date().toISOString()) {
    return { label: 'Atrasada', cor: vermelho[600] };
  }
  return STATUS_INFO[os.status];
}

function saudacao(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

function iniciaisDe(nome: string): string {
  return nome
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}

// Prazo de hoje pro chip "em X min"/"atrasada há X min" do card de destaque — usa o horário
// combinado com a data de hoje quando existe (mais preciso que o prazo_fim, que é o fim da
// janela do dia inteiro), senão cai pro próprio prazo_fim.
function alvoDoCompromisso(os: OrdemServico): Date {
  if (os.horario_previsto) {
    const [h, m] = os.horario_previsto.split(':').map(Number);
    const d = new Date();
    d.setHours(h, m, 0, 0);
    return d;
  }
  return new Date(os.prazo_fim);
}

function tempoRelativo(alvo: Date): { label: string; atrasado: boolean } {
  const diffMin = Math.round((alvo.getTime() - Date.now()) / 60_000);
  if (diffMin < -1) {
    const min = -diffMin;
    return { label: min < 60 ? `atrasada há ${min} min` : `atrasada há ${Math.floor(min / 60)}h`, atrasado: true };
  }
  if (diffMin <= 1) return { label: 'agora', atrasado: false };
  return { label: diffMin < 60 ? `em ${diffMin} min` : `em ${Math.floor(diffMin / 60)}h`, atrasado: false };
}

// docs/13-AGENDA-MOBILE-E-AUTONOMIA.md — painel do dia (saudação, sincronização, próxima visita
// em destaque, progresso do dia, atalhos) seguido da lista Hoje/Semana (Realizada, Atrasada,
// Aguardando aprovação, ou só o quadrado colorido pra pendente futura). Visual: protótipo Claude
// Design "Home.dc.html" (índigo/âmbar) — ver docs/Trade.mobile app review-handoff.
export function AgendaScreen({ navigation }: Props) {
  const { usuario } = useAuth();
  const online = useEstaOnline();
  const envio = usePendenciasEnvio(usuario?.id);
  // Selo da fila local por OS (docs/110): "Salva no celular", "Enviando", "✓ Enviada", "Não enviada".
  const selos = useSelosEnvio(usuario?.id);
  // Header nativo desligado nesta tela (ver AgendaStack.tsx) — sem ele, ninguém mais protege o
  // topo do notch/barra de status, então o cabeçalho próprio precisa do inset manualmente.
  const insets = useSafeAreaInsets();
  // Ordem do roteiro da empresa (ROTEIRO_ORDEM): por sequência ou, o padrão, por horário.
  const roteiroQuery = useQuery({ queryKey: ['parametros', 'roteiro-ordem'], queryFn: buscarRoteiroPorSequencia });
  const porSequencia = roteiroQuery.data ?? false;
  // Agenda de outros dias (PROMOTOR_VE_AGENDA_OUTROS_DIAS, tarefa #600): desligado = só hoje, sem a
  // faixa da semana. Enquanto a rede responde, vale o último valor lido nesta sessão ou o do cache do
  // aparelho (milissegundos), para a faixa não aparecer e sumir; sem nenhum dos dois, o padrão (ligado).
  const outrosDiasQuery = useQuery({
    queryKey: ['parametros', 'agenda-outros-dias'],
    queryFn: buscarPromotorVeAgendaOutrosDias,
    placeholderData: promotorVeAgendaOutrosDiasConhecido,
  });
  const outrosDiasCacheQuery = useQuery({
    queryKey: ['parametros', 'agenda-outros-dias', 'cache'],
    queryFn: lerPromotorVeAgendaOutrosDiasDoCache,
    staleTime: Infinity,
  });
  const outrosDiasSabido = outrosDiasQuery.data ?? outrosDiasCacheQuery.data ?? undefined;
  const outrosDias = outrosDiasSabido ?? true;
  // A semana e o roteiro previsto só são buscados quando já se sabe que estão ligados. Se o parâmetro
  // não veio (sem rede e sem cache, ou erro do servidor), vale o padrão: a faixa aparece e busca.
  const buscarOutrosDias = outrosDiasSabido === true || (outrosDiasSabido === undefined && outrosDiasQuery.isError);
  const buscarOutrosDiasRef = useRef(buscarOutrosDias);
  buscarOutrosDiasRef.current = buscarOutrosDias;
  const [ultimaSincronizacao, setUltimaSincronizacao] = useState<string | null>(null);

  // Recalculado a cada render: com o app aberto de um dia para o outro, "hoje" acompanha a data.
  const janela = janelaAgenda('hoje');
  const hoje = janela.prazoDe;
  // Agenda de outros dias (tarefa #308): o painel de cima segue sempre hoje; a faixa troca a lista.
  const [diaSel, setDiaSel] = useState(hoje);
  const [inicioSemana, setInicioSemana] = useState(() => inicioDaSemana(hoje));
  const fimSemana = somarDias(inicioSemana, 6);
  // Com o parâmetro desligado (mesmo que mude com o app aberto em outro dia), tudo segue hoje.
  const diaEfetivo = outrosDias ? diaSel : hoje;

  const agendaQuery = useQuery({
    queryKey: ['ordens-servico-agenda', janela],
    queryFn: () => listarOrdensServicoAgenda(janela),
  });

  // OS com checkout confirmado neste aparelho (docs/128 P1): aparece como Realizada enquanto a lista
  // do servidor (ou o cache dela) ainda a traz PENDENTE — antes o card voltava a oferecer o check-in,
  // inclusive depois de reiniciar o app. A marca não sai porque esta janela já mostra a conclusão (o
  // cache da outra janela e o das pendências podem seguir com a OS PENDENTE): sai em 7 dias ou quando
  // a rede a traz aberta de novo (comConferenciaDasConcluidasLocal). Relê a lista a cada resposta.
  const concluidasLocal = useOsConcluidasLocal(usuario?.id);
  const ordensAgenda = useMemo(() => aplicarConclusoesLocais(agendaQuery.data ?? [], concluidasLocal.ids), [agendaQuery.data, concluidasLocal.ids]);
  const { reler: relerConcluidasLocal } = concluidasLocal;
  useEffect(() => {
    if (agendaQuery.data) relerConcluidasLocal();
  }, [agendaQuery.data, relerConcluidasLocal]);

  // Semana visível na faixa: OS que já existem (passado, hoje, direcionamentos futuros) mais o
  // roteiro previsto dos dias que ainda não chegaram (as OS da agenda só nascem no dia).
  const semanaQuery = useQuery({
    queryKey: ['ordens-servico-agenda', { prazoDe: inicioSemana, prazoAte: fimSemana }],
    queryFn: () => listarOrdensServicoAgenda({ prazoDe: inicioSemana, prazoAte: fimSemana }),
    enabled: buscarOutrosDias,
  });
  const ordensSemana = useMemo(() => aplicarConclusoesLocais(semanaQuery.data ?? [], concluidasLocal.ids), [semanaQuery.data, concluidasLocal.ids]);
  const inicioPrevisto = inicioSemana > hoje ? inicioSemana : somarDias(hoje, 1);
  const previstaQuery = useQuery({
    queryKey: ['agenda-prevista', inicioPrevisto, fimSemana],
    queryFn: () => buscarAgendaPrevista(inicioPrevisto, fimSemana),
    enabled: buscarOutrosDias && inicioPrevisto <= fimSemana,
    retry: false,
  });
  const ordensDoDiaVisivel = useCallback(
    (dia: string) => (dia === hoje ? ordensAgenda : ordensDoDia(ordensSemana, dia)),
    [hoje, ordensAgenda, ordensSemana],
  );
  // Loja prevista que já virou OS naquele dia não aparece duas vezes.
  const previstasDoDia = useCallback(
    (dia: string, ordens: OrdemServico[]) =>
      dia <= hoje ? [] : (previstaQuery.data ?? []).filter((p) => p.data === dia && !ordens.some((os) => os.ponto_venda.id === p.ponto_venda.id)),
    [hoje, previstaQuery.data],
  );
  const marcas = useMemo(() => {
    const mapa = new Map<string, MarcaDia[]>();
    for (let i = 0; i < 7; i++) {
      const dia = somarDias(inicioSemana, i);
      const ordens = ordensDoDiaVisivel(dia).filter((os) => os.status !== 'CANCELADA');
      mapa.set(dia, [...ordens.map((os) => marcaDaOs(os, dia < hoje)), ...previstasDoDia(dia, ordens).map((): MarcaDia => 'prevista')]);
    }
    return mapa;
  }, [inicioSemana, hoje, ordensDoDiaVisivel, previstasDoDia]);

  function selecionarDia(dia: string) {
    setDiaSel(dia);
    setInicioSemana(inicioDaSemana(dia));
  }

  // Régua de XP (docs/88 §12.2): a agenda não muda de layout — só o XP de cada loja e uma linha
  // no "Progresso do dia". Sem sinal, mostra o possível (vem na OS) e esconde o ganho.
  const comXp = xpVisivel(usuario);
  const xpHojeQuery = useQuery({ queryKey: ['xp', 'hoje'], queryFn: buscarPontuacaoHoje, enabled: comXp, retry: false });
  const xpGanhoPorOs = useMemo(
    () => new Map((xpHojeQuery.data?.visitas ?? []).filter((v) => v.ganho !== null).map((v) => [v.ordem_servico_id, v.ganho as number])),
    [xpHojeQuery.data],
  );

  // Voltar pra aba Agenda sempre recarrega: a visita pode ter sido finalizada enquanto o promotor estava
  // em outra aba, e a lista guardada ainda mostraria "Em andamento". Também atualiza o horário de
  // sincronização mostrado no topo (lido do cache local, não pede rede — ver lib/db/database.ts).
  const { refetch: recarregarAgenda } = agendaQuery;
  const { refetch: recarregarSemana } = semanaQuery;
  const { refetch: recarregarXp } = xpHojeQuery;
  useFocusEffect(
    useCallback(() => {
      void recarregarAgenda();
      // Pela ref: saber o parâmetro depois de abrir não recarrega a agenda de novo (o enabled da
      // semana já busca).
      if (buscarOutrosDiasRef.current) void recarregarSemana();
      if (comXp) void recarregarXp();
      void obterUltimaSincronizacao().then(setUltimaSincronizacao);
    }, [recarregarAgenda, recarregarSemana, recarregarXp, comXp]),
  );

  // Precisa do PontoVenda inteiro (mapa/distância) pra abrir o check-in — OrdemServico só traz
  // um resumo do PDV. Reaproveita o cache já sincronizado pela aba Lojas.
  const pontosVendaQuery = useQuery({
    queryKey: ['pontos-venda', undefined],
    queryFn: () => listarPontosVenda(),
  });
  const pontosVendaPorId = useMemo(() => {
    const mapa = new Map((pontosVendaQuery.data?.pontos_venda ?? []).map((p) => [p.id, p]));
    return mapa;
  }, [pontosVendaQuery.data]);

  async function abrirCompromisso(os: OrdemServico) {
    // Visita desta OS ainda na fila (finalizada aguardando envio ou recusada, docs/110): abre ela.
    // Pela OS, não pela loja: duas visitas na mesma loja (uma recusada de outro dia + a do dia) abriam
    // a errada e o promotor não conseguia finalizar a do dia (docs/128).
    const visitaNaFila = visitaParaAbrirDoCompromisso(selos, os.id);
    if (visitaNaFila) {
      navigation.navigate('VisitaAndamento', { visitaLocalId: visitaNaFila });
      return;
    }
    // Já existe visita em andamento nesta loja? Vai direto pra ela — passar pelo check-in de novo
    // obrigava o promotor a "iniciar" outra vez algo que já estava aberto.
    const emAndamento = usuario ? await buscarVisitaEmAndamento(usuario.id) : null;
    if (emAndamento && emAndamento.pontoVenda.id === os.ponto_venda.id) {
      navigation.navigate('VisitaAndamento', { visitaLocalId: emAndamento.id });
      return;
    }

    // O mapa pode não ter a loja ainda (lista carregando no primeiro toque, ou uma loja nova
    // desde a última sincronização) — busca ela direto antes de desistir.
    let pontoVenda = pontosVendaPorId.get(os.ponto_venda.id);
    if (!pontoVenda) {
      pontoVenda = await buscarPontoVenda(os.ponto_venda.id).catch(() => undefined);
    }
    if (!pontoVenda) {
      Alert.alert(
        'PDV não encontrado',
        'Não achamos os dados completos deste ponto de venda no aparelho. Abra a aba "Lojas" pra sincronizar e tente de novo.',
      );
      return;
    }
    // O promotor tocou NESTE compromisso: o check-in resolve exatamente esta OS, nunca outra da loja.
    // Fora da vez (perfil que segue a sequência, docs/74), a loja abre só pra consulta.
    const antes = antesDaVez(os, fila);
    navigation.navigate('PontoVendaCheckin', {
      pontoVenda,
      ordemServico: os,
      ordemServicoEscolhida: true,
      foraDaVez: antes ? mensagemAntesDaVez(antes, porSequencia) : undefined,
    });
  }

  const tipoSel = tipoDoDia(diaEfetivo, hoje);
  const ordensSel = ordensDoDiaVisivel(diaEfetivo);
  const grupos = agrupar(ordensSel, porSequencia);
  const previstasSel = previstasDoDia(diaEfetivo, ordensSel);
  const carregandoDia = diaEfetivo !== hoje && semanaQuery.isLoading;

  // Dia passado é só consulta (tarefa #308): mostra o que aconteceu, sem abrir check-in.
  function mostrarPassada(os: OrdemServico) {
    const texto =
      os.status === 'CONCLUIDA'
        ? 'Visita realizada. Fotos e respostas ficam no Histórico.'
        : os.status === 'PENDENTE'
          ? 'O prazo venceu sem check-in. Ela aparece para o gestor em Visitas não realizadas.'
          : 'Dias passados são só para consulta.';
    Alert.alert(os.ponto_venda.fantasia, texto);
  }
  function mostrarPrevista(p: VisitaPrevista) {
    Alert.alert(p.ponto_venda.fantasia ?? 'Loja', `Prevista para ${ddmm(p.data)}. O check-in libera no dia da visita.`);
  }

  // Painel do dia — sempre sobre HOJE, qualquer que seja o dia escolhido na faixa (tarefa #308).
  const ordensDeHoje = ordensAgenda;
  // Sequência do dia (docs/74): só o primeiro da fila inicia; vazia pra quem não tem a marca.
  const fila = useMemo(
    () => (usuario && exigeSequencia(usuario) ? filaDoDia(ordensAgenda, usuario.id, hoje, porSequencia) : []),
    [ordensAgenda, usuario, hoje, porSequencia],
  );
  const proximaOS = useMemo(() => {
    const candidatas = ordensDeHoje.filter((os) => os.status === 'EM_ANDAMENTO' || os.status === 'PENDENTE');
    const emAndamento = candidatas.find((os) => os.status === 'EM_ANDAMENTO');
    if (emAndamento) return emAndamento;
    if (porSequencia) return [...candidatas].sort(compararRoteiro(hoje, true))[0] ?? null;
    return [...candidatas].sort((a, b) => alvoDoCompromisso(a).getTime() - alvoDoCompromisso(b).getTime())[0] ?? null;
  }, [ordensDeHoje, porSequencia, hoje]);
  const totalHoje = ordensDeHoje.filter((os) => os.status !== 'CANCELADA').length;
  const feitasHoje = ordensDeHoje.filter((os) => os.status === 'CONCLUIDA').length;
  const atrasadasHoje = ordensDeHoje.filter((os) => os.status === 'PENDENTE' && os.prazo_fim < new Date().toISOString()).length;
  const aFazerHoje = Math.max(0, totalHoje - feitasHoje - atrasadasHoje);
  const pctHoje = totalHoje > 0 ? Math.round((feitasHoje / totalHoje) * 100) : 0;

  const navegacaoAbas = navigation.getParent<NavigationProp<MainTabsParamList>>();

  // Material de apoio (tarefa #604): com o planograma desligado o atalho vira "Material" (com o selo
  // de novos e obrigatórios); com os dois ligados ele mora dentro da aba Planogramas.
  const material = useMaterialApoio();
  const entradaDoMaterial = entradaMaterial(usuario);
  const irParaMaterial = () =>
    entradaDoMaterial === 'aba'
      ? navegacaoAbas?.navigate('MaterialApoio', { screen: 'MaterialApoioLista' })
      : navegacaoAbas?.navigate('Planogramas', { screen: 'MaterialApoioLista' });

  // Reposição depois da entrega (docs/173 §2): bloco âmbar no card da loja e, no topo, as que não
  // estão na rota de hoje (visita extra e atrasada, que não some até alguém repor).
  const reposicoes = useReposicoes(usuario);
  const destaquesReposicao = useMemo(
    () => destaquesDaRota(reposicoes.lista, new Set(ordensDeHoje.map((os) => os.ponto_venda.id)), new Set(ordensDeHoje.map((os) => os.id))),
    [reposicoes.lista, ordensDeHoje],
  );
  async function abrirLojaDaReposicao(r: ReposicaoNaTela) {
    const os = ordensDeHoje.find((o) => o.id === r.ordem_servico_id);
    if (os) {
      await abrirCompromisso(os);
      return;
    }
    const pontoVenda = pontosVendaPorId.get(r.ponto_venda_id) ?? (await buscarPontoVenda(r.ponto_venda_id).catch(() => undefined));
    if (!pontoVenda) {
      Alert.alert('Loja não encontrada', 'Abra a aba "Lojas" pra sincronizar e tente de novo.');
      return;
    }
    navigation.navigate('PontoVendaCheckin', { pontoVenda });
  }

  return (
    <View style={styles.container}>
      {agendaQuery.isLoading ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={cores.primaria} />
        </View>
      ) : (
        <FlatList
          data={grupos}
          keyExtractor={(grupo) => grupo.titulo}
          contentContainerStyle={styles.listaConteudo}
          ListHeaderComponent={
            <>
              <View style={[styles.cabecalho, { paddingTop: insets.top + espaco.sm }]}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarTexto}>{usuario ? iniciaisDe(usuario.nome) : ''}</Text>
                </View>
                <View style={styles.cabecalhoTexto}>
                  <Text style={styles.dataHoje}>
                    {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
                  </Text>
                  <Text style={styles.saudacao} numberOfLines={1}>
                    {saudacao()}
                    {usuario ? `, ${usuario.nome.split(' ')[0]}` : ''}
                  </Text>
                </View>
                <BotaoNotificacoes />
              </View>

              <View style={styles.syncLinha}>
                {online && envio.pendentes > 0 ? (
                  // Ainda tem visita/registro no celular — não deixa o promotor achar que já foi
                  // (docs/51 Fase 3). A fila tenta de novo sozinha; a linha some quando esvaziar.
                  <View style={[styles.syncPill, styles.enviandoPill]}>
                    <ActivityIndicator size="small" color={amber[700]} />
                    <Text style={styles.enviandoTexto}>
                      {`Enviando ${envio.pendentes} ${envio.pendentes === 1 ? 'visita' : 'visitas'}`}
                      {envio.ultimaTentativaEm
                        ? ` · última tentativa ${new Date(envio.ultimaTentativaEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                        : ''}
                    </Text>
                  </View>
                ) : online ? (
                  <View style={styles.syncPill}>
                    <View style={styles.syncPonto} />
                    <Text style={styles.syncTexto}>
                      {ultimaSincronizacao
                        ? `Sincronizado às ${new Date(ultimaSincronizacao).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                        : 'Sincronizado'}
                    </Text>
                  </View>
                ) : null /* Sem internet: o aviso fica só na sincronização (Perfil), sem faixa aqui. */}
              </View>

              <FaixaSaidaDetectada
                usuarioId={usuario?.id}
                onFinalizar={(id) => navigation.navigate('VisitaAndamento', { visitaLocalId: id, abrirFinalizar: true })}
              />

              {proximaOS ? (
                <ProximaVisitaCard ordemServico={proximaOS} xp={comXp ? proximaOS.xp_previsto : null} onAbrir={() => void abrirCompromisso(proximaOS)} />
              ) : (
                totalHoje === 0 &&
                agendaQuery.isSuccess && (
                  <View style={styles.semCompromissoBox}>
                    <MaterialCommunityIcons name="calendar-check-outline" size={22} color={cores.textoTerciario} />
                    <Text style={styles.semCompromissoTexto}>Nada agendado pra hoje.</Text>
                  </View>
                )
              )}

              {destaquesReposicao.map((r) => (
                <CartaoDestaqueReposicao key={r.id} reposicao={r} onAbrir={() => void abrirLojaDaReposicao(r)} />
              ))}

              {/* docs/172: etapas de plano de ação com o promotor (some com PLANO_ACAO_NO_APP desligado). */}
              <BlocoMinhasAcoes
                estilo={styles.blocoAcoes}
                onAbrir={(acao) => navigation.navigate('AcaoDetalhe', { etapaId: acao.id })}
                onVerTodas={() => navigation.navigate('MinhasAcoes')}
              />

              {totalHoje > 0 && (
                <View style={styles.progressoCard}>
                  <View style={styles.progressoTopo}>
                    <Text style={styles.progressoTitulo}>Progresso do dia</Text>
                    <Text style={styles.progressoFracao}>
                      <Text style={styles.progressoFracaoNumero}>{feitasHoje}</Text> de {totalHoje} visitas
                    </Text>
                  </View>
                  <View style={styles.progressoTrilho}>
                    <View style={[styles.progressoPreenchido, { width: `${pctHoje}%` }]} />
                  </View>
                  <View style={styles.progressoLegenda}>
                    <LegendaItem cor={verde[600]} texto={`${feitasHoje} realizadas`} />
                    <LegendaItem cor={neutro[300]} texto={`${aFazerHoje} a fazer`} />
                    {atrasadasHoje > 0 && (
                      <LegendaItem cor={vermelho[600]} texto={`${atrasadasHoje} atrasada${atrasadasHoje > 1 ? 's' : ''}`} destaque />
                    )}
                  </View>
                  {comXp && (
                    <Pressable style={styles.progressoXp} onPress={() => navigation.getParent()?.navigate('Pontos')} accessibilityRole="button">
                      <MaterialCommunityIcons name="star-four-points-outline" size={16} color={amber[600]} />
                      <Text style={styles.progressoXpTexto}>
                        {xpHojeQuery.data ? `${formatarXp(xpHojeQuery.data.total)} XP hoje` : 'Sua pontuação'}
                      </Text>
                      <Text style={styles.progressoXpLink}>Ver pontuação ›</Text>
                    </Pressable>
                  )}
                </View>
              )}

              {entradaDoMaterial !== 'nenhuma' && material.pendentes.length > 0 && (
                <View style={styles.avisoMaterial}>
                  <MaterialCommunityIcons name="alert-outline" size={18} color={vermelho[700]} />
                  <Text style={styles.avisoMaterialTexto}>
                    <Text style={styles.avisoMaterialNegrito}>
                      {material.pendentes.length} {material.pendentes.length > 1 ? 'leituras obrigatórias' : 'leitura obrigatória'}
                    </Text>{' '}
                    no Material de apoio.{' '}
                    <Text style={styles.avisoMaterialLink} onPress={irParaMaterial} accessibilityRole="link">
                      Ver agora
                    </Text>
                  </Text>
                </View>
              )}

              <View style={styles.atalhosLinha}>
                <AtalhoBotao
                  icone="plus"
                  label="Compromisso"
                  onPress={() => navigation.navigate('NovoCompromisso')}
                />
                <AtalhoBotao icone="storefront-outline" label="Lojas" onPress={() => navegacaoAbas?.navigate('PontosVenda')} />
                {/* Some com PLANOGRAMA_HABILITADO desligado (tarefa #603); os outros dois dividem a linha.
                    Com o Material de apoio ligado (tarefa #604), o lugar vira "Material". */}
                {planogramaLigado(usuario) ? (
                  <AtalhoBotao
                    icone="view-grid-outline"
                    label="Planogramas"
                    onPress={() => navegacaoAbas?.navigate('Planogramas')}
                  />
                ) : (
                  entradaDoMaterial === 'aba' && (
                    <AtalhoBotao icone="book-open-variant" label="Material" selo={material.selo} onPress={irParaMaterial} />
                  )
                )}
              </View>

              <View style={styles.secaoTopo}>
                <View style={styles.secaoTituloBloco}>
                  <Text style={styles.secaoTituloGrande}>Agenda</Text>
                  {diaEfetivo !== hoje && <Text style={styles.secaoSubtitulo}>{rotuloDoDia(diaEfetivo, hoje)}</Text>}
                </View>
                {diaEfetivo !== hoje && (
                  <Pressable style={styles.voltarHoje} onPress={() => selecionarDia(hoje)} accessibilityRole="button">
                    <Text style={styles.voltarHojeTexto}>Voltar para hoje</Text>
                  </Pressable>
                )}
              </View>
              {outrosDias && (
                <FaixaSemana
                  inicioSemana={inicioSemana}
                  hoje={hoje}
                  selecionado={diaEfetivo}
                  marcas={marcas}
                  onSelecionar={selecionarDia}
                  onTrocarSemana={(d) => setInicioSemana(somarDias(inicioSemana, d * 7))}
                />
              )}
              {tipoSel === 'passado' && grupos.length > 0 && (
                <Text style={styles.avisoDia}>
                  {grupos[0].itens.filter((os) => os.status === 'CONCLUIDA').length} de {grupos[0].itens.length} realizadas. Dias passados são só para consulta.
                </Text>
              )}
              {tipoSel === 'futuro' && (grupos.length > 0 || previstasSel.length > 0) && (
                <Text style={[styles.avisoDia, styles.avisoFuturo]}>Roteiro previsto. Pode mudar até o dia se o gestor ajustar o planejamento.</Text>
              )}
              {carregandoDia && <ActivityIndicator style={{ marginTop: espaco.lg }} color={cores.primaria} />}

              {agendaQuery.isError && (
                <View style={styles.centroInline}>
                  <Text style={styles.erroTexto}>
                    {online
                      ? 'Não foi possível carregar sua agenda.'
                      : 'Sem internet. Sua agenda aparece aqui depois da primeira sincronização com internet e fica salva no celular.'}
                  </Text>
                  <Pressable style={styles.botaoRetry} onPress={() => void agendaQuery.refetch()}>
                    <Text style={styles.botaoRetryTexto}>Tentar novamente</Text>
                  </Pressable>
                </View>
              )}

              {(diaEfetivo === hoje ? agendaQuery.isSuccess : semanaQuery.isSuccess) && grupos.length === 0 && previstasSel.length === 0 && (
                <Text style={styles.vazioTexto}>
                  {tipoSel === 'hoje' ? 'Nada mais agendado pra hoje.' : 'Nenhuma visita neste dia.'}
                </Text>
              )}
            </>
          }
          renderItem={({ item: grupo }) => (
            <View style={styles.secao}>
              {grupo.itens.map((os) => (
                <CompromissoCard
                  key={os.id}
                  ordemServico={os}
                  xp={comXp ? (xpGanhoPorOs.has(os.id) ? { ganho: xpGanhoPorOs.get(os.id)! } : { possivel: os.xp_previsto ?? null }) : null}
                  aguardando={antesDaVez(os, fila)?.ponto_venda.fantasia}
                  seloEnvio={selos.porOrdemServico.get(os.id)}
                  passado={tipoSel === 'passado'}
                  reposicao={tipoSel === 'passado' ? undefined : abertasDaLoja(reposicoes.lista, os.ponto_venda.id)[0]}
                  onPress={() => (tipoSel === 'passado' ? mostrarPassada(os) : void abrirCompromisso(os))}
                />
              ))}
            </View>
          )}
          ListFooterComponent={
            previstasSel.length > 0 ? (
              <View style={styles.secao}>
                {previstasSel.map((p, i) => (
                  <PrevistaCard key={p.agenda_visita_id} prevista={p} ordem={p.sequencia ?? grupos.length + i + 1} onPress={() => mostrarPrevista(p)} />
                ))}
              </View>
            ) : null
          }
        />
      )}
    </View>
  );
}

function PrevistaCard({ prevista: p, ordem, onPress }: { prevista: VisitaPrevista; ordem: number; onPress: () => void }) {
  const endereco = [p.ponto_venda.endereco, p.ponto_venda.bairro].filter(Boolean).join(' — ');
  return (
    <Pressable style={({ pressed }) => [styles.card, pressed && styles.cardPressionado]} onPress={onPress}>
      <View style={styles.cardTopo}>
        <View style={styles.ordemPrevista}>
          <Text style={styles.ordemPrevistaTexto}>{ordem}</Text>
        </View>
        <Text style={styles.cardFantasia} numberOfLines={1}>
          {p.ponto_venda.fantasia}
        </Text>
        {!!p.horario_previsto && <Text style={styles.cardHorario}>{p.horario_previsto}</Text>}
      </View>
      {!!endereco && <Text style={styles.cardEndereco}>{endereco}</Text>}
      <View style={styles.cardLinhaInferior}>
        <View style={[styles.badge, { backgroundColor: `${neutro[500]}1A`, borderColor: neutro[400] }]}>
          <Text style={[styles.badgeTexto, { color: neutro[600] }]}>Prevista</Text>
        </View>
        {!!p.objetivo_visita && <Text style={styles.cardObjetivo}>Objetivo: {p.objetivo_visita}</Text>}
      </View>
    </Pressable>
  );
}

function LegendaItem({ cor, texto, destaque }: { cor: string; texto: string; destaque?: boolean }) {
  return (
    <View style={styles.legendaItem}>
      <View style={[styles.legendaPonto, { backgroundColor: cor }]} />
      <Text style={[styles.legendaTexto, destaque && { color: vermelho[700], fontWeight: '700' }]}>{texto}</Text>
    </View>
  );
}

function AtalhoBotao({
  icone,
  label,
  onPress,
  selo = 0,
}: {
  icone: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  onPress: () => void;
  /** Número no canto do ícone (Material de apoio: novos e obrigatórios). 0 = sem selo. */
  selo?: number;
}) {
  return (
    <Pressable style={({ pressed }) => [styles.atalhoBotao, pressed && styles.atalhoBotaoPressionado]} onPress={onPress}>
      <View style={styles.atalhoIcone}>
        <MaterialCommunityIcons name={icone} size={20} color={cores.primaria} />
        {selo > 0 && (
          <View style={styles.atalhoSelo}>
            <Text style={styles.atalhoSeloTexto}>{selo > 99 ? '99+' : selo}</Text>
          </View>
        )}
      </View>
      <Text style={styles.atalhoTexto}>{label}</Text>
    </Pressable>
  );
}

// Card de destaque com o próximo compromisso do dia (o mais urgente: em andamento, senão o
// pendente mais próximo) — fundo em degradê índigo, CTA em âmbar (mesmo par de cores do resto do
// app, aqui invertido pro botão ficar em primeiro plano sobre o card cheio).
function ProximaVisitaCard({ ordemServico: os, xp, onAbrir }: { ordemServico: OrdemServico; xp?: number | null; onAbrir: () => void }) {
  const relativo = useMemo(() => tempoRelativo(alvoDoCompromisso(os)), [os]);
  const endereco = [os.ponto_venda.endereco, os.ponto_venda.bairro].filter(Boolean).join(' — ');
  const emAndamento = os.status === 'EM_ANDAMENTO';

  return (
    <View style={styles.heroCard}>
      <View style={styles.heroTopo}>
        <Text style={styles.heroRotulo}>{emAndamento ? 'Em andamento' : 'Próxima visita'}</Text>
        <View style={[styles.heroChip, relativo.atrasado && styles.heroChipAtrasado]}>
          <MaterialCommunityIcons name="clock-outline" size={13} color={relativo.atrasado ? vermelho[100] : amber[300]} />
          <Text style={styles.heroChipTexto}>{relativo.label}</Text>
        </View>
      </View>
      <Text style={styles.heroFantasia} numberOfLines={1}>
        {os.ponto_venda.fantasia}
      </Text>
      {!!endereco && (
        <Text style={styles.heroEndereco} numberOfLines={1}>
          {endereco}
        </Text>
      )}
      <View style={styles.heroTagsLinha}>
        {!!os.horario_previsto && (
          <View style={styles.heroTag}>
            <MaterialCommunityIcons name="calendar-outline" size={13} color={cores.branco} />
            <Text style={styles.heroTagTexto}>{os.horario_previsto}</Text>
          </View>
        )}
        {!!os.tipo_visita && (
          <View style={styles.heroTag}>
            <View style={[styles.heroTagPonto, { backgroundColor: os.tipo_visita.cor }]} />
            <Text style={styles.heroTagTexto}>{os.tipo_visita.descricao}</Text>
          </View>
        )}
        {xp != null && (
          <View style={styles.heroTag}>
            <MaterialCommunityIcons name="star-four-points-outline" size={13} color={amber[300]} />
            <Text style={styles.heroTagTexto}>{formatarXp(xp)} XP</Text>
          </View>
        )}
      </View>
      <Pressable style={({ pressed }) => [styles.heroBotao, pressed && { opacity: 0.9 }]} onPress={onAbrir}>
        <MaterialCommunityIcons name={emAndamento ? 'arrow-right-circle-outline' : 'map-marker-check-outline'} size={19} color={cores.onAcento} />
        <Text style={styles.heroBotaoTexto}>{emAndamento ? 'Continuar visita' : 'Fazer check-in'}</Text>
      </Pressable>
    </View>
  );
}

// Reagendar/Cancelar NÃO ficam mais aqui: foram pra dentro da tela da loja (AcoesCompromisso), onde o
// toque é intencional — na lista, ao lado do endereço, era fácil demais cancelar sem querer.
function CompromissoCard({
  ordemServico,
  aguardando,
  xp,
  seloEnvio,
  passado,
  reposicao,
  onPress,
}: {
  ordemServico: OrdemServico;
  /** Reposição aberta da loja (docs/173 §2): "Repor o que chegou" dentro do card. */
  reposicao?: ReposicaoNaTela;
  /** Dia passado na faixa (tarefa #308): pendente vira "Não realizada". */
  passado?: boolean;
  /** Estado da visita na fila do celular (docs/110) — vale mais que o status do servidor enquanto existir. */
  seloEnvio?: SeloEnvio;
  /** Régua de XP (docs/88 §12.2): possível antes da visita, ganho depois. */
  xp?: { possivel?: number | null; ganho?: number } | null;
  // Loja que vem antes na sequência do dia (docs/74) — o card abre pra leitura, sem iniciar.
  aguardando?: string;
  onPress: () => void;
}) {
  const status = passado && ordemServico.status === 'PENDENTE' ? { label: 'Não realizada', cor: vermelho[600] } : statusExibicao(ordemServico);
  const corQuadrado = ordemServico.tipo_visita?.cor ?? neutro[400];
  const endereco = [ordemServico.ponto_venda.endereco, ordemServico.ponto_venda.bairro].filter(Boolean).join(' — ');

  return (
    <Pressable style={({ pressed }) => [styles.card, pressed && styles.cardPressionado]} onPress={onPress}>
      <View style={styles.cardTopo}>
       
        <View style={[styles.quadrado, { backgroundColor: corQuadrado }]} />
        <Text style={styles.cardFantasia} numberOfLines={1}>
          {ordemServico.ponto_venda.fantasia}
        </Text>
        {!!ordemServico.horario_previsto && <Text style={styles.cardHorario}>{ordemServico.horario_previsto}</Text>}
      </View>
      {!!endereco && <Text style={styles.cardEndereco}>{endereco}</Text>}
      {!!aguardando && (
        <View style={styles.cardAguardando}>
          <MaterialCommunityIcons name="lock-clock" size={14} color={cores.textoSecundario} />
          <Text style={styles.cardAguardandoTexto} numberOfLines={1}>
            Aguardando {aguardando}
          </Text>
        </View>
      )}
      {reposicao && <BlocoReposicaoRota reposicao={reposicao} />}

      <View style={styles.cardLinhaInferior}>
        {seloEnvio ? (
          <SeloEnvioVisita selo={seloEnvio} />
        ) : (
          status && (
            <View style={[styles.badge, { backgroundColor: `${status.cor}1A`, borderColor: status.cor }]}>
              <Text style={[styles.badgeTexto, { color: status.cor }]}>{status.label}</Text>
            </View>
          )
        )}
        {!!ordemServico.objetivo_visita && (
          <Text style={styles.cardObjetivo}>Objetivo: {ordemServico.objetivo_visita.descricao}</Text>
        )}
        {xp?.ganho !== undefined ? (
          <Text style={[styles.cardXp, { color: verde[700] }]}>+{formatarXp(xp.ganho)} XP</Text>
        ) : xp?.possivel != null ? (
          <Text style={styles.cardXp}>{formatarXp(xp.possivel)} XP</Text>
        ) : null}
      </View>

      {/* Fica visível mesmo depois do status voltar pra PENDENTE — sem isso o promotor não
          teria como saber que um pedido dele foi negado. Ver docs/13-AGENDA-MOBILE-E-AUTONOMIA.md. */}
      {ordemServico.status === 'PENDENTE' && !!ordemServico.motivo_rejeicao && (
        <Text style={styles.cardMotivoRejeicao}>Rejeitado: {ordemServico.motivo_rejeicao}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: cores.fundo,
  },
  blocoAcoes: { marginHorizontal: espaco.lg, marginTop: espaco.md },
  listaConteudo: {
    paddingBottom: espaco.xl,
  },
  cabecalho: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    paddingHorizontal: espaco.lg,
    paddingTop: espaco.md,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: cores.primariaMedia,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTexto: {
    color: cores.primariaEscura,
    fontWeight: '700',
    fontSize: 15,
  },
  cabecalhoTexto: {
    flex: 1,
    minWidth: 0,
  },
  dataHoje: {
    fontSize: 13,
    color: cores.textoSecundario,
    textTransform: 'capitalize',
  },
  saudacao: {
    ...tipografia.titulo,
    color: cores.texto,
  },
  syncLinha: {
    paddingHorizontal: espaco.lg,
    marginTop: espaco.md,
  },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    height: 26,
    paddingHorizontal: espaco.md,
    borderRadius: raio.pill,
    backgroundColor: cores.sucessoFundo,
  },
  syncPonto: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: verde[600],
  },
  syncTexto: {
    fontSize: 12,
    fontWeight: '600',
    color: cores.sucessoTexto,
  },
  enviandoPill: {
    backgroundColor: cores.acentoClaro,
  },
  enviandoTexto: {
    fontSize: 12,
    fontWeight: '600',
    color: amber[800],
  },
  semCompromissoBox: {
    marginHorizontal: espaco.lg,
    marginTop: espaco.md,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.fundoCard,
    padding: espaco.xl,
    alignItems: 'center',
    gap: espaco.sm,
  },
  semCompromissoTexto: {
    fontSize: 14,
    color: cores.textoSecundario,
  },
  heroCard: {
    marginHorizontal: espaco.lg,
    marginTop: espaco.md,
    borderRadius: raio.xl,
    backgroundColor: cores.primaria,
    padding: espaco.lg,
    gap: espaco.md,
    ...sombraCard,
    shadowColor: primaria[800],
    shadowOpacity: 0.35,
    shadowRadius: 16,
  },
  heroTopo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroRotulo: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: primaria[200],
  },
  heroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: espaco.sm + 2,
    paddingVertical: 4,
    borderRadius: raio.pill,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  heroChipAtrasado: {
    backgroundColor: 'rgba(220,38,38,0.35)',
  },
  heroChipTexto: {
    fontSize: 12,
    fontWeight: '700',
    color: cores.branco,
  },
  heroFantasia: {
    ...tipografia.tituloGrande,
    color: cores.branco,
  },
  heroEndereco: {
    fontSize: 14,
    color: primaria[200],
    marginTop: -8,
  },
  heroTagsLinha: {
    flexDirection: 'row',
    gap: espaco.sm,
    flexWrap: 'wrap',
  },
  heroTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: espaco.sm + 2,
    paddingVertical: 6,
    borderRadius: raio.sm,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  heroTagPonto: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  heroTagTexto: {
    fontSize: 13,
    fontWeight: '600',
    color: cores.branco,
  },
  heroBotao: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espaco.sm,
    minHeight: 50,
    borderRadius: raio.md,
    backgroundColor: cores.acento,
  },
  heroBotaoTexto: {
    fontSize: 16,
    fontWeight: '700',
    color: cores.onAcento,
  },
  progressoCard: {
    marginHorizontal: espaco.lg,
    marginTop: espaco.lg,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.fundoCard,
    padding: espaco.lg,
    gap: espaco.sm + 2,
    ...sombraCard,
  },
  progressoTopo: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  progressoTitulo: {
    fontSize: 15,
    fontWeight: '700',
    color: cores.texto,
  },
  progressoFracao: {
    fontSize: 13,
    color: cores.textoSecundario,
  },
  progressoFracaoNumero: {
    fontSize: 17,
    fontWeight: '800',
    color: cores.texto,
  },
  progressoTrilho: {
    height: 8,
    borderRadius: raio.pill,
    backgroundColor: cores.primariaClara,
    overflow: 'hidden',
  },
  progressoPreenchido: {
    height: '100%',
    borderRadius: raio.pill,
    backgroundColor: cores.primaria,
  },
  progressoXp: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: espaco.sm,
    paddingTop: espaco.sm,
    borderTopWidth: 1,
    borderTopColor: cores.divisor,
  },
  progressoXpTexto: { flex: 1, fontSize: 14, fontWeight: '800', color: cores.texto },
  progressoXpLink: { fontSize: 13, fontWeight: '700', color: primaria[600] },
  cardXp: { marginLeft: 'auto', fontSize: 12, fontWeight: '800', color: amber[700] },
  progressoLegenda: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: espaco.md,
  },
  legendaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendaPonto: {
    width: 8,
    height: 8,
    borderRadius: 3,
  },
  legendaTexto: {
    fontSize: 12,
    color: neutro[600],
  },
  atalhosLinha: {
    flexDirection: 'row',
    gap: espaco.sm,
    paddingHorizontal: espaco.lg,
    marginTop: espaco.lg,
  },
  atalhoBotao: {
    flex: 1,
    minHeight: 76,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.fundoCard,
    borderRadius: raio.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: espaco.sm,
    paddingVertical: espaco.sm + 2,
  },
  atalhoBotaoPressionado: {
    backgroundColor: cores.primariaClara,
    borderColor: cores.primariaBorda,
  },
  atalhoIcone: {
    width: 40,
    height: 40,
    borderRadius: raio.md,
    backgroundColor: cores.primariaClara,
    alignItems: 'center',
    justifyContent: 'center',
  },
  atalhoSelo: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: raio.pill,
    backgroundColor: amber[500],
    alignItems: 'center',
    justifyContent: 'center',
  },
  atalhoSeloTexto: {
    fontSize: 10,
    fontWeight: '900',
    color: cores.onAcento,
  },
  avisoMaterial: {
    flexDirection: 'row',
    gap: espaco.sm,
    alignItems: 'flex-start',
    marginHorizontal: espaco.lg,
    marginTop: espaco.lg,
    padding: espaco.md,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.erroBorda,
    backgroundColor: cores.erroFundo,
  },
  avisoMaterialTexto: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: vermelho[700],
  },
  avisoMaterialNegrito: {
    fontWeight: '700',
  },
  avisoMaterialLink: {
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  atalhoTexto: {
    fontSize: 12,
    fontWeight: '600',
    color: neutro[700],
  },
  secaoTopo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: espaco.lg,
    marginTop: espaco.xl,
    marginBottom: espaco.sm,
  },
  secaoTituloBloco: {
    flex: 1,
  },
  secaoTituloGrande: {
    ...tipografia.subtitulo,
    color: cores.texto,
  },
  secaoSubtitulo: {
    ...tipografia.corpoSecundario,
    color: cores.textoSecundario,
    marginTop: 2,
  },
  voltarHoje: {
    backgroundColor: cores.primaria,
    borderRadius: raio.pill,
    paddingVertical: 6,
    paddingHorizontal: espaco.md,
  },
  voltarHojeTexto: {
    color: cores.onPrimaria,
    fontSize: 13,
    fontWeight: '600',
  },
  avisoDia: {
    marginHorizontal: espaco.lg,
    marginBottom: espaco.sm,
    padding: espaco.md,
    borderRadius: raio.md,
    backgroundColor: neutro[100],
    color: cores.textoSecundario,
    fontSize: 13,
  },
  avisoFuturo: {
    backgroundColor: amber[50],
    color: amber[800],
  },
  ordemPrevista: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: primaria[50],
    alignItems: 'center',
    justifyContent: 'center',
  },
  ordemPrevistaTexto: {
    fontSize: 12,
    fontWeight: '700',
    color: primaria[700],
  },
  centro: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centroInline: {
    alignItems: 'center',
    paddingHorizontal: espaco.xxl,
    paddingTop: espaco.xl,
  },
  erroTexto: {
    fontSize: 15,
    color: cores.erro,
    textAlign: 'center',
    marginBottom: espaco.lg,
  },
  vazioTexto: {
    fontSize: 14,
    color: cores.textoSecundario,
    textAlign: 'center',
    paddingHorizontal: espaco.lg,
  },
  botaoRetry: {
    backgroundColor: cores.primaria,
    borderRadius: raio.md,
    paddingHorizontal: espaco.lg,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoRetryTexto: {
    color: cores.onPrimaria,
    fontWeight: '700',
    fontSize: 15,
  },
  secao: {
    gap: espaco.sm,
    paddingHorizontal: espaco.lg,
    marginBottom: espaco.lg,
  },
  secaoTitulo: {
    fontSize: 13,
    fontWeight: '700',
    color: cores.textoSecundario,
    textTransform: 'capitalize',
  },
  card: {
    backgroundColor: cores.fundoCard,
    borderRadius: raio.lg,
    padding: espaco.lg,
    borderWidth: 1,
    borderColor: cores.borda,
    minHeight: 48,
    gap: 4,
    ...sombraCard,
  },
  cardPressionado: {
    backgroundColor: neutro[100],
  },
  cardTopo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
  },
  quadrado: {
    width: 12,
    height: 12,
    borderRadius: 3,
  },
  cardFantasia: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: cores.texto,
  },
  cardHorario: {
    fontSize: 14,
    fontWeight: '600',
    color: neutro[700],
  },
  cardAguardando: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  cardAguardandoTexto: { fontSize: 12, color: cores.textoSecundario, fontWeight: '600', flexShrink: 1 },
  cardEndereco: {
    fontSize: 13,
    color: cores.textoSecundario,
    marginLeft: 20,
  },
  cardLinhaInferior: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: espaco.sm,
    marginTop: 4,
    marginLeft: 20,
  },
  badge: {
    borderRadius: raio.sm,
    borderWidth: 1,
    paddingHorizontal: espaco.sm,
    paddingVertical: 3,
  },
  badgeTexto: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardObjetivo: {
    fontSize: 12,
    color: cores.textoSecundario,
  },
  cardMotivoRejeicao: {
    fontSize: 12,
    color: cores.erro,
    marginLeft: 20,
    marginTop: 4,
  },
});
