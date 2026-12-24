import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  acaoPedidoVenda,
  atualizarPedidoVenda,
  buscarPedidoVenda,
  buscarUltimaCompra,
  criarPedidoVenda,
  enviarPedidoVenda,
  type PedidoVendaDetailResponse,
  type UltimaCompra,
} from '../lib/api/pedidosVenda';
import { useCadastroPendenteDaLoja } from '../lib/api/clientesNovos';
import { buscarConfigOrcamento, buscarPedidoIntegracaoErp, buscarPedidoPorFoto, buscarPedidoSemVisitaPermitido, buscarPedidoVendaOffline, buscarPedidoVendaSimilares } from '../lib/api/parametros';
import { buscarAlertasPedido, buscarMixCliente } from '../lib/api/pedidoVendedor';
import { alertasDaConferencia, alertasDoServidor, contarAlertas, type AcaoRapida } from '../lib/alertasPedido';
import { numeroParaMoeda } from '../lib/mascaraMoeda';
import { ehOrcamento, textoValidade, type PedidoComOrcamento } from '../lib/orcamentoPedido';
import { listarPontosVenda } from '../lib/api/pontosVenda';
import { AbaTradePedido } from './pedidoVenda/vendedor/AbaTradePedido';
import { RupturasDoTrade } from './pedidoVenda/vendedor/RupturasDoTrade';
import { listarMotivosRuptura } from '../lib/api/motivosRuptura';
import {
  comMotivo,
  escolhasDoServidor,
  motivosDisponiveis,
  pontoRupturas,
  resumoRupturas,
  rupturasDoPedido,
  rupturasParaEnvio,
  type EscolhasRuptura,
} from '../lib/rupturasPedido';
import { useAlertasDaLoja, useParametrosVisitaVendedor } from '../lib/useVisitaVendedor';
import { produtosEmRuptura, rupturaVendavel, type AlertaAberto } from '../lib/encerramentoVisita';
import { produtosDaLeitura } from '../lib/api/leiturasPedido';
import { buscarSugestaoPedidoLigada } from '../lib/api/sugestaoPedido';
import type { IncluirNoPedido } from '../lib/sugestaoPedido';
import { buscarCondicoesPagamento } from '../lib/api/condicoesPagamento';
import { useAuth } from '../lib/auth/AuthContext';
import { cobrancasDoPlano, planosDisponiveis } from '../lib/condicoesVenda';
import { avisosDaLinha, conferirPedido, type AlvoConferencia, type PontoConferencia } from '../lib/conferenciaPedido';
import { ehErroDeRede } from '../lib/db/database';
import { criarPedidoLocal } from '../lib/db/filaPedidosVenda';
import { processarFilaEnvio } from '../lib/filaEnvio';
import { estaOnline } from '../lib/network';
import {
  dataDigitadaParaIso,
  formatarMoeda,
  isoParaDataDigitada,
  itensParaRepetir,
  mascararData,
  mensagemErroPedido,
  numeroDigitado,
  paraCampo,
  modoVendas,
  podeTirarPedido,
  seloErp,
  STATUS_PEDIDO_VENDA,
} from '../lib/pedidoVenda';
import { useDebounce } from '../lib/useDebounce';
import { useEspacoInferior } from '../lib/useEspacoInferior';
import { gerarUuidLocal } from '../lib/uuid';
import { cores, espaco, raio, tipografia } from '../theme';
import type { Cobranca, EmbalagemProduto, PlanoPagamento, ProdutoCatalogo } from '../types/api';
import { AbaCabecalho, type CelulaCondicao } from './pedidoVenda/AbaCabecalho';
import { AbaFechar } from './pedidoVenda/AbaFechar';
import { AbaItens } from './pedidoVenda/AbaItens';
import { AbaProdutos } from './pedidoVenda/AbaProdutos';
import { AbasPedido, type AbaPedido } from './pedidoVenda/AbasPedido';
import { CompartilharPedido } from './pedidoVenda/CompartilharPedido';
import { DetalheItem } from './pedidoVenda/DetalheItem';
import { EscolhaCondicao, type OpcaoCondicao } from './pedidoVenda/EscolhaCondicao';
import {
  comCondicoes,
  comEmbalagem,
  juntarLinhas,
  linhasDaFoto,
  linhasDaUltimaCompra,
  linhasDoPedido,
  novaLinha,
  paraConferir,
  somarPasso,
  unidadesDaLinha,
  type CondicoesDoItem,
  type LinhaItem,
} from './pedidoVenda/linhas';
import { PedidoConcluido, type ResultadoEnvio } from './pedidoVenda/PedidoConcluido';
import { FaixaLeitura, ModalPedidoPorFoto } from './pedidoVenda/porFoto/ModalPedidoPorFoto';
import { usePedidoPorFoto } from './pedidoVenda/porFoto/usePedidoPorFoto';
import { TicketPedido, type ChaveCondicao } from './pedidoVenda/TicketPedido';
import { Aviso } from './pedidoVenda/ui';
import { AbaFecharVendedor } from './pedidoVenda/vendedor/AbaFecharVendedor';
import { useComissaoDoPedido } from './pedidoVenda/vendedor/useComissaoDoPedido';
import { AbaProdutosVendedor } from './pedidoVenda/vendedor/AbaProdutosVendedor';
import { FolhaOrcamento } from './pedidoVenda/vendedor/FolhaOrcamento';
import { HistoricoCompraFolha } from './pedidoVenda/vendedor/HistoricoCompraFolha';
import { PainelAlertas } from './pedidoVenda/vendedor/PainelAlertas';
import { trocarPorSimilar } from './pedidoVenda/similares';
import { resumoDeValores } from './pedidoVenda/vendedor/produtoVendedor';
import { usePedidoCampanhasFlex, unidadeDaLinha } from './pedidoVenda/flex/usePedidoCampanhasFlex';
import { usePedidosNaFila } from '../components/PedidosNaFila';
import { arredondar } from '../lib/campanhasVenda';
import { apagarSeparacaoVisita, lerSeparacaoVisita, salvarSeparacaoVisita } from '../lib/db/separacaoVisita';
import { semOsQueEntraram } from '../lib/sinergiaVisita';
import { chaveSeparacao } from '../lib/useSeparacaoVisita';

// Digitação do pedido de venda (docs/121, protótipo em docs/121-DIGITACAO-DO-PEDIDO-PROTOTIPO.html):
// topo com cliente, condições e total; quatro abas (Cabeçalho, Produtos, Itens, Fechar); detalhe do
// item em tela cheia. O app confere as regras comerciais antes de enviar (lib/conferenciaPedido); o
// servidor confere de novo no envio.

export type PedidoVendaParams = {
  // Presente = abre um pedido existente; ausente = pedido novo.
  pedidoId?: string;
  // Pedido novo a partir da visita já nasce com a loja (e a visita, se já sincronizou).
  pontoVenda?: { id: string; fantasia: string };
  visitaServidorId?: string | null;
  // Visita deste aparelho: com o check-in ainda sem sinal, o pedido na fila espera ele subir.
  visitaLocalId?: string | null;
  // "Repetir este pedido" da ficha do cliente: o pedido novo já nasce com estes itens (o servidor
  // confere o preço de novo no envio).
  repetirItens?: UltimaCompra['itens'];
  // Os itens de repetirItens vieram do assistente de IA (docs/171): a aba Itens avisa que é rascunho.
  doAssistente?: boolean;
  // "Pedido por foto" da carteira ou da ficha do cliente (docs/138): o pedido novo já abre a foto.
  abrirPorFoto?: boolean;
  // Volta da tela "Sugestão de pedido" (docs/139): itens escolhidos que entram no pedido em edição.
  incluirNoPedido?: IncluirNoPedido;
  // Cliente novo aguardando aprovação (docs/147, decisão 1): o pedido novo só salva como orçamento.
  soOrcamento?: boolean;
  // Vem da visita do vendedor (docs/161): abre direto na aba Trade ("Incluir no pedido").
  abrirAba?: 'trade';
  // "Montar pedido sugerido" do resumo da visita (docs/198 §1): abre a Sugestão de pedido uma vez;
  // o "Adicionar" de lá volta para este pedido com os itens marcados.
  abrirSugestao?: boolean;
  // Visita local cuja separação (docs/187) veio em incluirNoPedido: apagada quando o pedido é salvo
  // ou vai para a fila; voltar sem salvar mantém a separação para a próxima abertura.
  separacaoVisita?: string | null;
};
type Props = NativeStackScreenProps<{ PedidoVenda: PedidoVendaParams | undefined }, 'PedidoVenda'>;

// Opção "padrão do cliente" quando o app não sabe qual é (o servidor preenche).
const PADRAO = '__padrao__';

export function PedidoVendaScreen({ route, navigation }: Props) {
  const params = route.params ?? {};
  const insets = useSafeAreaInsets();
  const espacoInferior = useEspacoInferior();
  const queryClient = useQueryClient();
  const { usuario } = useAuth();
  const [pedidoId, setPedidoId] = useState<string | undefined>(params.pedidoId);
  const [pontoVenda, setPontoVenda] = useState(params.pontoVenda ?? null);
  const [linhas, setLinhas] = useState<LinhaItem[]>([]);
  const [observacao, setObservacao] = useState('');
  const [alterado, setAlterado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<AbaPedido>(params.abrirAba ?? (params.pedidoId ? 'itens' : 'produtos'));
  const [detalhe, setDetalhe] = useState<{ linha: LinhaItem; existe: boolean } | null>(null);
  const [escolha, setEscolha] = useState<ChaveCondicao | null>(null);
  const [resultado, setResultado] = useState<ResultadoEnvio | null>(null);
  // Folha "Enviar cópia ao cliente": espelho em PDF, ver espelho ou resumo em texto (docs/135).
  const [compartilhando, setCompartilhando] = useState(false);
  const [catalogoDoAparelho, setCatalogoDoAparelho] = useState(false);
  // Cabeçalho (docs/120/121): null = o padrão (o servidor preenche, também na edição).
  const [planoId, setPlanoId] = useState<string | null>(null);
  const [cobrancaId, setCobrancaId] = useState<string | null>(null);
  const [filialId, setFilialId] = useState<string | null>(null);
  // O pedido que já existe foi aplicado na tela (plano, filial, itens): a separação da visita
  // (docs/187) só entra depois, com o preço do plano e da filial do rascunho.
  const [pedidoAplicado, setPedidoAplicado] = useState(false);
  const [tipoVendaId, setTipoVendaId] = useState<string | null>(null);
  const [numeroPedidoCliente, setNumeroPedidoCliente] = useState('');
  const [previsaoEntrega, setPrevisaoEntrega] = useState('');
  const [observacaoEntrega, setObservacaoEntrega] = useState('');
  // Pedido novo nasce com um uuid do aparelho (docs/120): se a rede cair no meio, a fila reenvia
  // o mesmo pedido e o servidor devolve o que já existe, sem duplicar.
  const uuidAparelho = useRef(params.pedidoId ? null : gerarUuidLocal()).current;

  const offlineQuery = useQuery({ queryKey: ['pedido-venda-offline'], queryFn: buscarPedidoVendaOffline });
  const condicoesQuery = useQuery({ queryKey: ['condicoes-pagamento'], queryFn: buscarCondicoesPagamento, retry: false });
  const condicoes = condicoesQuery.data;
  // Crédito, bloqueio e cadastro comercial do cliente vêm na carteira (cache offline).
  const carteiraQuery = useQuery({ queryKey: ['pontos-venda', 'carteira'], queryFn: () => listarPontosVenda() });
  const podeEnfileirar = (offlineQuery.data ?? false) && uuidAparelho !== null && !!usuario;
  const query = useQuery({ queryKey: ['pedidos-venda', pedidoId], queryFn: () => buscarPedidoVenda(pedidoId!), enabled: !!pedidoId });
  const pedido = query.data?.pedido_venda ?? null;
  const permissoes = query.data?.permissoes;
  // Pedido NOVO sem visita só com PEDIDO_VENDA_SEM_VISITA_PERMITIDO ligado — o backend recusa de qualquer jeito.
  const semVisitaQuery = useQuery({
    queryKey: ['pedido-sem-visita-permitido', usuario?.id],
    queryFn: () => buscarPedidoSemVisitaPermitido(usuario),
    enabled: !params.pedidoId && !params.visitaServidorId,
  });
  // Fila do ERP ligada: produto sem código do ERP fica bloqueado na busca (docs/118 §7).
  const integracaoErpQuery = useQuery({ queryKey: ['pedido-integracao-erp'], queryFn: buscarPedidoIntegracaoErp });
  const exigeCodigoErp = integracaoErpQuery.data ?? false;
  // Pedido novo: oferece repetir a última compra do cliente (docs/120). Só online.
  const ultimaCompraQuery = useQuery({
    queryKey: ['ultima-compra', pontoVenda?.id],
    queryFn: () => buscarUltimaCompra(pontoVenda!.id),
    enabled: !pedidoId && !!pontoVenda,
    retry: false,
  });
  const editavel = !pedidoId || !!permissoes?.editar;
  // Pedido por foto (docs/134): só com PEDIDO_VENDA_POR_FOTO ligado e para quem cria pedido.
  const porFotoQuery = useQuery({ queryKey: ['pedido-venda-por-foto'], queryFn: buscarPedidoPorFoto });
  const [daFoto, setDaFoto] = useState<Set<string>>(new Set());
  const [avisoFoto, setAvisoFoto] = useState<string | null>(null);
  // Sugestão de pedido (docs/139): só no modo vendedor, com PEDIDO_VENDA_SUGESTAO ligado e a rota
  // registrada na pilha (VendasStack). O modo promotor/trade não muda.
  const sugestaoQuery = useQuery({ queryKey: ['pedido-venda-sugestao'], queryFn: buscarSugestaoPedidoLigada });
  const [avisoSugestao, setAvisoSugestao] = useState<string | null>(null);
  // Modo vendedor (docs/140): aba Produtos em cards, Fechar com orçamento e o painel de alertas.
  // O modo promotor/trade segue com as telas de antes.
  const vendedor = modoVendas(usuario);
  const [painelAlertas, setPainelAlertas] = useState(false);
  // docs/192 §4: justificativa para quem autoriza, escrita no "Antes de enviar" (opcional).
  const [justificativa, setJustificativa] = useState('');
  const [resolvidos, setResolvidos] = useState<string[]>([]);
  const [folhaOrcamento, setFolhaOrcamento] = useState(false);
  const [historicoDe, setHistoricoDe] = useState<ProdutoCatalogo | null>(null);
  const orcamentoQuery = useQuery({ queryKey: ['pedido-venda-orcamento-config'], queryFn: buscarConfigOrcamento, enabled: vendedor });
  // Produtos similares (docs/193 §4): "Ver similar" no produto sem estoque, só no modo vendedor.
  const similaresQuery = useQuery({ queryKey: ['pedido-venda-similares'], queryFn: buscarPedidoVendaSimilares, enabled: vendedor });
  // Cliente novo aguardando aprovação (docs/147, decisão 1): pedido novo só como orçamento, venha de
  // onde vier (ficha, acompanhamento, visita, foto, repetir itens). A lista de cadastros vem do cache
  // sem internet; sem isso, o pedido iria para a fila do aparelho e só seria recusado ao sincronizar.
  const cadastroPendente = useCadastroPendenteDaLoja(pontoVenda?.id, vendedor && !pedidoId);
  const soOrcamento = !pedidoId && (!!params.soOrcamento || !!cadastroPendente);
  const orcamentoLigado = orcamentoQuery.data?.habilitado ?? false;
  const mixQuery = useQuery({
    queryKey: ['compras-produtos', pontoVenda?.id],
    queryFn: () => buscarMixCliente(pontoVenda!.id),
    enabled: vendedor && editavel && !!pontoVenda,
    retry: false,
  });
  // Aba Trade (PEDIDO_VENDA_ALERTAS_TRADE, docs/161): ocorrências do trade na loja, com cache.
  const parametrosVisitaQuery = useParametrosVisitaVendedor(vendedor);
  const mostrarTrade = vendedor && editavel && !!pontoVenda && (parametrosVisitaQuery.data?.alertasTrade ?? false);
  const tradeQuery = useAlertasDaLoja(pontoVenda?.id, mostrarTrade);
  const alertasTrade = tradeQuery.data?.alertas ?? [];
  const [incluindoTrade, setIncluindoTrade] = useState<string | null>(null);
  // Rupturas do trade na aba Fechar (docs/168): o motivo de cada uma que ficou fora, por produto.
  const [escolhasRuptura, setEscolhasRuptura] = useState<EscolhasRuptura>({});
  const motivosRupturaQuery = useQuery({ queryKey: ['motivos-ruptura-pedido'], queryFn: listarMotivosRuptura, enabled: mostrarTrade, retry: false });
  const motivosRuptura = motivosDisponiveis(motivosRupturaQuery.data);
  const modoRuptura = parametrosVisitaQuery.data?.rupturaNaoIncluida ?? 'NADA';
  const rupturasSalvas = query.data?.rupturas;
  const alertasQuery = useQuery({
    queryKey: ['pedido-venda-alertas', pedidoId, query.dataUpdatedAt],
    queryFn: () => buscarAlertasPedido(pedidoId!),
    enabled: vendedor && editavel && !!pedidoId && !alterado,
    retry: false,
  });

  // Carrega o estado do servidor — só sem edição local pendente (senão um refetch apagaria o que o
  // vendedor está digitando).
  useEffect(() => {
    if (pedido && !alterado) {
      setLinhas(linhasDoPedido(pedido));
      setObservacao(pedido.observacao ?? '');
      setPlanoId(pedido.plano_pagamento?.id ?? null);
      setCobrancaId(pedido.cobranca?.id ?? null);
      setFilialId(pedido.filial?.id ?? null);
      setTipoVendaId(pedido.tipo_venda?.id ?? null);
      setNumeroPedidoCliente(pedido.numero_pedido_cliente ?? '');
      setPrevisaoEntrega(isoParaDataDigitada(pedido.previsao_entrega));
      setObservacaoEntrega(pedido.observacao_entrega ?? '');
      setEscolhasRuptura(escolhasDoServidor(rupturasSalvas));
      if (pedido.ponto_venda) setPontoVenda({ id: pedido.ponto_venda.id, fantasia: pedido.ponto_venda.fantasia });
      setPedidoAplicado(true);
    }
  }, [pedido, alterado, rupturasSalvas]);

  // ——— Condições efetivas do pedido ———
  const lojaCarteira = pontoVenda ? carteiraQuery.data?.pontos_venda.find((p) => p.id === pontoVenda.id) : undefined;
  const comercial = lojaCarteira?.comercial;
  const regras = condicoes?.regras;
  const filiais = condicoes?.filiais ?? [];
  const tipos = condicoes?.tipos_venda ?? [];
  const filialUnica = filiais.length === 1 ? filiais[0].id : null;
  const filialEfetiva = filialId ?? comercial?.filial_id ?? filialUnica;
  const filial = filiais.find((f) => f.id === filialEfetiva) ?? null;
  const tipoVenda = (tipoVendaId ? tipos.find((t) => t.id === tipoVendaId) : tipos.find((t) => t.padrao)) ?? null;
  const bonificacao = tipoVenda?.natureza === 'BONIFICACAO';
  const planoPadraoId = comercial?.plano_pagamento_padrao_id ?? null;
  const cobrancaPadraoId = comercial?.cobranca_padrao_id ?? null;
  const planoDe = (id: string | null): PlanoPagamento | null => condicoes?.planos_pagamento.find((p) => p.id === (id ?? planoPadraoId)) ?? null;
  const plano = planoDe(planoId);
  const cobranca: Cobranca | null = condicoes?.cobrancas.find((c) => c.id === (cobrancaId ?? cobrancaPadraoId)) ?? null;
  const planosDoCliente = planosDisponiveis(condicoes?.planos_pagamento ?? [], filialEfetiva, comercial?.planos_permitidos).filter((p) =>
    bonificacao ? p.tipo === 'BONIFICACAO' : p.tipo !== 'BONIFICACAO',
  );
  const mostrarEstoque = !regras || regras.mostrar_estoque;
  const condicoesDoItem = (planoEscolhido: string | null, filialEscolhida: string | null): CondicoesDoItem => ({
    regiaoId: comercial?.regiao_id ?? null,
    coluna: planoDe(planoEscolhido)?.coluna_preco ?? null,
    filialId: filialEscolhida ?? comercial?.filial_id ?? filialUnica,
    regras,
  });
  const condicoesAtuais = condicoesDoItem(planoId, filialId);

  const porFoto = usePedidoPorFoto({
    pontoVendaId: pontoVenda?.id ?? null,
    visitaId: params.visitaServidorId ?? null,
    onIncluir: (itens, produtos) => {
      const { linhas: novas, fora } = linhasDaFoto(itens, produtos, condicoesAtuais, exigeCodigoErp);
      if (novas.length) mudar((atual) => juntarLinhas(atual, novas));
      setDaFoto((atual) => new Set([...atual, ...novas.map((l) => l.produtoId)]));
      setAvisoFoto(novas.length ? `${novas.length} ${novas.length === 1 ? 'item da foto entrou' : 'itens da foto entraram'} no pedido.` : null);
      setAba('itens');
      if (fora.length) {
        Alert.alert(
          fora.length === 1 ? 'Um item ficou de fora' : `${fora.length} itens ficaram de fora`,
          `${fora.map((f) => `• ${f.descricao}: ${f.motivo}`).join('\n')}\n\nSe precisar, inclua pela aba Produtos.`,
        );
      }
    },
  });
  const pedidoPorFotoLigado = (porFotoQuery.data ?? false) && podeTirarPedido(usuario) && editavel && !!pontoVenda;
  const sugestaoLigada =
    (sugestaoQuery.data ?? false) && modoVendas(usuario) && editavel && !!pontoVenda && navigation.getState().routeNames.includes('SugestaoPedido' as never);

  function abrirSugestao() {
    if (!pontoVenda) return;
    // A rota mora no VendasStack (frente da sugestão); a tipagem desta tela só conhece PedidoVenda.
    (navigation as unknown as { navigate: (rota: string, params: object) => void }).navigate('SugestaoPedido', {
      pontoVendaUuid: pontoVenda.id,
      pedidoUuid: pedidoId,
      fantasia: pontoVenda.fantasia,
    });
  }

  const abriuSugestao = useRef(false);
  useEffect(() => {
    if (!params.abrirSugestao || abriuSugestao.current || !sugestaoLigada) return;
    abriuSugestao.current = true;
    abrirSugestao();
  }, [params.abrirSugestao, sugestaoLigada]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pedido novo no modo vendedor com a sugestão ligada abre na aba Itens, nos três caminhos
  // (Sugestão, Pedido por foto, Escolher produtos) — protótipo aprovado da tarefa #434.
  const abriuNosCaminhos = useRef(false);
  useEffect(() => {
    if (sugestaoLigada && !params.pedidoId && !params.repetirItens?.length && !abriuNosCaminhos.current) {
      abriuNosCaminhos.current = true;
      setAba('itens');
    }
  }, [sugestaoLigada, params.pedidoId, params.repetirItens]);

  // A leitura precisa de internet; o pedido segue sem ela (fila offline intacta).
  async function abrirPedidoPorFoto() {
    if (porFoto.fase === 'montando' && !(await estaOnline())) {
      Alert.alert('Sem internet', 'O pedido por foto precisa de internet para ler as folhas. Monte o pedido pela aba Produtos: ele continua funcionando sem internet.');
      return;
    }
    porFoto.abrir();
  }

  // Veio do "Pedido por foto" da carteira/ficha: abre a foto uma vez, quando o parâmetro confirma.
  const abriuPorFoto = useRef(false);
  useEffect(() => {
    if (!params.abrirPorFoto || abriuPorFoto.current || !pedidoPorFotoLigado) return;
    abriuPorFoto.current = true;
    void abrirPedidoPorFoto();
  }, [params.abrirPorFoto, pedidoPorFotoLigado]); // eslint-disable-line react-hooks/exhaustive-deps

  // Campanhas de venda e saldo flex (docs/160): calculados no aparelho, o servidor confere ao
  // receber. Desligados (PEDIDO_VENDA_CAMPANHAS / PEDIDO_VENDA_SALDO_FLEX), `resumo` é null e o
  // pedido fica como antes.
  const { pedidos: filaDoAparelho } = usePedidosNaFila();
  const flexCampanhas = usePedidoCampanhasFlex({
    linhas,
    pontoVendaId: pontoVenda?.id ?? null,
    pedido,
    alterado,
    condicoes: condicoesAtuais,
    bonificacao,
    orcamento: soOrcamento || (!!pedido && ehOrcamento(pedido)),
    fila: filaDoAparelho,
    uuidAparelho,
  });
  const resumoCF = flexCampanhas.resumo;
  const flexDoPedido = resumoCF?.flex ?? null;
  // Preço que o item cobra (com a campanha) e o piso efetivo (o preço da campanha não pede autorização).
  const ajusteDe = (l: LinhaItem) => {
    const sit = resumoCF?.porProduto.get(l.produtoId);
    return sit ? { precoAplicado: sit.precoAplicado, pisoEfetivo: sit.pisoEfetivo } : null;
  };

  const calculo = useMemo(() => {
    let total = 0;
    let volumes = 0;
    let abaixo = 0;
    let invalidos = 0;
    for (const l of linhas) {
      const q = unidadesDaLinha(l);
      const digitado = numeroDigitado(l.preco);
      const sit = resumoCF?.porProduto.get(l.produtoId);
      const p = sit ? sit.precoAplicado : digitado;
      const piso = sit ? sit.pisoEfetivo : l.piso;
      volumes += numeroDigitado(l.quantidade) || 0;
      if (!(q > 0) || !(digitado > 0)) {
        invalidos++;
        continue;
      }
      total += q * p;
      // Com o saldo flex cobrindo, item abaixo do mínimo não vai para autorização (docs/153 §2.3).
      if (p < piso - 1e-9 && !flexDoPedido?.coberto) abaixo++;
    }
    return { total: Math.round(total * 100) / 100, volumes, abaixo, invalidos };
  }, [linhas, resumoCF, flexDoPedido?.coberto]);

  // Comissão prevista no Fechar do vendedor (docs/163); null com o parâmetro desligado.
  // Preço com a campanha, como o `calculo`; bonificação e orçamento ficam sem comissão (como no servidor).
  const comissaoPrevista = useComissaoDoPedido(linhas, {
    precoAplicado: (id) => resumoCF?.porProduto.get(id)?.precoAplicado,
    fora: bonificacao || soOrcamento || (!!pedido && ehOrcamento(pedido)),
  });

  // Rupturas vendáveis da loja × o que está na tela (docs/168); só com a aba Trade ligada.
  const rupturasNaTela = mostrarTrade ? rupturasDoPedido(alertasTrade, new Set(linhas.map((l) => l.produtoId)), escolhasRuptura) : [];
  const pontoDasRupturas = pontoRupturas(modoRuptura, resumoRupturas(rupturasNaTela));
  const minimos = [plano, cobranca].filter((c): c is PlanoPagamento | Cobranca => !!c?.valor_minimo);
  const maiorMinimo = minimos.sort((a, b) => (b.valor_minimo ?? 0) - (a.valor_minimo ?? 0))[0] ?? null;
  const contexto = {
    regras,
    total: calculo.total,
    valorMinimo: maiorMinimo?.valor_minimo ?? null,
    minimoDe: maiorMinimo?.descricao ?? null,
    creditoDisponivel: lojaCarteira?.credito?.disponivel ?? null,
    usaCredito: cobranca?.exige_credito ?? true,
    clienteBloqueado: !!comercial?.bloqueado,
    motivoBloqueio: comercial?.motivo_bloqueio ?? null,
    filialNome: filial?.nome ?? null,
    filialVendeSemEstoque: filial?.aceita_venda_sem_estoque ?? false,
    faltaPlano: !!regras?.exige_plano && !plano && (condicoes?.planos_pagamento.length ?? 0) > 0,
    tipoVenda,
    rupturas: pontoDasRupturas,
    flex: flexDoPedido
      ? { coberto: flexDoPedido.coberto, semSaldo: flexCampanhas.politica.sem_saldo, liquido: flexDoPedido.liquido, disponivel: flexDoPedido.disponivel, saldoConhecido: flexDoPedido.saldoConhecido }
      : null,
  };
  const conferencia: PontoConferencia[] = conferirPedido(linhas.map((l) => paraConferir(l, ajusteDe(l))), contexto);
  const avisosPorItem = new Map(linhas.map((l) => [l.produtoId, avisosDaLinha(paraConferir(l, ajusteDe(l)), contexto)]));
  const itensComAviso = [...avisosPorItem.values()].filter((a) => a.some((x) => x.nivel !== 'info')).length;
  const impede = conferencia.some((c) => c.nivel === 'impede');
  const ultimaCompra = ultimaCompraQuery.data ?? null;
  const itensUltima = ultimaCompra ? itensParaRepetir(ultimaCompra, exigeCodigoErp) : [];
  const mapaUltima = useMemo(() => new Map(itensUltima.map((i) => [i.produto.id, i.quantidade])), [ultimaCompra, exigeCodigoErp]); // eslint-disable-line react-hooks/exhaustive-deps
  // Mix do cliente (docs/140): compras da janela PEDIDO_VENDA_MIX_DIAS; sem resposta, a última compra.
  const mixDoCliente = useMemo(
    () => new Set(mixQuery.data ? mixQuery.data.produtos.map((p) => p.produto_id) : [...mapaUltima.keys()]),
    [mixQuery.data, mapaUltima],
  );
  // Alertas do vendedor: do servidor com o pedido salvo e sem mudança na tela; senão, do aparelho.
  const linhasDoAlerta = linhas.map((l) => {
    const a = ajusteDe(l);
    return { produtoId: l.produtoId, descricao: l.descricao, piso: a ? a.pisoEfetivo : l.piso, preco: a ? a.precoAplicado : numeroDigitado(l.preco) };
  });
  const alertasDoPedidoSalvo = vendedor && pedidoId && !alterado && alertasQuery.data ? alertasDoServidor(alertasQuery.data, linhasDoAlerta) : null;
  // A ruptura fora do pedido é conferida só no aparelho: entra também quando o painel vem do servidor.
  const alertas = alertasDoPedidoSalvo
    ? [...alertasDoPedidoSalvo, ...alertasDaConferencia(conferencia.filter((c) => c.tipo === 'ruptura_nao_incluida'), linhasDoAlerta)]
    : alertasDaConferencia(conferencia, linhasDoAlerta);
  const contagemAlertas = contarAlertas(alertas);
  const orcamentoDoPedido = pedido && ehOrcamento(pedido) ? (pedido as PedidoComOrcamento) : null;

  // Topo próprio (o ticket) no lugar do cabeçalho da pilha, quando o pedido está aberto.
  const bloqueadoSemVisita = !pedidoId && !params.visitaServidorId && semVisitaQuery.isSuccess && !semVisitaQuery.data;
  const telaDoPedido = !!pontoVenda && !bloqueadoSemVisita && !(pedidoId && (query.isLoading || (query.isError && !pedido)));
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: !telaDoPedido, title: pedidoId ? 'Pedido' : 'Novo pedido' });
  }, [navigation, telaDoPedido, pedidoId]);

  // ——— Edição ———
  function mudar(atualizar: (atual: LinhaItem[]) => LinhaItem[]) {
    setLinhas(atualizar);
    setAlterado(true);
    setErro(null);
  }

  function somar(produtoId: string, sinal: 1 | -1) {
    mudar((atual) =>
      atual.flatMap((l) => {
        if (l.produtoId !== produtoId) return [l];
        const q = somarPasso(l, sinal, regras);
        return q > 0 ? [{ ...l, quantidade: paraCampo(q) }] : [];
      }),
    );
  }

  function adicionarProduto(produto: ProdutoCatalogo) {
    if (exigeCodigoErp && !produto.codigo_externo) return;
    if (linhas.some((l) => l.produtoId === produto.id)) return somar(produto.id, 1);
    const nova = novaLinha(produto, condicoesAtuais);
    if (nova) mudar((atual) => [...atual, nova]);
  }

  function abrirProduto(produto: ProdutoCatalogo) {
    const existente = linhas.find((l) => l.produtoId === produto.id);
    if (existente) return setDetalhe({ linha: existente, existe: true });
    const nova = novaLinha(produto, condicoesAtuais);
    if (nova) setDetalhe({ linha: nova, existe: false });
  }

  function abrirItem(produtoId: string) {
    const l = linhas.find((x) => x.produtoId === produtoId);
    if (l) setDetalhe({ linha: l, existe: true });
  }

  // "Completar a faixa" da campanha (docs/160): leva a linha até a quantidade que fecha a próxima
  // faixa, em embalagens inteiras.
  function completarCampanha(produtoId: string, falta: number) {
    mudar((atual) =>
      atual.map((l) => {
        if (l.produtoId !== produtoId) return l;
        const { fator } = unidadeDaLinha(l);
        return { ...l, quantidade: paraCampo(Math.ceil(arredondar((unidadesDaLinha(l) + falta) / fator, 6))) };
      }),
    );
  }

  // ——— Modo vendedor (docs/140) ———
  function incluirNaEmbalagem(produto: ProdutoCatalogo, embalagem: EmbalagemProduto | null) {
    if (exigeCodigoErp && !produto.codigo_externo) return;
    if (linhas.some((l) => l.produtoId === produto.id)) return somar(produto.id, 1);
    const nova = novaLinha(produto, condicoesAtuais);
    if (!nova) return;
    const linha = embalagem && embalagem.codigo_barras !== nova.embalagem ? comEmbalagem(nova, embalagem, regras) : nova;
    mudar((atual) => [...atual, linha]);
  }

  // "Incluir no pedido" da aba Trade (docs/161): o produto da ocorrência entra com a embalagem padrão
  // (catálogo do aparelho sem internet); quantidade e embalagem se ajustam como em qualquer item.
  async function incluirOcorrencia(a: AlertaAberto) {
    if (!a.produto) return;
    setIncluindoTrade(a.id);
    try {
      const produtos = await produtosDaLeitura([{ uuid: a.produto.id, codigo: a.produto.codigo_externo, descricao: a.produto.descricao }]);
      const produto = produtos.get(a.produto.id);
      if (!produto) {
        Alert.alert('Produto não encontrado', `${a.produto.descricao} não está no catálogo de venda do aparelho. Procure pela aba Produtos.`);
        return;
      }
      incluirNaEmbalagem(produto, null);
    } finally {
      setIncluindoTrade(null);
    }
  }

  // "Ver similar" (docs/193 §4): o item sem estoque vira o similar com a mesma quantidade; produto
  // fora do pedido, o similar entra como item novo.
  function trocarPeloSimilar(produtoIdAntigo: string, similar: ProdutoCatalogo) {
    if (exigeCodigoErp && !similar.codigo_externo) {
      Alert.alert('Similar sem código do ERP', `${similar.descricao} não tem código do ERP e não pode entrar no pedido.`);
      return;
    }
    const trocadas = trocarPorSimilar(linhas, produtoIdAntigo, similar, condicoesAtuais);
    if (!trocadas) {
      Alert.alert('Similar indisponível', `${similar.descricao} está sem preço ou bloqueado nesta filial.`);
      return;
    }
    mudar(() => trocadas);
  }

  function trocarEmbalagemDaLinha(produtoId: string, embalagem: EmbalagemProduto) {
    mudar((atual) => atual.map((l) => (l.produtoId === produtoId ? comEmbalagem(l, embalagem, regras) : l)));
  }

  function removerItem(produtoId: string) {
    mudar((atual) => atual.filter((l) => l.produtoId !== produtoId));
  }

  function acaoRapida(acao: AcaoRapida) {
    if (acao.tipo === 'remover') {
      removerItem(acao.produtoId);
      setResolvidos((r) => [...r, `${acao.descricao} removido`]);
    } else {
      mudar((atual) => atual.map((l) => (l.produtoId === acao.produtoId ? { ...l, preco: numeroParaMoeda(acao.preco) } : l)));
      setResolvidos((r) => [...r, `${acao.descricao} no preço mínimo`]);
    }
  }

  // "Revisar e enviar": com pontos, passa pelo painel; sem nenhum, envia direto como antes.
  function revisarEEnviar() {
    if (!validar()) return;
    if (contagemAlertas.total > 0) {
      setResolvidos([]);
      setPainelAlertas(true);
      if (alertasDoPedidoSalvo) void alertasQuery.refetch();
      return;
    }
    enviarAgora();
  }

  function corrigirDoPainel() {
    setPainelAlertas(false);
    const primeiro = alertas.find((a) => a.destino);
    if (primeiro?.destino) irPara(primeiro.destino);
    else setAba('itens');
  }

  function salvarOrcamento(validade: string) {
    if (!validar()) return;
    setFolhaOrcamento(false);
    void executar(async () => {
      if (pedidoId) {
        await salvar({ orcamento_validade: validade });
        Alert.alert('Orçamento salvo', `${textoValidade(validade)}.`);
        return;
      }
      if (podeEnfileirar && !(await estaOnline())) return enfileirar({ validade });
      try {
        await salvar({ orcamento: true, orcamento_validade: validade });
      } catch (err) {
        if (podeEnfileirar && ehErroDeRede(err)) return enfileirar({ validade });
        throw err;
      }
      Alert.alert('Orçamento salvo', `${textoValidade(validade)}. Ele não vai ao ERP: mande o espelho ao cliente por "Enviar cópia ao cliente" e, quando ele aprovar, transforme em pedido.`);
    }, 'Não foi possível salvar o orçamento.');
  }

  function irPara(alvo: AlvoConferencia) {
    if (typeof alvo === 'object') return abrirItem(alvo.produtoId);
    setAba(alvo === 'cabecalho' ? 'cabecalho' : alvo === 'fechar' ? 'fechar' : 'produtos');
  }

  // Pedido novo vindo de "Repetir este pedido": entra uma vez, com a tela ainda vazia.
  const repetirItens = params.repetirItens;
  useEffect(() => {
    if (!params.pedidoId && repetirItens?.length) {
      setLinhas(linhasDaUltimaCompra(repetirItens));
      setAlterado(true);
      setAba('itens');
    }
  }, [params.pedidoId, repetirItens]);

  // Volta da Sugestão de pedido: entra uma vez por escolha (a chave muda a cada "Adicionar").
  // Sugestão: a linha sai do catálogo (do aparelho primeiro, depois da rede) com o preço do plano e
  // da filial deste pedido, como no pedido por foto; produto que já está soma. Última compra: o
  // mesmo formato do "Repetir" de antes, que funciona sem internet.
  const incluir = params.incluirNoPedido;
  const ultimaInclusao = useRef<string | null>(null);
  // Pedido que já existe (rascunho da visita, docs/187): espera ele chegar do servidor E ser aplicado
  // na tela. Antes de chegar, os itens entravam na tela vazia e o rascunho carregado depois não
  // aparecia; no mesmo render em que chega, plano e filial ainda eram os padrões do cliente e o item
  // entrava com o preço de outra coluna.
  // O preço também depende do plano (coluna) e do cadastro comercial do cliente (região, filial e plano
  // padrão): sem eles carregados (nem do cache), o item entrava com a coluna 1. Sem rede e sem cache a
  // consulta falha e a inclusão segue, como antes.
  const esperaCondicoes = incluir?.origem !== 'ULTIMA_COMPRA' && (condicoesQuery.isPending || carteiraQuery.isPending);
  const esperaPedido = (!!pedidoId && (!pedido || !pedidoAplicado)) || esperaCondicoes;
  // Produtos da separação da visita que entraram de fato no pedido (o que ficou de fora continua separado).
  const separadosQueEntraram = useRef<string[]>([]);
  useEffect(() => {
    if (!incluir || incluir.chave === ultimaInclusao.current || esperaPedido) return;
    ultimaInclusao.current = incluir.chave;
    void incluirDaSugestao(incluir);
  }, [incluir?.chave, esperaPedido]); // eslint-disable-line react-hooks/exhaustive-deps

  // A separação da visita entrou neste pedido: some do aparelho quando ele é salvo ou enfileirado.
  // Só os itens que entraram: sem preço na filial, sem código do ERP ou fora do catálogo continuam
  // separados (e aparecem no Mix), para o vendedor resolver ou remover.
  function separacaoConsumida() {
    const visita = params.separacaoVisita;
    const entraram = separadosQueEntraram.current;
    if (!visita || !ultimaInclusao.current || !entraram.length) return;
    separadosQueEntraram.current = [];
    void lerSeparacaoVisita(visita)
      .then(async (atual) => {
        const resto = semOsQueEntraram(atual, entraram);
        if (Object.keys(resto).length) await salvarSeparacaoVisita(visita, resto);
        else await apagarSeparacaoVisita(visita);
        queryClient.setQueryData(chaveSeparacao(visita), resto);
      })
      .catch(() => {});
  }

  async function incluirDaSugestao(inc: IncluirNoPedido) {
    setAba('itens');
    if (inc.origem === 'ULTIMA_COMPRA') {
      if (!inc.itens.length) return;
      mudar((atual) => juntarLinhas(atual, linhasDaUltimaCompra(inc.itens)));
      setAvisoSugestao(`${inc.itens.length} ${inc.itens.length === 1 ? 'item da última compra entrou' : 'itens da última compra entraram'} no pedido.`);
      return;
    }
    if (!inc.itens.length) return;
    const produtos = await produtosDaLeitura(inc.itens.map((i) => ({ uuid: i.produto_uuid, codigo: i.codigo, descricao: i.descricao })));
    const { linhas: novas, fora } = linhasDaFoto(inc.itens, produtos, condicoesAtuais, exigeCodigoErp);
    if (novas.length) mudar((atual) => juntarLinhas(atual, novas));
    if (inc.origem === 'VISITA') separadosQueEntraram.current = [...separadosQueEntraram.current, ...novas.map((l) => l.produtoId)];
    const deOnde = inc.origem === 'VISITA' ? ['item separado na visita entrou', 'itens separados na visita entraram'] : ['item da sugestão entrou', 'itens da sugestão entraram'];
    setAvisoSugestao(novas.length ? `${novas.length} ${novas.length === 1 ? deOnde[0] : deOnde[1]} no pedido.` : null);
    if (fora.length) {
      Alert.alert(
        fora.length === 1 ? 'Um item ficou de fora' : `${fora.length} itens ficaram de fora`,
        `${fora.map((f) => `• ${f.descricao}: ${f.motivo}`).join('\n')}\n\nSe precisar, inclua pela aba Produtos.`,
      );
    }
  }

  function repetirUltimaCompra() {
    const jaTem = new Set(linhas.map((l) => l.produtoId));
    mudar((atual) => [...atual, ...linhasDaUltimaCompra(itensUltima.filter((i) => !jaTem.has(i.produto.id)))]);
    setAba('itens');
  }

  // Troca de condição: plano e filial refazem preço e estoque dos itens (docs/120 §3).
  function escolher(chave: ChaveCondicao, valor: string) {
    const id = valor === PADRAO ? null : valor;
    setEscolha(null);
    setAlterado(true);
    if (chave === 'filial') {
      setFilialId(id);
      mudar((atual) => atual.map((l) => comCondicoes(l, condicoesDoItem(planoId, id))));
    } else if (chave === 'tipo') {
      setTipoVendaId(id);
      const novo = tipos.find((t) => t.id === id);
      if (novo?.natureza === 'BONIFICACAO') {
        const pl = condicoes?.planos_pagamento.find((p) => p.tipo === 'BONIFICACAO');
        const cb = condicoes?.cobrancas.find((c) => c.bonificacao);
        if (pl) setPlanoId(pl.id);
        if (cb) setCobrancaId(cb.id);
        if (pl) mudar((atual) => atual.map((l) => comCondicoes(l, condicoesDoItem(pl.id, filialId))));
      } else if (bonificacao) {
        setPlanoId(null);
        setCobrancaId(null);
        mudar((atual) => atual.map((l) => comCondicoes(l, condicoesDoItem(null, filialId))));
      }
    } else if (chave === 'plano') {
      setPlanoId(id);
      // A cobrança escolhida que não aceita o plano novo volta para o padrão.
      if (id && cobrancaId && condicoes && !cobrancasDoPlano(condicoes.cobrancas, id).some((c) => c.id === cobrancaId)) setCobrancaId(null);
      mudar((atual) => atual.map((l) => comCondicoes(l, condicoesDoItem(id, filialId))));
    } else {
      setCobrancaId(id);
    }
  }

  // ——— Gravar e enviar ———
  // `rupturas[]` do corpo (docs/168): sem ruptura na tela, o campo não vai e o servidor não mexe.
  function rupturasDoCorpo() {
    const lista = rupturasParaEnvio(rupturasNaTela, gerarUuidLocal);
    return lista ? { rupturas: lista } : {};
  }

  function cabecalho() {
    return {
      filial_uuid: filialId,
      tipo_venda_uuid: tipoVendaId,
      numero_pedido_cliente: numeroPedidoCliente.trim() || null,
      previsao_entrega: dataDigitadaParaIso(previsaoEntrega),
      observacao_entrega: observacaoEntrega.trim() || null,
    };
  }

  function aplicar(data: PedidoVendaDetailResponse) {
    queryClient.setQueryData(['pedidos-venda', data.pedido_venda.id], data);
    void queryClient.invalidateQueries({ queryKey: ['pedidos-venda-lista'] });
    setLinhas(linhasDoPedido(data.pedido_venda));
    setObservacao(data.pedido_venda.observacao ?? '');
    setEscolhasRuptura(escolhasDoServidor(data.rupturas));
    setAlterado(false);
    separacaoConsumida();
    if (!pedidoId) {
      setPedidoId(data.pedido_venda.id);
      navigation.setParams({ pedidoId: data.pedido_venda.id });
    }
  }

  // Grava o que está na tela (se mudou) e devolve o id do pedido no servidor.
  async function salvar(orcamento?: { orcamento?: true; orcamento_validade?: string }): Promise<string> {
    const itens = linhas.map((l) => ({
      produto_uuid: l.produtoId,
      quantidade: unidadesDaLinha(l),
      preco: numeroDigitado(l.preco),
      ...(l.embalagem ? { codigo_barras_embalagem: l.embalagem } : {}),
    }));
    const pagamento = { plano_pagamento_uuid: planoId, cobranca_uuid: cobrancaId, ...cabecalho(), ...rupturasDoCorpo() };
    if (!pedidoId) {
      const data = await criarPedidoVenda({
        ponto_venda_uuid: pontoVenda!.id,
        visita_uuid: params.visitaServidorId ?? null,
        observacao: observacao.trim() || null,
        itens,
        ...pagamento,
        ...(uuidAparelho ? { uuid_aparelho: uuidAparelho } : {}),
        ...(orcamento?.orcamento ? { orcamento: true, orcamento_validade: orcamento.orcamento_validade } : {}),
      });
      aplicar(data);
      return data.pedido_venda.id;
    }
    // Orçamento já salvo: o PUT só muda a validade (docs/136 §2.2: pedido não vira orçamento).
    const validade = orcamento?.orcamento_validade ? { orcamento_validade: orcamento.orcamento_validade } : {};
    if (alterado || orcamento?.orcamento_validade) aplicar(await atualizarPedidoVenda(pedidoId, { observacao: observacao.trim() || null, itens, ...pagamento, ...validade }));
    return pedidoId;
  }

  function validar(): boolean {
    if (linhas.length === 0) {
      setErro('Adicione pelo menos um produto.');
      setAba('produtos');
      return false;
    }
    if (calculo.invalidos > 0) {
      setErro('Confira quantidade e preço dos itens: precisam ser maiores que zero.');
      setAba('itens');
      return false;
    }
    if (previsaoEntrega.trim() && !dataDigitadaParaIso(previsaoEntrega)) {
      setErro('Previsão de entrega: use dia/mês/ano, a partir de hoje.');
      setAba('cabecalho');
      return false;
    }
    return true;
  }

  async function executar(acao: () => Promise<void>, mensagemPadrao: string) {
    setSalvando(true);
    setErro(null);
    try {
      await acao();
    } catch (err) {
      setErro(mensagemErroPedido(err, mensagemPadrao));
      setAba('fechar');
    } finally {
      setSalvando(false);
    }
  }

  function salvarRascunho() {
    if (!validar()) return;
    void executar(async () => {
      await salvar();
      if (orcamentoDoPedido) Alert.alert('Orçamento salvo', 'As mudanças ficaram no orçamento.');
      else Alert.alert('Rascunho salvo', 'Você pode continuar depois pela aba Pedidos.');
    }, 'Não foi possível salvar o pedido.');
  }

  // Sem internet (PEDIDO_VENDA_OFFLINE): grava no aparelho e a fila de envio manda depois.
  async function enfileirar(orcamento?: { validade: string }) {
    await criarPedidoLocal({
      id: uuidAparelho!,
      usuarioId: usuario!.id,
      criadoEm: new Date().toISOString(),
      pontoVenda: pontoVenda!,
      visitaServidorId: params.visitaServidorId ?? null,
      visitaLocalId: params.visitaLocalId ?? null,
      observacao: observacao.trim() || null,
      itens: linhas.map((l) => ({
        produto_uuid: l.produtoId,
        descricao: l.descricao,
        quantidade: unidadesDaLinha(l),
        preco: numeroDigitado(l.preco),
        codigo_barras_embalagem: l.embalagem,
      })),
      total: calculo.total,
      planoPagamentoId: planoId,
      cobrancaId,
      cabecalho: cabecalho(),
      ...rupturasDoCorpo(),
      ...(orcamento ? { orcamento } : {}),
      ...(!orcamento && justificativa.trim() ? { justificativa: justificativa.trim().slice(0, 500) } : {}),
      // O saldo mostrado desconta a fila até o servidor lançar no envio (docs/160).
      ...(!orcamento && flexDoPedido ? { flex: { liquido: flexDoPedido.liquido } } : {}),
    });
    separacaoConsumida();
    void queryClient.invalidateQueries({ queryKey: ['pedidos-venda-fila'] });
    void processarFilaEnvio(usuario!.id).catch(() => {});
    if (orcamento) {
      // Orçamento sem internet (docs/140): a fila só cria, nunca envia.
      Alert.alert('Orçamento guardado no aparelho', `${textoValidade(orcamento.validade)}. Ele sobe quando a internet voltar e não vai ao ERP.`);
      navigation.goBack();
      return;
    }
    setResultado('fila');
  }

  function enviar() {
    if (!validar()) return;
    if (impede) {
      setErro('Resolva os pontos em vermelho antes de enviar.');
      setAba('fechar');
      return;
    }
    const confirmar = () => enviarAgora();

    if (calculo.abaixo > 0) {
      Alert.alert(
        'Solicitar autorização?',
        `${calculo.abaixo} ${calculo.abaixo === 1 ? 'item está' : 'itens estão'} abaixo do preço mínimo. O pedido fica travado até alguém autorizar.`,
        [{ text: 'Voltar', style: 'cancel' }, { text: 'Solicitar', onPress: confirmar }],
      );
    } else {
      confirmar();
    }
  }

  // O envio em si. O promotor chega aqui pela pergunta de autorização; o vendedor, pelo painel de
  // alertas (que já mostrou o que vai para autorização).
  function enviarAgora() {
    if (soOrcamento) return;
    void executar(async () => {
      // Já sabe que está sem rede: nem tenta. Só quando o servidor ainda não tem edição desta tela
      // por gravar (senão a fila mandaria a versão antiga).
      if (podeEnfileirar && (!pedidoId || !alterado) && !(await estaOnline())) return enfileirar();
      let id: string;
      try {
        id = await salvar();
      } catch (err) {
        if (podeEnfileirar && !pedidoId && ehErroDeRede(err)) return enfileirar();
        throw err;
      }
      let data: PedidoVendaDetailResponse;
      try {
        data = await enviarPedidoVenda(id, justificativa);
      } catch (err) {
        // O servidor já tem o pedido como está na tela: a fila repete o "enviar" pelo mesmo uuid.
        if (podeEnfileirar && ehErroDeRede(err)) return enfileirar();
        throw err;
      }
      aplicar(data);
      setResultado(data.pedido_venda.status === 'PENDENTE_AUTORIZACAO' ? 'autorizacao' : 'aprovado');
    }, 'Não foi possível enviar o pedido.');
  }

  function descartar() {
    Alert.alert('Descartar o pedido?', 'O que você digitou some do aparelho.', [
      { text: 'Voltar', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => navigation.goBack() },
    ]);
  }

  function cancelarPedido() {
    Alert.alert('Cancelar pedido?', 'Cancelamento é definitivo: para refazer, é um pedido novo.', [
      { text: 'Voltar', style: 'cancel' },
      {
        text: 'Cancelar pedido',
        style: 'destructive',
        onPress: () => void executar(async () => aplicar(await acaoPedidoVenda(pedidoId!, 'cancelar')), 'Não foi possível cancelar.'),
      },
    ]);
  }

  function concluirPedido() {
    Alert.alert('Concluir pedido?', 'Marque como concluído quando o pedido já tiver sido lançado/faturado.', [
      { text: 'Voltar', style: 'cancel' },
      { text: 'Concluir', onPress: () => void executar(async () => aplicar(await acaoPedidoVenda(pedidoId!, 'concluir')), 'Não foi possível concluir.') },
    ]);
  }

  function compartilhar() {
    if (pedido) setCompartilhando(true);
  }

  // ——— Telas antes do pedido ———
  if (pedidoId && query.isLoading) {
    return (
      <View style={s.centro}>
        <ActivityIndicator size="large" color={cores.primaria} />
      </View>
    );
  }
  if (pedidoId && query.isError && !pedido) {
    return (
      <View style={s.centro}>
        <Text style={s.textoCentro}>{mensagemErroPedido(query.error, 'Não foi possível carregar o pedido.')}</Text>
        <Pressable style={s.botaoCentro} onPress={() => void query.refetch()}>
          <Text style={s.botaoCentroTexto}>Tentar novamente</Text>
        </Pressable>
      </View>
    );
  }
  if (bloqueadoSemVisita) {
    return (
      <View style={s.centro}>
        <MaterialCommunityIcons name="storefront-outline" size={40} color={cores.textoTerciario} />
        <Text style={s.textoCentro}>
          {params.pontoVenda
            ? 'O check-in desta visita ainda não chegou ao servidor. Assim que sincronizar, você consegue emitir o pedido.'
            : 'Sua empresa só permite emitir pedido durante uma visita. Faça check-in na loja e toque em "Emitir pedido".'}
        </Text>
        <Pressable style={s.botaoCentro} onPress={() => navigation.goBack()}>
          <Text style={s.botaoCentroTexto}>Voltar</Text>
        </Pressable>
      </View>
    );
  }
  if (!pontoVenda) return <EscolherLoja onEscolher={(pv) => setPontoVenda(pv)} />;

  // ——— O pedido ———
  const status = pedido ? STATUS_PEDIDO_VENDA[pedido.status] : null;
  const erp = seloErp(pedido?.erp);
  const noErp = pedido?.erp?.situacao === 'RECEBIDO' || pedido?.erp?.situacao === 'IMPORTADO';
  const pedidoErp = pedido?.erp?.pedido;
  const mostrarEnviar = !soOrcamento && (!pedidoId || !!permissoes?.enviar || (pedido?.status === 'APROVADO' && alterado));
  const abas: AbaPedido[] = editavel ? ['cabecalho', ...(mostrarTrade ? (['trade'] as const) : []), 'produtos', 'itens', 'fechar'] : ['cabecalho', 'itens', 'fechar'];
  const noPedidoTrade = new Set(linhas.map((l) => l.produtoId));
  const rupturasForaDoPedido = alertasTrade.filter((a) => rupturaVendavel(a) && !noPedidoTrade.has(a.produto!.id)).length;
  const abaAtual = abas.includes(aba) ? aba : 'itens';
  const quandoUltima = ultimaCompra ? ultimaCompra.data.split('-').reverse().join('/') : null;

  const nomePlano = plano?.descricao ?? 'Plano do cliente';
  const nomeCobranca = cobranca?.descricao ?? 'Cobrança do cliente';
  const temPlanos = (condicoes?.planos_pagamento.length ?? 0) > 0;
  const temCobrancas = (condicoes?.cobrancas.length ?? 0) > 0;
  const celulas: CelulaCondicao[] = [
    ...(filiais.length > 1
      ? [{ chave: 'filial' as const, rotulo: 'Filial', valor: filial?.nome ?? '—', sub: filial ? (filial.aceita_venda_sem_estoque ? 'Vende sem estoque' : 'Só vende com estoque') : null }]
      : []),
    ...(tipos.length > 1 ? [{ chave: 'tipo' as const, rotulo: 'Tipo de venda', valor: tipoVenda?.descricao ?? '—', sub: tipoVenda?.exige_autorizacao ? 'Precisa de autorização do gestor' : null }] : []),
    ...(temPlanos
      ? [{
          chave: 'plano' as const,
          rotulo: 'Plano de pagamento',
          valor: nomePlano,
          sub: [plano?.valor_minimo ? `Mínimo ${formatarMoeda(plano.valor_minimo)}` : null, plano?.coluna_preco ? `coluna de preço ${plano.coluna_preco}` : null].filter(Boolean).join(' · ') || null,
        }]
      : []),
    ...(temCobrancas
      ? [{ chave: 'cobranca' as const, rotulo: 'Cobrança', valor: nomeCobranca, sub: cobranca ? ((cobranca.exige_credito ?? true) ? 'Usa o crédito do cliente' : 'Não usa crédito') : null }]
      : []),
  ];

  const opcoesEscolha = ((): { titulo: string; ajuda: string; opcoes: OpcaoCondicao[]; marcada: string | null } | null => {
    if (!escolha) return null;
    if (escolha === 'filial') {
      return {
        titulo: 'Filial',
        ajuda: 'Muda o estoque, o múltiplo e os planos dos itens.',
        opcoes: filiais.map((f) => ({
          id: f.id,
          rotulo: f.nome,
          sub: [f.uf, f.aceita_venda_sem_estoque ? 'vende sem estoque' : 'só vende com estoque', f.id === comercial?.filial_id ? 'do cliente' : null].filter(Boolean).join(' · '),
        })),
        marcada: filialEfetiva,
      };
    }
    if (escolha === 'tipo') {
      return {
        titulo: 'Tipo de venda',
        ajuda: 'Bonificação e troca vão para autorização do gestor.',
        opcoes: tipos.map((t) => ({ id: t.id, rotulo: t.descricao, sub: t.exige_autorizacao ? 'Precisa de autorização' : t.padrao ? 'Padrão' : null })),
        marcada: tipoVenda?.id ?? null,
      };
    }
    if (escolha === 'plano') {
      return {
        titulo: 'Plano de pagamento',
        ajuda: 'O preço dos itens acompanha o plano.',
        opcoes: [
          ...(planoPadraoId ? [] : [{ id: PADRAO, rotulo: 'Padrão do cliente', sub: 'O ERP decide' }]),
          ...planosDoCliente.map((p) => ({
            id: p.id,
            rotulo: p.descricao,
            sub: [p.valor_minimo ? `Mínimo ${formatarMoeda(p.valor_minimo)}` : 'Sem mínimo', p.coluna_preco ? `coluna ${p.coluna_preco}` : null, p.id === planoPadraoId ? 'padrão do cliente' : null]
              .filter(Boolean)
              .join(' · '),
          })),
        ],
        marcada: planoId ?? planoPadraoId ?? PADRAO,
      };
    }
    const aceitas = new Set(cobrancasDoPlano(condicoes?.cobrancas ?? [], plano?.id ?? null).map((c) => c.id));
    return {
      titulo: 'Cobrança',
      ajuda: plano ? `Só as que aceitam ${plano.descricao}.` : 'Como o cliente vai pagar.',
      opcoes: [
        ...(cobrancaPadraoId ? [] : [{ id: PADRAO, rotulo: 'Padrão do cliente', sub: 'O ERP decide' }]),
        ...(condicoes?.cobrancas ?? [])
          .filter((c) => !!c.bonificacao === bonificacao)
          .map((c) => ({
            id: c.id,
            rotulo: c.descricao,
            sub: aceitas.has(c.id)
              ? [(c.exige_credito ?? true) ? 'Usa o crédito do cliente' : 'Não usa crédito', c.id === cobrancaPadraoId ? 'padrão do cliente' : null].filter(Boolean).join(' · ')
              : `Não aceita ${plano?.descricao ?? 'este plano'}`,
            desabilitada: !aceitas.has(c.id),
          })),
      ],
      marcada: cobrancaId ?? cobrancaPadraoId ?? PADRAO,
    };
  })();

  const situacao = (
    <>
      {soOrcamento && (
        <Aviso nivel={orcamentoLigado ? 'info' : 'impede'} icone="clock-outline">
          {orcamentoLigado
            ? 'Cliente novo aguardando aprovação: por enquanto, só orçamento. O pedido libera quando o escritório aprovar o cadastro.'
            : 'Cliente novo aguardando aprovação: o pedido libera quando o escritório aprovar o cadastro. Sua empresa não usa orçamento, então não dá para salvar agora.'}
        </Aviso>
      )}
      {pedido?.erp?.situacao === 'ERRO' && (
        <Aviso nivel="impede">{`O ERP recusou o pedido${pedido.erp.mensagem ? `: ${pedido.erp.mensagem}` : '.'} Corrija e envie de novo, ou fale com o escritório.`}</Aviso>
      )}
      {pedido?.erp?.situacao === 'AGUARDANDO' && (
        <Aviso nivel="info" icone="clock-outline">
          Pedido aprovado e na fila do ERP. Se precisar mudar algo, faça agora: depois que o ERP receber, a correção é feita lá.
        </Aviso>
      )}
      {noErp && pedido?.status !== 'CANCELADO' && (
        <Aviso nivel="ok" icone="check-circle-outline">
          {[
            pedido?.erp?.numero_pedido ? `Pedido nº ${pedido.erp.numero_pedido} no ERP.` : 'O ERP já recebeu o pedido.',
            pedido?.erp?.posicao ? `Situação: ${pedido.erp.posicao}.` : null,
            pedidoErp?.faturado_em ? `Faturado em ${new Date(`${pedidoErp.faturado_em}T12:00:00`).toLocaleDateString('pt-BR')}.` : null,
            pedidoErp?.entregue_em
              ? `Entregue em ${new Date(pedidoErp.entregue_em).toLocaleDateString('pt-BR')}.`
              : pedidoErp?.data_previsao_entrega
                ? `Previsão de entrega: ${new Date(`${pedidoErp.data_previsao_entrega}T12:00:00`).toLocaleDateString('pt-BR')}.`
                : null,
            'Correções e cancelamento são feitos no ERP.',
          ]
            .filter(Boolean)
            .join(' ')}
        </Aviso>
      )}
      {pedido?.status === 'PENDENTE_AUTORIZACAO' && (
        <Aviso nivel="avisa" icone="clock-outline">
          Aguardando autorização. O pedido não pode ser editado até alguém aprovar ou rejeitar.
        </Aviso>
      )}
      {pedido?.status === 'APROVADO' && editavel && !pedido.erp?.situacao && (
        <Aviso nivel="info">Pedido aprovado. Se você mudar algo, ele volta para rascunho e precisa ser enviado de novo.</Aviso>
      )}
    </>
  );

  const acoesFechar = [
    ...(editavel && !soOrcamento ? [{ rotulo: 'Salvar rascunho', icone: 'content-save-outline' as const, onPress: salvarRascunho, desabilitada: salvando || (!!pedidoId && !alterado) }] : []),
    ...(pedido && ((pedido.status !== 'RASCUNHO' && pedido.status !== 'CANCELADO') || (vendedor && orcamentoDoPedido)) ? [{ rotulo: 'Enviar cópia ao cliente', icone: 'share-variant-outline' as const, onPress: compartilhar }] : []),
    ...(!pedidoId ? [{ rotulo: 'Descartar', icone: 'delete-outline' as const, perigo: true, onPress: descartar }] : []),
    ...(pedidoId && permissoes?.cancelar ? [{ rotulo: 'Cancelar pedido', icone: 'close-circle-outline' as const, perigo: true, onPress: cancelarPedido, desabilitada: salvando }] : []),
  ];

  const proximo: { rotulo: string; onPress: () => void; desabilitado?: boolean; destaque?: boolean } | null = !editavel
    ? permissoes?.concluir && !alterado
      ? { rotulo: 'Concluir pedido', onPress: concluirPedido, desabilitado: salvando }
      : null
    : abaAtual === 'cabecalho' || abaAtual === 'trade'
      ? { rotulo: 'Escolher produtos', onPress: () => setAba('produtos') }
      : abaAtual === 'produtos'
        ? vendedor
          ? { rotulo: 'Fechar pedido', onPress: () => setAba('fechar') }
          : { rotulo: 'Ver itens', onPress: () => setAba('itens') }
        : abaAtual === 'itens'
          ? { rotulo: 'Fechar pedido', onPress: () => setAba('fechar') }
          : mostrarEnviar && vendedor
            ? { rotulo: 'Revisar e enviar', onPress: revisarEEnviar, desabilitado: salvando || linhas.length === 0 }
            : mostrarEnviar
            ? { rotulo: calculo.abaixo > 0 ? 'Solicitar autorização' : 'Enviar pedido', onPress: enviar, desabilitado: salvando || impede || linhas.length === 0, destaque: calculo.abaixo > 0 }
            : soOrcamento
              ? vendedor && orcamentoLigado
                ? { rotulo: 'Salvar como orçamento', onPress: () => setFolhaOrcamento(true), desabilitado: salvando || linhas.length === 0 }
                : null
              : { rotulo: 'Salvar', onPress: salvarRascunho, desabilitado: salvando || (!!pedidoId && !alterado) };
  const faltaMinimo = contexto.valorMinimo && calculo.total < contexto.valorMinimo ? contexto.valorMinimo - calculo.total : 0;

  return (
    <KeyboardAvoidingView style={s.tela} behavior="padding">
      <StatusBar style="light" />
      <TicketPedido
        razaoSocial={lojaCarteira?.razao_social || pedido?.ponto_venda?.razao_social || pontoVenda.fantasia}
        codigo={lojaCarteira?.codigo_externo ?? null}
        selo={erp ?? status}
        semInternet={catalogoDoAparelho}
        topo={insets.top}
        onVoltar={() => navigation.goBack()}
      />
      <AbasPedido abas={abas} atual={abaAtual} itens={linhas.length} itensComAviso={itensComAviso} trade={rupturasForaDoPedido} onTrocar={(a) => setAba(a)} />
      <FaixaLeitura porFoto={porFoto} />

      {/* Bloqueio do cliente não vira tarja: aparece na conferência (aba Fechar) e na situação do
          cliente (aba Cabeçalho). Aqui só o erro da última ação. */}
      {erro && (
        <View style={s.notas}>
          <Aviso nivel="impede">{erro}</Aviso>
        </View>
      )}

      <View style={{ flex: 1 }}>
        {abaAtual === 'cabecalho' && (
          <ScrollView contentContainerStyle={{ padding: espaco.lg }} keyboardShouldPersistTaps="handled">
            <AbaCabecalho
              editavel={editavel}
              condicoes={celulas}
              onCondicao={setEscolha}
              credito={lojaCarteira?.credito ?? null}
              total={calculo.total}
              bloqueado={comercial ? comercial.bloqueado : null}
              motivoBloqueio={comercial?.motivo_bloqueio ?? null}
              ultimaCompra={quandoUltima}
              numeroPedidoCliente={numeroPedidoCliente}
              previsaoEntrega={previsaoEntrega}
              onTexto={(campo, valor) => {
                if (campo === 'numero') setNumeroPedidoCliente(valor);
                else setPrevisaoEntrega(mascararData(valor));
                setAlterado(true);
              }}
            />
          </ScrollView>
        )}
        {abaAtual === 'trade' && (
          <AbaTradePedido
            alertas={alertasTrade}
            carregando={tradeQuery.isLoading}
            erro={tradeQuery.isError}
            noPedido={noPedidoTrade}
            incluindo={incluindoTrade}
            onIncluir={(a) => void incluirOcorrencia(a)}
          />
        )}
        {abaAtual === 'produtos' && vendedor && (
          <AbaProdutosVendedor
            rupturas={mostrarTrade ? produtosEmRuptura(alertasTrade) : undefined}
            condicoes={condicoesAtuais}
            linhas={linhas}
            exigeCodigoErp={exigeCodigoErp}
            mostrarEstoque={mostrarEstoque}
            mix={mixDoCliente}
            avisos={avisosPorItem}
            onIncluir={incluirNaEmbalagem}
            onSomar={somar}
            onTrocarEmbalagem={trocarEmbalagemDaLinha}
            onAbrir={abrirProduto}
            onHistorico={setHistoricoDe}
            onRemover={removerItem}
            onRepetir={itensUltima.length ? repetirUltimaCompra : null}
            quantosRepetir={itensUltima.length}
            onPedidoPorFoto={pedidoPorFotoLigado ? () => void abrirPedidoPorFoto() : null}
            onSugestao={sugestaoLigada ? abrirSugestao : null}
            onCatalogoDoAparelho={(em) => setCatalogoDoAparelho(em !== null)}
            campanhas={flexCampanhas.campanhasLigadas ? { infoCard: flexCampanhas.infoCard, porProduto: resumoCF?.porProduto ?? null } : null}
            similares={
              similaresQuery.data && pontoVenda && editavel
                ? { contexto: { pontoVendaId: pontoVenda.id, planoId: planoId ?? planoPadraoId, filialId: condicoesAtuais.filialId }, onTrocar: trocarPeloSimilar }
                : null
            }
          />
        )}
        {abaAtual === 'produtos' && !vendedor && (
          <AbaProdutos
            condicoes={condicoesAtuais}
            linhas={linhas}
            exigeCodigoErp={exigeCodigoErp}
            mostrarEstoque={mostrarEstoque}
            ultimaCompra={mapaUltima}
            onAdicionar={adicionarProduto}
            onSomar={somar}
            onAbrir={abrirProduto}
            onRepetir={itensUltima.length ? repetirUltimaCompra : null}
            onCatalogoDoAparelho={(em) => setCatalogoDoAparelho(em !== null)}
          />
        )}
        {abaAtual === 'itens' && params.doAssistente && !params.pedidoId && linhas.length > 0 && (
          <Aviso nivel="info" icone="robot-outline">
            Itens sugeridos pelo assistente, com a quantidade de costume do cliente. Confira e mude o que precisar: nada foi enviado. O pedido só sai quando você tocar em Enviar no fechamento.
          </Aviso>
        )}
        {abaAtual === 'itens' && (
          <AbaItens
            linhas={linhas}
            avisos={avisosPorItem}
            editavel={editavel}
            ultimaCompra={ultimaCompra && quandoUltima ? { quando: quandoUltima, itens: itensUltima.length, fora: ultimaCompra.itens_fora + (ultimaCompra.itens.length - itensUltima.length) } : null}
            onAbrir={abrirItem}
            onIrProdutos={() => setAba('produtos')}
            onRepetir={repetirUltimaCompra}
            onPedidoPorFoto={pedidoPorFotoLigado ? () => void abrirPedidoPorFoto() : null}
            daFoto={daFoto}
            avisoFoto={avisoFoto}
            onSugestao={sugestaoLigada ? abrirSugestao : null}
            avisoSugestao={avisoSugestao}
            brindes={resumoCF?.brindes ?? []}
            precoAplicado={resumoCF ? (id) => resumoCF.porProduto.get(id)?.precoAplicado ?? null : undefined}
          />
        )}
        {abaAtual === 'fechar' && vendedor && (
          <AbaFecharVendedor
            rupturas={
              <RupturasDoTrade
                rupturas={rupturasNaTela}
                motivos={motivosRuptura}
                modo={modoRuptura}
                editavel={editavel}
                incluindo={incluindoTrade}
                onMotivo={(r, m) => {
                  setEscolhasRuptura((atual) => comMotivo(atual, r.produtoId, m, gerarUuidLocal));
                  setAlterado(true);
                }}
                onIncluir={(r) => void incluirOcorrencia(r.alerta)}
              />
            }
            situacao={situacao}
            editavel={editavel}
            contagem={contagemAlertas}
            onAlertas={() => {
              setResolvidos([]);
              setPainelAlertas(true);
            }}
            condicoes={{ valor: `${nomePlano} · ${nomeCobranca}`, sub: [tipoVenda?.descricao, filiais.length > 1 ? filial?.nome : null].filter(Boolean).join(' · ') }}
            onCondicoes={() => setAba('cabecalho')}
            itens={linhas.length}
            volumes={calculo.volumes}
            valores={resumoDeValores(linhas)}
            campanhasFlex={
              resumoCF
                ? {
                    resumo: resumoCF,
                    onCompletar: editavel ? completarCampanha : null,
                    onExtrato: navigation.getState().routeNames.includes('ExtratoFlex' as never)
                      ? () => (navigation as unknown as { navigate: (rota: string) => void }).navigate('ExtratoFlex')
                      : null,
                  }
                : null
            }
            observacao={observacao}
            observacaoEntrega={observacaoEntrega}
            onTexto={(campo, valor) => {
              if (campo === 'obs') setObservacao(valor);
              else setObservacaoEntrega(valor);
              setAlterado(true);
            }}
            historico={pedido?.historico ?? []}
            orcamento={
              orcamentoDoPedido?.orcamento_validade
                ? { validade: textoValidade(orcamentoDoPedido.orcamento_validade), vencido: !!orcamentoDoPedido.orcamento_vencido }
                : null
            }
            onSalvarOrcamento={editavel && ((!pedidoId && orcamentoQuery.data?.habilitado) || orcamentoDoPedido) ? () => setFolhaOrcamento(true) : null}
            onSalvarRascunho={editavel && !soOrcamento ? salvarRascunho : null}
            rascunhoDesabilitado={salvando || (!!pedidoId && !alterado)}
            outrasAcoes={acoesFechar.filter((a) => a.rotulo !== 'Salvar rascunho')}
            comissao={vendedor ? comissaoPrevista : null}
          />
        )}
        {abaAtual === 'fechar' && !vendedor && (
          <AbaFechar
            conferencia={conferencia}
            onIr={irPara}
            situacao={situacao}
            condicoes={{ valor: `${nomePlano} · ${nomeCobranca}`, sub: [tipoVenda?.descricao, filiais.length > 1 ? filial?.nome : null].filter(Boolean).join(' · ') }}
            onCondicoes={() => setAba('cabecalho')}
            itens={linhas.length}
            volumes={calculo.volumes}
            total={calculo.total}
            editavel={editavel}
            observacao={observacao}
            observacaoEntrega={observacaoEntrega}
            onTexto={(campo, valor) => {
              if (campo === 'obs') setObservacao(valor);
              else setObservacaoEntrega(valor);
              setAlterado(true);
            }}
            historico={pedido?.historico ?? []}
            acoes={acoesFechar}
          />
        )}
      </View>

      <View style={[s.rodape, { paddingBottom: Math.max(espacoInferior, espaco.md) }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.rodapeTotal}>{formatarMoeda(calculo.total)}</Text>
          <Text style={s.rodapeSub} numberOfLines={1}>
            {faltaMinimo > 0
              ? `faltam ${formatarMoeda(faltaMinimo)} para o mínimo`
              : calculo.abaixo > 0 && editavel
                ? `${calculo.abaixo} abaixo do mínimo`
                : `${linhas.length} ${linhas.length === 1 ? 'item' : 'itens'}${plano ? ` · ${plano.descricao}` : ''}`}
          </Text>
        </View>
        {proximo && (
          <Pressable
            style={[s.rodapeBotao, proximo.destaque && { backgroundColor: cores.acentoEscuro }, proximo.desabilitado && { opacity: 0.45 }]}
            onPress={proximo.onPress}
            disabled={proximo.desabilitado}
            accessibilityRole="button"
          >
            {salvando ? (
              <ActivityIndicator color={cores.onPrimaria} />
            ) : (
              <>
                <Text style={s.rodapeBotaoTexto}>{proximo.rotulo}</Text>
                <MaterialCommunityIcons name={abaAtual === 'fechar' ? 'send' : 'chevron-right'} size={18} color={cores.onPrimaria} />
              </>
            )}
          </Pressable>
        )}
      </View>

      {opcoesEscolha && escolha && (
        <EscolhaCondicao
          visivel
          titulo={opcoesEscolha.titulo}
          ajuda={opcoesEscolha.ajuda}
          opcoes={opcoesEscolha.opcoes}
          marcada={opcoesEscolha.marcada}
          onEscolher={(id) => escolher(escolha, id)}
          onFechar={() => setEscolha(null)}
        />
      )}

      {detalhe && (
        <DetalheItem
          linha={detalhe.linha}
          existe={detalhe.existe}
          editavel={editavel}
          regras={regras}
          mostrarEstoque={mostrarEstoque}
          filialNome={filial?.nome ?? null}
          filialVendeSemEstoque={filial?.aceita_venda_sem_estoque ?? false}
          planoNome={plano?.descricao ?? null}
          coluna={plano?.coluna_preco ?? null}
          ultimaCompra={mapaUltima.get(detalhe.linha.produtoId)}
          simular={resumoCF ? flexCampanhas.simular : undefined}
          onFechar={() => setDetalhe(null)}
          onConfirmar={(l) => {
            mudar((atual) => (atual.some((x) => x.produtoId === l.produtoId) ? atual.map((x) => (x.produtoId === l.produtoId ? l : x)) : [...atual, l]));
            setDetalhe(null);
          }}
          onTirar={() => {
            mudar((atual) => atual.filter((x) => x.produtoId !== detalhe.linha.produtoId));
            setDetalhe(null);
          }}
        />
      )}

      {pedidoPorFotoLigado && (
        <ModalPedidoPorFoto porFoto={porFoto} loja={pontoVenda.fantasia} condicoes={condicoesAtuais} exigeCodigoErp={exigeCodigoErp} />
      )}

      {vendedor && painelAlertas && (
        <Modal visible animationType="slide" onRequestClose={() => setPainelAlertas(false)} statusBarTranslucent>
          <PainelAlertas
            cliente={lojaCarteira?.razao_social || pedido?.ponto_venda?.razao_social || pontoVenda.fantasia}
            total={calculo.total}
            itens={linhas.length}
            alertas={alertas}
            origem={alertasDoPedidoSalvo ? 'servidor' : 'aparelho'}
            resolvidos={resolvidos}
            topo={insets.top}
            base={espacoInferior}
            enviando={salvando}
            justificativa={justificativa}
            onJustificativa={setJustificativa}
            onVoltar={() => setPainelAlertas(false)}
            onIr={(destino) => {
              setPainelAlertas(false);
              irPara(destino);
            }}
            onRapida={editavel ? acaoRapida : null}
            onCorrigir={corrigirDoPainel}
            onConfirmar={
              mostrarEnviar && editavel
                ? () => {
                    setPainelAlertas(false);
                    if (validar()) enviarAgora();
                  }
                : null
            }
            rotuloSemEnvio={orcamentoDoPedido ? 'Isto é um orçamento: transforme em pedido para enviar.' : undefined}
          />
        </Modal>
      )}

      {vendedor && (
        <FolhaOrcamento
          visivel={folhaOrcamento}
          validadePadrao={orcamentoQuery.data?.validadeDias ?? 7}
          pontos={contagemAlertas.total}
          semInternet={catalogoDoAparelho}
          salvando={salvando}
          jaEhOrcamento={!!orcamentoDoPedido}
          onSalvar={salvarOrcamento}
          onFechar={() => setFolhaOrcamento(false)}
        />
      )}

      {vendedor && <HistoricoCompraFolha pontoVenda={pontoVenda} produto={historicoDe} onFechar={() => setHistoricoDe(null)} />}

      {resultado && (
        <PedidoConcluido
          resultado={resultado}
          cliente={pontoVenda.fantasia}
          total={calculo.total}
          itens={linhas.length}
          condicoes={`${nomePlano} · ${nomeCobranca}`}
          onCopia={resultado !== 'fila' && pedido ? compartilhar : null}
          onVoltar={() => navigation.goBack()}
        />
      )}

      {pedido && (
        <CompartilharPedido
          visivel={compartilhando}
          pedido={pedido}
          empresa={usuario?.empresa?.nome_fantasia}
          semEspelhoMotivo={alterado ? 'Há mudanças não salvas: o espelho em PDF mostra o pedido como está salvo. Salve antes de enviar o espelho.' : null}
          onFechar={() => setCompartilhando(false)}
        />
      )}
    </KeyboardAvoidingView>
  );
}

// Pedido solto (aba Pedidos → "Novo pedido"): primeiro escolhe a loja, dentre as que o vendedor
// enxerga (o backend confere de novo).
function EscolherLoja({ onEscolher }: { onEscolher: (pv: { id: string; fantasia: string }) => void }) {
  const [busca, setBusca] = useState('');
  const buscaDebounced = useDebounce(busca, 300);
  const query = useQuery({
    queryKey: ['pontos-venda', 'busca-pedido-venda', buscaDebounced],
    queryFn: () => listarPontosVenda(buscaDebounced || undefined),
  });
  return (
    <View style={[s.tela, { padding: espaco.lg, gap: espaco.md }]}>
      <Text style={s.titulo}>Para qual cliente é o pedido?</Text>
      <TextInput style={s.busca} placeholder="Buscar cliente" placeholderTextColor={cores.textoTerciario} value={busca} onChangeText={setBusca} autoFocus />
      {query.isLoading ? (
        <ActivityIndicator style={{ marginTop: espaco.lg }} color={cores.primaria} />
      ) : (
        <ScrollView contentContainerStyle={{ gap: espaco.sm }} keyboardShouldPersistTaps="handled">
          {(query.data?.pontos_venda ?? []).map((pv) => (
            <Pressable key={pv.id} style={s.loja} onPress={() => onEscolher({ id: pv.id, fantasia: pv.fantasia })} accessibilityRole="button">
              <Text style={s.lojaNome}>{pv.fantasia}</Text>
              {!!pv.bairro && <Text style={s.lojaSub}>{pv.bairro}</Text>}
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: espaco.xl, gap: espaco.md, backgroundColor: cores.fundo },
  textoCentro: { ...tipografia.corpo, color: cores.textoSecundario, textAlign: 'center' },
  botaoCentro: { height: 48, paddingHorizontal: espaco.xl, borderRadius: raio.md, backgroundColor: cores.primaria, justifyContent: 'center' },
  botaoCentroTexto: { ...tipografia.botao, color: cores.onPrimaria },
  notas: { paddingHorizontal: espaco.lg, paddingTop: espaco.md, gap: espaco.sm },
  rodape: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingTop: espaco.md, backgroundColor: cores.fundoCard, borderTopWidth: 1, borderTopColor: cores.borda },
  rodapeTotal: { ...tipografia.subtitulo, color: cores.texto, fontVariant: ['tabular-nums'] },
  rodapeSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  rodapeBotao: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs, height: 52, paddingHorizontal: espaco.lg, borderRadius: raio.md, backgroundColor: cores.primaria },
  rodapeBotaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
  titulo: { ...tipografia.titulo, color: cores.texto },
  busca: { ...tipografia.corpo, color: cores.texto, height: 48, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: espaco.md, backgroundColor: cores.fundoCard },
  loja: { padding: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard, gap: 2 },
  lojaNome: { ...tipografia.destaque, color: cores.texto },
  lojaSub: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
});
