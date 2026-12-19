import axios from 'axios';
import { AcoesCompromisso } from '../components/AcoesCompromisso';
import { AutorizacaoGestorModal } from '../components/AutorizacaoGestorModal';
import { SeloConfiancaLoja } from '../components/SeloConfiancaLoja';
import { PainelLoja, type AbaPainelLoja } from '../components/PainelLoja';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import MapView, { Circle, Marker } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEspacoInferior } from '../lib/useEspacoInferior';
import { useAuth } from '../lib/auth/AuthContext';
import { buscarSaidaDetectada, liberarVisita, type LiberacaoVisita } from '../lib/api/visitas';
import { exigeAgenda, exigeSequencia } from '../lib/rotaObrigatoria';
import { escolherOrdemDaLoja, listarOrdensServicoPendentes } from '../lib/api/ordensServico';
import { buscarCheckinOsNaoPendente, buscarCheckinSemCoordenada, buscarConfigCheckout, buscarParametros, buscarRaioCheckinMetros } from '../lib/api/parametros';
import { buscarCorrecoesDaLoja } from '../lib/api/correcoesLocalizacao';
import { correcaoHabilitada, raioDoCheckinNaLoja, textoDistancia } from '../lib/correcaoLocalizacao';
import { buscarAgendaSemanal } from '../lib/api/pontosVenda';
import { calcularDistanciaMetros, temLocalizacao } from '../lib/location/distancia';
import { LocalizacaoDemorouError, obterLocalizacaoAtual, useLocalizacaoAtual } from '../lib/location/useLocalizacaoAtual';
import type { PontosVendaStackParamList } from '../navigation/PontosVendaStack';
import type { OrdemServico } from '../types/api';
import { conferirOsAntesDoCheckin, OsJaRealizadaError } from '../lib/osConcluida';
import { saidaParaOsEncerrada } from '../lib/visitaAvulsa';
import { listarOsConcluidasLocal } from '../lib/db/osConcluidasLocal';
import { buscarVisitaEmAndamento, finalizarVisitaLocal, iniciarVisitaLocal, ObrigatoriasPendentesError, RascunhosPendentesError, VisitaEmAndamentoError } from '../lib/visitaLocal';
import { amber, cores, espaco, primaria, neutro, raio as raioUI, sombraCard, tipografia, verde } from '../theme';

type Props = NativeStackScreenProps<PontosVendaStackParamList, 'PontoVendaCheckin'>;

// Segunda a sábado, sem domingo (mesmo recorte do protótipo que motivou esta seção) — valor é o
// `dia_semana` do backend (0=domingo…6=sábado, mesma convenção de AgendaVisita).
const DIAS_SEMANA: { valor: number; rotulo: string }[] = [
  { valor: 1, rotulo: 'seg' },
  { valor: 2, rotulo: 'ter' },
  { valor: 3, rotulo: 'qua' },
  { valor: 4, rotulo: 'qui' },
  { valor: 5, rotulo: 'sex' },
  { valor: 6, rotulo: 'sáb' },
];

// docs/05-APP-MOBILE-UX.md §3.4 — mapa com PDV + posição atual + raio, distância sempre em
// texto (nunca só cor). "Iniciar visita" grava local e navega na hora — não fala com a API
// diretamente (ver lib/visitaLocal.ts, "Fila offline de envio" em docs/04-APP-MOBILE.md): quem
// decide se o check-in é aceito continua sendo sempre o backend (regra de negócio 1), só que
// agora essa decisão acontece em segundo plano, não bloqueia o promotor na hora. Se o
// check-in acabar recusado (ex.: fora do raio de verdade), a visita inteira vira REJEITADA e
// aparece pro promotor descartar no Histórico — o indicador de distância abaixo existe
// justamente pra reduzir a chance disso acontecer.
//
// Layout: protótipo Claude Design (Checkin.dc.html) — mapa em destaque, cartão de distância
// sobrepondo a borda de baixo do mapa, identificação (ícone genérico + nome + endereço),
// atalhos Rota/Ligar/Histórico, cartão da OS, abas em pill (Dados cadastrais/Histórico da
// loja). O ícone de "Fachada" aqui é só decorativo (igual ao protótipo, que também não mostra a
// foto de verdade nesta posição) — a foto real, com upload, mora na aba Dados cadastrais
// (DadosCadastraisLoja), que já tem toda a lógica de download autenticado/upload e não devia
// ser duplicada aqui só por uma miniatura. Ver docs/Trade.mobile app review-handoff.
export function PontoVendaCheckinScreen({ route, navigation }: Props) {
  const { pontoVenda: pontoVendaDaRota, ordemServico: ordemServicoDaRota, ordemServicoEscolhida = false, foraDaVez, pedidoInicial, correcao } = route.params;
  // Voltou da correção na hora (docs/185): a loja já está no ponto novo, confirmado. Voltou da fila
  // com o check-in liberado (LIBERA): a loja continua no ponto antigo, mas a visita guarda o ponto
  // mandado para medir o check-out por ele, como a API (docs/185 §2.3).
  const pontoVenda = useMemo(
    () =>
      correcao?.aplicada
        ? { ...pontoVendaDaRota, latitude: correcao.latitude, longitude: correcao.longitude, coordenada_capturada_em: null, coordenada_confirmada_em: new Date().toISOString(), coordenada_confirmada_por: 'CORRECAO' as const }
        : correcao?.iniciar
          ? { ...pontoVendaDaRota, ponto_checkin_correcao: { latitude: correcao.latitude, longitude: correcao.longitude } }
          : pontoVendaDaRota,
    [pontoVendaDaRota, correcao],
  );
  const { usuario } = useAuth();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  // Dentro das abas a barra já cuida da área segura de baixo (ver useEspacoInferior).
  const espacoInferior = useEspacoInferior();

  // A OS que veio pela rota foi escolhida na lista de lojas com a pendência que estava em cache
  // NAQUELE momento — um Direcionamento criado depois (o gestor gera as OS na hora) não estava
  // nela, e o check-in saía sem vínculo: os formulários do Direcionamento nunca apareciam em
  // Ações. Por isso a tela rebusca as pendências ao abrir e de novo no toque em "Iniciar visita"
  // (docs/25 §6), e vale a da rota só se a busca não trouxer nada pra esta loja.
  const pendenciasQuery = useQuery({
    queryKey: ['ordens-servico', 'pendentes'],
    queryFn: listarOrdensServicoPendentes,
    refetchOnMount: 'always',
  });
  const ordemServico = ordemServicoDaRota ?? escolherOrdemDaLoja((pendenciasQuery.data ?? []).filter((os) => os.ponto_venda.id === pontoVenda.id));
  const [erroCheckin, setErroCheckin] = useState<string | null>(null);
  // Visita fora da agenda/da vez autorizada pelo gestor no aparelho (docs/74).
  const [liberacao, setLiberacao] = useState<LiberacaoVisita | null>(null);
  const [pedindoAutorizacao, setPedindoAutorizacao] = useState(false);
  const [enviandoAutorizacao, setEnviandoAutorizacao] = useState(false);
  const [erroAutorizacao, setErroAutorizacao] = useState<string | null>(null);
  const [aba, setAba] = useState<AbaPainelLoja>('DADOS');
  const [mapaExpandido, setMapaExpandido] = useState(false);

  // Premissa: uma visita em andamento por vez. Nesta loja → o botão vira "Continuar visita" e vai
  // direto pra ela; em outra loja → o botão leva pra ela em vez de iniciar uma nova.
  const emAndamentoQuery = useQuery({
    queryKey: ['visita-em-andamento', usuario?.id],
    queryFn: () => buscarVisitaEmAndamento(usuario!.id),
    enabled: Boolean(usuario),
    refetchOnMount: 'always',
  });
  const visitaEmAndamento = emAndamentoQuery.data ?? null;
  const emAndamentoNestaLoja = visitaEmAndamento?.pontoVenda.id === pontoVenda.id;
  const emAndamentoEmOutraLoja = visitaEmAndamento !== null && !emAndamentoNestaLoja;

  // Visita aberta em outra loja da qual ele já saiu (docs/92, protótipo tela 3): finaliza lá no
  // horário da saída e faz o check-in aqui num toque só.
  const configCheckoutQuery = useQuery({ queryKey: ['config-checkout'], queryFn: buscarConfigCheckout });
  const saidaOutraQuery = useQuery({
    queryKey: ['saida-detectada', visitaEmAndamento?.servidorId],
    queryFn: () => buscarSaidaDetectada(visitaEmAndamento!.servidorId!),
    enabled:
      emAndamentoEmOutraLoja &&
      !!visitaEmAndamento?.servidorId &&
      visitaEmAndamento.status === 'CHECKIN_ENVIADO' &&
      !!configCheckoutQuery.data?.sugerirSaida,
    retry: false,
  });
  const saidaOutra = emAndamentoEmOutraLoja ? (saidaOutraQuery.data ?? null) : null;
  const [iniciarAposFinalizar, setIniciarAposFinalizar] = useState(false);
  const finalizarOutraMutation = useMutation({
    mutationFn: async () => {
      const coords = await obterLocalizacaoAtual();
      await finalizarVisitaLocal({
        usuarioId: usuario!.id,
        visitaLocalId: visitaEmAndamento!.id,
        latitude: coords.latitude,
        longitude: coords.longitude,
        usarSaidaDetectada: true,
      });
      await emAndamentoQuery.refetch();
    },
    onSuccess: () => setIniciarAposFinalizar(true),
    onError: (err) => {
      if (err instanceof RascunhosPendentesError) {
        // docs/112: finalizar daqui apagava o formulário em andamento (e o "antes") sem aviso.
        Alert.alert(
          'Formulário sem enviar',
          `${err.message} Termine ou descarte ${err.quantidade === 1 ? 'ele' : 'eles'} na visita da ${visitaEmAndamento?.pontoVenda.fantasia ?? 'outra loja'} antes de finalizar.`,
          [
            { text: 'Agora não', style: 'cancel' },
            {
              text: 'Abrir a visita',
              onPress: () => visitaEmAndamento && navigation.navigate('VisitaAndamento', { visitaLocalId: visitaEmAndamento.id }),
            },
          ],
        );
        return;
      }
      if (err instanceof ObrigatoriasPendentesError) {
        // Chamado #91 (docs/180): o "Obrigatório para" trava o fim também por aqui. Na visita fica a
        // lista com "Preencher".
        Alert.alert(
          'Formulário obrigatório',
          `${err.message} Preencha na visita da ${visitaEmAndamento?.pontoVenda.fantasia ?? 'outra loja'} antes de finalizar.`,
          [
            { text: 'Agora não', style: 'cancel' },
            {
              text: 'Abrir a visita',
              onPress: () => visitaEmAndamento && navigation.navigate('VisitaAndamento', { visitaLocalId: visitaEmAndamento.id }),
            },
          ],
        );
        return;
      }
      Alert.alert('Erro ao finalizar', 'Não foi possível confirmar sua localização. Tente de novo.');
    },
  });

  // Perfil obrigado a seguir a agenda (docs/74): pela aba Lojas a tela fica só pra consulta, e na
  // Agenda só o compromisso da vez inicia. A liberação do gestor abre a exceção. Visita já em
  // andamento nunca fica presa. A API reconfere tudo no check-in.
  const bloqueioRota =
    visitaEmAndamento || liberacao
      ? null
      : exigeAgenda(usuario) && !(ordemServicoEscolhida && ordemServicoDaRota)
        ? 'Seu perfil só permite iniciar visita pela agenda.'
        : (foraDaVez ?? null);

  async function autorizar(autorizacao: { codigo: string } | { email: string; senha: string }) {
    setEnviandoAutorizacao(true);
    setErroAutorizacao(null);
    try {
      setLiberacao(await liberarVisita(pontoVenda.id, autorizacao));
      setPedindoAutorizacao(false);
    } catch (err) {
      const mensagem = axios.isAxiosError<{ message?: string }>(err)
        ? err.response
          ? err.response.data?.message
          : 'Sem conexão. A autorização do gestor precisa de internet.'
        : undefined;
      setErroAutorizacao(mensagem || 'Não foi possível autorizar agora. Tente novamente.');
    } finally {
      setEnviandoAutorizacao(false);
    }
  }

  // Contexto de negócio rápido antes de entrar na visita — docs/26-MELHORIAS-PRODUTIVIDADE-PROMOTOR.md
  // §2 itens 2/3, mesmo raciocínio do card da lista (PontosVendaListScreen).
  const contexto = [
    pontoVenda.rede_loja?.descricao,
    pontoVenda.ramo_atividade?.descricao,
    pontoVenda.numero_checkouts ? `${pontoVenda.numero_checkouts} checkouts` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const endereco = [pontoVenda.endereco, pontoVenda.bairro].filter(Boolean).join(' — ');

  const localizacao = useLocalizacaoAtual();
  // Guarda síncrona contra duplo toque — `checkinMutation.isPending` só vira true depois que o
  // React reprocessa o estado, e `mutationFn` ainda espera o GPS (obterLocalizacaoAtual) antes de
  // gravar a visita, uma janela real onde um segundo toque rápido (ou UI travando por um
  // instante num aparelho mais fraco) conseguia disparar `.mutate()` de novo e criar DUAS visitas
  // pro mesmo check-in físico. Um ref é checado e travado na hora, antes de qualquer re-render.
  const iniciandoRef = useRef(false);

  const raioQuery = useQuery({
    queryKey: ['parametros', 'raio-checkin'],
    queryFn: buscarRaioCheckinMetros,
  });
  const raioDaEmpresa = raioQuery.data ?? 200;

  // Correção da localização pelo app (docs/151/185): no check-in fora do raio, "A loja é aqui?".
  const parametrosQuery = useQuery({ queryKey: ['parametros'], queryFn: buscarParametros });
  const correcaoLigada = correcaoHabilitada(parametrosQuery.data ?? []);
  const estadoCorrecaoQuery = useQuery({
    queryKey: ['correcoes-localizacao', pontoVenda.id],
    queryFn: () => buscarCorrecoesDaLoja(pontoVenda.id),
    enabled: correcaoLigada,
    retry: false,
  });
  const confianca = correcao?.aplicada ? null : estadoCorrecaoQuery.data?.confianca;
  const confirmadaEm = confianca ? (confianca.confirmada ? confianca.em : null) : pontoVenda.coordenada_confirmada_em;
  const confirmadaPor = confianca ? confianca.origem : pontoVenda.coordenada_confirmada_por;
  const capturadaNoCheckin = confianca ? confianca.capturada_no_checkin : !!pontoVenda.coordenada_capturada_em;
  // Cerca travada (docs/185 §2.6): em loja confirmada o "sem limite" vira o número guardado (ou 200 m),
  // como a API — senão a tela diria "Sem limite de distância" e a fila traria a recusa depois.
  const { raio, cerca } = raioDoCheckinNaLoja(raioDaEmpresa, parametrosQuery.data ?? [], !!confirmadaEm);

  // Loja sem localização (docs/124 §2.4): sem pino, sem raio, sem distância. O check-in segue
  // CHECKIN_LOJA_SEM_COORDENADA — a API decide de novo; aqui só evita criar uma visita local que
  // seria recusada depois (BLOQUEAR).
  const lojaComLocalizacao = temLocalizacao(pontoVenda) ? pontoVenda : null;
  const modoSemLocalizacaoQuery = useQuery({
    queryKey: ['parametros', 'checkin-sem-coordenada'],
    queryFn: buscarCheckinSemCoordenada,
    enabled: !lojaComLocalizacao,
  });
  const modoSemLocalizacao = lojaComLocalizacao ? null : (modoSemLocalizacaoQuery.data ?? 'BLOQUEAR');
  const semLocalizacaoBloqueada = modoSemLocalizacao === 'BLOQUEAR';

  // Dias da semana com atendimento (destaque abaixo dos atalhos) — online-only e silencioso,
  // mesmo raciocínio do HistoricoLojaCard: dado secundário, sem cache, sem bloquear o check-in
  // se faltar rede (a seção some sozinha, ver diasAtendimento abaixo).
  const agendaSemanalQuery = useQuery({
    queryKey: ['pontos-venda', pontoVenda.id, 'agenda-semanal'],
    queryFn: () => buscarAgendaSemanal(pontoVenda.id),
    retry: false,
  });
  const diasAtendimento = agendaSemanalQuery.data ?? [];

  const distancia = useMemo(() => {
    if (!localizacao.coords || !lojaComLocalizacao) return null;
    return calcularDistanciaMetros(
      localizacao.coords.latitude,
      localizacao.coords.longitude,
      lojaComLocalizacao.latitude,
      lojaComLocalizacao.longitude,
    );
  }, [localizacao.coords, lojaComLocalizacao]);

  const semLimite = !Number.isFinite(raio);
  // Sem localização liberada (LIBERAR/CAPTURAR) conta como "dentro": não há raio a respeitar.
  const dentroDoRaio = lojaComLocalizacao
    ? semLimite || (distancia !== null && distancia <= raio)
    : !semLocalizacaoBloqueada;

  const checkinMutation = useMutation({
    mutationFn: async ({ avulsa = false, levarOs = false }: { avulsa?: boolean; levarOs?: boolean } = {}) => {
      // Visita avulsa (docs/128 P1): a OS desta loja já foi realizada e o promotor escolheu visitar
      // mesmo assim — sem OS nenhuma, como uma visita espontânea. Quem só visita pela agenda leva a
      // OS encerrada no check-in, só para a API gravar a visita avulsa (docs/128 P2,
      // saidaParaOsEncerrada); no aparelho a visita já nasce sem OS.
      if (avulsa) {
        const coords = await obterLocalizacaoAtual();
        return iniciarVisitaLocal({
          usuarioId: usuario!.id,
          pontoVenda,
          ordemServicoId: null,
          osEncerradaId: levarOs ? ordemServicoDaRota?.id : null,
          ordemServicoEscolhida: levarOs,
          liberacaoId: liberacao?.id,
          latitude: coords.latitude,
          longitude: coords.longitude,
          precisaoMetros: coords.aproximada ? null : coords.precisaoMetros,
          simulada: coords.simulada,
        });
      }
      // OS escolhida no card da Agenda: confere antes se ela já não acabou (docs/128 P1) — com
      // internet pergunta ao servidor; sem, vale o que o aparelho sabe (checkout feito aqui).
      if (ordemServicoEscolhida && ordemServicoDaRota) {
        const motivo = await conferirOsAntesDoCheckin(usuario!.id, ordemServicoDaRota.id, ordemServicoDaRota.status);
        if (motivo) throw new OsJaRealizadaError(motivo, await buscarCheckinOsNaoPendente().catch(() => 'RECUSAR' as const));
      }
      const coords = await obterLocalizacaoAtual();
      // Rebusca fresca no momento do check-in (rede primeiro, cache como fallback — mesma função
      // do resto do app); qualquer falha cai na OS que a tela já tinha, nunca trava o check-in.
      // OS com checkout confirmado neste aparelho nunca é candidata (docs/128 P1): sem sinal, as
      // pendências vêm do cache e ainda podem trazê-la como PENDENTE.
      const lerConcluidasAqui = async () => new Set((await listarOsConcluidasLocal(usuario!.id).catch(() => [])).map((e) => e.ordemServicoId));
      let concluidasAqui = await lerConcluidasAqui();
      let ordemServicoId = ordemServico && !concluidasAqui.has(ordemServico.id) ? ordemServico.id : undefined;
      // Veio do card da Agenda: o promotor escolheu ESTA OS — nada de reescolher entre as pendentes
      // da loja (era o que trocava a OS de hoje por uma vencida, produção 13/10/2026).
      if (ordemServicoEscolhida && ordemServicoDaRota) {
        return iniciarVisitaLocal({
          usuarioId: usuario!.id,
          pontoVenda,
          ordemServicoId: ordemServicoDaRota.id,
          ordemServicoEscolhida: true,
          liberacaoId: liberacao?.id,
          latitude: coords.latitude,
          longitude: coords.longitude,
          precisaoMetros: coords.aproximada ? null : coords.precisaoMetros,
          simulada: coords.simulada,
        });
      }
      try {
        const pendencias = await queryClient.fetchQuery({
          queryKey: ['ordens-servico', 'pendentes'],
          queryFn: listarOrdensServicoPendentes,
          staleTime: 0,
        });
        // A resposta da rede já tirou da lista do aparelho a OS que o servidor reabriu (gestor anulou
        // a visita): relê, senão ela seguia fora da escolha por até 7 dias.
        concluidasAqui = await lerConcluidasAqui();
        if (ordemServicoId === undefined && ordemServico && !concluidasAqui.has(ordemServico.id)) ordemServicoId = ordemServico.id;
        // Escolhe entre as pendentes desta loja (a com formulário por responder tem prioridade,
        // ver escolherOrdemDaLoja). Só cai na já escolhida se a busca não trouxe nenhuma.
        ordemServicoId =
          escolherOrdemDaLoja(pendencias.filter((os) => os.ponto_venda.id === pontoVenda.id && !concluidasAqui.has(os.id)))?.id ?? ordemServicoId;
      } catch {
        // mantém ordemServicoId atual
      }
      return iniciarVisitaLocal({
        usuarioId: usuario!.id,
        pontoVenda,
        ordemServicoId,
        liberacaoId: liberacao?.id,
        latitude: coords.latitude,
        longitude: coords.longitude,
        precisaoMetros: coords.aproximada ? null : coords.precisaoMetros,
        simulada: coords.simulada,
      });
    },
    onSuccess: (visitaLocal) => {
      setErroCheckin(null);
      navigation.replace('VisitaAndamento', { visitaLocalId: visitaLocal.id, ...(pedidoInicial ? { pedidoInicial } : {}) });
    },
    onError: (err) => {
      if (err instanceof OsJaRealizadaError) {
        avisarOsJaRealizada(err);
        return;
      }
      if (err instanceof VisitaEmAndamentoError) {
        void emAndamentoQuery.refetch();
        setErroCheckin(err.message);
        return;
      }
      // Só chega aqui se a própria localização falhar (permissão negada a caminho, GPS
      // indisponível ou demorando demais sem posição recente, docs/109 §3.4) — gravar a visita
      // local não depende de rede nem pode falhar por conta dela, ver lib/db/filaVisitas.ts.
      setErroCheckin(
        err instanceof LocalizacaoDemorouError
          ? 'O GPS demorou demais para responder. Vá para um lugar mais aberto e tente de novo.'
          : 'Não foi possível confirmar sua localização. Tente novamente.',
      );
    },
    onSettled: () => {
      iniciandoRef.current = false;
    },
  });

  // OS do card já acabou (docs/128 P1): não inicia a visita ligada a ela. Com CHECKIN_OS_NAO_PENDENTE
  // = VISITA_AVULSA (padrão, docs/128 P2), todo perfil ganha a saída "Fazer visita avulsa"; com
  // RECUSAR, só quem pode visitar fora da agenda, e o perfil que só visita pela agenda fica só com o aviso.
  function avisarOsJaRealizada(err: OsJaRealizadaError) {
    void queryClient.invalidateQueries({ queryKey: ['ordens-servico-agenda'] });
    const { podeAvulsa, levarOs } = saidaParaOsEncerrada(err.modo, { exigeAgenda: exigeAgenda(usuario), liberado: !!liberacao });
    const detalhe =
      err.motivo === 'CANCELADA'
        ? 'Este compromisso foi cancelado. A visita não pode ser feita por ele.'
        : 'Ela já consta como concluída. Não é preciso fazer de novo.';
    Alert.alert(
      err.message,
      podeAvulsa ? `${detalhe} Se precisar voltar à loja, faça uma visita avulsa.` : detalhe,
      podeAvulsa
        ? [
            { text: 'Agora não', style: 'cancel' },
            {
              text: 'Fazer visita avulsa',
              onPress: () => {
                if (iniciandoRef.current) return;
                iniciandoRef.current = true;
                checkinMutation.mutate({ avulsa: true, levarOs });
              },
            },
          ]
        : [{ text: 'OK' }],
    );
  }

  function iniciarVisita() {
    if (visitaEmAndamento) {
      // Os itens trazidos só entram na visita desta loja, nunca na que ficou aberta em outra.
      navigation.replace('VisitaAndamento', { visitaLocalId: visitaEmAndamento.id, ...(pedidoInicial && emAndamentoNestaLoja ? { pedidoInicial } : {}) });
      return;
    }
    if (bloqueioRota) {
      setErroAutorizacao(null);
      setPedindoAutorizacao(true);
      return;
    }
    if (semLocalizacaoBloqueada) {
      Alert.alert('Loja sem localização', 'Esta loja ainda não tem localização cadastrada. Peça ao seu gestor para marcar a loja no mapa.');
      return;
    }
    if (iniciandoRef.current) return;
    iniciandoRef.current = true;
    checkinMutation.mutate({});
  }

  // Depois de finalizar a outra visita pela saída: segue o "Iniciar visita" normal (com as regras
  // de agenda), agora sem visita em andamento.
  useEffect(() => {
    if (!iniciarAposFinalizar || visitaEmAndamento) return;
    setIniciarAposFinalizar(false);
    iniciarVisita();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iniciarAposFinalizar, visitaEmAndamento]);

  // Volta da correção (docs/185): aplicada, ou na fila com o check-in liberado — segue o "Iniciar
  // visita" normal, uma vez por volta.
  const correcaoTratada = useRef<string | null>(null);
  useEffect(() => {
    if (!correcao || correcaoTratada.current === correcao.id) return;
    correcaoTratada.current = correcao.id;
    void queryClient.invalidateQueries({ queryKey: ['correcoes-localizacao', pontoVenda.id] });
    if (correcao.iniciar && !visitaEmAndamento) iniciarVisita();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [correcao?.id]);

  function abrirCorrecao() {
    navigation.navigate('CorrigirLocalizacao', { cliente: pontoVenda, retorno: 'checkin' });
  }

  function abrirRota() {
    // Sem localização, a rota vai pelo endereço.
    const destino = lojaComLocalizacao
      ? `${lojaComLocalizacao.latitude},${lojaComLocalizacao.longitude}`
      : encodeURIComponent([pontoVenda.endereco, pontoVenda.numero, pontoVenda.bairro, pontoVenda.cidade, pontoVenda.uf].filter(Boolean).join(', '));
    void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${destino}`);
  }

  function ligar() {
    if (!pontoVenda.telefone) {
      Alert.alert('Sem telefone', 'Esta loja não tem telefone cadastrado.');
      return;
    }
    void Linking.openURL(`tel:${pontoVenda.telefone}`);
  }

  if (localizacao.permissaoNegada) {
    return (
      <View style={styles.centro}>
        <View style={styles.permissaoIcone}>
          <MaterialCommunityIcons name="map-marker-off-outline" size={32} color={cores.primaria} />
        </View>
        <Text style={styles.permissaoTitulo}>Precisamos da sua localização</Text>
        <Text style={styles.permissaoTexto}>
          Pra fazer check-in num ponto de venda, o app precisa confirmar que você está no local.
          Ative a permissão de localização nas configurações do sistema.
        </Text>
        <Pressable style={styles.botaoPrimario} onPress={() => void Linking.openSettings()}>
          <Text style={styles.botaoPrimarioTexto}>Abrir configurações</Text>
        </Pressable>
      </View>
    );
  }

  // Centro do mapa: a loja, ou você quando a loja não tem localização.
  const centroMapa = lojaComLocalizacao ?? localizacao.coords;
  const marcadoresMapa = localizacao.coords && (
    <>
      {lojaComLocalizacao && (
        <Marker
          coordinate={{ latitude: lojaComLocalizacao.latitude, longitude: lojaComLocalizacao.longitude }}
          title={pontoVenda.fantasia}
          anchor={{ x: 0.5, y: 1 }}
        >
          <View style={styles.pinLoja}>
            <MaterialCommunityIcons name="storefront" size={17} color={cores.branco} style={styles.pinLojaIcone} />
          </View>
        </Marker>
      )}
      <Marker coordinate={localizacao.coords} title="Você" anchor={{ x: 0.5, y: 0.5 }}>
        <View style={styles.pontoUsuario} />
      </Marker>
      {/* raio Infinity (empresa desativou a validação de propósito, ver lib/api/parametros.ts)
          não tem um círculo geométrico válido pra desenhar. */}
      {!semLimite && lojaComLocalizacao && (
        <Circle
          center={{ latitude: lojaComLocalizacao.latitude, longitude: lojaComLocalizacao.longitude }}
          radius={raio}
          strokeColor="rgba(109, 40, 217, 0.5)"
          fillColor="rgba(109, 40, 217, 0.12)"
        />
      )}
    </>
  );

  return (
    <View style={styles.container}>
      <ScrollView style={styles.corpo}>
        <Pressable
          style={styles.mapaHero}
          onPress={() => localizacao.coords && setMapaExpandido(true)}
          disabled={!localizacao.coords}
        >
          {localizacao.coords && centroMapa ? (
            <MapView
              userInterfaceStyle="light"
              style={styles.mapa}
              initialRegion={{
                latitude: centroMapa.latitude,
                longitude: centroMapa.longitude,
                latitudeDelta: 0.01,
                longitudeDelta: 0.01,
              }}
              // Só uma prévia — sem gesto nenhum aqui dentro de uma ScrollView (arrastar/beliscar
              // brigava com a rolagem da tela inteira). Pra mexer de verdade (zoom, arrastar, ver
              // mais contexto da região) é só tocar: abre em tela cheia (ver mapaExpandido abaixo).
              scrollEnabled={false}
              zoomEnabled={false}
              rotateEnabled={false}
              pitchEnabled={false}
              toolbarEnabled={false}
              showsCompass={false}
              showsMyLocationButton={false}
              showsUserLocation={false}
              showsPointsOfInterests={false}
              showsBuildings={false}
            >
              {marcadoresMapa}
            </MapView>
          ) : (
            <View style={styles.mapaCarregando}>
              <Text style={styles.mapaCarregandoTexto}>
                {localizacao.erro ?? (localizacao.carregando ? 'Obtendo sua localização...' : '')}
              </Text>
            </View>
          )}
          <View style={styles.chipsOverlay}>
            <View style={styles.chip}>
              <View style={[styles.chipPonto, { backgroundColor: verde[600] }]} />
              <Text style={styles.chipTexto}>Você</Text>
            </View>
            {!semLimite && lojaComLocalizacao && (
              <View style={styles.chip}>
                <View style={[styles.chipQuadrado, { backgroundColor: cores.primaria }]} />
                <Text style={styles.chipTexto}>Raio {Math.round(raio)}m</Text>
              </View>
            )}
          </View>
          {localizacao.coords && (
            <View style={styles.botaoExpandir}>
              <MaterialCommunityIcons name="arrow-expand-all" size={14} color={cores.texto} />
              <Text style={styles.botaoExpandirTexto}>Ampliar mapa</Text>
            </View>
          )}
        </Pressable>

        <View style={styles.distanciaCardWrap}>
          <View style={[styles.distanciaCard, { borderColor: dentroDoRaio ? '#bbf7d0' : amber[200] }]}>
            <View style={[styles.distanciaIconeCirculo, { backgroundColor: dentroDoRaio ? cores.sucessoFundo : amber[50] }]}>
              <MaterialCommunityIcons
                name={dentroDoRaio ? 'check-circle-outline' : 'map-marker-alert-outline'}
                size={22}
                color={dentroDoRaio ? cores.sucesso : amber[700]}
              />
            </View>
            <View style={styles.distanciaTextos}>
              <Text style={[styles.distanciaTitulo, { color: dentroDoRaio ? cores.sucesso : amber[700] }]}>
                {!lojaComLocalizacao
                  ? 'Loja sem localização'
                  : semLimite ? 'Sem limite de distância' : dentroDoRaio ? 'Dentro do raio' : 'Fora do raio'}
              </Text>
              <Text style={styles.distanciaSubtitulo}>
                {modoSemLocalizacao === 'BLOQUEAR'
                  ? 'Check-in só depois que o gestor marcar a loja no mapa'
                  : modoSemLocalizacao === 'LIBERAR'
                    ? 'Check-in liberado sem conferir a distância'
                    : modoSemLocalizacao === 'CAPTURAR'
                      ? 'Seu local neste check-in vira a localização da loja'
                      : semLimite
                  ? 'Check-in liberado de qualquer lugar'
                  : dentroDoRaio
                    ? 'Check-in liberado'
                    : distancia !== null
                      ? `Aproxime-se mais ${Math.round(distancia - raio)}m da loja`
                      : 'Obtendo sua localização...'}
              </Text>
            </View>
            {distancia !== null && (
              <Text style={styles.distanciaNumero}>
                {distancia >= 1000 ? `${(distancia / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(distancia)} m`}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.identificacaoRow}>
         
          <View style={styles.identificacaoTextos}>
            <Text style={styles.fantasia} numberOfLines={2}>
              {pontoVenda.fantasia}
            </Text>
            {!!endereco && (
              <Text style={styles.endereco} numberOfLines={1}>
                {endereco}
              </Text>
            )}
            {!!contexto && (
              <Text style={styles.contexto} numberOfLines={1}>
                {contexto}
              </Text>
            )}
          </View>
        </View>

        {correcaoLigada && lojaComLocalizacao && (
          <View style={styles.seloConfiancaWrap}>
            <SeloConfiancaLoja confirmadaEm={confirmadaEm} origem={confirmadaPor} capturadaNoCheckin={capturadaNoCheckin} raioSemLimite={semLimite} />
          </View>
        )}

        <View style={styles.atalhosRow}>
          <Pressable style={({ pressed }) => [styles.atalhoBotao, pressed && styles.itemPressionado]} onPress={abrirRota}>
            <MaterialCommunityIcons name="navigation-variant-outline" size={16} color={cores.primaria} />
            <Text style={styles.atalhoTexto}>Rota</Text>
          </Pressable>
          <Pressable style={({ pressed }) => [styles.atalhoBotao, pressed && styles.itemPressionado]} onPress={ligar}>
            <MaterialCommunityIcons name="phone-outline" size={16} color={cores.primaria} />
            <Text style={styles.atalhoTexto}>Ligar</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.atalhoBotao, pressed && styles.itemPressionado]}
            onPress={() => setAba('HISTORICO')}
          >
            <MaterialCommunityIcons name="history" size={16} color={cores.primaria} />
            <Text style={styles.atalhoTexto}>Histórico</Text>
          </Pressable>
        </View>

        {diasAtendimento.length > 0 && (
          <View style={styles.atendimentoSemanalWrap}>
            <View style={styles.atendimentoSemanalCard}>
              <View style={styles.atendimentoSemanalHeader}>
                <MaterialCommunityIcons name="calendar-week-outline" size={14} color={cores.primaria} />
                <Text style={styles.atendimentoSemanalRotulo}>Atendimento Semanal</Text>
              </View>
              <View style={styles.atendimentoSemanalDias}>
                {DIAS_SEMANA.map((dia) => {
                  const atende = diasAtendimento.includes(dia.valor);
                  return (
                    <View
                      key={dia.valor}
                      style={[styles.diaSemanaChip, atende && styles.diaSemanaChipAtivo]}
                    >
                      <Text style={[styles.diaSemanaTexto, atende && styles.diaSemanaTextoAtivo]}>{dia.rotulo}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
          </View>
        )}

        {ordemServico && <OrdemServicoCard ordemServico={ordemServico} />}

        <PainelLoja pontoVenda={pontoVenda} pontoVendaUuid={pontoVenda.id} aba={aba} onAba={setAba} />

        {/* Reagendar/Cancelar só faz sentido pra um compromisso que nasceu na agenda do
            promotor — uma OS de Direcionamento/campanha "encontrada" ao abrir a loja pela aba
            Lojas não é um compromisso da agenda dele pra reagendar/cancelar. */}
        {/* Quem segue a sequência do dia (docs/74) pula a vez por aqui em qualquer compromisso dele. */}
        {(ordemServico?.origem === 'AGENDA' || (exigeSequencia(usuario) && ordemServicoEscolhida && ordemServico)) && (
          <View style={styles.acoesCompromissoWrap}>
            <AcoesCompromisso
              ordemServico={ordemServico}
              onReagendar={() => navigation.navigate('ReagendarCompromisso', { ordemServico })}
              onCancelado={() => navigation.goBack()}
            />
          </View>
        )}
      </ScrollView>

      <View style={[styles.rodapeCheckin, { paddingBottom: espaco.lg + espacoInferior }]}>
        {erroCheckin && (
          <View style={styles.erroBox}>
            <Text style={styles.erroTexto}>{erroCheckin}</Text>
          </View>
        )}
        {emAndamentoEmOutraLoja && !erroCheckin && (
          <View style={styles.avisoForaRaio}>
            <MaterialCommunityIcons name="alert-outline" size={16} color={amber[700]} />
            <Text style={styles.avisoForaRaioTexto}>
              Você já está em uma visita em {visitaEmAndamento.pontoVenda.fantasia}. Finalize-a antes de iniciar outra.
            </Text>
          </View>
        )}
        {bloqueioRota && !erroCheckin && (
          <View style={styles.avisoForaRaio}>
            <MaterialCommunityIcons name="lock-outline" size={16} color={amber[700]} />
            <Text style={styles.avisoForaRaioTexto}>
              {bloqueioRota} Para iniciar mesmo assim, peça a autorização de um gestor.
            </Text>
          </View>
        )}
        {liberacao && !visitaEmAndamento && !erroCheckin && (
          <View style={styles.avisoForaRaio}>
            <MaterialCommunityIcons name="shield-check-outline" size={16} color={amber[700]} />
            <Text style={styles.avisoForaRaioTexto}>Visita autorizada por {liberacao.autorizada_por.nome}.</Text>
          </View>
        )}
        {!visitaEmAndamento && !bloqueioRota && !dentroDoRaio && !erroCheckin && lojaComLocalizacao && correcaoLigada && distancia !== null && (
          <View style={styles.foraRaioCorrecao}>
            <View style={styles.avisoForaRaioLinha}>
              <MaterialCommunityIcons name="map-marker-distance" size={16} color={amber[700]} />
              <Text style={styles.avisoForaRaioTexto}>{cerca
                  ? `Você está a ${textoDistancia(distancia)} da loja. A localização dela está confirmada: fora do raio de ${Math.round(raio)} m o check-in é recusado.`
                  : `Você está a ${textoDistancia(distancia)} da loja. Fora do raio o check-in é recusado.`}
              </Text>
            </View>
            <View style={styles.foraRaioBotoes}>
              <Pressable style={({ pressed }) => [styles.foraRaioBotao, pressed && styles.itemPressionado]} onPress={abrirCorrecao} accessibilityRole="button">
                <MaterialCommunityIcons name="map-marker-check-outline" size={16} color={cores.primaria} />
                <Text style={styles.foraRaioBotaoTexto}>A loja é aqui? Corrigir localização</Text>
              </Pressable>
              <Pressable style={({ pressed }) => [styles.foraRaioBotao, pressed && styles.itemPressionado]} onPress={() => void localizacao.atualizar()} accessibilityRole="button">
                <MaterialCommunityIcons name="crosshairs-gps" size={16} color={cores.primaria} />
                <Text style={styles.foraRaioBotaoTexto}>Ler o GPS de novo</Text>
              </Pressable>
            </View>
          </View>
        )}
        {!visitaEmAndamento && !bloqueioRota && !dentroDoRaio && !erroCheckin && lojaComLocalizacao && !(correcaoLigada && distancia !== null) && (
          <View style={styles.avisoForaRaio}>
            <MaterialCommunityIcons name="alert-outline" size={16} color={amber[700]} />
            <Text style={styles.avisoForaRaioTexto}>
              {cerca
                ? `A localização desta loja está confirmada: fora do raio de ${Math.round(raio)} m o servidor recusa o check-in.`
                : 'Você ainda está fora do raio. Dá pra iniciar, mas o servidor pode recusar o check-in.'}
            </Text>
          </View>
        )}
        {!visitaEmAndamento && modoSemLocalizacao === 'CAPTURAR' && !erroCheckin && (
          <View style={styles.avisoForaRaio}>
            <MaterialCommunityIcons name="map-marker-plus-outline" size={16} color={amber[700]} />
            <Text style={styles.avisoForaRaioTexto}>
              Faça o check-in dentro da loja: o local de agora fica gravado como a localização dela.
            </Text>
          </View>
        )}

        {saidaOutra && visitaEmAndamento && (
          <View style={styles.saidaOutra}>
            <View style={styles.saidaOutraCabecalho}>
              <MaterialCommunityIcons name="lock-outline" size={18} color={amber[800]} />
              <Text style={styles.saidaOutraTitulo}>Visita aberta na {visitaEmAndamento.pontoVenda.fantasia}</Text>
            </View>
            <Text style={styles.saidaOutraTexto}>
              Você saiu de lá às {new Date(saidaOutra.saiu_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} e não
              finalizou. Finalize nesse horário para fazer o check-in aqui.
            </Text>
            <Pressable
              style={({ pressed }) => [styles.botaoPrimario, pressed && styles.botaoPressionado]}
              onPress={() => finalizarOutraMutation.mutate()}
              disabled={finalizarOutraMutation.isPending || checkinMutation.isPending}
              accessibilityRole="button"
            >
              <Text style={styles.botaoPrimarioTexto}>
                {finalizarOutraMutation.isPending
                  ? 'Finalizando...'
                  : `Finalizar às ${new Date(saidaOutra.saiu_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} e fazer check-in`}
              </Text>
            </Pressable>
          </View>
        )}

        <Pressable
          style={({ pressed }) => [
            styles.botaoPrimario,
            !visitaEmAndamento && !dentroDoRaio && !checkinMutation.isPending && styles.botaoPrimarioFora,
            pressed && styles.botaoPressionado,
          ]}
          onPress={iniciarVisita}
          disabled={checkinMutation.isPending || emAndamentoQuery.isPending}
        >
          {!checkinMutation.isPending && (
            <MaterialCommunityIcons
              name={visitaEmAndamento ? 'arrow-right-circle-outline' : 'play-circle-outline'}
              size={20}
              color={!visitaEmAndamento && !dentroDoRaio ? cores.primariaEscura : cores.onPrimaria}
            />
          )}
          <Text
            style={[
              styles.botaoPrimarioTexto,
              !visitaEmAndamento && !dentroDoRaio && !checkinMutation.isPending && { color: cores.primariaEscura },
            ]}
          >
            {checkinMutation.isPending
              ? 'Confirmando localização...'
              : emAndamentoNestaLoja
                ? 'Continuar visita'
                : emAndamentoEmOutraLoja
                  ? 'Ir para a visita em andamento'
                  : bloqueioRota
                    ? 'Pedir autorização do gestor'
                    : 'Iniciar visita'}
          </Text>
        </Pressable>
      </View>

      <AutorizacaoGestorModal
        visible={pedindoAutorizacao}
        enviando={enviandoAutorizacao}
        erro={erroAutorizacao}
        motivo={`${bloqueioRota ?? 'Esta visita está fora da sua agenda.'}`}
        acao="Autorizar visita"
        onEnviarCodigo={(codigo) => void autorizar({ codigo })}
        onEnviarSenha={(email, senha) => void autorizar({ email, senha })}
        onClose={() => setPedindoAutorizacao(false)}
      />

      {/* Mapa de verdade, em tela cheia — aqui sim com zoom/arrastar/bússola/localização, sem
          nenhuma ScrollView por perto brigando pelo gesto. */}
      <Modal visible={mapaExpandido} animationType="slide" onRequestClose={() => setMapaExpandido(false)}>
        <View style={styles.mapaExpandidoContainer}>
          {localizacao.coords && centroMapa && (
            <MapView
              userInterfaceStyle="light"
              style={styles.mapa}
              initialRegion={{
                latitude: centroMapa.latitude,
                longitude: centroMapa.longitude,
                latitudeDelta: 0.006,
                longitudeDelta: 0.006,
              }}
              showsCompass
              showsMyLocationButton
              showsUserLocation
            >
              {marcadoresMapa}
            </MapView>
          )}
          <Pressable
            style={[styles.mapaExpandidoFechar, { top: insets.top + espaco.sm }]}
            onPress={() => setMapaExpandido(false)}
            hitSlop={12}
          >
            <MaterialCommunityIcons name="close" size={20} color={cores.texto} />
          </Pressable>
          <View style={[styles.mapaExpandidoRodape, { paddingBottom: espaco.lg + insets.bottom }]}>
            <Text style={styles.mapaExpandidoNome} numberOfLines={1}>
              {pontoVenda.fantasia}
            </Text>
            {distancia !== null && (
              <Text style={styles.mapaExpandidoDistancia}>
                {semLimite ? 'Sem limite de distância' : dentroDoRaio ? 'Dentro do raio' : 'Fora do raio'} ·{' '}
                {distancia >= 1000 ? `${(distancia / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(distancia)} m`}
              </Text>
            )}
            <Pressable
              style={({ pressed }) => [styles.mapaExpandidoBotaoRota, pressed && styles.itemPressionado]}
              onPress={abrirRota}
            >
              <MaterialCommunityIcons name="navigation-variant-outline" size={16} color={cores.onPrimaria} />
              <Text style={styles.mapaExpandidoBotaoRotaTexto}>Traçar rota</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function OrdemServicoCard({ ordemServico }: { ordemServico: OrdemServico }) {
  return (
    <View style={styles.osCardWrap}>
      <View style={styles.osCard}>
        <View style={styles.osTopo}>
          <Text style={styles.osRotulo}>Ordem de serviço</Text>
          <View style={styles.osTagsLinha}>
            {ordemServico.prioridade === 'ALTA' && (
              <View style={styles.osTagAlta}>
                <Text style={styles.osTagAltaTexto}>Alta prioridade</Text>
              </View>
            )}
            {!!ordemServico.tipo_visita && (
              <View style={[styles.osTag, { backgroundColor: ordemServico.tipo_visita.cor }]}>
                <Text style={styles.osTagTexto}>{ordemServico.tipo_visita.descricao}</Text>
              </View>
            )}
          </View>
        </View>
        <Text style={styles.osTitulo}>
          {ordemServico.direcionamento?.descricao ?? ordemServico.objetivo_visita?.descricao ?? 'Visita agendada'}
        </Text>
        <View style={styles.osGrade}>
          <View style={styles.osGradeCelula}>
            <Text style={styles.osGradeRotulo}>Prazo</Text>
            <Text style={styles.osGradeValor}>
              {new Date(ordemServico.prazo_fim).toLocaleDateString('pt-BR')}
              {ordemServico.horario_previsto ? ` às ${ordemServico.horario_previsto}` : ''}
            </Text>
          </View>
          {!!ordemServico.objetivo_visita && (
            <View style={styles.osGradeCelula}>
              <Text style={styles.osGradeRotulo}>Objetivo</Text>
              <Text style={styles.osGradeValor}>{ordemServico.objetivo_visita.descricao}</Text>
            </View>
          )}
        </View>
        {!ordemServico.obrigatoria && <Text style={styles.osTexto}>Sugestão — não bloqueante.</Text>}
        {!!ordemServico.observacao && <Text style={styles.osTexto}>{ordemServico.observacao}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: cores.fundo,
  },
  corpo: {
    flex: 1,
  },
  mapaHero: {
    height: 220,
    backgroundColor: neutro[200],
  },
  mapa: {
    flex: 1,
  },
  mapaCarregando: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaco.xl,
  },
  mapaCarregandoTexto: {
    fontSize: 14,
    color: cores.textoSecundario,
    textAlign: 'center',
  },
  pinLoja: {
    width: 34,
    height: 34,
    borderRadius: raioUI.md,
    backgroundColor: cores.primaria,
    borderWidth: 3,
    borderColor: cores.branco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinLojaIcone: {
    marginTop: -1,
  },
  pontoUsuario: {
    width: 16,
    height: 16,
    borderRadius: raioUI.pill,
    backgroundColor: verde[600],
    borderWidth: 3,
    borderColor: cores.branco,
  },
  chipsOverlay: {
    position: 'absolute',
    left: espaco.md,
    top: espaco.md,
    flexDirection: 'row',
    gap: espaco.sm,
  },
  botaoExpandir: {
    position: 'absolute',
    right: espaco.md,
    top: espaco.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 30,
    paddingHorizontal: espaco.sm + 2,
    borderRadius: raioUI.pill,
    backgroundColor: cores.fundoCard,
    ...sombraCard,
  },
  botaoExpandirTexto: {
    fontSize: 12,
    fontWeight: '700',
    color: cores.texto,
  },
  mapaExpandidoContainer: {
    flex: 1,
    backgroundColor: neutro[200],
  },
  mapaExpandidoFechar: {
    position: 'absolute',
    right: espaco.lg,
    width: 40,
    height: 40,
    borderRadius: raioUI.pill,
    backgroundColor: cores.fundoCard,
    alignItems: 'center',
    justifyContent: 'center',
    ...sombraCard,
  },
  mapaExpandidoRodape: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: cores.fundoCard,
    borderTopLeftRadius: raioUI.xl,
    borderTopRightRadius: raioUI.xl,
    padding: espaco.lg,
    gap: 2,
    ...sombraCard,
  },
  mapaExpandidoNome: {
    ...tipografia.destaque,
    fontSize: 17,
    color: cores.texto,
  },
  mapaExpandidoDistancia: {
    fontSize: 13,
    color: cores.textoSecundario,
    marginBottom: espaco.sm,
  },
  mapaExpandidoBotaoRota: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espaco.sm,
    minHeight: 48,
    borderRadius: raioUI.md,
    backgroundColor: cores.primaria,
  },
  mapaExpandidoBotaoRotaTexto: {
    color: cores.onPrimaria,
    fontSize: 15,
    fontWeight: '700',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 26,
    paddingHorizontal: espaco.sm + 2,
    borderRadius: raioUI.pill,
    backgroundColor: cores.fundoCard,
    ...sombraCard,
  },
  chipPonto: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  chipQuadrado: {
    width: 7,
    height: 7,
    borderRadius: 2,
  },
  chipTexto: {
    fontSize: 12,
    fontWeight: '700',
    color: neutro[700],
  },
  distanciaCardWrap: {
    paddingHorizontal: espaco.lg,
    marginTop: -26,
  },
  distanciaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    backgroundColor: cores.fundoCard,
    borderWidth: 1,
    borderRadius: raioUI.lg,
    padding: espaco.md,
    ...sombraCard,
    shadowOpacity: 0.12,
    shadowRadius: 16,
  },
  distanciaIconeCirculo: {
    width: 44,
    height: 44,
    borderRadius: raioUI.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  distanciaTextos: {
    flex: 1,
    minWidth: 0,
  },
  distanciaTitulo: {
    fontSize: 15,
    fontWeight: '700',
  },
  distanciaSubtitulo: {
    fontSize: 12,
    color: cores.textoSecundario,
    marginTop: 1,
  },
  distanciaNumero: {
    fontSize: 22,
    fontWeight: '800',
    color: cores.texto,
    fontVariant: ['tabular-nums'],
  },
  identificacaoRow: {
    flexDirection: 'row',
    gap: espaco.md,
    padding: espaco.lg,
    alignItems: 'flex-start',
  },
  fachadaPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: raioUI.md,
    backgroundColor: neutro[200],
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  fachadaPlaceholderTexto: {
    fontSize: 9,
    fontWeight: '600',
    color: cores.textoTerciario,
  },
  identificacaoTextos: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  fantasia: {
    ...tipografia.tituloGrande,
    color: cores.texto,
  },
  endereco: {
    fontSize: 13,
    color: cores.textoSecundario,
  },
  contexto: {
    fontSize: 12,
    color: cores.textoTerciario,
  },
  atalhosRow: {
    flexDirection: 'row',
    gap: espaco.sm,
    paddingHorizontal: espaco.lg,
  },
  atalhoBotao: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raioUI.md,
    backgroundColor: cores.fundoCard,
  },
  itemPressionado: {
    backgroundColor: neutro[100],
  },
  atalhoTexto: {
    fontSize: 13,
    fontWeight: '700',
    color: neutro[700],
  },
  // Mesma família visual do card de Ordem de Serviço (osCard, abaixo) — fundo/borda/raio
  // idênticos, de propósito: os dois são "cards informativos" da mesma tela, não deviam ter
  // tratamentos diferentes. Ver docs/45-CHECKIN-ATENDIMENTO-SEMANAL.md.
  atendimentoSemanalWrap: {
    paddingHorizontal: espaco.lg,
    paddingTop: espaco.md,
  },
  atendimentoSemanalCard: {
    borderRadius: raioUI.lg,
    backgroundColor: cores.primariaClara,
    borderWidth: 1,
    borderColor: cores.primariaBorda,
    padding: espaco.md,
    gap: espaco.sm,
  },
  atendimentoSemanalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  atendimentoSemanalRotulo: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: cores.primaria,
  },
  atendimentoSemanalDias: {
    flexDirection: 'row',
    gap: espaco.xs,
  },
  diaSemanaChip: {
    flex: 1,
    height: 34,
    borderRadius: raioUI.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  diaSemanaChipAtivo: {
    backgroundColor: cores.primaria,
  },
  diaSemanaTexto: {
    fontSize: 12.5,
    fontWeight: '700',
    color: cores.primariaEscura,
  },
  diaSemanaTextoAtivo: {
    color: cores.branco,
  },
  osCardWrap: {
    paddingHorizontal: espaco.lg,
    paddingTop: espaco.lg,
  },
  osCard: {
    borderRadius: raioUI.lg,
    backgroundColor: cores.primariaClara,
    borderWidth: 1,
    borderColor: cores.primariaBorda,
    padding: espaco.md,
    gap: espaco.sm,
  },
  osTopo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: espaco.sm,
  },
  osRotulo: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: cores.primariaEscura,
  },
  osTagsLinha: {
    flexDirection: 'row',
    gap: 6,
  },
  osTagAlta: {
    backgroundColor: cores.erroFundo,
    borderRadius: raioUI.sm,
    paddingHorizontal: espaco.sm,
    paddingVertical: 2,
  },
  osTagAltaTexto: {
    fontSize: 11,
    fontWeight: '700',
    color: cores.erro,
  },
  osTag: {
    borderRadius: raioUI.sm,
    paddingHorizontal: espaco.sm,
    paddingVertical: 2,
  },
  osTagTexto: {
    color: cores.onPrimaria,
    fontSize: 11,
    fontWeight: '700',
  },
  osTitulo: {
    fontSize: 16,
    fontWeight: '700',
    color: primaria[900],
  },
  osGrade: {
    flexDirection: 'row',
    gap: espaco.sm,
  },
  osGradeCelula: {
    flex: 1,
    backgroundColor: cores.fundoCard,
    borderRadius: raioUI.sm,
    padding: espaco.sm,
    gap: 1,
  },
  osGradeRotulo: {
    fontSize: 11,
    fontWeight: '600',
    color: cores.textoSecundario,
  },
  osGradeValor: {
    fontSize: 13,
    fontWeight: '700',
    color: cores.texto,
  },
  osTexto: {
    fontSize: 13,
    color: primaria[700],
  },
  acoesCompromissoWrap: {
    paddingHorizontal: espaco.lg,
    paddingBottom: espaco.xl,
  },
  rodapeCheckin: {
    backgroundColor: cores.fundoCard,
    borderTopWidth: 1,
    borderTopColor: cores.divisor,
    padding: espaco.lg,
    gap: espaco.sm,
  },
  // Visita aberta em outra loja com saída detectada (docs/92).
  saidaOutra: {
    gap: espaco.sm,
    padding: espaco.md,
    borderRadius: raioUI.lg,
    backgroundColor: amber[50],
    borderWidth: 1,
    borderColor: amber[200],
    marginBottom: espaco.sm,
  },
  saidaOutraCabecalho: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  saidaOutraTitulo: { fontSize: 15, fontWeight: '800', color: amber[800], flexShrink: 1 },
  saidaOutraTexto: { fontSize: 13, lineHeight: 18, color: amber[800] },
  avisoForaRaio: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: espaco.sm,
  },
  avisoForaRaioTexto: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    color: amber[700],
  },
  // Check-in fora do raio com a correção pelo app ligada (docs/185).
  foraRaioCorrecao: {
    backgroundColor: cores.acentoClaro,
    borderWidth: 1,
    borderColor: cores.acentoBorda,
    borderRadius: raioUI.md,
    padding: espaco.md,
    gap: espaco.sm,
  },
  avisoForaRaioLinha: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  foraRaioBotoes: { gap: espaco.xs },
  foraRaioBotao: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    backgroundColor: cores.fundoCard,
    borderWidth: 1,
    borderColor: cores.primariaBorda,
    borderRadius: raioUI.md,
    paddingVertical: espaco.sm,
    paddingHorizontal: espaco.md,
  },
  foraRaioBotaoTexto: { ...tipografia.corpoSecundario, fontWeight: '700', color: cores.primaria },
  seloConfiancaWrap: { paddingHorizontal: espaco.lg, marginTop: -espaco.sm, marginBottom: espaco.sm },
  erroBox: {
    backgroundColor: cores.erroFundo,
    borderWidth: 1,
    borderColor: cores.erroBorda,
    borderRadius: raioUI.md,
    padding: espaco.md,
  },
  erroTexto: {
    color: cores.erro,
    fontSize: 14,
  },
  botaoPrimario: {
    flexDirection: 'row',
    gap: espaco.sm,
    backgroundColor: cores.primaria,
    borderRadius: raioUI.md,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    ...sombraCard,
    shadowColor: cores.primaria,
    shadowOpacity: 0.3,
  },
  botaoPrimarioFora: {
    backgroundColor: cores.fundoCard,
    borderWidth: 1.5,
    borderColor: cores.primariaBorda,
    shadowOpacity: 0,
    elevation: 0,
  },
  botaoPressionado: {
    opacity: 0.85,
  },
  botaoPrimarioTexto: {
    ...tipografia.botao,
    color: cores.onPrimaria,
    fontSize: 17,
  },
  centro: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaco.xxl,
    backgroundColor: cores.fundoCard,
  },
  permissaoIcone: {
    width: 64,
    height: 64,
    borderRadius: raioUI.lg,
    backgroundColor: cores.primariaClara,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: espaco.lg,
  },
  permissaoTitulo: {
    ...tipografia.subtitulo,
    color: cores.texto,
    textAlign: 'center',
  },
  permissaoTexto: {
    fontSize: 14,
    color: cores.textoSecundario,
    textAlign: 'center',
    marginTop: espaco.sm,
    marginBottom: espaco.xl,
  },
});
