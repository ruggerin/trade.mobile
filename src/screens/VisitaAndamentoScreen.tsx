import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEspacoInferior } from '../lib/useEspacoInferior';
import { AdicionarProdutoSortimentoModal } from '../components/AdicionarProdutoSortimentoModal';
import { AbasLoja, type AbaLoja } from '../components/AbasLoja';
import { ComentariosRegistroModal } from '../components/ComentariosRegistroModal';
import { PainelLoja, type AbaPainelLoja } from '../components/PainelLoja';
import { ConfirmarRupturaModal } from '../components/ConfirmarRupturaModal';
import { FinalizarVisitaModal, type ItemBloqueado } from '../components/FinalizarVisitaModal';
import { ProdutoDetalheModal, type ProdutoDetalhe } from '../components/ProdutoDetalheModal';
import { VisitaConcluida, type ResumoVisita } from '../components/VisitaConcluida';
import { PontosDaVisita } from '../components/pontos/PontosDaVisita';
import { RegistroDetalheModal, type RegistroDetalhe } from '../components/RegistroDetalheModal';
import { RegistroFormModal, type RegistroFormResultado } from '../components/RegistroFormModal';
import { CartaoAcompanhamento } from '../components/CartaoAcompanhamento';
import { cartoesDaVisita } from '../lib/acompanhamentos';
import {
  acompanhamentosRespondidosEmOutrasVisitas,
  lerAcompanhamentosCache,
  listarRespostasDaVisita,
} from '../lib/db/filaAcompanhamentos';
import { buscarProdutosDisponiveis } from '../lib/api/campanhas';
import { buscarNaoLidos } from '../lib/api/comentarios';
import { buscarOrdemServico } from '../lib/api/ordensServico';
import {
  buscarAutonomiaCatalogo,
  buscarAutonomiaSortimento,
  buscarCancelamentoRegistroPermitido,
  buscarCancelamentoVisitaPermitido,
  buscarConfigCheckout,
  buscarDirecionamentoBloqueiaCheckout,
} from '../lib/api/parametros';
import { buscarSaidaDetectada, buscarVisita } from '../lib/api/visitas';
import { calcularDistanciaMetros } from '../lib/location/distancia';
import { regraDoRaioNoCheckout } from '../lib/checkoutRaio';
import { buscarSortimento } from '../lib/api/sortimentoPontoVenda';
import { lerUltimosRegistrosCache, lerUltimosRegistrosNaFila } from '../lib/db/ultimosRegistrosCache';
import { listarTiposRegistro } from '../lib/api/tiposRegistro';
import { useAuth } from '../lib/auth/AuthContext';
import { acaoConcluida, entraNasAcoes, formulariosDaOsForaDaPessoa, juntarUltimosRegistros, obrigatoriasQueTravam, obrigatorioParaMim, progressoLista, valeParaMim } from '../lib/acaoObrigatoria';
import { motivoExclusaoVisita } from '../lib/db/filaVisitas';
import { descartarRascunhoRegistro, listarRascunhosRegistro, type RascunhoRegistro } from '../lib/db/rascunhosRegistro';
import { resumoRascunho } from '../lib/rascunhoRegistro';
import { linhasDoFormulario, linhasFeitas, nivelDoCardPorLinha, nomeDoCardDaLinha, registrosDaLinha, type LinhaGuiada } from '../lib/linhasGuiadas';
import { listarDepartamentos, listarMarcas, listarSecoes } from '../lib/api/catalogo';
import { chaveRascunho } from '../lib/rascunhoRegistro';
import { modoVendas, podeTirarPedido } from '../lib/pedidoVenda';
import { CartaoPedidoDaVisita, OcorrenciasDaVisita } from '../components/encerramento/ocorrencias';
import { EncerrarVisitaVendedor } from '../components/encerramento/EncerrarVisitaVendedor';
import { useAlertasDaLoja, useVisitaVendedor } from '../lib/useVisitaVendedor';
import { AbaPendencias } from '../components/pendencias/AbaPendencias';
import { montarPendencias, type Pendencia } from '../lib/pendencias';
import {
  criarConferenciaLocal,
  desfazerConferenciaPendente,
  listarConferenciasDaVisita,
  resolvidosEmOutrasVisitas,
  type ConferenciaLocal,
  type RespostaConferencia,
} from '../lib/db/filaConferencias';
import { gerarUuidLocal } from '../lib/uuid';
import { AcoesNestaLoja } from '../components/acoes/AcoesNestaLoja';
import {
  etapasEncerramento,
  precisaEtapaCiente,
  progressoCiente,
  seloDesfecho,
  type CienteLocal,
  type DesfechoLocal,
  type EncerramentoVisita,
} from '../lib/encerramentoVisita';
import { obterLocalizacaoAtual } from '../lib/location/useLocalizacaoAtual';
import { useEstaOnline } from '../lib/network';
import type { PontosVendaStackParamList } from '../navigation/PontosVendaStack';
import type {
  AcompanhamentoAberto,
  PontoVenda,
  ProdutoDisponivel,
  RespostaAcompanhamento,
  SortimentoPontoVenda,
  TipoRegistro,
} from '../types/api';
import { copiarImagemParaArmazenamentoPersistente, type RegistroLocal } from '../lib/db/filaRegistros';
import {
  cancelarRegistroVisitaLocal,
  cancelarVisitaLocal,
  criarRegistroVisitaLocal,
  descartarVisitaLocalForcado,
  descartarVisitaRejeitada,
  finalizarVisitaLocal,
  lerVisitaLocal,
  listarRegistrosLocais,
  reabrirVisitaLocal,
  responderAcompanhamentoLocal,
  RascunhosPendentesError,
  tentarEnviarAgora,
} from '../lib/visitaLocal';
import { useAoAtualizarFilaEnvio } from '../lib/useFilaEnvioAtualizada';
import { descreverEmbalagem } from '../lib/embalagem';
import { useDescarteVisita } from '../lib/useDescarteVisita';
import { useReenvioAutorizado } from '../lib/useReenvioAutorizado';
import { avisoPedidoInicial, paramsPedidoDaVisita, rotaExiste, ROTA_SUGESTAO_PEDIDO } from '../lib/navegacaoVendedor';
import { buscarSugestaoPedidoLigada } from '../lib/api/sugestaoPedido';
import {
  avisoSeparacao,
  avisoSeparacaoNoEncerramento,
  botaoPedidoComSeparacao,
  comSeparacao,
  podeSeparar,
  somarNaSeparacao,
  tirarDaSeparacao,
  type EmbalagemDoMix,
  type Oportunidade,
} from '../lib/sinergiaVisita';
import { useSinergiaVisita } from '../lib/useSinergiaVisita';
import { AbaMixVisita } from '../components/visita/AbaMixVisita';
import { CartaoOportunidades } from '../components/visita/CartaoOportunidades';
import { CartaoResumoIa, useResumoVisitaDisponivel } from '../components/visita/CartaoResumoIa';
import { useAssistenteDisponivel } from '../components/inicio/CartaoAssistente';
import { IconeTipoRegistro } from '../components/IconeTipoRegistro';
import { ReposicaoVisita } from '../components/reposicao/ReposicaoVisita';
import { daVisita, obrigatoriasDaReposicao } from '../lib/reposicao';
import { useReposicoes } from '../lib/useReposicoes';
import { amber, cores, espaco, primaria, neutro, raio, sombraCard, sombraFlutuante, tipografia, verde, vermelho } from '../theme';

type Props = NativeStackScreenProps<PontosVendaStackParamList, 'VisitaAndamento'>;
// Só 4 abas — Dados cadastrais e Histórico da loja vivem JUNTOS em "Loja" (uma rolagem só, dados
// em cima e "Últimas visitas" embaixo). Decisão do protótipo Claude Design (docs/…/CLAUDE.md:
// "Visita Andamento.dc.html, aba Loja → Últimas visitas") — diverge de uma rodada anterior desta
// mesma tela, que tinha Dados e Histórico como abas separadas; o check-in (`PontoVendaCheckinScreen`)
// continua com as duas separadas, porque lá elas cabem cada uma na própria tela sem concorrer com
// Ações/Mix/Registros.
type Aba = 'LOJA' | 'ACOES' | 'PENDENCIAS' | 'TRADE' | 'MIX' | 'PRODUTOS' | 'REGISTROS';

interface GrupoCampanha {
  campanhaUuid: string;
  titulo: string;
  produtos: ProdutoDisponivel[];
}

// Item de sortimento já reduzido ao que o checklist precisa — só os de tipo_item PRODUTO viram
// linha aqui (SECAO/DEPARTAMENTO/MARCA inteiros ainda não são resolvidos em produtos individuais
// no app, ver docs/14-SORTIMENTO-PONTO-VENDA.md §6/§9).
interface ItemSortimentoProduto {
  produtoUuid: string;
  descricao: string;
  imagemUrl: string | null;
  codigoBarras: string | null;
  propriedade: string | null;
  pendente: boolean;
  produtoChave: boolean;
  secaoUuid: string | null;
  secaoDescricao: string | null;
  departamentoUuid: string | null;
  departamentoDescricao: string | null;
}

// Critério de agrupamento da aba Mix — "Produto" é a opção "sem agrupamento" (lista plana).
// Marca ainda não tem dado real (ProdutoAuditoria não tem marca_id até
// docs/27-BUSCA-MULTIPLA-DE-PRODUTOS.md sair do papel), então cai tudo num grupo único e
// honesto ("Sem marca cadastrada") em vez de fingir que funciona.
type CriterioAgrupamentoMix = 'DEPARTAMENTO' | 'SECAO' | 'MARCA' | 'PRODUTO';

// docs/05-APP-MOBILE-UX.md §3.5 — tela mais usada do app: lista de produtos a auditar
// (agrupada por campanha) + "Registro geral" + finalizar visita. A visita e os registros vivem
// na fila de envio local (ver docs/04-APP-MOBILE.md "Fila offline de envio") até serem
// confirmados pelo servidor — esta tela nunca fala com a API diretamente, só lê/escreve o
// SQLite local (lib/visitaLocal.ts) e deixa o motor de sincronização (lib/filaEnvio.ts) cuidar
// do envio sozinho, em segundo plano, quando houver rede.
// Três abas com papéis bem separados — correção feita depois de uma primeira modelagem errada
// (a aba de produtos virou um segundo caminho de preencher formulário, concorrendo com Ações):
// "Ações" é TUDO que preenche um registro nesta visita — ações obrigatórias
// (TipoRegistro.acao_obrigatoria, resolvida por escopo SEMPRE/CAMPANHA/CONTRATO) e formulários de
// Ordem de Serviço/Direcionamento. "Mix" é só REFERÊNCIA — lista o mix do PDV (docs/14-SORTIMENTO-PONTO-VENDA.md,
// termo "Mix" ver docs/27-BUSCA-MULTIPLA-DE-PRODUTOS.md §4), sem abrir formulário nenhum ao
// tocar; pra registrar algo sobre um produto do mix, o caminho é Ações → Registro geral →
// "Vincular a" (que já enxerga campanha + mix juntos pra busca). "Registros" lista TODOS os
// registros já feitos nesta visita — geral ou vinculado a produto, campanha ou avulso — pra nada
// "sumir" da vista do promotor. Cancelar (com confirmação) é permitido ali, parametrizável por
// empresa — ver REGISTRO_CANCELAMENTO_PERMITIDO em lib/api/parametros.ts.
// "1h 12min" / "32min" — sem hora quando dá menos de uma, mesmo formato do protótipo Claude Design.
function formatarCronometro(inicioISO: string): string {
  const seg = Math.max(0, Math.floor((Date.now() - new Date(inicioISO).getTime()) / 1000));
  const h = Math.floor(seg / 3600);
  const min = Math.floor(seg / 60) % 60;
  return h > 0 ? `${h}h ${String(min).padStart(2, '0')}min` : `${min}min`;
}

// "Cód. 1234 · Centro, Manaus" abaixo do nome no cabeçalho — basta um print da tela pra saber qual
// loja é, mesmo com fantasia repetida entre filiais (chamado #27). Partes ausentes somem.
function identificacaoLoja(pdv: PontoVenda | null | undefined): string {
  if (!pdv) return '';
  const local = [pdv.bairro, pdv.cidade].filter(Boolean).join(', ');
  return [pdv.codigo_externo ? `Cód. ${pdv.codigo_externo}` : null, local || null].filter(Boolean).join(' · ');
}

// Horas e minutos do "Saída detectada · 10:56 (5 min)" × "Se finalizar agora · 11:19 (28 min)" — docs/92.
function textosSaida(saiuEmISO: string, inicioISO: string) {
  const hora = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const inicio = new Date(inicioISO).getTime();
  const saiu = new Date(saiuEmISO);
  const agora = new Date();
  return {
    horaSaida: hora(saiu),
    minutosSaida: Math.max(0, Math.round((saiu.getTime() - inicio) / 60_000)),
    horaAgora: hora(agora),
    minutosAgora: Math.max(0, Math.round((agora.getTime() - inicio) / 60_000)),
  };
}

export function VisitaAndamentoScreen({ route, navigation }: Props) {
  const { visitaLocalId, pedidoInicial } = route.params;
  const { usuario } = useAuth();
  const queryClient = useQueryClient();
  const online = useEstaOnline();
  const insets = useSafeAreaInsets();
  // Dentro das abas a barra já cuida da área segura de baixo (ver useEspacoInferior).
  const espacoInferior = useEspacoInferior();
  const [erroRegistro, setErroRegistro] = useState<string | null>(null);
  const [modalAberto, setModalAberto] = useState(false);
  // Só preenchido quando o formulário abre a partir da aba Ações — pula a etapa de escolher o
  // tipo, já que a Ação em si já É um TipoRegistro específico. Ver RegistroFormModal.tipoFixo.
  const [tipoFixoModal, setTipoFixoModal] = useState<TipoRegistro | null>(null);
  // Formulário em andamento aberto no modal (docs/99) — null = formulário novo.
  const [rascunhoModal, setRascunhoModal] = useState<RascunhoRegistro | null>(null);
  // Card de uma linha da lista guiada (docs/103) que abriu o formulário.
  const [linhaModal, setLinhaModal] = useState<LinhaGuiada | null>(null);
  const rascunhosQuery = useQuery({
    queryKey: ['rascunhos-registro', visitaLocalId],
    queryFn: () => listarRascunhosRegistro(visitaLocalId),
  });
  const rascunhos = rascunhosQuery.data ?? [];
  // Preenchido quando o formulário abre a partir de um produto do Mix — o produto já é o
  // contexto, não faz sentido pedir "vincular a" de novo. Ver RegistroFormModal.produtoContexto.
  const [produtoContextoModal, setProdutoContextoModal] = useState<{ uuid: string; descricao: string } | null>(null);
  // "Ainda está lá?" que abriu o formulário (Continua com formulário, ou a justificativa do
  // Acabou) — a resposta só vai pra fila depois que o registro salvar (docs/83 §5.4).
  const [respostaPendente, setRespostaPendente] = useState<{
    acompanhamentoUuid: string;
    resposta: RespostaAcompanhamento;
    valoresIniciais: Record<string, string> | null;
    vinculo: { tipoVinculo: 'SECAO' | 'DEPARTAMENTO' | 'MARCA'; uuid: string; descricao: string; marcaUuid: string | null } | null;
  } | null>(null);
  const [aba, setAba] = useState<Aba>('ACOES');
  const [abaLoja, setAbaLoja] = useState<AbaPainelLoja>('DADOS');
  // Cronômetro do cabeçalho — só força um re-render por segundo (o texto em si é derivado de
  // `visita.inicioEm` mais abaixo), mesmo truque do protótipo. Sem `visita` ainda (tela carregando)
  // o efeito abaixo não agenda nada; ver o `useEffect` logo após a query da visita.
  const [, forcarTick] = useState(0);
  const [modalAdicionarProdutoAberto, setModalAdicionarProdutoAberto] = useState(false);
  const [produtoDetalhe, setProdutoDetalhe] = useState<ProdutoDetalhe | null>(null);
  const [registroDetalhe, setRegistroDetalhe] = useState<RegistroDetalhe | null>(null);
  // Feedback do gestor (docs/28 §3) já durante a visita, não só depois no Histórico — só faz
  // sentido pra registro que já sincronizou (tem servidorId), comentário é conversa online, não
  // faz parte da fila offline. Ver docs/29-NOTIFICACOES-MOBILE.md (item que motivou isto).
  const [feedbackRegistro, setFeedbackRegistro] = useState<RegistroLocal | null>(null);
  const naoLidosQuery = useQuery({ queryKey: ['comentarios-nao-lidos'], queryFn: buscarNaoLidos, retry: false });
  const registrosComNaoLido = useMemo(
    () => new Set((naoLidosQuery.data?.registros ?? []).map((r) => r.registro_id)),
    [naoLidosQuery.data],
  );
  // Só pra distinguir "nunca existiu" de "existiu e acabou de ser apagada porque terminou de
  // sincronizar" quando a query de baixo devolve null — ver useEffect mais abaixo.
  const jaViuVisita = useRef(false);
  // Último estado visto antes da visita sumir — é o que diz SE ela terminou de verdade (estava
  // FINALIZADA_LOCAL) ou se foi apagada no meio do caminho (descartada/cancelada).
  const ultimoStatusVisto = useRef<string | null>(null);

  const visitaQuery = useQuery({
    queryKey: ['visita-local', visitaLocalId],
    queryFn: () => lerVisitaLocal(visitaLocalId),
  });
  const visita = visitaQuery.data ?? null;
  if (visita) {
    jaViuVisita.current = true;
    ultimoStatusVisto.current = visita.status;
  }

  // Cronômetro "X min na loja" do cabeçalho — só corre enquanto a visita está mesmo em andamento
  // (ABERTA localmente = RASCUNHO/CHECKIN_ENVIADO); parado nos demais estados (rejeitada,
  // finalizada aguardando envio) pra não continuar contando depois que o promotor já saiu.
  const cronometroAtivo = visita?.status === 'RASCUNHO' || visita?.status === 'CHECKIN_ENVIADO';
  useEffect(() => {
    if (!cronometroAtivo) return;
    const id = setInterval(() => forcarTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [cronometroAtivo]);

  // A visita já apareceu e agora a query devolve vazio. Antes de concluir "sumiu", relê o SQLite
  // direto: se a linha ainda existe, o problema é a query (não os dados) — restaura na tela e
  // registra no log; se não existe, registra isso também. Sem este passo, um retorno vazio
  // transitório da query virava "visita sincronizada/saiu do aparelho" mesmo com a visita intacta.
  useEffect(() => {
    if (visita || !jaViuVisita.current) return;
    let ativo = true;
    void lerVisitaLocal(visitaLocalId).then((linha) => {
      if (!ativo) return;
      console.log(
        `[visita-tela] query devolveu vazio (status=${visitaQuery.status}/${visitaQuery.fetchStatus}, erro=${String(visitaQuery.error)}) — linha no banco: ${linha ? linha.status : 'AUSENTE'}`,
      );
      if (linha) queryClient.setQueryData(['visita-local', visitaLocalId], linha);
    });
    return () => {
      ativo = false;
    };
  }, [visita, visitaLocalId, visitaQuery.status, visitaQuery.fetchStatus, visitaQuery.error, queryClient]);

  const registrosQuery = useQuery({
    queryKey: ['registros-local', visitaLocalId],
    queryFn: () => listarRegistrosLocais(visitaLocalId),
  });
  const registrosLocais = useMemo(
    () => (registrosQuery.data ?? []).filter((r) => r.status !== 'DESCARTADO'),
    [registrosQuery.data],
  );

  // Coleta guiada (lista predefinida de produtos no formulário): quais produtos já têm registro
  // deste tipo NESTA visita — o check verde de cada item da lista no RegistroFormModal.
  const produtosColetadosPorTipo = useCallback(
    (tipoRegistroUuid: string): ReadonlySet<string> =>
      new Set(
        registrosLocais
          .filter((r) => r.tipoRegistroUuid === tipoRegistroUuid && r.produtoAuditoriaUuid)
          .map((r) => r.produtoAuditoriaUuid as string),
      ),
    [registrosLocais],
  );

  // Lista guiada de seções/linhas (docs/100): linhas deste formulário já registradas nesta visita.
  const linhasColetadasPorTipo = useCallback(
    (tipoRegistroUuid: string, nivel: 'SECAO' | 'DEPARTAMENTO' | 'MARCA'): ReadonlySet<string> =>
      linhasFeitas(registrosLocais, tipoRegistroUuid, nivel),
    [registrosLocais],
  );

  // Concorrente por marca (docs/85): embalagens já salvas nesta visita, por formulário — a lista de
  // marcas do formulário mostra "500 ml · 1,5 L" em cada marca.
  const embalagensColetadasPorTipo = useCallback(
    (tipoRegistroUuid: string) =>
      registrosLocais
        .filter((r) => r.tipoRegistroUuid === tipoRegistroUuid && r.marcaUuid && r.embalagemUnidade)
        .map((r) => ({
          marcaUuid: r.marcaUuid as string,
          marcaDescricao: (r.vinculoDescricao ?? '').split(' · ')[0] || 'Marca',
          embalagem: descreverEmbalagem(r.embalagemQuantidade, r.embalagemUnidade) ?? '',
        })),
    [registrosLocais],
  );

  // O motor de sincronização roda em segundo plano (nunca via React Query) — sem isso, a tela
  // não saberia quando o check-in foi aceito/recusado ou um registro terminou de enviar.
  const releLocal = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['visita-local', visitaLocalId] });
    void queryClient.invalidateQueries({ queryKey: ['registros-local', visitaLocalId] });
    void queryClient.invalidateQueries({ queryKey: ['respostas-acompanhamento', visitaLocalId] });
    // A fila de envio pode ter acabado de mandar um registro que confirma um formulário de
    // Direcionamento (respondido_em) — reler a OS reflete isso na aba Ações assim que a rede
    // voltar, sem o promotor precisar sair e voltar da tela.
    void queryClient.invalidateQueries({ queryKey: ['ordem-servico', visita?.ordemServicoId] });
  }, [queryClient, visitaLocalId, visita?.ordemServicoId]);
  useAoAtualizarFilaEnvio(releLocal);

  const pontoVenda = visita?.pontoVenda;
  const pontoVendaUuid = pontoVenda?.id;

  // Visita do vendedor (docs/161): aba Trade, pedido dentro da visita, ciente e desfecho ao
  // encerrar. Só no modo vendas; o fluxo do promotor não muda.
  const vendedor = modoVendas(usuario);
  const vv = useVisitaVendedor({
    ativo: vendedor,
    usuarioId: usuario?.id,
    pontoVendaUuid,
    visitaLocalId,
    visitaServidorId: visita?.servidorId,
  });
  // Sinergia na visita (docs/187): aba Mix com "+" (VISITA_VENDEDOR_MIX) e o cartão "Oportunidades
  // desta visita" (VISITA_VENDEDOR_OPORTUNIDADES), só com o que o aparelho já tem.
  const comTrade = usuario?.empresa?.trade_habilitado !== false;
  const sinergia = useSinergiaVisita({
    ativo: vendedor,
    mixLigado: vv.parametros.mix,
    oportunidadesLigado: vv.parametros.oportunidades,
    alertasTrade: vv.parametros.alertasTrade,
    comTrade,
    pontoVendaUuid,
    visitaLocalId,
    alertas: vv.alertas,
    pedido: vv.pedido,
  });
  const assistenteDisponivel = useAssistenteDisponivel();
  // Resumo da visita pela IA (docs/198 §1, VISITA_VENDEDOR_RESUMO_IA): só o vendedor, só no toque.
  const resumoIaDisponivel = useResumoVisitaDisponivel();
  // "Montar pedido sugerido" do cartão do resumo: só com a Sugestão de pedido (PEDIDO_VENDA_SUGESTAO) ligada.
  const sugestaoPedidoQuery = useQuery({ queryKey: ['pedido-venda-sugestao'], queryFn: buscarSugestaoPedidoLigada, enabled: vendedor && resumoIaDisponivel });
  const sugestaoPedidoDisponivel = (sugestaoPedidoQuery.data ?? false) && rotaExiste(navigation as never, ROTA_SUGESTAO_PEDIDO);
  const [oportunidadesAbertas, setOportunidadesAbertas] = useState(false);
  // Cientes dados nesta visita (etapa 1): começam com os que já estavam guardados na visita.
  const [ciencias, setCiencias] = useState<CienteLocal[]>([]);
  const cienciasCarregadas = useRef(false);
  useEffect(() => {
    if (cienciasCarregadas.current || !visita) return;
    cienciasCarregadas.current = true;
    if (visita.encerramento?.ciencias?.length) setCiencias(visita.encerramento.ciencias);
  }, [visita]);
  const [encerrando, setEncerrando] = useState<{ usarSaida: boolean } | null>(null);
  const [desfechoFinal, setDesfechoFinal] = useState<DesfechoLocal | null>(null);

  // Formulários exigidos pela Ordem de Serviço desta visita (de um Direcionamento, ou
  // vinculados direto numa OS manual avulsa) — ver docs/25-DIRECIONAMENTO-ORDEM-SERVICO.md §6.
  // Só online: é dado que pode ter mudado desde o check-in (outro promotor pode ter respondido
  // o mesmo formulário, se a OS for de fila aberta), sem sentido de cache offline aqui, e a
  // visita não fica bloqueada por essa consulta falhar (mesmo padrão de produtosQuery/
  // sortimentoQuery nesta mesma tela).
  const ordemServicoQuery = useQuery({
    queryKey: ['ordem-servico', visita?.ordemServicoId],
    queryFn: () => buscarOrdemServico(visita!.ordemServicoId!),
    // Sem `online`: sem sinal, buscarOrdemServico cai pro cache local da OS.
    enabled: Boolean(visita?.ordemServicoId),
  });

  const produtosQuery = useQuery({
    queryKey: ['campanhas-disponiveis', pontoVendaUuid],
    queryFn: () => buscarProdutosDisponiveis(pontoVendaUuid as string),
    enabled: Boolean(pontoVendaUuid),
  });
  const produtos = produtosQuery.data ?? [];

  const sortimentoQuery = useQuery({
    queryKey: ['sortimento', pontoVendaUuid],
    queryFn: () => buscarSortimento(pontoVendaUuid as string),
    enabled: Boolean(pontoVendaUuid),
  });
  const autonomiaSortimentoQuery = useQuery({
    queryKey: ['autonomia-sortimento'],
    queryFn: buscarAutonomiaSortimento,
  });
  const autonomiaSortimento = autonomiaSortimentoQuery.data ?? 'AUTONOMO';
  const autonomiaCatalogoQuery = useQuery({
    queryKey: ['autonomia-catalogo'],
    queryFn: buscarAutonomiaCatalogo,
  });
  const autonomiaCatalogo = autonomiaCatalogoQuery.data ?? 'REQUER_APROVACAO';
  const cancelamentoPermitidoQuery = useQuery({
    queryKey: ['cancelamento-registro-permitido'],
    queryFn: buscarCancelamentoRegistroPermitido,
  });
  const cancelamentoPermitido = cancelamentoPermitidoQuery.data ?? false;
  const cancelamentoVisitaPermitidoQuery = useQuery({
    queryKey: ['cancelamento-visita-permitido'],
    queryFn: buscarCancelamentoVisitaPermitido,
  });
  const cancelamentoVisitaPermitido = cancelamentoVisitaPermitidoQuery.data ?? false;
  const bloqueiaCheckoutQuery = useQuery({
    queryKey: ['direcionamento-bloqueia-checkout'],
    queryFn: buscarDirecionamentoBloqueiaCheckout,
  });
  const bloqueiaCheckout = bloqueiaCheckoutQuery.data ?? false;
  // Checkout pela saída detectada (docs/92): raio, sugestão da saída e fechamento automático.
  const configCheckoutQuery = useQuery({ queryKey: ['config-checkout'], queryFn: buscarConfigCheckout });
  const configCheckout = configCheckoutQuery.data;
  const visitaAbertaNoServidor = !!visita?.servidorId && visita.status === 'CHECKIN_ENVIADO';
  const saidaQuery = useQuery({
    queryKey: ['saida-detectada', visita?.servidorId],
    queryFn: () => buscarSaidaDetectada(visita!.servidorId!),
    enabled: !!configCheckout?.sugerirSaida && visitaAbertaNoServidor && online,
    refetchInterval: 60_000,
    retry: false,
  });
  const saida = visitaAbertaNoServidor ? (saidaQuery.data ?? null) : null;
  // A visita pode ter sido fechada no servidor sem o aparelho saber: automático (docs/92 peça D) ou
  // checkout forçado pelo gestor. Só consulta nas empresas com o fechamento automático ligado.
  const visitaServidorQuery = useQuery({
    queryKey: ['visita-servidor', visita?.servidorId],
    queryFn: () => buscarVisita(visita!.servidorId!),
    enabled: (configCheckout?.automaticoMinutos ?? 0) > 0 && visitaAbertaNoServidor && online,
    refetchInterval: 120_000,
    retry: false,
  });
  const fechadaNoServidor =
    visitaAbertaNoServidor && visitaServidorQuery.data && visitaServidorQuery.data.status !== 'ABERTA' ? visitaServidorQuery.data : null;

  // Só os itens de tipo_item PRODUTO viram linha no checklist — ver ItemSortimentoProduto.
  const itensSortimento = useMemo<ItemSortimentoProduto[]>(() => {
    return (sortimentoQuery.data ?? [])
      .filter((item): item is SortimentoPontoVenda & { produto: NonNullable<SortimentoPontoVenda['produto']> } =>
        item.tipo_item === 'PRODUTO' && item.produto !== null,
      )
      .map((item) => ({
        produtoUuid: item.produto.id,
        descricao: item.produto.descricao,
        imagemUrl: item.produto.imagem_url,
        codigoBarras: item.produto.codigo_barras,
        propriedade: item.produto.propriedade,
        pendente: item.status_aprovacao === 'PENDENTE',
        produtoChave: item.produto.produto_chave,
        secaoUuid: item.produto.secao_uuid,
        secaoDescricao: item.produto.secao_descricao,
        departamentoUuid: item.produto.departamento_uuid,
        departamentoDescricao: item.produto.departamento_descricao,
      }));
  }, [sortimentoQuery.data]);
  const produtosJaNoSortimento = useMemo(() => new Set(itensSortimento.map((i) => i.produtoUuid)), [itensSortimento]);

  // Agrupamento da aba Mix — "níveis de exibição" do catálogo (Departamento/Seção/Marca), mais
  // "Produto" como lista plana sem agrupamento. Ver docs/27-BUSCA-MULTIPLA-DE-PRODUTOS.md §4.
  const [agrupamentoMix, setAgrupamentoMix] = useState<CriterioAgrupamentoMix>('SECAO');
  const gruposMix = useMemo(() => {
    if (agrupamentoMix === 'PRODUTO') {
      return itensSortimento.length > 0 ? [{ chave: 'todos', titulo: null as string | null, itens: itensSortimento }] : [];
    }
    const porGrupo = new Map<string, { titulo: string; itens: ItemSortimentoProduto[] }>();
    for (const item of itensSortimento) {
      let chave: string;
      let titulo: string;
      if (agrupamentoMix === 'DEPARTAMENTO') {
        chave = item.departamentoUuid ?? '__sem_departamento__';
        titulo = item.departamentoDescricao ?? 'Sem departamento';
      } else if (agrupamentoMix === 'SECAO') {
        chave = item.secaoUuid ?? '__sem_secao__';
        titulo = item.secaoDescricao ?? 'Sem seção';
      } else {
        chave = '__sem_marca__';
        titulo = 'Sem marca cadastrada';
      }
      const grupo = porGrupo.get(chave) ?? { titulo, itens: [] };
      grupo.itens.push(item);
      porGrupo.set(chave, grupo);
    }
    return Array.from(porGrupo.entries())
      .map(([chave, grupo]) => ({ chave, ...grupo }))
      .sort((a, b) => a.titulo.localeCompare(b.titulo));
  }, [itensSortimento, agrupamentoMix]);

  const tiposRegistroQuery = useQuery({
    queryKey: ['tipos-registro'],
    queryFn: listarTiposRegistro,
  });
  const tiposRegistroAtivos = useMemo(
    () => (tiposRegistroQuery.data ?? []).filter((t) => t.ativo),
    [tiposRegistroQuery.data],
  );
  // Formulário sem ícone não aparece pro promotor (pedido explícito — o ícone é o que identifica
  // o formulário na lista/ações). Só o tipo de ruptura escapa dessa regra, ver tipoRuptura.
  // Formulário obrigatório para a pessoa (docs/180) entra mesmo sem ícone: senão travaria o fim da
  // visita sem ter como preencher.
  const tiposRegistro = useMemo(() => tiposRegistroAtivos.filter((t) => !!t.icone || obrigatorioParaMim(t)), [tiposRegistroAtivos]);
  // Dropdown de "Registro geral" — só os tipos que podem aparecer soltos (decisão 8 de
  // docs/20-FORMULARIO-DINAMICO-CAMPANHA.md). Um tipo com disponivel_registro_livre=false ainda
  // aparece normalmente via Ação obrigatória (acoesPendentes, abaixo usa `tiposRegistro` cheio,
  // não esta lista filtrada) — só não deveria se repetir aqui, duplicando a mesma pendência.
  const tiposRegistroParaDropdown = useMemo(
    // "Para quem" (docs/145): formulário de outros perfis também fica fora do registro livre.
    () => tiposRegistro.filter((t) => t.disponivel_registro_livre && valeParaMim(t)),
    [tiposRegistro],
  );
  const tipoRegistroPorUuid = useMemo(() => {
    const mapa = new Map<string, TipoRegistro>();
    for (const tipo of tiposRegistroQuery.data ?? []) mapa.set(tipo.id, tipo);
    return mapa;
  }, [tiposRegistroQuery.data]);

  const registrosPorProduto = useMemo(() => {
    const mapa = new Map<string, RegistroLocal[]>();
    for (const registro of registrosLocais) {
      if (!registro.produtoAuditoriaUuid) continue;
      const lista = mapa.get(registro.produtoAuditoriaUuid) ?? [];
      lista.push(registro);
      mapa.set(registro.produtoAuditoriaUuid, lista);
    }
    return mapa;
  }, [registrosLocais]);

  const gruposPorCampanha = useMemo(() => {
    const grupos = new Map<string, GrupoCampanha>();
    for (const produto of produtos) {
      const grupo = grupos.get(produto.campanha_uuid) ?? {
        campanhaUuid: produto.campanha_uuid,
        titulo: produto.campanha_descricao,
        produtos: [],
      };
      grupo.produtos.push(produto);
      grupos.set(produto.campanha_uuid, grupo);
    }
    return Array.from(grupos.values());
  }, [produtos]);

  const registrosPorTipoRegistro = useMemo(() => {
    const mapa = new Map<string, RegistroLocal[]>();
    for (const registro of registrosLocais) {
      const lista = mapa.get(registro.tipoRegistroUuid) ?? [];
      lista.push(registro);
      mapa.set(registro.tipoRegistroUuid, lista);
    }
    return mapa;
  }, [registrosLocais]);

  // Ações pendentes desta visita — TipoRegistro com acao_obrigatoria=true, resolvido por
  // escopo (ver App\Enums\EscopoAcaoTipoRegistro no backend): SEMPRE entra sempre; CAMPANHA só
  // quando alguma campanha desta visita bate com a campanha configurada no tipo; CONTRATO só
  // quando o PDV tem contrato ativo (booleano vindo pronto do backend, o app nunca lida com
  // dado de contrato em si — ver docs/04-APP-MOBILE.md); LOJA_REDE só nas lojas/redes escolhidas
  // no tipo (docs/40); LINHA_AUSENTE onde o Mix desta loja não tem a linha (docs/80). Regra em
  // lib/acaoObrigatoria.ts.
  const campanhasDaVisita = useMemo(() => new Set(gruposPorCampanha.map((g) => g.campanhaUuid)), [gruposPorCampanha]);
  // Último registro por formulário com intervalo (docs/80 §5.2) — gravado junto do Mix pelo
  // buscarSortimento; relê o cache sempre que o Mix atualiza. Soma os registros de outras visitas
  // desta loja que ainda estão na fila do celular (sem sinal, o servidor ainda não sabe deles).
  const ultimosRegistrosQuery = useQuery({
    queryKey: ['ultimos-registros', pontoVendaUuid, visitaLocalId, sortimentoQuery.dataUpdatedAt],
    queryFn: async () =>
      juntarUltimosRegistros(
        await lerUltimosRegistrosCache(pontoVendaUuid as string),
        await lerUltimosRegistrosNaFila(pontoVendaUuid as string, visitaLocalId).catch(() => ({})),
      ),
    enabled: Boolean(pontoVendaUuid) && !sortimentoQuery.isLoading,
  });
  const acoesPendentes = useMemo(
    () =>
      // Ações de sempre + formulários "obrigatório para" a pessoa (chamado #91, docs/180).
      tiposRegistro.filter((t) =>
        entraNasAcoes(t, pontoVenda, campanhasDaVisita, sortimentoQuery.data, {
          ultimosRegistros: ultimosRegistrosQuery.data,
          inicioVisita: visita?.inicioEm,
        }),
      ),
    [tiposRegistro, campanhasDaVisita, pontoVenda, sortimentoQuery.data, ultimosRegistrosQuery.data, visita?.inicioEm],
  );

  // Um card por linha (docs/103): as linhas de cada Ação assim, com o mesmo cálculo da janela
  // (Mix da loja em cache + catálogo do nível, ou a lista fixa).
  const precisaCatalogo = (n: 'SECAO' | 'DEPARTAMENTO' | 'MARCA') =>
    acoesPendentes.some((t) => nivelDoCardPorLinha(t) === n && t.linha_origem !== 'FIXA');
  const secoesCardsQuery = useQuery({ queryKey: ['secoes-auditoria'], queryFn: listarSecoes, enabled: precisaCatalogo('SECAO') });
  const departamentosCardsQuery = useQuery({ queryKey: ['departamentos-auditoria'], queryFn: listarDepartamentos, enabled: precisaCatalogo('DEPARTAMENTO') });
  const marcasCardsQuery = useQuery({ queryKey: ['marcas-auditoria'], queryFn: listarMarcas, enabled: precisaCatalogo('MARCA') });
  function linhasDaAcao(t: TipoRegistro): LinhaGuiada[] {
    const n = nivelDoCardPorLinha(t);
    if (!n) return [];
    const catalogo = n === 'SECAO' ? secoesCardsQuery.data : n === 'DEPARTAMENTO' ? departamentosCardsQuery.data : marcasCardsQuery.data;
    return linhasDoFormulario(t, catalogo ?? [], sortimentoQuery.data) ?? [];
  }

  // "Ainda está lá?" (docs/83 §3.2) — os acompanhamentos abertos da loja vêm junto do Mix
  // (buscarSortimento grava o cache), então funciona offline; as respostas ficam na fila local.
  const acompanhamentosQuery = useQuery({
    queryKey: ['acompanhamentos-pdv', pontoVendaUuid, sortimentoQuery.dataUpdatedAt],
    queryFn: () => lerAcompanhamentosCache(pontoVendaUuid as string),
    enabled: Boolean(pontoVendaUuid) && !sortimentoQuery.isLoading,
  });
  const respostasAcompanhamentoQuery = useQuery({
    queryKey: ['respostas-acompanhamento', visitaLocalId],
    queryFn: async () => ({
      destaVisita: await listarRespostasDaVisita(visitaLocalId),
      outrasVisitas: await acompanhamentosRespondidosEmOutrasVisitas(visitaLocalId),
    }),
  });
  const cartoesAcompanhamento = useMemo(
    () =>
      cartoesDaVisita(acompanhamentosQuery.data ?? [], {
        inicioVisita: visita?.inicioEm,
        respondidosEmOutrasVisitas: respostasAcompanhamentoQuery.data?.outrasVisitas,
        respostasDestaVisita: new Map((respostasAcompanhamentoQuery.data?.destaVisita ?? []).map((r) => [r.acompanhamentoUuid, r.resposta])),
      }),
    [acompanhamentosQuery.data, respostasAcompanhamentoQuery.data, visita?.inicioEm],
  );
  const acompanhamentosPendentes = cartoesAcompanhamento.filter((c) => !c.respostaNestaVisita);

  // Aba Pendências do promotor (PENDENCIAS_NA_VISITA, docs/186): os alertas abertos da loja (lista
  // guardada no aparelho) e as respostas desta visita na fila local. O "Ainda está lá?" vem junto.
  const alertasLojaQuery = useAlertasDaLoja(pontoVendaUuid, !vendedor);
  const pendenciasLigadas = !vendedor && !!alertasLojaQuery.data?.pendencias_na_visita;
  const conferenciasQuery = useQuery({
    queryKey: ['conferencias-alerta', visitaLocalId],
    queryFn: async () => ({
      destaVisita: await listarConferenciasDaVisita(visitaLocalId),
      resolvidosFora: await resolvidosEmOutrasVisitas(visitaLocalId),
    }),
    enabled: pendenciasLigadas,
  });
  const gruposPendencias = useMemo(
    () =>
      pendenciasLigadas
        ? montarPendencias(alertasLojaQuery.data?.alertas ?? [], {
            origensAcompanhamento: new Set(cartoesAcompanhamento.map((c) => c.acompanhamento.origem.id).filter((id): id is string => !!id)),
            resolvidosEmOutrasVisitas: conferenciasQuery.data?.resolvidosFora,
          })
        : [],
    [pendenciasLigadas, alertasLojaQuery.data, cartoesAcompanhamento, conferenciasQuery.data?.resolvidosFora],
  );
  const conferenciasPorAlerta = useMemo(
    () => new Map((conferenciasQuery.data?.destaVisita ?? []).map((c) => [c.registroUuid, c] as const)),
    [conferenciasQuery.data?.destaVisita],
  );
  const pendenciasSemResposta = gruposPendencias.reduce((n, g) => n + g.itens.filter((p) => !conferenciasPorAlerta.has(p.alerta.id)).length, 0);

  // Formulários da Ordem de Serviço ainda não respondidos — soma "de servidor" (respondido_em)
  // com "local, ainda não sincronizado" (já existe um RegistroLocal pra esse tipo_registro,
  // mesmo que a fila de envio não tenha confirmado com o servidor ainda) pra não mostrar de
  // novo algo que o promotor acabou de responder offline. Cabeçalho da seção usa o nome do
  // Direcionamento quando existe; cai pra um rótulo genérico numa OS manual com formulário
  // vinculado direto (§7.2 do doc).
  const formulariosPendentesOS = useMemo(() => {
    const formularios = ordemServicoQuery.data?.formularios ?? [];
    return formularios.filter((f) => {
      if (f.respondido_em) return false;
      if ((registrosPorTipoRegistro.get(f.tipo_registro.id)?.length ?? 0) > 0) return false;
      return true;
    });
  }, [ordemServicoQuery.data, registrosPorTipoRegistro]);

  // Progresso das obrigatórias no cabeçalho — Ações (sempre obrigatórias) + formulários
  // obrigatórios do Direcionamento desta OS, cada um "feito" quando já tem registro nesta visita
  // ou já veio respondido do servidor (respondido_em).
  const formulariosObrigatoriosOS = useMemo(
    () => (ordemServicoQuery.data?.formularios ?? []).filter((f) => f.obrigatorio),
    [ordemServicoQuery.data],
  );
  // Reposição depois da entrega (docs/173 §2): a aberta da loja fica no topo da visita e conta como
  // obrigatória; a feita hoje continua ali como "Reposição feita".
  const reposicoes = useReposicoes(usuario);
  const reposicoesDaVisita = useMemo(() => (pontoVendaUuid ? daVisita(reposicoes.lista, pontoVendaUuid) : []), [reposicoes.lista, pontoVendaUuid]);
  const obrigatoriasReposicao = obrigatoriasDaReposicao(reposicoesDaVisita);
  const reposicoesAbertas = useMemo(() => reposicoesDaVisita.filter((r) => r.status === 'ABERTA'), [reposicoesDaVisita]);
  const totalObrigatorias = acoesPendentes.length + formulariosObrigatoriosOS.length + obrigatoriasReposicao.total;
  const feitasObrigatorias =
    obrigatoriasReposicao.feitas +
    acoesPendentes.filter((a) => acaoConcluida(a, registrosPorTipoRegistro.get(a.id) ?? [], sortimentoQuery.data)).length +
    formulariosObrigatoriosOS.filter((f) => f.respondido_em || (registrosPorTipoRegistro.get(f.tipo_registro.id)?.length ?? 0) > 0)
      .length;

  const abasDaVisita: AbaLoja<Aba>[] = [
    {
      chave: 'ACOES',
      rotulo: 'Ações',
      icone: 'clipboard-check-outline',
      // Com a aba Pendências, o "Ainda está lá?" conta lá.
      selo: acoesPendentes.length + formulariosPendentesOS.length + (pendenciasLigadas ? 0 : acompanhamentosPendentes.length) + reposicoesAbertas.length,
    },
    ...(pendenciasLigadas
      ? [{ chave: 'PENDENCIAS' as const, rotulo: 'Pendências', icone: 'alert-outline' as const, selo: pendenciasSemResposta + acompanhamentosPendentes.length }]
      : []),
    // Aba Trade do vendedor (PEDIDO_VENDA_ALERTAS_TRADE, docs/161): ocorrências que faltam resolver.
    ...(vendedor && vv.parametros.alertasTrade
      ? [{ chave: 'TRADE' as const, rotulo: 'Trade', icone: 'alert-decagram-outline' as const, selo: progressoCiente(vv.alertas, vv.pedido.produtosNoPedido, ciencias).faltam }]
      : []),
    // Aba Mix do vendedor (VISITA_VENDEDOR_MIX, docs/187): o selo conta o que já foi separado.
    ...(vendedor && vv.parametros.mix
      ? [{ chave: 'MIX' as const, rotulo: 'Mix', icone: 'view-grid-outline' as const, selo: Object.keys(sinergia.separacao).length }]
      : []),
    { chave: 'PRODUTOS', rotulo: 'Gôndola', icone: 'package-variant-closed' },
    { chave: 'REGISTROS', rotulo: 'Registros', icone: 'format-list-checks' },
    { chave: 'LOJA', rotulo: 'Loja', icone: 'store-outline' },
  ];
  const tituloFormulariosOS = ordemServicoQuery.data?.direcionamento?.descricao ?? 'Formulários desta ordem de serviço';

  // "Vincular a" (busca de produto no registro geral) enxerga campanha + sortimento juntos —
  // são só duas fontes alimentando a mesma lista de escolha, sem relação com os checklists
  // separados acima. campanha_uuid/campanha_descricao ficam vazios pros itens de sortimento
  // (não são usados fora do agrupamento por campanha, que não se aplica aqui).
  const produtosParaVincular = useMemo<ProdutoDisponivel[]>(() => {
    const extras = itensSortimento
      .filter((i) => !produtos.some((p) => p.produto_uuid === i.produtoUuid))
      .map((i) => ({
        produto_uuid: i.produtoUuid,
        descricao: i.descricao,
        imagem_url: i.imagemUrl,
        codigo_barras: i.codigoBarras,
        propriedade: i.propriedade,
        produto_chave: i.produtoChave,
        secao_uuid: i.secaoUuid,
        secao_descricao: i.secaoDescricao,
        campanha_uuid: '',
        campanha_descricao: '',
      }));
    return [...produtos, ...extras];
  }, [produtos, itensSortimento]);

  // Contagem de referência do Mix — quantos itens do mix já têm pelo menos um registro nesta
  // visita. Só informativo (a aba Mix é referência livre, não tem "completar" obrigatório).
  const totalMixRegistrados = itensSortimento.filter(
    (i) => (registrosPorProduto.get(i.produtoUuid)?.length ?? 0) > 0,
  ).length;

  // Produtos-chave do Mix sem nenhum registro — nomeados na confirmação de finalizar em vez de
  // só contados, ver confirmarFinalizacao() e docs/16-GRANULARIDADE-CHECKLIST-AUDITORIA.md §6.
  const produtosChaveFaltando = useMemo(() => {
    const nomes = new Map<string, string>();
    for (const i of itensSortimento) {
      if (i.produtoChave && (registrosPorProduto.get(i.produtoUuid)?.length ?? 0) === 0) {
        nomes.set(i.produtoUuid, i.descricao);
      }
    }
    return Array.from(nomes.values());
  }, [itensSortimento, registrosPorProduto]);

  const criarRegistroMutation = useMutation({
    mutationFn: (resultado: RegistroFormResultado) =>
      criarRegistroVisitaLocal({
        usuarioId: usuario!.id,
        visitaLocalId,
        resultado,
        produtoDescricao: resultado.produtoDescricao ?? null,
      }),
    onSuccess: async (registro, resultado) => {
      setErroRegistro(null);
      if (resultado.acompanhamentoUuid && respostaPendente?.acompanhamentoUuid === resultado.acompanhamentoUuid) {
        await responderAcompanhamentoLocal({
          usuarioId: usuario!.id,
          visitaLocalId,
          acompanhamentoUuid: resultado.acompanhamentoUuid,
          resposta: respostaPendente.resposta,
          registroLocalId: registro.id,
        }).catch(() => setErroRegistro('O registro foi salvo, mas a conferência não. Responda o cartão de novo.'));
        setRespostaPendente(null);
      }
      releLocal();
      // Coleta guiada por lista de produtos: o modal volta sozinho pra lista — só fecha se precisar
      // abrir a confirmação de ruptura logo abaixo (dois modais empilhados não dá).
      if (resultado.permanecerAberto && !resultado.produtosAusentesConfirmaveis?.length) return;
      setModalAberto(false);
      setProdutoContextoModal(null);
      // Ruptura confirmada (decisão 4 de docs/20-FORMULARIO-DINAMICO-CAMPANHA.md) — só abre a
      // tela de confirmação DEPOIS que o registro principal (com o campo SORTIMENTO) já salvou.
      // Guarda também as fotos do registro principal — decisão 4/§4.5: "os registros de ruptura
      // também recebem a mesma evidência (foto) da coleta que os gerou".
      if (resultado.produtosAusentesConfirmaveis?.length) {
        setConfirmacaoRuptura({
          produtos: resultado.produtosAusentesConfirmaveis,
          imagensUriOrigem: resultado.imagensUri ?? [],
        });
      }
    },
    onError: () => setErroRegistro('Não foi possível salvar o registro neste aparelho. Tente de novo.'),
  });

  // Ruptura confirmada — cria um VisitaRegistro de ruptura por produto confirmado, apontando pro
  // TipoRegistro com eh_ruptura=true da empresa (o mesmo que a Grade de Coleta já usa). Ver
  // App\Support\GranularidadeChecklist e docs/20-FORMULARIO-DINAMICO-CAMPANHA.md §4.5.
  const [confirmacaoRuptura, setConfirmacaoRuptura] = useState<{
    produtos: { produtoUuid: string; descricao: string }[];
    imagensUriOrigem: string[];
  } | null>(null);
  const tipoRuptura = useMemo(() => tiposRegistroAtivos.find((t) => t.eh_ruptura) ?? null, [tiposRegistroAtivos]);

  const confirmarRupturaMutation = useMutation({
    mutationFn: async (produtosConfirmados: { produtoUuid: string; descricao: string }[]) => {
      if (!tipoRuptura || !confirmacaoRuptura) return;
      for (const produto of produtosConfirmados) {
        // Cópia própria pra cada registro de ruptura (não reaproveita o mesmo caminho de
        // arquivo do registro principal) — a fila local assume que cada linha "dona" das
        // próprias fotos as apaga sozinha ao cancelar (ver cancelarRegistroVisitaLocal); um
        // caminho compartilhado entre registros locais diferentes quebraria essa suposição
        // (cancelar um apagaria a foto debaixo do outro).
        const imagensUri = await Promise.all(
          confirmacaoRuptura.imagensUriOrigem.map((uri) => copiarImagemParaArmazenamentoPersistente(uri)),
        );
        await criarRegistroVisitaLocal({
          usuarioId: usuario!.id,
          visitaLocalId,
          produtoDescricao: produto.descricao,
          resultado: {
            tipoRegistroUuid: tipoRuptura.id,
            produtoAuditoriaUuid: produto.produtoUuid,
            ruptura: true,
            imagensUri: imagensUri.length > 0 ? imagensUri : undefined,
          },
        });
      }
    },
    onSuccess: () => {
      setConfirmacaoRuptura(null);
      releLocal();
    },
    onError: () =>
      Alert.alert('Erro', 'Não foi possível registrar as rupturas confirmadas. Tente de novo pela aba Mix.'),
  });

  const cancelarRegistroMutation = useMutation({
    mutationFn: (registro: RegistroLocal) => cancelarRegistroVisitaLocal(visita?.servidorId ?? null, registro),
    onSuccess: () => {
      setErroRegistro(null);
      releLocal();
    },
    onError: () => setErroRegistro('Não foi possível cancelar o registro agora. Tente de novo.'),
  });

  function confirmarCancelamentoRegistro(registro: RegistroLocal) {
    Alert.alert('Cancelar registro', 'Tem certeza? Essa ação não pode ser desfeita.', [
      { text: 'Voltar', style: 'cancel' },
      { text: 'Cancelar registro', style: 'destructive', onPress: () => cancelarRegistroMutation.mutate(registro) },
    ]);
  }

  const [finalizarAberto, setFinalizarAberto] = useState(false);
  // Veio do push "visita ainda aberta" (docs/92): já abre o "Finalizar visita" — também quando a
  // tela já estava aberta e só os parâmetros mudaram.
  // docs/112: passa pelo mesmo aviso de formulário sem enviar — esperando os rascunhos carregarem,
  // senão a lista vazia do primeiro render deixava passar direto.
  const [pedirFinalizarAoCarregar, setPedirFinalizarAoCarregar] = useState(false);
  useEffect(() => {
    if (route.params.abrirFinalizar) setPedirFinalizarAoCarregar(true);
  }, [route.params.abrirFinalizar]);
  // Números mostrados na VisitaConcluida — guardados na hora do check-out, porque online a visita
  // (e os registros dela) some do aparelho logo depois que a fila confirma.
  const [resumoFinal, setResumoFinal] = useState<ResumoVisita | null>(null);
  // Visita e pedido do servidor no encerramento: o bloco "Pontos desta visita" (docs/162) pede os
  // pontos por eles mesmo depois que a visita sai do aparelho (integração V3, docs/164).
  const [chavesPontosFinal, setChavesPontosFinal] = useState<{ visita: string | null; pedido: string | null }>({ visita: null, pedido: null });

  // Longe da loja com a empresa exigindo raio no check-out (docs/92 peça A), ou com a cerca travada
  // em loja confirmada (docs/185 §2.6) — medido ao abrir o "Finalizar". Só aviso/bloqueio na tela:
  // quem decide de verdade é o servidor (regras em lib/checkoutRaio).
  const [foraDoRaio, setForaDoRaio] = useState<{ distanciaTexto: string; bloqueia: boolean } | null>(null);
  useEffect(() => {
    setForaDoRaio(null);
    const regra = finalizarAberto ? regraDoRaioNoCheckout(configCheckout, pontoVenda) : null;
    if (!regra) return;
    let cancelado = false;
    obterLocalizacaoAtual()
      .then((coords) => {
        const metros = calcularDistanciaMetros(coords.latitude, coords.longitude, regra.latitude, regra.longitude);
        if (cancelado || metros <= regra.raioMetros) return;
        setForaDoRaio({
          distanciaTexto: metros < 1000 ? `${Math.round(metros)} m` : `${(metros / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`,
          bloqueia: regra.bloqueia,
        });
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [finalizarAberto, configCheckout, pontoVenda]);

  const checkoutMutation = useMutation({
    mutationFn: async ({ usarSaidaDetectada, encerramento }: { usarSaidaDetectada: boolean; encerramento?: EncerramentoVisita | null }) => {
      const coords = await obterLocalizacaoAtual();
      await finalizarVisitaLocal({
        usuarioId: usuario!.id,
        visitaLocalId,
        latitude: coords.latitude,
        longitude: coords.longitude,
        obrigatorias: { feitas: feitasObrigatorias, total: totalObrigatorias },
        // A trava do "Obrigatório para" (docs/180) já é a do FinalizarVisitaModal, com "Preencher".
        obrigatoriasConferidas: true,
        usarSaidaDetectada,
        ...(encerramento ? { encerramento } : {}),
      });
    },
    onSuccess: () => {
      setFinalizarAberto(false);
      setEncerrando(null);
    },
    onError: (err) => {
      if (err instanceof RascunhosPendentesError) {
        setFinalizarAberto(false);
        setEncerrando(null);
        pedirFinalizar();
        return;
      }
      Alert.alert('Erro ao finalizar', 'Não foi possível confirmar sua localização. Tente de novo.');
    },
  });

  const descartarMutation = useMutation({
    mutationFn: () => descartarVisitaRejeitada(visitaLocalId),
    onSuccess: () => navigation.popToTop(),
    onError: () => Alert.alert('Erro', 'Não foi possível descartar esta visita. Tente de novo.'),
  });

  // Saídas pra visita TRAVADA na fila — ver descartarVisitaLocalForcado / reabrirVisitaLocal em
  // lib/visitaLocal.ts. Funcionam sem rede e sem depender do parâmetro de cancelamento da empresa.
  const descarteSeguro = useDescarteVisita(() => navigation.popToTop());
  // Check-in recusado: reenviar com o gestor (docs/116) direto daqui, sem caçar a aba Histórico (docs/128).
  const reenvio = useReenvioAutorizado(usuario?.id);

  const descartarForcadoMutation = useMutation({
    mutationFn: () => descartarVisitaLocalForcado(visita!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['visitas-locais-abertas'] });
      void queryClient.invalidateQueries({ queryKey: ['visitas-locais-pendentes'] });
      navigation.popToTop();
    },
    onError: () => Alert.alert('Erro', 'Não foi possível descartar esta visita. Tente de novo.'),
  });

  const reabrirMutation = useMutation({
    mutationFn: () => reabrirVisitaLocal(visitaLocalId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['visita-local', visitaLocalId] });
      void queryClient.invalidateQueries({ queryKey: ['visitas-locais-abertas'] });
    },
    onError: () => Alert.alert('Erro', 'Não foi possível reabrir a visita. Tente de novo.'),
  });

  const tentarNovamenteMutation = useMutation({
    mutationFn: () => tentarEnviarAgora(usuario!.id),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['visita-local', visitaLocalId] }),
  });

  function confirmarDescarteForcado() {
    const servidor = visita?.servidorId
      ? ' O servidor já conhece esta visita: vamos tentar cancelá-la lá, mas se não der o gestor pode ter que encerrá-la pelo admin.'
      : '';
    Alert.alert(
      'Descartar visita',
      `Tudo o que foi registrado nesta visita (inclusive fotos) será perdido e ela some do app.${servidor} Descartar mesmo assim?`,
      [
        { text: 'Voltar', style: 'cancel' },
        { text: 'Descartar', style: 'destructive', onPress: () => descartarForcadoMutation.mutate() },
      ],
    );
  }

  function confirmarReabertura() {
    Alert.alert(
      'Reabrir visita',
      'A visita volta para "em andamento" e o checkout pendente é cancelado. Você pode responder o que faltar e finalizar de novo.',
      [
        { text: 'Voltar', style: 'cancel' },
        { text: 'Reabrir', onPress: () => reabrirMutation.mutate() },
      ],
    );
  }

  const cancelarVisitaMutation = useMutation({
    mutationFn: () => cancelarVisitaLocal(visita!),
    onSuccess: () => navigation.popToTop(),
    onError: () => Alert.alert('Erro', 'Não foi possível cancelar a visita agora. Tente de novo.'),
  });

  function confirmarCancelamentoVisita() {
    Alert.alert(
      'Cancelar visita',
      'Os registros já feitos aqui (inclusive fotos) não contam mais. Essa ação não pode ser desfeita. Cancelar mesmo assim?',
      [
        { text: 'Voltar', style: 'cancel' },
        { text: 'Cancelar visita', style: 'destructive', onPress: () => cancelarVisitaMutation.mutate() },
      ],
    );
  }

  // Etapas do "Encerrar visita" do vendedor (docs/161). Ciente: VISITA_CIENTE_OBRIGATORIO ligado e
  // ocorrência ainda sem ciente; desfecho: VISITA_DESFECHO_OBRIGATORIO, ou COLETA_MOTIVO_OBRIGATORIO
  // numa visita sem pedido enviado (docs/195).
  const etapasDoEncerramento = etapasEncerramento({
    vendedor,
    desfechoObrigatorio: vv.parametros.desfechoObrigatorio,
    motivoSemPedido: vv.parametros.motivoSemPedido,
    pedidoEnviado: vv.pedido.estado === 'ENVIADO',
    etapaCiente: precisaEtapaCiente(vv.parametros.modo, vv.alertas, vv.pedido.produtosNoPedido),
  });

  function abrirPedidoDaVisita(abaPedido: 'trade' | null, abrirSugestao = false) {
    if (!visita || !pontoVenda) return;
    const p = vv.pedido;
    if (p.estado === 'ENVIADO' && !p.uuid) {
      Alert.alert('Pedido na fila', 'O pedido desta visita está guardado no celular e é enviado sozinho quando a internet voltar.');
      return;
    }
    // Itens que vieram de fora (rascunho do assistente, repetir pedido) entram só no pedido novo.
    // A separação da visita (docs/187) entra no rascunho que já existe ou no pedido novo.
    navigation.navigate(
      'PedidoVenda',
      comSeparacao(
        paramsPedidoDaVisita({
          pedidoUuid: p.uuid,
          estado: p.estado,
          pontoVenda: { id: pontoVenda.id, fantasia: pontoVenda.fantasia },
          visitaServidorId: visita.servidorId ?? null,
          visitaLocalId: visita.id,
          abrirAba: abaPedido,
          pedidoInicial,
          abrirSugestao,
        }),
        sinergia.separacao,
        p.estado,
        visita.id,
      ),
    );
  }

  // "+" do Mix e "Incluir no pedido" das Oportunidades: separa uma embalagem para o pedido da visita.
  function separar(produto: { id: string; descricao: string; codigo: string | null; precoTabela: number | null }, emb?: EmbalagemDoMix) {
    const embalagem = emb ?? sinergia.embalagens.get(produto.id) ?? { rotulo: 'UN', fator: 1, codigo_barras: null, preco: produto.precoTabela };
    void sinergia.mudarSeparacao((atual) => somarNaSeparacao(atual, produto, embalagem));
  }

  function agirNaOportunidade(o: Oportunidade) {
    if (o.acao === 'INCLUIR' && o.produto) separar(o.produto);
    else if (o.acao === 'VER_NO_MIX') setAba('MIX');
    else if (o.acao === 'VER_ETAPA') setOportunidadesAbertas(false);
    else if (o.acao === 'VER_NA_LOJA') {
      setAbaLoja('PEDIDOS');
      setAba('LOJA');
    }
  }

  // Assistente de IA (docs/171) só com ele ligado: abre a ficha do cliente na aba Assistente, onde o
  // vendedor pergunta. Nada é perguntado à IA sozinho.
  const abrirAssistente =
    vendedor && assistenteDisponivel && !!pontoVenda && navigation.getState().routeNames.includes('Cliente' as never)
      ? () => (navigation as unknown as { navigate: (rota: string, p: object) => void }).navigate('Cliente', { cliente: pontoVenda, abrirAba: 'assistente' })
      : null;

  function abrirModalGeral() {
    setRascunhoModal(null);
    setErroRegistro(null);
    setTipoFixoModal(null);
    setProdutoContextoModal(null);
    setRespostaPendente(null);
    setModalAberto(true);
  }

  function abrirModalAcao(tipo: TipoRegistro) {
    // Já tem este formulário em andamento? Oferece continuar em vez de começar do zero (docs/99).
    const emAndamento = rascunhos.filter((r) => r.tipoRegistroUuid === tipo.id);
    if (emAndamento.length > 0) {
      Alert.alert('Formulário em andamento', `Você já começou "${emAndamento[0].descricao}". Quer continuar?`, [
        { text: 'Continuar', onPress: () => continuarRascunho(emAndamento[0]) },
        { text: 'Começar outro', onPress: () => abrirNovoDaAcao(tipo) },
        { text: 'Voltar', style: 'cancel' },
      ]);
      return;
    }
    abrirNovoDaAcao(tipo);
  }

  // Card de uma linha (docs/103): continua o rascunho daquela linha, se houver; senão abre nela.
  function abrirLinhaDaAcao(tipo: TipoRegistro, linha: LinhaGuiada) {
    const nivel = nivelDoCardPorLinha(tipo)!;
    const chave = chaveRascunho(tipo.id, { recorte: null, produtoContexto: null, vinculo: { categoria: nivel, uuid: linha.uuid, label: linha.descricao } });
    const emAndamento = rascunhos.find((r) => r.chave === chave);
    if (emAndamento) {
      continuarRascunho(emAndamento);
      return;
    }
    abrirNovoDaAcao(tipo);
    setLinhaModal(linha);
  }

  function abrirNovoDaAcao(tipo: TipoRegistro) {
    setLinhaModal(null);
    setRascunhoModal(null);
    setErroRegistro(null);
    setTipoFixoModal(tipo);
    setProdutoContextoModal(null);
    setRespostaPendente(null);
    setModalAberto(true);
  }

  // Formulário em andamento (docs/99): abre exatamente onde parou.
  function continuarRascunho(r: RascunhoRegistro) {
    const tipo = tipoRegistroPorUuid.get(r.tipoRegistroUuid);
    if (!tipo) {
      Alert.alert('Formulário indisponível', 'Este formulário não está mais ativo. Você pode descartar o rascunho.');
      return;
    }
    setErroRegistro(null);
    setRespostaPendente(null);
    setLinhaModal(null);
    setTipoFixoModal(tipo);
    setProdutoContextoModal(r.dados.produtoContexto);
    setRascunhoModal(r);
    setModalAberto(true);
  }

  function descartarRascunho(r: RascunhoRegistro) {
    const fotos = r.dados.imagensUri.length;
    Alert.alert(
      'Descartar formulário?',
      `"${r.descricao}"${fotos > 0 ? ` e ${fotos === 1 ? 'a foto' : `as ${fotos} fotos`} dele` : ''} serão apagados deste aparelho. Não dá para recuperar.`,
      [
      { text: 'Voltar', style: 'cancel' },
      {
        text: 'Descartar',
        style: 'destructive',
        onPress: () => void descartarRascunhoRegistro(r).then(() => rascunhosQuery.refetch()),
      },
    ],
    );
  }

  useEffect(() => {
    if (!pedirFinalizarAoCarregar || !rascunhosQuery.isSuccess) return;
    setPedirFinalizarAoCarregar(false);
    pedirFinalizar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedirFinalizarAoCarregar, rascunhosQuery.isSuccess]);

  // Finalizar com formulário em andamento (docs/99): avisa e deixa escolher. Formulário
  // obrigatório continua travando pelo próprio "Finalizar visita" (a pendência segue aberta).
  function pedirFinalizar() {
    // Separação da visita (docs/187) sem pedido emitido com ela: avisa antes de encerrar, senão os
    // itens ficavam perdidos no aparelho e o desfecho não sabia deles.
    const semPedido = vendedor ? avisoSeparacaoNoEncerramento(sinergia.separacao, vv.pedido.estado) : null;
    if (semPedido) {
      Alert.alert(semPedido.titulo, semPedido.texto, [
        ...(semPedido.podeEmitir ? [{ text: 'Emitir pedido', onPress: () => abrirPedidoDaVisita(null) }] : []),
        {
          text: 'Encerrar sem eles',
          style: 'destructive' as const,
          onPress: () => void sinergia.mudarSeparacao(() => ({})).then(seguirFinalizar),
        },
        { text: 'Voltar', style: 'cancel' as const },
      ]);
      return;
    }
    seguirFinalizar();
  }

  function seguirFinalizar() {
    if (rascunhos.length === 0) {
      setFinalizarAberto(true);
      return;
    }
    const nomes = rascunhos.map((r) => `• ${r.descricao}`).join('\n');
    Alert.alert(
      rascunhos.length === 1 ? 'Formulário sem enviar' : `${rascunhos.length} formulários sem enviar`,
      `${nomes}\n\nEles ainda não foram salvos como registro.`,
      [
        { text: 'Continuar preenchendo', onPress: () => continuarRascunho(rascunhos[0]) },
        {
          text: 'Descartar e finalizar',
          style: 'destructive',
          onPress: () => {
            const fotos = rascunhos.reduce((n, r) => n + r.dados.imagensUri.length, 0);
            const descartarTudo = () =>
              void Promise.all(rascunhos.map((r) => descartarRascunhoRegistro(r, 'rascunho_descartado_pelo_promotor'))).then(() => {
                void rascunhosQuery.refetch();
                setFinalizarAberto(true);
              });
            if (fotos === 0) return descartarTudo();
            // docs/112: segunda confirmação — era fácil tocar aqui achando que salvava.
            Alert.alert(
              `Apagar ${fotos} ${fotos === 1 ? 'foto' : 'fotos'}?`,
              `${fotos === 1 ? 'A foto tirada' : 'As fotos tiradas'} nesses formulários (ex.: o "antes") ainda não foram enviadas e serão apagadas deste celular. Não dá para recuperar.`,
              [
                { text: 'Voltar e salvar', style: 'cancel', onPress: () => continuarRascunho(rascunhos[0]) },
                { text: 'Apagar e finalizar', style: 'destructive', onPress: descartarTudo },
              ],
            );
          },
        },
        { text: 'Voltar', style: 'cancel' },
      ],
    );
  }

  // "Ainda está lá?" — resposta direta (sem formulário) vai pra fila na hora.
  const responderDireto = useCallback(
    async (a: AcompanhamentoAberto, resposta: RespostaAcompanhamento) => {
      try {
        await responderAcompanhamentoLocal({ usuarioId: usuario!.id, visitaLocalId, acompanhamentoUuid: a.id, resposta });
      } catch {
        Alert.alert('Não foi possível salvar', 'Tente de novo.');
      }
      void queryClient.invalidateQueries({ queryKey: ['respostas-acompanhamento', visitaLocalId] });
    },
    [usuario, visitaLocalId, queryClient],
  );

  // Aba Pendências (docs/186): a resposta vai para a fila do aparelho e sai na próxima passada.
  const responderPendencia = useCallback(
    async (p: Pendencia, resposta: RespostaConferencia) => {
      try {
        await criarConferenciaLocal({
          id: gerarUuidLocal(),
          visitaLocalId,
          registroUuid: p.alerta.id,
          resposta,
          pedido: resposta !== 'NAO_VIU' && p.alerta.entrega ? p.alerta.entrega.pedido : null,
        });
      } catch {
        Alert.alert('Não foi possível salvar', 'Tente de novo.');
      }
      void queryClient.invalidateQueries({ queryKey: ['conferencias-alerta', visitaLocalId] });
    },
    [visitaLocalId, queryClient],
  );
  const desfazerPendencia = useCallback(
    async (c: ConferenciaLocal) => {
      await desfazerConferenciaPendente(c.id).catch(() => {});
      void queryClient.invalidateQueries({ queryKey: ['conferencias-alerta', visitaLocalId] });
    },
    [visitaLocalId, queryClient],
  );

  // "Ainda está lá?" (docs/83): na aba Ações ou, com a aba Pendências, lá.
  const blocoAindaEstaLa =
    cartoesAcompanhamento.length > 0 ? (
        <View style={styles.secao}>
          <Text style={styles.secaoTitulo}>Ainda está lá?</Text>
          <Text style={styles.secaoSubtitulo}>Registrado antes nesta loja — confira e responda.</Text>
          {cartoesAcompanhamento.map((c) => (
            <CartaoAcompanhamento
              key={c.acompanhamento.id}
              acompanhamento={c.acompanhamento}
              respostaNestaVisita={c.respostaNestaVisita}
              onContinua={() => continuaAcompanhamento(c.acompanhamento)}
              onAcabou={() => acabouAcompanhamento(c.acompanhamento)}
              onNaoConseguiVer={() => void responderDireto(c.acompanhamento, 'NAO_CONSEGUI_VER')}
            />
          ))}
        </View>
    ) : null;

  function abrirFormularioAcompanhamento(
    a: AcompanhamentoAberto,
    tipo: TipoRegistro,
    resposta: RespostaAcompanhamento,
    comContexto: boolean,
  ) {
    const o = a.origem;
    const uuidRecorte =
      o.tipo_vinculo === 'SECAO' ? o.secao_uuid : o.tipo_vinculo === 'DEPARTAMENTO' ? o.departamento_uuid : o.tipo_vinculo === 'MARCA' ? o.marca_uuid : null;
    const vinculo =
      comContexto && uuidRecorte && (o.tipo_vinculo === 'SECAO' || o.tipo_vinculo === 'DEPARTAMENTO' || o.tipo_vinculo === 'MARCA')
        ? { tipoVinculo: o.tipo_vinculo, uuid: uuidRecorte, descricao: o.vinculo_descricao ?? '', marcaUuid: o.marca_uuid }
        : null;
    setRascunhoModal(null);
    setErroRegistro(null);
    setRespostaPendente({
      acompanhamentoUuid: a.id,
      resposta,
      valoresIniciais: comContexto && a.ao_continuar === 'FORMULARIO_PREENCHIDO' ? o.valores_campos : null,
      vinculo,
    });
    setTipoFixoModal(tipo);
    setProdutoContextoModal(comContexto && o.produto ? { uuid: o.produto.id, descricao: o.produto.descricao } : null);
    setModalAberto(true);
  }

  function continuaAcompanhamento(a: AcompanhamentoAberto) {
    const tipo = a.ao_continuar === 'CONFIRMA' ? null : tipoRegistroPorUuid.get(a.tipo_registro.id);
    if (!tipo) {
      void responderDireto(a, 'CONTINUA');
      return;
    }
    abrirFormularioAcompanhamento(a, tipo, 'CONTINUA', true);
  }

  function acabouAcompanhamento(a: AcompanhamentoAberto) {
    const justificativa = a.formulario_acabou ? tipoRegistroPorUuid.get(a.formulario_acabou.id) : null;
    if (justificativa) {
      abrirFormularioAcompanhamento(a, justificativa, 'ACABOU', false);
      return;
    }
    Alert.alert(a.rotulo_acabou, `Confirma que "${a.tipo_registro.descricao}" não está mais na loja?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Confirmar', onPress: () => void responderDireto(a, 'ACABOU') },
    ]);
  }

  // Toque num item do Mix: a ação principal é registrar a coleta já vinculada a este produto
  // (era o que abria o detalhe do produto antes, sem opção de coletar). Ver "ⓘ" pro detalhe.
  function abrirModalParaProduto(item: { produtoUuid: string; descricao: string }) {
    setRascunhoModal(null);
    setErroRegistro(null);
    setTipoFixoModal(null);
    setProdutoContextoModal({ uuid: item.produtoUuid, descricao: item.descricao });
    setRespostaPendente(null);
    setModalAberto(true);
  }

  // Nomeia o que falta em vez de só contar — mesmo padrão do protótipo Claude Design (bottom
  // sheet "Finalizar visita?"), junta obrigatórias (Ações + formulários obrigatórios da OS,
  // ambos já filtrados pra só quem ainda não tem registro) com produtos-chave do Mix.
  const formulariosObrigatoriosPendentes = useMemo(
    () =>
      formulariosPendentesOS
        .filter((f) => f.obrigatorio)
        .map((f) => tipoRegistroPorUuid.get(f.tipo_registro.id)?.descricao ?? 'Formulário obrigatório'),
    [formulariosPendentesOS, tipoRegistroPorUuid],
  );
  const faltandoFinalizar = useMemo(
    () => [
      ...reposicoesAbertas.map((r) => (r.continuacao ? 'Repor o que ficou da última visita' : 'Repor o que chegou')),
      ...acoesPendentes
        // "Obrigatório para" (docs/180) sai daqui e vai pra `bloqueandoFinalizar`.
        .filter((a) => !obrigatorioParaMim(a) && !acaoConcluida(a, registrosPorTipoRegistro.get(a.id) ?? [], sortimentoQuery.data))
        .map((a) => {
          // Lista de produtos: nomeia quanto falta ("Pesquisa de Preço (2 de 4)").
          const progresso = progressoLista(a, (registrosPorTipoRegistro.get(a.id) ?? []).map((r) => r.produtoAuditoriaUuid), sortimentoQuery.data);
          return progresso ? `${a.descricao} (${progresso.feitos} de ${progresso.total})` : a.descricao;
        }),
      // Com a trava ligada eles saem daqui e vão pra `bloqueandoFinalizar`.
      ...(bloqueiaCheckout ? [] : formulariosObrigatoriosPendentes),
      ...produtosChaveFaltando.map((nome) => `${nome} (produto-chave)`),
      ...acompanhamentosPendentes.map((c) => `Conferir: ${c.acompanhamento.tipo_registro.descricao}`),
    ],
    [reposicoesAbertas, acoesPendentes, formulariosObrigatoriosPendentes, bloqueiaCheckout, registrosPorTipoRegistro, sortimentoQuery.data, produtosChaveFaltando, acompanhamentosPendentes],
  );
  // Mesma regra do servidor (VisitaController::checkout): com DIRECIONAMENTO_BLOQUEIA_CHECKOUT, o
  // check-out seria recusado depois, com o promotor já fora da loja — então trava aqui.
  // "Obrigatório para" (chamado #91, docs/180): o formulário obrigatório para esta pessoa trava o fim
  // da visita sempre (offline, com o catálogo baixado), com atalho para preencher.
  const obrigatoriasDaPessoa = useMemo(
    () => obrigatoriasQueTravam(acoesPendentes, registrosPorTipoRegistro, sortimentoQuery.data),
    [acoesPendentes, registrosPorTipoRegistro, sortimentoQuery.data],
  );
  const bloqueandoFinalizar: ItemBloqueado[] = [
    // Formulário da OS que também é "obrigatório para" a pessoa entra uma vez só, com "Preencher".
    ...(bloqueiaCheckout
      ? formulariosDaOsForaDaPessoa(
          formulariosPendentesOS.filter((f) => f.obrigatorio),
          obrigatoriasDaPessoa,
        ).map((f) => tipoRegistroPorUuid.get(f.tipo_registro.id)?.descricao ?? 'Formulário obrigatório')
      : []),
    ...obrigatoriasDaPessoa.map((a) => {
      const progresso = progressoLista(a, (registrosPorTipoRegistro.get(a.id) ?? []).map((r) => r.produtoAuditoriaUuid), sortimentoQuery.data);
      return {
        rotulo: progresso ? `${a.descricao} (${progresso.feitos} de ${progresso.total})` : a.descricao,
        onPreencher: () => {
          setFinalizarAberto(false);
          setAba('ACOES');
          // Ação de um card por linha (docs/103): a pessoa escolhe a linha na aba Ações.
          if (!nivelDoCardPorLinha(a)) abrirModalAcao(a);
        },
      };
    }),
  ];
  const nRupturasFinalizar = registrosLocais.filter((r) => r.ruptura).length;

  function confirmarDescarte() {
    Alert.alert(
      'Descartar visita',
      `O check-in foi recusado pelo servidor${visita?.erro ? `: ${visita.erro}` : ''}. Os registros feitos aqui (inclusive fotos) serão perdidos. Descartar mesmo assim?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Descartar', style: 'destructive', onPress: () => descartarMutation.mutate() },
      ],
    );
  }

  const concluida = (enviado: boolean) => (
    <VisitaConcluida
      resumo={resumoFinal}
      enviado={enviado}
      online={online}
      onVoltarAgenda={() => navigation.popToTop()}
      onIrParaLoja={(pontoVenda, ordemServico) => {
        navigation.popToTop();
        navigation.navigate('PontoVendaCheckin', { pontoVenda, ordemServico, ordemServicoEscolhida: true });
      }}
      onVerPontuacao={(visitaId) => navigation.navigate('PontuacaoVisita', { visitaId })}
      vendedor={vendedor ? { desfecho: desfechoFinal ? seloDesfecho(desfechoFinal, vv.pedido) : null, desfechoTipo: desfechoFinal?.tipo ?? null } : null}
      extensao={
        vendedor ? (
          <PontosDaVisita
            visitaId={visita?.servidorId ?? chavesPontosFinal.visita}
            pedidos={chavesPontosFinal.pedido ? [chavesPontosFinal.pedido] : undefined}
            onAbrirPontuacao={
              // "Minha pontuação" mora na pilha do vendedor (VendasStack); fora dela o bloco fica sem o link.
              navigation.getState().routeNames.includes('MinhaPontuacao' as never)
                ? () => (navigation as unknown as { navigate: (rota: string) => void }).navigate('MinhaPontuacao')
                : undefined
            }
          />
        ) : null
      }
    />
  );

  if (visitaQuery.isLoading) {
    return (
      <View style={styles.centroTela}>
        <ActivityIndicator size="large" color={cores.primaria} />
      </View>
    );
  }

  if (!visita) {
    // Se a visita já tinha aparecido antes e sumiu, é porque terminou de sincronizar (check-in +
    // registros + checkout todos confirmados) enquanto o promotor ainda estava nesta tela —
    // sucesso, não erro. Ver excluirVisitaLocalCompleta em lib/db/filaVisitas.ts.
    if (jaViuVisita.current) {
      // Três sinais de sucesso, qualquer um basta: a fila apagou por checkout confirmado, o
      // checkout foi feito nesta tela, ou a tela chegou a ver FINALIZADA_LOCAL. Sem os dois
      // primeiros, um checkout confirmado rápido demais (a tela não via FINALIZADA_LOCAL antes da
      // visita sumir) aparecia como "saiu sem ser finalizada".
      const terminou =
        motivoExclusaoVisita(visitaLocalId) === 'checkout-confirmado' ||
        checkoutMutation.isSuccess ||
        ultimoStatusVisto.current === 'FINALIZADA_LOCAL';
      if (terminou) return concluida(true);
      return (
        <View style={styles.centroTela}>
          <Text style={styles.vazioTexto}>
            Esta visita saiu deste aparelho sem ter sido finalizada (foi descartada ou cancelada). Se você não fez isso,
            avise o suporte informando o horário.
          </Text>
          <Pressable style={styles.botaoRetry} onPress={() => navigation.popToTop()}>
            <Text style={styles.botaoRetryTexto}>Voltar</Text>
          </Pressable>
        </View>
      );
    }
    return (
      <View style={styles.centroTela}>
        <Text style={styles.vazioTexto}>Visita não encontrada.</Text>
      </View>
    );
  }

  // Check-out feito nesta tela, visita ainda no aparelho (sem sinal, ou a fila ainda enviando).
  if (checkoutMutation.isSuccess) return concluida(false);

  return (
    <View style={styles.container}>
      <View style={[styles.cabecalho, { paddingTop: insets.top + espaco.sm }]}>
        <View style={styles.cabecalhoTopo}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={10} style={styles.botaoVoltar}>
            <MaterialCommunityIcons name="chevron-left" size={24} color={cores.primaria} />
          </Pressable>
          {/* Até 2 linhas: com 1 o nome cortava ("SUPERATACADO NO...") e o print que o promotor manda
              não identificava a loja (chamado #27). */}
          <Text style={styles.pdvNome} numberOfLines={2}>
            {pontoVenda?.fantasia}
          </Text>
          <View style={styles.cronometroPill}>
            <View style={[styles.cronometroPonto, !cronometroAtivo && { backgroundColor: neutro[400] }]} />
            {/* Recusada não está em andamento: o contador corria por dias (163h) e parecia visita aberta. */}
            <Text style={styles.cronometroTexto}>
              {visita.status === 'REJEITADA' ? 'Recusada' : formatarCronometro(visita.inicioEm)}
            </Text>
          </View>
        </View>
        {identificacaoLoja(pontoVenda) !== '' && (
          <Text style={styles.lojaIdentificacao} numberOfLines={1}>
            {identificacaoLoja(pontoVenda)}
          </Text>
        )}
        <Text style={styles.inicioTexto}>
          Iniciada às{' '}
          {new Date(visita.inicioEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
        </Text>
        {totalObrigatorias > 0 && (
          <View style={styles.progressoBox}>
            <View style={styles.progressoLinha}>
              <Text style={styles.progressoRotulo}>Obrigatórias</Text>
              <Text
                style={[
                  styles.progressoValor,
                  { color: feitasObrigatorias === totalObrigatorias ? cores.sucesso : cores.primaria },
                ]}
              >
                {feitasObrigatorias} de {totalObrigatorias}
              </Text>
            </View>
            <View style={styles.progressoTrilho}>
              <View
                style={[
                  styles.progressoPreenchido,
                  {
                    width: `${Math.round((feitasObrigatorias / totalObrigatorias) * 100)}%`,
                    backgroundColor: feitasObrigatorias === totalObrigatorias ? cores.sucesso : cores.primaria,
                  },
                ]}
              />
            </View>
          </View>
        )}
        {itensSortimento.length > 0 && (
          <Text style={styles.mixStat}>
            {itensSortimento.length} produto(s) no mix desta loja
            {totalMixRegistrados > 0 ? ` (${totalMixRegistrados} com registro nesta visita)` : ''}
          </Text>
        )}

        {/* OS que já não estava pendente (docs/128 P2): o servidor gravou a visita como avulsa. Só
            informa — a visita segue normal, com registros e checkout. */}
        {visita.avisoAvulsa && visita.status !== 'REJEITADA' ? (
          <View style={styles.statusBox} testID="aviso-visita-avulsa">
            <Text style={styles.statusBoxTexto}>{visita.avisoAvulsa}</Text>
          </View>
        ) : null}

        {visita.status === 'REJEITADA' ? (
          <View style={[styles.statusBox, styles.statusBoxErro]}>
            <Text style={styles.statusBoxTexto}>
              Check-in recusado pelo servidor{visita.erro ? `: ${visita.erro}` : ''}.
            </Text>
            <Text style={styles.statusBoxTexto}>
              Esta visita não conta no servidor. Reenvie com a autorização do gestor para não perder o que foi
              registrado, ou descarte.
            </Text>
            <View style={styles.acoesRecusada}>
              <Pressable style={[styles.botaoDescartar, styles.botaoReenviar]} onPress={() => reenvio.reenviar(visita)} disabled={reenvio.ocupado}>
                <Text style={styles.botaoDescartarTexto}>{reenvio.ocupado ? 'Reenviando...' : 'Reenviar com o gestor'}</Text>
              </Pressable>
              <Pressable style={styles.botaoDescartar} onPress={() => descarteSeguro.descartar(visita)} disabled={descarteSeguro.ocupado}>
                <Text style={styles.botaoDescartarTexto}>{descarteSeguro.ocupado ? 'Descartando...' : 'Descartar'}</Text>
              </Pressable>
            </View>
          </View>
        ) : visita.status === 'FINALIZADA_LOCAL' ? (
          // Visita finalizada aqui, mas o checkout ainda não foi confirmado pelo servidor. Antes esta
          // tela não dizia nada disso e ainda oferecia "Finalizar visita" de novo — parecia uma
          // visita nova, e não havia como sair. Agora mostra o motivo e as três saídas.
          <View style={[styles.statusBox, !!visita.erro && styles.statusBoxErro]}>
            <PassosEnvio
              finalizadaEm={visita.fimEm}
              online={online}
              enviados={registrosLocais.filter((r) => r.status === 'ENVIADO').length}
              total={registrosLocais.length}
              comErro={!!visita.erro}
            />
            <Text style={styles.statusBoxTexto}>
              {visita.erro
                ? visita.erro
                : online
                  ? 'Visita salva neste celular. Falta a confirmação do servidor.'
                  : 'Visita salva neste celular. Nada se perde: ela é enviada sozinha quando a conexão voltar. Você já pode ir para a próxima loja.'}
              {/formul[aá]rio/i.test(visita.erro ?? '')
                ? '\nÉ só responder o formulário pendente em Ações: assim que ele sobe, a visita é enviada sozinha.'
                : ''}
            </Text>
            <View style={{ flexDirection: 'row', gap: espaco.sm, flexWrap: 'wrap' }}>
              <Pressable
                style={[styles.botaoDescartar, { backgroundColor: cores.primaria }]}
                onPress={() => tentarNovamenteMutation.mutate()}
                disabled={tentarNovamenteMutation.isPending}
              >
                <Text style={styles.botaoDescartarTexto}>
                  {tentarNovamenteMutation.isPending ? 'Enviando...' : 'Tentar enviar agora'}
                </Text>
              </Pressable>
              <Pressable
                style={[styles.botaoDescartar, { backgroundColor: neutro[700] }]}
                onPress={confirmarReabertura}
                disabled={reabrirMutation.isPending}
              >
                <Text style={styles.botaoDescartarTexto}>Reabrir visita</Text>
              </Pressable>
            </View>
          </View>
        ) : !visita.servidorId ? (
          <View style={[styles.statusBox, !!visita.erro && styles.statusBoxErro]}>
            <Text style={styles.statusBoxTexto}>
              {online ? 'Enviando check-in...' : 'Sem conexão — check-in será enviado quando o sinal voltar.'}
              {visita.erro ? `\n${visita.erro}` : ''}
            </Text>
          </View>
        ) : fechadaNoServidor ? (
          // Fechada no servidor (automático, docs/92 §7, ou forçada pelo gestor): finalizar aqui
          // manda o que faltar e limpa a visita do aparelho — o servidor mantém o horário de lá.
          <View style={[styles.statusBox, styles.avisoSaida]}>
            <Text style={styles.avisoSaidaTitulo}>
              {fechadaNoServidor.checkout_tipo === 'AUTOMATICO' ? 'Visita finalizada automaticamente' : 'Visita já finalizada'}
            </Text>
            <Text style={styles.avisoSaidaTexto}>
              {fechadaNoServidor.checkout_tipo === 'AUTOMATICO'
                ? `Ela foi finalizada às ${fechadaNoServidor.fim_data ? new Date(fechadaNoServidor.fim_data).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—'}, quando você saiu da loja.`
                : 'O gestor finalizou esta visita.'}{' '}
              Conclua aqui para enviar o que faltar.
            </Text>
            <Pressable
              style={styles.avisoSaidaBotao}
              onPress={() => checkoutMutation.mutate({ usarSaidaDetectada: false })}
              disabled={checkoutMutation.isPending}
              accessibilityRole="button"
            >
              <Text style={styles.avisoSaidaBotaoTexto}>{checkoutMutation.isPending ? 'Concluindo...' : 'Concluir'}</Text>
            </Pressable>
          </View>
        ) : saida ? (
          // Saída detectada (docs/92 peça B, protótipo tela 1).
          <View style={[styles.statusBox, styles.avisoSaida]}>
            <Text style={styles.avisoSaidaTitulo}>
              Você saiu da loja às {new Date(saida.saiu_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
            </Text>
            <Text style={styles.avisoSaidaTexto}>
              Está a{' '}
              {saida.distancia_atual_metros < 1000
                ? `${saida.distancia_atual_metros} m`
                : `${(saida.distancia_atual_metros / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`}{' '}
              e a visita ainda está aberta. Finalize com o horário em que você saiu.
            </Text>
            <Pressable style={styles.avisoSaidaBotao} onPress={pedirFinalizar} accessibilityRole="button">
              <Text style={styles.avisoSaidaBotaoTexto}>Finalizar visita</Text>
            </Pressable>
          </View>
        ) : visita.erro ? (
          // Ex.: check-out recusado fora do raio (docs/92 peça A) — a visita voltou a ficar aberta.
          <View style={[styles.statusBox, styles.statusBoxErro]}>
            <Text style={styles.statusBoxTexto}>{visita.erro}</Text>
          </View>
        ) : null}

        {/* Formulários em andamento (docs/99): começou, saiu pra arrumar e volta pra terminar. */}
        {rascunhos.length > 0 && visita.status !== 'FINALIZADA_LOCAL' && visita.status !== 'REJEITADA' && (
          <View style={styles.rascunhosBox}>
            <Text style={styles.rascunhosTitulo}>Em andamento</Text>
            {rascunhos.map((r) => {
              const tipo = tipoRegistroPorUuid.get(r.tipoRegistroUuid);
              const resumo = tipo ? resumoRascunho(tipo.campos, r.dados) : '';
              return (
                <View key={r.id} style={styles.rascunhoLinha}>
                  <MaterialCommunityIcons name="progress-pencil" size={20} color={cores.acentoEscuro} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rascunhoNome} numberOfLines={2}>{r.descricao}</Text>
                    {resumo ? <Text style={styles.rascunhoResumo}>{resumo}</Text> : null}
                  </View>
                  <Pressable onPress={() => descartarRascunho(r)} hitSlop={8} accessibilityLabel={`Descartar ${r.descricao}`} style={styles.rascunhoDescartar}>
                    <MaterialCommunityIcons name="trash-can-outline" size={20} color={cores.textoSecundario} />
                  </Pressable>
                  <Pressable onPress={() => continuarRascunho(r)} style={styles.rascunhoContinuar} accessibilityRole="button">
                    <Text style={styles.rascunhoContinuarTexto}>Continuar</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}

        {/* "Modo Vendedor" (docs/38-PEDIDO-VENDEDOR.md §8) — o pedido nasce no contexto da
            visita. Se o check-in ainda não sincronizou, o pedido sai sem visita_id (mesma loja). */}
        {/* Vendedor (docs/161): o pedido fica sempre dentro da visita — "Continuar pedido · N itens · R$",
            "Iniciar pedido" ou "Ver pedido". Nunca no Início. */}
        {vendedor && !!pontoVenda && visita.status !== 'REJEITADA' && visita.status !== 'FINALIZADA_LOCAL' && (
          <>
            {resumoIaDisponivel && (
              <CartaoResumoIa pontoVendaId={pontoVenda.id} onMontarPedido={sugestaoPedidoDisponivel ? () => abrirPedidoDaVisita(null, true) : null} />
            )}
            {vv.parametros.oportunidades && (
              <CartaoOportunidades
                oportunidades={sinergia.oportunidades}
                onAcao={agirNaOportunidade}
                onAssistente={abrirAssistente}
                aberto={oportunidadesAbertas}
                onAlternar={() => setOportunidadesAbertas((a) => !a)}
              />
            )}
            <CartaoPedidoDaVisita
              pedido={vv.pedido}
              onAbrir={() => abrirPedidoDaVisita(null)}
              aviso={[avisoPedidoInicial(pedidoInicial, vv.pedido.estado), avisoSeparacao(sinergia.separacao, vv.pedido.estado)].filter(Boolean).join(' ') || null}
              botao={botaoPedidoComSeparacao(vv.pedido, sinergia.separacao)}
            />
          </>
        )}
        {!vendedor && podeTirarPedido(usuario) && !!pontoVenda && visita.status !== 'REJEITADA' && (
          <Pressable
            style={styles.botaoEmitirPedido}
            onPress={() =>
              navigation.navigate('PedidoVenda', {
                pontoVenda: { id: pontoVenda.id, fantasia: pontoVenda.fantasia },
                visitaServidorId: visita.servidorId ?? null,
                visitaLocalId: visita.id,
              })
            }
          >
            <MaterialCommunityIcons name="cart-plus" size={18} color={cores.primaria} />
            <Text style={styles.botaoEmitirPedidoTexto}>Emitir pedido</Text>
          </Pressable>
        )}
        {/* docs/172: etapas de plano de ação com o usuário nesta loja (PLANO_ACAO_NO_APP). */}
        {!!pontoVenda && visita.status !== 'REJEITADA' && visita.status !== 'FINALIZADA_LOCAL' && (
          <AcoesNestaLoja
            pontoVendaId={pontoVenda.id}
            visitaLocalId={visita.id}
            pedidoDaVisita={
              vv.pedido.estado === 'ENVIADO' ? { uuid: vv.pedido.uuid, uuidAparelho: vv.pedido.uuidAparelho ?? null, numero: vv.pedido.numero, total: vv.pedido.total } : null
            }
          />
        )}
      </View>

      {erroRegistro && !modalAberto && (
        <View style={styles.erroBox}>
          <Text style={styles.erroTexto}>{erroRegistro}</Text>
        </View>
      )}

      <AbasLoja
        ativa={aba}
        onChange={setAba}
        abas={abasDaVisita}
      />

      {aba === 'LOJA' ? (
        <ScrollView>
          {!!pontoVendaUuid && <PainelLoja pontoVenda={pontoVenda} pontoVendaUuid={pontoVendaUuid} aba={abaLoja} onAba={setAbaLoja} />}
        </ScrollView>
      ) : aba === 'TRADE' ? (
        <ScrollView contentContainerStyle={styles.lista}>
          <OcorrenciasDaVisita
            alertas={vv.alertas}
            carregando={vv.alertasCarregando}
            erro={vv.alertasErro}
            noPedido={vv.pedido.produtosNoPedido}
            ciencias={ciencias}
            onVerNoPedido={visita.status !== 'FINALIZADA_LOCAL' ? () => abrirPedidoDaVisita('trade') : null}
          />
        </ScrollView>
      ) : aba === 'MIX' && vendedor && vv.parametros.mix ? (
        <AbaMixVisita
          linhas={sinergia.linhas}
          embalagens={sinergia.embalagens}
          separacao={sinergia.separacao}
          noPedido={vv.pedido.produtosNoPedido}
          podeSeparar={podeSeparar(vv.pedido) && visita.status !== 'FINALIZADA_LOCAL'}
          carregando={sinergia.mix.carregando}
          erro={sinergia.mix.erro}
          semSortimento={sinergia.mix.semSortimento}
          onMais={(l, emb) => separar({ id: l.produtoId, descricao: l.descricao, codigo: l.codigo, precoTabela: l.precoTabela }, emb)}
          onRemover={(id) => void sinergia.mudarSeparacao((atual) => tirarDaSeparacao(atual, id))}
          onTentar={sinergia.mix.recarregar}
        />
      ) : aba === 'PENDENCIAS' && pendenciasLigadas ? (
        <AbaPendencias
          grupos={gruposPendencias}
          conferencias={conferenciasPorAlerta}
          carregando={alertasLojaQuery.isLoading}
          semLista={alertasLojaQuery.isError && !alertasLojaQuery.data}
          aindaEstaLa={blocoAindaEstaLa}
          onResponder={(p, r) => void responderPendencia(p, r)}
          onDesfazer={(c) => void desfazerPendencia(c)}
        />
      ) : aba === 'ACOES' ? (
        <ScrollView contentContainerStyle={styles.lista}>
          {reposicoesDaVisita.map((r) => (
            <View key={r.id} style={styles.secao}>
              <ReposicaoVisita
                reposicao={r}
                motivos={reposicoes.motivos}
                onConcluir={(marcas, foto) => reposicoes.concluir(r, marcas, foto, visitaLocalId)}
              />
            </View>
          ))}
          <View style={styles.secao}>
            <Text style={styles.secaoTitulo}>Ações</Text>
            <Text style={styles.secaoSubtitulo}>Tarefas obrigatórias desta visita — toque pra registrar.</Text>
            {tiposRegistroQuery.isLoading ? (
              <View style={styles.centro}>
                <ActivityIndicator color={cores.primaria} />
              </View>
            ) : acoesPendentes.length === 0 ? (
              <Text style={styles.vazioTexto}>Nenhuma ação obrigatória pra esta visita.</Text>
            ) : (
              acoesPendentes.map((acao) => {
                // Um card por linha (docs/103). Sem linhas ainda (Mix carregando, loja sem nada do
                // nível), cai no card único, que abre a lista como antes.
                const nivel = nivelDoCardPorLinha(acao);
                const linhas = nivel ? linhasDaAcao(acao) : [];
                if (nivel && linhas.length > 0) {
                  const doFormulario = registrosPorTipoRegistro.get(acao.id) ?? [];
                  return (
                    <Fragment key={acao.id}>
                      {linhas.map((l) => {
                        const chave = chaveRascunho(acao.id, { recorte: null, produtoContexto: null, vinculo: { categoria: nivel, uuid: l.uuid, label: l.descricao } });
                        const emAndamento = rascunhos.some((r) => r.chave === chave);
                        return (
                          <AcaoItem
                            key={`${acao.id}:${l.uuid}`}
                            icone={acao.icone}
                            nome={nomeDoCardDaLinha(acao.descricao, l)}
                            sub={emAndamento ? 'Em andamento' : acao.exige_foto ? 'Exige foto' : undefined}
                            tag={obrigatorioParaMim(acao) ? { label: 'Obrigatório para finalizar', obrigatoria: true } : undefined}
                            registros={registrosDaLinha(doFormulario, nivel, l.uuid)}
                            onPress={() => abrirLinhaDaAcao(acao, l)}
                          />
                        );
                      })}
                    </Fragment>
                  );
                }
                return (
                  <AcaoItem
                    key={acao.id}
                    icone={acao.icone}
                    nome={acao.descricao}
                    sub={acao.exige_foto ? 'Exige foto' : undefined}
                    tag={obrigatorioParaMim(acao) ? { label: 'Obrigatório para finalizar', obrigatoria: true } : undefined}
                    registros={registrosPorTipoRegistro.get(acao.id) ?? []}
                    progresso={progressoLista(acao, (registrosPorTipoRegistro.get(acao.id) ?? []).map((r) => r.produtoAuditoriaUuid), sortimentoQuery.data)}
                    onPress={() => abrirModalAcao(acao)}
                  />
                );
              })
            )}
          </View>

          {/* Formulários de Ordem de Serviço (Direcionamento, ou vinculado direto numa OS
              manual) — seção própria, só aparece quando há alguma pendência. Ver
              docs/25-DIRECIONAMENTO-ORDEM-SERVICO.md §6. */}
          {formulariosPendentesOS.length > 0 && (
            <View style={styles.secao}>
              <Text style={styles.secaoTitulo}>{tituloFormulariosOS}</Text>
              <Text style={styles.secaoSubtitulo}>Formulários que você precisa responder nesta visita.</Text>
              {formulariosPendentesOS.map((formulario) => {
                const tipo = tipoRegistroPorUuid.get(formulario.tipo_registro.id);
                if (!tipo) return null;
                return (
                  <AcaoItem
                    key={formulario.tipo_registro.id}
                    icone={tipo.icone}
                    nome={tipo.descricao}
                    registros={[]}
                    tracejado
                    tag={{ label: formulario.obrigatorio ? 'Obrigatório' : 'Opcional', obrigatoria: formulario.obrigatorio }}
                    onPress={() => abrirModalAcao(tipo)}
                  />
                );
              })}
            </View>
          )}

          {/* "Ainda está lá?" — registros anteriores desta loja pra conferir (docs/83 §3.2). Com a aba
              Pendências (docs/186), vai para lá. */}
          {!pendenciasLigadas && blocoAindaEstaLa}
        </ScrollView>
      ) : aba === 'PRODUTOS' ? (
        <ScrollView contentContainerStyle={styles.lista}>
          {sortimentoQuery.isLoading && (
            <View style={styles.centro}>
              <ActivityIndicator color={cores.primaria} />
            </View>
          )}

          {sortimentoQuery.isError && (
            <View style={styles.centro}>
              <Text style={styles.vazioTexto}>Não foi possível carregar o mix desta loja.</Text>
              <Pressable style={styles.botaoRetry} onPress={() => void sortimentoQuery.refetch()}>
                <Text style={styles.botaoRetryTexto}>Tentar novamente</Text>
              </Pressable>
            </View>
          )}

          {itensSortimento.length > 0 && (
            <View style={styles.agrupamentoRow}>
              {(
                [
                  { valor: 'DEPARTAMENTO', rotulo: 'Departamento' },
                  { valor: 'SECAO', rotulo: 'Seção' },
                  { valor: 'MARCA', rotulo: 'Marca' },
                  { valor: 'PRODUTO', rotulo: 'Produto' },
                ] as { valor: CriterioAgrupamentoMix; rotulo: string }[]
              ).map((opcao) => (
                <Pressable
                  key={opcao.valor}
                  style={[styles.agrupamentoPill, agrupamentoMix === opcao.valor && styles.agrupamentoPillAtiva]}
                  onPress={() => setAgrupamentoMix(opcao.valor)}
                >
                  <Text
                    style={[
                      styles.agrupamentoPillTexto,
                      agrupamentoMix === opcao.valor && styles.agrupamentoPillTextoAtivo,
                    ]}
                  >
                    {opcao.rotulo}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          {gruposMix.map((grupo) => (
            <View key={grupo.chave} style={styles.secao}>
              {grupo.titulo && <Text style={styles.secaoTitulo}>{grupo.titulo}</Text>}
              {grupo.itens.map((item) => (
                <ProdutoItem
                  key={item.produtoUuid}
                  descricao={item.descricao}
                  registros={registrosPorProduto.get(item.produtoUuid) ?? []}
                  tagPendente={item.pendente}
                  imagemUrl={item.imagemUrl}
                  produtoChave={item.produtoChave}
                  propriedade={item.propriedade}
                  onPress={() => abrirModalParaProduto({ produtoUuid: item.produtoUuid, descricao: item.descricao })}
                  onVerDetalhes={() =>
                    setProdutoDetalhe({
                      descricao: item.descricao,
                      imagemUrl: item.imagemUrl,
                      codigoBarras: item.codigoBarras,
                      propriedade: item.propriedade,
                      secaoDescricao: item.secaoDescricao,
                      produtoChave: item.produtoChave,
                    })
                  }
                />
              ))}
            </View>
          ))}

          {!sortimentoQuery.isLoading && itensSortimento.length === 0 && (
            <View style={styles.centro}>
              <Text style={styles.vazioTexto}>Nenhum produto no mix deste PDV ainda.</Text>
            </View>
          )}

          {autonomiaSortimento !== 'DESABILITADO' && (
            <Pressable
              style={({ pressed }) => [styles.botaoSecundario, pressed && styles.botaoPressionado]}
              onPress={() => setModalAdicionarProdutoAberto(true)}
            >
              <Text style={styles.botaoSecundarioTexto}>+ Adicionar produto da loja</Text>
            </Pressable>
          )}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.lista}>
          <View style={styles.secao}>
            <Text style={styles.secaoTitulo}>Registros da visita</Text>
            <Text style={styles.secaoSubtitulo}>
              Tudo que já foi registrado até agora, geral ou vinculado a um produto do mix.
            </Text>
            {registrosLocais.length === 0 ? (
              <Text style={styles.vazioTexto}>
                Nenhum registro ainda. Toque em "Ações" pras tarefas obrigatórias, ou em
                "Registro geral" aqui embaixo pra registrar algo do mix.
              </Text>
            ) : (
              registrosLocais.map((registro) => (
                <RegistroCard
                  key={registro.id}
                  registro={registro}
                  tipoRegistro={tipoRegistroPorUuid.get(registro.tipoRegistroUuid)}
                  podeCancelar={cancelamentoPermitido}
                  cancelando={cancelarRegistroMutation.isPending}
                  onCancelar={() => confirmarCancelamentoRegistro(registro)}
                  onDetalhar={() =>
                    setRegistroDetalhe({
                      tipoDescricao: tipoRegistroPorUuid.get(registro.tipoRegistroUuid)?.descricao ?? 'Registro',
                      vinculoLabel: registro.produtoDescricao ?? registro.vinculoDescricao,
                      valoresCampos: registro.valoresCampos ? Object.entries(registro.valoresCampos) : [],
                      ruptura: !!registro.ruptura,
                      observacao: registro.observacao,
                      imagensLocais: registro.imagensLocais,
                      criadoEm: registro.criadoEm,
                      erro: registro.status === 'ERRO' ? (registro.erro ?? 'Não foi aceito pelo servidor') : null,
                    })
                  }
                  podeComentar={!!registro.servidorId && !!visita?.servidorId}
                  naoLido={!!registro.servidorId && registrosComNaoLido.has(registro.servidorId)}
                  onFeedback={() => setFeedbackRegistro(registro)}
                />
              ))
            )}
          </View>

          {/* Descartar visita mora aqui, não no topo: é ação rara e destrutiva. Funciona sem rede e
              sem depender do parâmetro de cancelamento (descartarVisitaLocalForcado). */}
          <View style={styles.zonaRisco}>
            <Text style={styles.zonaRiscoTitulo}>Zona de risco</Text>
            <Text style={styles.zonaRiscoTexto}>
              Apaga esta visita e tudo o que foi registrado nela, inclusive fotos. Use quando a visita travou
              ou foi aberta por engano.
            </Text>
            <Pressable
              style={({ pressed }) => [styles.botaoZonaRisco, pressed && { opacity: 0.85 }]}
              onPress={() => descarteSeguro.descartar(visita)}
              disabled={descarteSeguro.ocupado}
            >
              <Text style={styles.botaoZonaRiscoTexto}>
                {descarteSeguro.ocupado ? 'Descartando...' : 'Descartar visita'}
              </Text>
            </Pressable>
            {cancelamentoVisitaPermitido && (visita.status === 'RASCUNHO' || visita.status === 'CHECKIN_ENVIADO') && (
              <Pressable onPress={confirmarCancelamentoVisita} disabled={cancelarVisitaMutation.isPending} hitSlop={8}>
                <Text style={styles.zonaRiscoLink}>
                  {cancelarVisitaMutation.isPending ? 'Cancelando...' : 'Cancelar visita no servidor (com registro do motivo)'}
                </Text>
              </Pressable>
            )}
          </View>
        </ScrollView>
      )}

      <View style={[styles.rodape, { paddingBottom: espaco.lg + espacoInferior }]}>
        <Pressable
          style={({ pressed }) => [styles.botaoSecundario, pressed && styles.botaoPressionado]}
          onPress={abrirModalGeral}
        >
          <MaterialCommunityIcons name="plus-circle-outline" size={18} color={cores.primaria} />
          <Text style={styles.botaoSecundarioTexto}>Registro geral</Text>
        </Pressable>

        {visita.status !== 'FINALIZADA_LOCAL' && visita.status !== 'REJEITADA' && (
        <Pressable
          style={({ pressed }) => [styles.botaoPrimario, pressed && styles.botaoPressionado]}
          onPress={pedirFinalizar}
        >
          <MaterialCommunityIcons name="flag-checkered" size={18} color={cores.onPrimaria} />
          <Text style={styles.botaoPrimarioTexto}>{vendedor ? 'Encerrar visita' : 'Finalizar visita'}</Text>
        </Pressable>
        )}
      </View>

      {descarteSeguro.elemento}
      {reenvio.elemento}

      <FinalizarVisitaModal
        visible={finalizarAberto}
        cronometroTexto={formatarCronometro(visita.inicioEm)}
        nRegistros={registrosLocais.length}
        feitasObrigatorias={feitasObrigatorias}
        totalObrigatorias={totalObrigatorias}
        nRupturas={nRupturasFinalizar}
        faltando={faltandoFinalizar}
        bloqueados={bloqueandoFinalizar}
        enviando={checkoutMutation.isPending}
        lojaNome={visita.pontoVenda.fantasia}
        saida={saida ? textosSaida(saida.saiu_em, visita.inicioEm) : null}
        foraDoRaio={foraDoRaio}
        onCancelar={() => setFinalizarAberto(false)}
        onConfirmar={(usarSaida) => {
          setChavesPontosFinal({ visita: visita.servidorId ?? null, pedido: vv.pedido.estado === 'ENVIADO' ? vv.pedido.uuid : null });
          setResumoFinal({
            lojaNome: visita.pontoVenda.fantasia,
            ordemServicoId: visita.ordemServicoId,
            minutos: Math.max(
              1,
              Math.round(((usarSaida && saida ? new Date(saida.saiu_em).getTime() : Date.now()) - new Date(visita.inicioEm).getTime()) / 60_000),
            ),
            nRegistros: registrosLocais.length,
            nRupturas: nRupturasFinalizar,
            feitasObrigatorias,
            totalObrigatorias,
            nFaltando: faltandoFinalizar.length,
            xpPossivel: ordemServicoQuery.data?.xp_previsto ?? null,
          });
          // Vendedor com ciente e/ou desfecho (docs/161): as etapas vêm antes do check-out.
          if (etapasDoEncerramento.length > 0) {
            setFinalizarAberto(false);
            setEncerrando({ usarSaida });
            return;
          }
          checkoutMutation.mutate({ usarSaidaDetectada: usarSaida });
        }}
      />

      <EncerrarVisitaVendedor
        visible={encerrando !== null}
        etapas={etapasDoEncerramento.length ? etapasDoEncerramento : ['DESFECHO']}
        lojaNome={visita.pontoVenda.fantasia}
        alertas={vv.alertas}
        modo={vv.parametros.modo}
        pedido={vv.pedido}
        motivos={vv.motivos}
        motivosColeta={vv.motivosColeta}
        ciencias={ciencias}
        onCiencias={setCiencias}
        minutos={Math.max(1, Math.round((Date.now() - new Date(visita.inicioEm).getTime()) / 60_000))}
        textoAcoes={totalObrigatorias > 0 ? `${feitasObrigatorias} de ${totalObrigatorias} · ${registrosLocais.length} registros` : `${registrosLocais.length} registros`}
        enviando={checkoutMutation.isPending}
        onCancelar={() => setEncerrando(null)}
        onAbrirPedido={(abaPedido) => {
          setEncerrando(null);
          abrirPedidoDaVisita(abaPedido);
        }}
        onConcluir={(encerramento) => {
          setDesfechoFinal(encerramento.desfecho);
          checkoutMutation.mutate({ usarSaidaDetectada: encerrando?.usarSaida ?? false, encerramento });
        }}
      />

      <RegistroFormModal
        visible={modalAberto}
        tiposRegistro={tiposRegistroParaDropdown}
        produtosDisponiveis={produtosParaVincular}
        produtoContexto={produtoContextoModal}
        tipoFixo={tipoFixoModal}
        linhaFixa={linhaModal}
        pontoVendaUuid={pontoVendaUuid}
        enviando={criarRegistroMutation.isPending}
        erro={erroRegistro}
        onClose={() => {
          setModalAberto(false);
          setErroRegistro(null);
          setProdutoContextoModal(null);
          setRespostaPendente(null);
          setRascunhoModal(null);
          setLinhaModal(null);
        }}
        onSubmit={(resultado) => criarRegistroMutation.mutateAsync(resultado)}
        respostaAcompanhamento={respostaPendente}
        produtosColetados={produtosColetadosPorTipo}
        linhasColetadas={linhasColetadasPorTipo}
        embalagensColetadas={embalagensColetadasPorTipo}
        visitaLocalId={visitaLocalId}
        visitaServidorId={visita?.servidorId ?? null}
        rascunho={rascunhoModal}
        onRascunhoAlterado={() => void rascunhosQuery.refetch()}
      />

      {pontoVendaUuid && (
        <AdicionarProdutoSortimentoModal
          visible={modalAdicionarProdutoAberto}
          pontoVendaUuid={pontoVendaUuid}
          produtosJaVinculados={produtosJaNoSortimento}
          autonomiaCatalogo={autonomiaCatalogo}
          onClose={() => setModalAdicionarProdutoAberto(false)}
          onAdicionado={() => setModalAdicionarProdutoAberto(false)}
        />
      )}

      <ProdutoDetalheModal produto={produtoDetalhe} onClose={() => setProdutoDetalhe(null)} />
      <RegistroDetalheModal registro={registroDetalhe} onClose={() => setRegistroDetalhe(null)} />

      <ComentariosRegistroModal
        visible={feedbackRegistro !== null}
        visitaUuid={visita?.servidorId ?? ''}
        registroUuid={feedbackRegistro?.servidorId ?? null}
        titulo={
          feedbackRegistro
            ? (feedbackRegistro.produtoDescricao ??
              feedbackRegistro.vinculoDescricao ??
              tipoRegistroPorUuid.get(feedbackRegistro.tipoRegistroUuid)?.descricao ??
              'Registro')
            : 'Registro'
        }
        onClose={() => setFeedbackRegistro(null)}
      />

      <ConfirmarRupturaModal
        visible={confirmacaoRuptura !== null}
        produtos={confirmacaoRuptura?.produtos ?? []}
        enviando={confirmarRupturaMutation.isPending}
        onCancelar={() => setConfirmacaoRuptura(null)}
        onConfirmar={(produtosConfirmados) => confirmarRupturaMutation.mutate(produtosConfirmados)}
      />
    </View>
  );
}

function ProdutoItem({
  descricao,
  registros,
  tagPendente,
  imagemUrl,
  produtoChave,
  propriedade,
  onPress,
  onVerDetalhes,
}: {
  descricao: string;
  registros: RegistroLocal[];
  // Item de sortimento adicionado pelo próprio promotor em modo REQUER_APROVACAO — ainda dá pra
  // registrar normalmente, só não é oficial até o gestor decidir. Ver
  // docs/14-SORTIMENTO-PONTO-VENDA.md §9.
  tagPendente?: boolean;
  // Foto de catálogo do produto (ProdutoAuditoria.imagem_url) — sempre a do cadastro, nunca a
  // de um registro feito nesta visita (essa aparece dentro do próprio registro, na aba
  // "Registros"; aqui é só identificação de qual produto é).
  imagemUrl?: string | null;
  // Antes só aparecia dentro do modal de detalhe (ⓘ) — docs/26-MELHORIAS-PRODUTIVIDADE-PROMOTOR.md
  // §5 item 10: o promotor precisa saber que é chave sem precisar abrir nada, direto na lista.
  produtoChave?: boolean;
  // Só presente nos itens do Mix — "Nosso produto"/"Concorrente" em vez de "Não conferido"
  // (a aba Mix é referência, não tem noção de "conferir").
  propriedade?: string | null;
  onPress: () => void;
  // Ausente pra itens sem ficha própria pra mostrar (ex.: Ações, que são TipoRegistro, não
  // produto) — o botão "ⓘ" some nesse caso em vez de abrir um modal vazio.
  onVerDetalhes?: () => void;
}) {
  const temRuptura = registros.some((r) => r.ruptura);
  const temErro = registros.some((r) => r.status === 'ERRO');
  const conferido = registros.length > 0;

  return (
    <Pressable style={({ pressed }) => [styles.itemCard, pressed && styles.itemCardPressionado]} onPress={onPress}>
      {imagemUrl ? (
        <Image source={{ uri: imagemUrl }} style={[styles.itemThumb, styles.itemThumbProduto]} resizeMode="contain" />
      ) : (
        <View style={[styles.itemThumb, styles.itemThumbVazio]} />
      )}

      <View style={styles.itemInfo}>
        <Text style={styles.itemNome} numberOfLines={2}>
          {descricao}
        </Text>
        <View style={styles.mixTagsLinha}>
          {produtoChave && (
            <View style={styles.badgeChave}>
              <MaterialCommunityIcons name="key-star" size={11} color={amber[700]} />
              <Text style={styles.badgeChaveTexto}>Chave</Text>
            </View>
          )}
          {propriedade !== undefined && (
            <Text style={propriedade === 'CONCORRENTE' ? styles.itemTagConcorrente : styles.itemStatusPendente}>
              {propriedade === 'CONCORRENTE' ? 'Concorrente' : 'Nosso produto'}
            </Text>
          )}
          {tagPendente && <Text style={styles.badgePendenteAprovacao}>Aguardando aprovação</Text>}
        </View>
        {temErro && <Text style={styles.itemStatusErro}>Um registro não foi aceito pelo servidor</Text>}
      </View>

      {temRuptura && <Text style={styles.badgeRuptura}>Ruptura</Text>}
      {conferido ? (
        <View style={styles.circuloRegistrado}>
          <MaterialCommunityIcons name="check" size={14} color={cores.branco} />
        </View>
      ) : (
        <View style={styles.circuloNaoRegistrado} />
      )}
      {onVerDetalhes && (
        <Pressable onPress={onVerDetalhes} hitSlop={10} style={styles.botaoDetalhes}>
          <Text style={styles.botaoDetalhesTexto}>ⓘ</Text>
        </Pressable>
      )}
    </Pressable>
  );
}

function AcaoItem({
  icone,
  nome,
  sub,
  registros,
  progresso,
  tracejado,
  tag,
  onPress,
}: {
  icone: string | null | undefined;
  nome: string;
  sub?: string;
  registros: RegistroLocal[];
  // Formulário com lista predefinida de produtos — "feita" só com todos coletados; o selo mostra
  // "2/4" em vez do nº de registros.
  progresso?: { feitos: number; total: number } | null;
  // Formulário de Ordem de Serviço/Direcionamento — moldura tracejada, igual ao protótipo
  // (distingue de uma Ação obrigatória "fixa" do TipoRegistro).
  tracejado?: boolean;
  tag?: { label: string; obrigatoria: boolean };
  onPress: () => void;
}) {
  const feita = progresso ? progresso.feitos === progresso.total : registros.length > 0;
  const temErro = registros.some((r) => r.status === 'ERRO');

  return (
    <Pressable
      style={({ pressed }) => [
        styles.acaoCard,
        tracejado && styles.acaoCardTracejada,
        !feita && styles.acaoCardPendente,
        pressed && styles.itemCardPressionado,
      ]}
      onPress={onPress}
    >
      <View style={[styles.acaoIconeCirculo, feita ? styles.acaoIconeCirculoFeita : styles.acaoIconeCirculoPendente]}>
        <IconeTipoRegistro icone={icone} size={20} color={feita ? neutro[600] : cores.primaria} />
      </View>
      <View style={styles.itemInfo}>
        <Text style={styles.itemNome}>{nome}</Text>
        {!!sub && <Text style={styles.itemStatusPendente}>{sub}</Text>}
        {!!progresso && !feita && (
          <Text style={styles.itemStatusPendente}>
            {progresso.feitos} de {progresso.total} produtos coletados
          </Text>
        )}
        {temErro && <Text style={styles.itemStatusErro}>Um registro não foi aceito pelo servidor</Text>}
      </View>
      {feita ? (
        <View style={styles.acaoSeloFeita}>
          <MaterialCommunityIcons name="check" size={13} color={cores.sucesso} />
          <Text style={styles.acaoSeloFeitaTexto}>{progresso ? `${progresso.feitos}/${progresso.total}` : registros.length}</Text>
        </View>
      ) : tag ? (
        <View style={[styles.acaoTag, tag.obrigatoria ? styles.acaoTagObrigatoria : styles.acaoTagOpcional]}>
          <Text style={[styles.acaoTagTexto, tag.obrigatoria ? styles.acaoTagTextoObrigatoria : styles.acaoTagTextoOpcional]}>
            {tag.label}
          </Text>
        </View>
      ) : (
        <View style={styles.acaoBotaoMais}>
          <MaterialCommunityIcons name="plus" size={16} color={cores.branco} />
        </View>
      )}
    </Pressable>
  );
}

function RegistroCard({
  registro,
  tipoRegistro,
  podeCancelar,
  cancelando,
  onCancelar,
  onDetalhar,
  podeComentar,
  naoLido,
  onFeedback,
}: {
  registro: RegistroLocal;
  tipoRegistro: TipoRegistro | undefined;
  podeCancelar: boolean;
  cancelando: boolean;
  onCancelar: () => void;
  onDetalhar: () => void;
  // Comentário é conversa online com o gestor (docs/28 §3) — só existe pra registro que já
  // sincronizou (tem servidorId na visita e nele mesmo). Enquanto pendente de envio, sem link.
  podeComentar: boolean;
  naoLido: boolean;
  onFeedback: () => void;
}) {
  const vinculoLabel = registro.produtoDescricao ?? registro.vinculoDescricao;
  const valoresCampos = registro.valoresCampos ? Object.entries(registro.valoresCampos) : [];
  const hora = new Date(registro.criadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const status =
    registro.status === 'ENVIADO'
      ? { label: 'Enviado', bg: cores.sucessoFundo, cor: cores.sucesso }
      : registro.status === 'ERRO'
        ? { label: 'Erro', bg: cores.erroFundo, cor: cores.erro }
        : registro.servidorId
          ? // Dados já no servidor, fotos subindo (rede lenta).
            {
              label: `Enviando fotos ${registro.imagensEnviadas.length}/${registro.imagensLocais.length}`,
              bg: amber[50],
              cor: amber[700],
            }
          : { label: 'Na fila de envio', bg: amber[50], cor: amber[700] };

  return (
    <View style={styles.registroCardV2}>
      <Pressable style={styles.registroCorpo} onPress={onDetalhar}>
        <View style={styles.registroThumb}>
          {registro.imagensLocais[0] ? (
            <>
              <Image source={{ uri: registro.imagensLocais[0] }} style={styles.registroThumbImagem} />
              {registro.imagensLocais.length > 1 && (
                <View style={styles.registroThumbBadge}>
                  <Text style={styles.registroThumbBadgeTexto}>+{registro.imagensLocais.length - 1}</Text>
                </View>
              )}
            </>
          ) : (
            <MaterialCommunityIcons name="image-outline" size={22} color={cores.textoTerciario} />
          )}
        </View>
        <View style={styles.itemInfo}>
          <View style={styles.registroTituloLinha}>
            <Text style={styles.itemNome} numberOfLines={1}>
              {tipoRegistro?.descricao ?? 'Registro'}
            </Text>
            <Text style={styles.registroHora}>{hora}</Text>
          </View>
          {vinculoLabel && (
            <Text style={styles.itemVinculo} numberOfLines={1}>
              {vinculoLabel}
            </Text>
          )}
          {valoresCampos.length > 0 && (
            <Text style={styles.itemCampoValor} numberOfLines={1}>
              {valoresCampos.map(([, valor]) => valor).join(' · ')}
            </Text>
          )}
          {registro.status === 'ERRO' && (
            <Text style={styles.itemStatusErro}>{registro.erro ?? 'Não foi aceito pelo servidor'}</Text>
          )}
          <View style={styles.registroTagsLinha}>
            <View style={[styles.chipStatus, { backgroundColor: status.bg }]}>
              <View style={[styles.chipStatusPonto, { backgroundColor: status.cor }]} />
              <Text style={[styles.chipStatusTexto, { color: status.cor }]}>{status.label}</Text>
            </View>
            {registro.ruptura && <Text style={styles.badgeRuptura}>Ruptura</Text>}
          </View>
        </View>
      </Pressable>
      {(podeComentar || podeCancelar) && (
        <View style={styles.registroRodape}>
          {podeComentar ? (
            <Pressable onPress={onFeedback} hitSlop={8} style={styles.linkFeedbackLinha}>
              <MaterialCommunityIcons name="message-reply-text-outline" size={15} color={cores.primaria} />
              <Text style={styles.linkFeedback}>Comentários</Text>
              {naoLido && (
                <View style={styles.badgeNova}>
                  <Text style={styles.badgeNovaTexto}>NOVA</Text>
                </View>
              )}
            </Pressable>
          ) : (
            <View />
          )}
          {podeCancelar && (
            <Pressable onPress={onCancelar} disabled={cancelando} hitSlop={8}>
              <Text style={styles.linkCancelar}>{cancelando ? 'Cancelando...' : 'Cancelar registro'}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  botaoEmitirPedido: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: espaco.xs,
    marginTop: espaco.sm,
    paddingHorizontal: espaco.md,
    paddingVertical: 6,
    borderRadius: raio.pill,
    borderWidth: 1,
    borderColor: cores.primariaBorda,
    backgroundColor: cores.primariaClara,
  },
  botaoEmitirPedidoTexto: {
    fontSize: 13,
    fontWeight: '700',
    color: cores.primaria,
  },
  container: {
    flex: 1,
    backgroundColor: cores.fundo,
  },
  zonaRisco: {
    margin: espaco.lg,
    marginTop: espaco.xl,
    padding: espaco.lg,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.erroBorda,
    backgroundColor: cores.fundoCard,
    gap: espaco.sm,
  },
  zonaRiscoTitulo: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: cores.erro, textTransform: 'uppercase' },
  zonaRiscoTexto: { fontSize: 13, color: cores.textoSecundario },
  botaoZonaRisco: {
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingHorizontal: espaco.lg,
    justifyContent: 'center',
    borderRadius: raio.md,
    borderWidth: 1.5,
    borderColor: cores.erro,
  },
  botaoZonaRiscoTexto: { color: cores.erro, fontWeight: '800', fontSize: 14 },
  zonaRiscoLink: { color: cores.erro, fontSize: 12, fontWeight: '600', textDecorationLine: 'underline' },
  centroTela: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaco.xxl,
    gap: espaco.lg,
    backgroundColor: cores.fundoCard,
  },
  abas: {
    flexDirection: 'row',
    backgroundColor: cores.fundoCard,
    borderBottomWidth: 1,
    borderBottomColor: cores.divisor,
    padding: espaco.xs,
    gap: espaco.xs,
  },
  aba: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 40,
    borderRadius: raio.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  abaAtiva: {
    backgroundColor: cores.primariaClara,
  },
  abaTexto: {
    fontSize: 14,
    fontWeight: '600',
    color: cores.textoSecundario,
  },
  abaTextoAtivo: {
    color: cores.primariaEscura,
  },
  cabecalho: {
    backgroundColor: cores.fundoCard,
    paddingHorizontal: espaco.xl,
    paddingVertical: espaco.md,
    gap: 6,
  },
  cabecalhoTopo: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: espaco.sm,
  },
  botaoVoltar: {
    width: 30,
    height: 30,
    marginLeft: -6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdvNome: {
    ...tipografia.titulo,
    color: cores.texto,
    flex: 1,
    // Primeira linha centrada nos 30px do voltar/cronômetro (o topo agora é flex-start p/ 2 linhas).
    lineHeight: 26,
    marginTop: 2,
  },
  cronometroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 30,
    paddingHorizontal: espaco.md,
    borderRadius: raio.pill,
    backgroundColor: cores.primariaClara,
    flex: 0,
  },
  cronometroPonto: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: cores.acento,
  },
  cronometroTexto: {
    fontSize: 14,
    fontWeight: '700',
    color: cores.primariaEscura,
    fontVariant: ['tabular-nums'],
  },
  progressoBox: {
    marginTop: espaco.xs,
    gap: 6,
  },
  progressoLinha: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  progressoRotulo: {
    fontSize: 12,
    fontWeight: '600',
    color: neutro[700],
  },
  progressoValor: {
    fontSize: 12,
    fontWeight: '700',
  },
  progressoTrilho: {
    height: 6,
    borderRadius: raio.pill,
    backgroundColor: cores.primariaClara,
    overflow: 'hidden',
  },
  progressoPreenchido: {
    height: '100%',
    borderRadius: raio.pill,
  },
  inicioTexto: {
    fontSize: 14,
    color: cores.textoSecundario,
    marginTop: 4,
  },
  lojaIdentificacao: {
    fontSize: 12,
    color: cores.textoSecundario,
    marginTop: 2,
  },
  mixStat: {
    fontSize: 13,
    fontWeight: '600',
    color: cores.textoSecundario,
    marginTop: espaco.sm,
  },
  agrupamentoRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: espaco.xs,
    marginBottom: espaco.sm,
  },
  agrupamentoPill: {
    paddingHorizontal: espaco.md,
    paddingVertical: 6,
    borderRadius: raio.pill,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.fundoCard,
  },
  agrupamentoPillAtiva: {
    backgroundColor: cores.primaria,
    borderColor: cores.primaria,
  },
  agrupamentoPillTexto: {
    fontSize: 12,
    fontWeight: '700',
    color: cores.textoSecundario,
  },
  agrupamentoPillTextoAtivo: {
    color: cores.onPrimaria,
  },
  statusBox: {
    backgroundColor: cores.acentoClaro,
    borderWidth: 1,
    borderColor: cores.acentoBorda,
    borderRadius: raio.md,
    padding: espaco.md,
    marginTop: espaco.md,
  },
  statusBoxErro: {
    backgroundColor: cores.erroFundo,
    borderColor: cores.erroBorda,
  },
  statusBoxTexto: {
    fontSize: 13,
    color: cores.acentoTexto,
  },
  // Saída detectada / finalizada no servidor (docs/92) — âmbar, como no protótipo.
  avisoSaida: { backgroundColor: amber[50], borderColor: amber[200], gap: espaco.sm },
  avisoSaidaTitulo: { fontSize: 15, fontWeight: '800', color: amber[800] },
  avisoSaidaTexto: { fontSize: 13, lineHeight: 18, color: amber[800] },
  avisoSaidaBotao: {
    minHeight: 44,
    borderRadius: raio.md,
    backgroundColor: amber[700],
    alignItems: 'center',
    justifyContent: 'center',
  },
  avisoSaidaBotaoTexto: { color: cores.branco, fontSize: 15, fontWeight: '700' },
  // Formulários em andamento (docs/99).
  rascunhosBox: {
    marginHorizontal: espaco.lg,
    marginTop: espaco.sm,
    padding: espaco.md,
    gap: espaco.sm,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.acentoBorda,
    backgroundColor: cores.acentoClaro,
  },
  rascunhosTitulo: { fontSize: 12, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase', color: cores.acentoTexto },
  rascunhoLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, minHeight: 52 },
  rascunhoNome: { fontSize: 15, fontWeight: '700', color: cores.texto },
  rascunhoResumo: { fontSize: 13, color: cores.acentoTexto, marginTop: 1 },
  rascunhoDescartar: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  rascunhoContinuar: {
    minHeight: 44,
    paddingHorizontal: espaco.md,
    borderRadius: raio.md,
    backgroundColor: cores.acentoEscuro,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rascunhoContinuarTexto: { color: cores.branco, fontSize: 14, fontWeight: '700' },
  botaoDescartar: {
    marginTop: espaco.sm,
    alignSelf: 'flex-start',
    minHeight: 40,
    paddingHorizontal: espaco.md,
    justifyContent: 'center',
    borderRadius: raio.sm,
    backgroundColor: cores.erro,
  },
  acoesRecusada: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: espaco.sm,
  },
  botaoReenviar: {
    backgroundColor: cores.primaria,
  },
  botaoDescartarTexto: {
    color: cores.branco,
    fontWeight: '700',
    fontSize: 13,
  },
  erroBox: {
    backgroundColor: cores.erroFundo,
    borderWidth: 1,
    borderColor: cores.erroBorda,
    borderRadius: raio.md,
    padding: espaco.md,
    margin: espaco.lg,
    marginBottom: 0,
  },
  erroTexto: {
    color: cores.erro,
    fontSize: 14,
  },
  lista: {
    padding: espaco.lg,
    gap: espaco.xl,
  },
  // Mais sutil que espaco.sm (8) — o protótipo empilha os itens do Mix bem mais próximos uns
  // dos outros do que os cards soltos com sombra que a gente usa aqui.
  secao: {
    gap: 6,
  },
  secaoTitulo: {
    ...tipografia.rotulo,
    color: cores.textoSecundario,
  },
  secaoSubtitulo: {
    fontSize: 12,
    color: cores.textoTerciario,
    marginTop: -4,
  },
  centro: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: espaco.xxl,
    gap: espaco.md,
  },
  vazioTexto: {
    fontSize: 14,
    color: cores.textoSecundario,
    textAlign: 'center',
  },
  botaoRetry: {
    backgroundColor: cores.primaria,
    borderRadius: raio.md,
    paddingHorizontal: espaco.xl,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoRetryTexto: {
    color: cores.onPrimaria,
    fontWeight: '700',
    fontSize: 14,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: cores.fundoCard,
    borderRadius: raio.md,
    padding: 10,
    borderWidth: 1,
    borderColor: cores.borda,
    gap: espaco.sm,
    ...sombraCard,
  },
  itemCardPressionado: {
    backgroundColor: neutro[100],
  },
  itemThumb: {
    width: 44,
    height: 44,
    borderRadius: raio.sm,
  },
  itemThumbProduto: {
    backgroundColor: cores.fundoCard,
  },
  itemThumbVazio: {
    backgroundColor: cores.borda,
  },
  itemInfo: {
    flex: 1,
  },
  itemNome: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    color: cores.texto,
  },
  itemStatusPendente: {
    fontSize: 12,
    color: cores.textoTerciario,
    marginTop: 2,
  },
  itemTagConcorrente: {
    fontSize: 12,
    color: cores.acentoTexto,
    fontWeight: '600',
    marginTop: 2,
  },
  itemVinculo: {
    fontSize: 12,
    fontWeight: '600',
    color: cores.primaria,
    marginTop: 2,
  },
  itemStatusErro: {
    fontSize: 12,
    color: cores.erro,
    marginTop: 2,
    fontWeight: '600',
  },
  itemCampoValor: {
    fontSize: 12,
    color: cores.textoSecundario,
    marginTop: 2,
  },
  linkCancelar: {
    fontSize: 12,
    color: cores.erro,
    fontWeight: '700',
  },
  linkFeedback: {
    fontSize: 13,
    color: cores.primaria,
    fontWeight: '700',
  },
  badgePendenteAprovacao: {
    fontSize: 12,
    color: cores.acentoTexto,
    marginTop: 2,
    fontWeight: '600',
  },
  badgeRuptura: {
    backgroundColor: cores.erroFundo,
    color: cores.erro,
    fontSize: 12,
    fontWeight: '700',
    borderRadius: raio.sm,
    paddingHorizontal: espaco.sm,
    paddingVertical: 2,
  },
  botaoDetalhes: {
    width: 28,
    height: 28,
    borderRadius: raio.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoDetalhesTexto: {
    fontSize: 18,
    color: cores.textoTerciario,
    fontWeight: '700',
  },
  rodape: {
    flexDirection: 'row',
    gap: espaco.md,
    padding: espaco.lg,
    backgroundColor: cores.fundoCard,
    borderTopWidth: 1,
    borderTopColor: cores.divisor,
  },
  botaoSecundario: {
    flex: 1,
    flexDirection: 'row',
    gap: espaco.sm,
    minHeight: 52,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.primaria,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoSecundarioTexto: {
    color: cores.primaria,
    fontSize: 15,
    fontWeight: '700',
  },
  botaoPrimario: {
    flex: 1,
    flexDirection: 'row',
    gap: espaco.sm,
    minHeight: 52,
    borderRadius: raio.md,
    backgroundColor: cores.primaria,
    alignItems: 'center',
    justifyContent: 'center',
    ...sombraFlutuante,
    shadowColor: cores.primaria,
    shadowOpacity: 0.3,
  },
  botaoPrimarioTexto: {
    color: cores.onPrimaria,
    fontSize: 15,
    fontWeight: '700',
  },
  botaoPressionado: {
    opacity: 0.85,
  },
  mixTagsLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  badgeChave: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: amber[100],
    borderRadius: raio.sm,
    paddingHorizontal: espaco.sm,
    paddingVertical: 2,
  },
  badgeChaveTexto: {
    fontSize: 11,
    fontWeight: '700',
    color: amber[800],
  },
  circuloRegistrado: {
    width: 26,
    height: 26,
    borderRadius: raio.pill,
    backgroundColor: cores.sucesso,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circuloNaoRegistrado: {
    width: 26,
    height: 26,
    borderRadius: raio.pill,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: cores.borda,
  },
  acaoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    backgroundColor: cores.fundoCard,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.borda,
    padding: espaco.md,
    ...sombraCard,
  },
  acaoCardTracejada: {
    borderStyle: 'dashed',
  },
  acaoCardPendente: {
    borderColor: primaria[300],
  },
  acaoIconeCirculo: {
    width: 42,
    height: 42,
    borderRadius: raio.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acaoIconeCirculoPendente: {
    backgroundColor: cores.primariaClara,
  },
  acaoIconeCirculoFeita: {
    backgroundColor: neutro[100],
  },
  acaoSeloFeita: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: cores.sucessoFundo,
    borderRadius: raio.pill,
    paddingHorizontal: espaco.sm,
    paddingVertical: 4,
  },
  acaoSeloFeitaTexto: {
    fontSize: 12,
    fontWeight: '700',
    color: cores.sucesso,
  },
  acaoTag: {
    borderRadius: raio.pill,
    paddingHorizontal: espaco.sm,
    paddingVertical: 4,
  },
  acaoTagObrigatoria: {
    backgroundColor: amber[100],
  },
  acaoTagOpcional: {
    backgroundColor: neutro[100],
  },
  acaoTagTexto: {
    fontSize: 12,
    fontWeight: '700',
  },
  acaoTagTextoObrigatoria: {
    color: amber[800],
  },
  acaoTagTextoOpcional: {
    color: neutro[600],
  },
  acaoBotaoMais: {
    width: 32,
    height: 32,
    borderRadius: raio.pill,
    backgroundColor: cores.primaria,
    alignItems: 'center',
    justifyContent: 'center',
  },
  registroCardV2: {
    backgroundColor: cores.fundoCard,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.borda,
    overflow: 'hidden',
    ...sombraCard,
  },
  registroCorpo: {
    flexDirection: 'row',
    gap: espaco.md,
    padding: espaco.md,
  },
  registroThumb: {
    width: 56,
    height: 56,
    borderRadius: raio.sm,
    backgroundColor: cores.fundo,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  registroThumbImagem: {
    width: '100%',
    height: '100%',
  },
  registroThumbBadge: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    backgroundColor: 'rgba(17,24,39,0.72)',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  registroThumbBadgeTexto: {
    color: cores.branco,
    fontSize: 10,
    fontWeight: '700',
  },
  registroTituloLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
  },
  registroHora: {
    fontSize: 12,
    color: cores.textoTerciario,
  },
  registroTagsLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  chipStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: raio.sm,
    paddingHorizontal: espaco.sm,
    paddingVertical: 2,
  },
  chipStatusPonto: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  chipStatusTexto: {
    fontSize: 11,
    fontWeight: '700',
  },
  registroRodape: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: espaco.md,
    height: 40,
    borderTopWidth: 1,
    borderTopColor: cores.divisor,
  },
  linkFeedbackLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  badgeNova: {
    backgroundColor: amber[500],
    borderRadius: raio.pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  badgeNovaTexto: {
    fontSize: 10,
    fontWeight: '800',
    color: cores.onAcento,
  },
});

// docs/110 — os três passos depois de finalizar: o promotor vê que a visita está guardada e o que
// ainda falta, em vez de "aguardando confirmação" sem mais nada.
function PassosEnvio({
  finalizadaEm,
  online,
  enviados,
  total,
  comErro,
}: {
  finalizadaEm: string | null;
  online: boolean;
  enviados: number;
  total: number;
  comErro: boolean;
}) {
  const hora = finalizadaEm ? new Date(finalizadaEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : null;
  const envio = comErro
    ? { texto: 'Envio ao servidor · precisa de atenção', cor: vermelho[600], icone: 'alert-circle' as const }
    : online
      ? { texto: total > 0 ? `Enviando ao servidor · ${enviados} de ${total} registros` : 'Enviando ao servidor', cor: primaria[600], icone: 'cloud-upload' as const }
      : { texto: 'Envio ao servidor · aguardando internet', cor: amber[700], icone: 'cloud-off-outline' as const };
  return (
    <View style={{ gap: 6, marginBottom: espaco.sm }}>
      <View style={estilosPassos.linha}>
        <MaterialCommunityIcons name="check-circle" size={16} color={verde[700]} />
        <Text style={estilosPassos.texto}>Salva no celular{hora ? ` · ${hora}` : ''}</Text>
      </View>
      <View style={estilosPassos.linha}>
        <MaterialCommunityIcons name={envio.icone} size={16} color={envio.cor} />
        <Text style={estilosPassos.texto}>{envio.texto}</Text>
      </View>
      <View style={estilosPassos.linha}>
        <MaterialCommunityIcons name="circle-outline" size={16} color={cores.textoTerciario} />
        <Text style={[estilosPassos.texto, { color: cores.textoSecundario }]}>Confirmação do servidor</Text>
      </View>
    </View>
  );
}

const estilosPassos = StyleSheet.create({
  linha: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  texto: { fontSize: 13, color: cores.texto },
});
