import { useCadastroPendenteDaLoja } from '../lib/api/clientesNovos';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, RefreshControl, ScrollView, Share, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChipSituacao } from '../components/cliente/ChipSituacao';
import { useAcoesCliente } from '../components/cliente/useAcoesCliente';
import { usePedidosNaFila } from '../components/PedidosNaFila';
import { dataLocal } from '../lib/acompanhamentos';
import { buscarCondicoesPagamento } from '../lib/api/condicoesPagamento';
import { buscarConfigOrcamento } from '../lib/api/parametros';
import { buscarCarteiraDiasSemCompra, buscarMixCliente, buscarOcorrenciasTrade, type ErroDaAba, type ProdutoFicha } from '../lib/api/fichaCliente';
import { buscarPedidosLoja, type PedidoLoja } from '../lib/api/historicoLoja';
import {
  buscarAtalhoFinanceiroHabilitado,
  buscarLeituraCliente,
  buscarLeituraClienteHabilitada,
  buscarLeituraSupervisorHabilitada,
  CHAVE_ATALHO_FINANCEIRO,
  CHAVE_LEITURA_CLIENTE,
  CHAVE_LEITURA_SUPERVISOR,
} from '../lib/api/leituraCliente';
import { foraDaCarteiraDaEquipe, oportunidadesDoCliente, produtosDasOportunidades, rotuloCompradoNoAno, textoResponsaveis, textoVariacaoAno, type TipoOportunidade } from '../lib/leituraCliente';
import { podeAprovarPedido } from '../lib/modoSupervisor';
import { buscarPedidosLimite } from '../lib/api/limiteCredito';
import { listarMinhasNaoVendas } from '../lib/api/naoVendas';
import { listarMeusPedidosVenda } from '../lib/api/pedidosVenda';
import { buscarPontoVenda, buscarTitulosCliente, type TituloCliente } from '../lib/api/pontosVenda';
import { useAuth } from '../lib/auth/AuthContext';
import { situacaoDoCliente } from '../lib/carteira';
import { atalhoFinanceiro, textoDoTituloParaCliente } from '../lib/financeiroCliente';
import { ehErroDeRede } from '../lib/db/database';
import { avisoDoCliente, chipsDoCliente, DIAS_SEM_COMPRA_PADRAO, resumoComercial, textoUltimaCompra } from '../lib/carteiraVendedor';
import { diaMes, diaMesInstante } from '../lib/pedidoLoja';
import { falhaDaLista, textoPedidosVazio } from '../lib/pedidosDaFicha';
import { seloReposicaoDoPedido } from '../lib/reposicao';
import { apiClient } from '../lib/api/client';
import { ImagemAutenticada } from '../components/ImagemAutenticada';
import { formatarMoeda, paraCampo, seloErp, STATUS_PEDIDO_VENDA } from '../lib/pedidoVenda';
import { indicadoresDoCliente } from '../lib/resumoVendedor';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import type { VendasStackParamList } from '../navigation/VendasStack';
import { cores, espaco, raio, tipografia } from '../theme';
import type { OrdemServico, PedidoVenda, PontoVenda } from '../types/api';
import { useAssistenteDisponivel } from '../components/inicio/CartaoAssistente';
import { AbaAssistente } from './cliente/AbaAssistente';
import { AbaFinanceiro } from './cliente/AbaFinanceiro';
import { AbaMix } from './cliente/AbaMix';
import { AbaTrade, podeIncluir } from './cliente/AbaTrade';
import { AvisoRupturaDoPush, estadoDoAvisoRuptura } from './cliente/AvisoRupturaDoPush';
import { EvolucaoDasCompras, ExecucaoDoTrade, OportunidadesDoCliente } from './cliente/LeituraCliente';
import { LinhaLocalizacao } from './mapa/LinhaLocalizacao';
import { Aviso, Celula, Etiqueta, Grupo } from './pedidoVenda/ui';

export type ClienteParams = {
  cliente: PontoVenda;
  ordemServico?: OrdemServico;
  // Push "Ruptura numa loja da sua carteira" (docs/168 §5): abre na aba Trade com o produto do aviso.
  abrirAba?: 'trade' | 'assistente' | 'financeiro';
  produtoSugeridoId?: string | null;
};
type Props = NativeStackScreenProps<VendasStackParamList, 'Cliente'>;
type Aba = 'resumo' | 'financeiro' | 'pedidos' | 'mix' | 'trade' | 'assistente';
type FiltroPedidos = 'todos' | 'app' | 'erp';

const STATUS_ERP: Record<PedidoLoja['status'], string> = { A_CAMINHO: 'A caminho', ATRASADO: 'Atrasado', ENTREGUE: 'Entregue', PENDENTE: 'A caminho' };

// Ficha do cliente no modo vendas (docs/120; abas do protótipo #434 no docs/138): Resumo, Financeiro,
// Pedidos, Mix e Trade (Trade só em empresa com trade; Financeiro só para quem vê o crédito), numa
// faixa que rola na horizontal. Rodapé fixo com "Iniciar pedido" (abre a visita sozinho onde a
// empresa exige visita), "Pedido por foto" e "Registrar não venda". Só existe no VendasStack, ou
// seja, só no modo vendedor. Cadastro ficou no Resumo (docs/138 §5); crédito e títulos foram para a
// aba Financeiro (docs/150), e o Resumo mostra só o total vencido.
export function ClienteScreen({ navigation, route }: Props) {
  const { cliente, ordemServico, abrirAba, produtoSugeridoId } = route.params;
  const insets = useSafeAreaInsets();
  const hoje = useMemo(() => dataLocal(new Date()), []);
  const ha90 = useMemo(() => dataLocal(new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)), []);
  const { usuario } = useAuth();
  const acoes = useAcoesCliente(cliente, ordemServico);
  const comTrade = usuario?.empresa?.trade_habilitado !== false;
  // Assistente de IA (docs/171): aba própria, com este cliente como assunto.
  const comAssistente = useAssistenteDisponivel();
  // A aba Trade só existe para quem emite pedido numa empresa com trade (lista de abas abaixo).
  // Push da decisão do pedido de limite (docs/192) abre na aba Financeiro, se quem vê tem o crédito.
  const [aba, setAba] = useState<Aba>(
    abrirAba === 'trade' && acoes.emitePedido && comTrade ? 'trade' : abrirAba === 'financeiro' && cliente.credito !== undefined ? 'financeiro' : 'resumo',
  );
  // "Perguntar ao assistente sobre esta loja" da visita (docs/187): a situação do assistente chega
  // depois do primeiro desenho, então a aba abre quando ela confirmar que ele está ligado.
  const abriuAssistente = useRef(false);
  useEffect(() => {
    if (abrirAba === 'assistente' && comAssistente && acoes.emitePedido && !abriuAssistente.current) {
      abriuAssistente.current = true;
      setAba('assistente');
    }
  }, [abrirAba, comAssistente, acoes.emitePedido]);
  // O aviso do push só diz "não está mais aberta" com a lista que chegou do servidor depois disto.
  const [abertoEm] = useState(() => Date.now());
  const [filtro, setFiltro] = useState<FiltroPedidos>('todos');
  const [aberto, setAberto] = useState<string | null>(null);
  // Cliente novo antes da aprovação (docs/147, decisão 1): só orçamento; o pedido libera ao aprovar.
  const cadastroPendente = useCadastroPendenteDaLoja(cliente.id, acoes.emitePedido);
  // O orçamento depende também de PEDIDO_VENDA_ORCAMENTO (docs/147 §2.5): sem ele, não há o que salvar.
  const orcamentoQuery = useQuery({ queryKey: ['pedido-venda-orcamento-config'], queryFn: buscarConfigOrcamento, enabled: !!cadastroPendente });
  const orcamentoPendente = !!cadastroPendente && (orcamentoQuery.data?.habilitado ?? false);

  useLayoutEffect(() => navigation.setOptions({ headerShown: false }), [navigation]);

  const diasQuery = useQuery({ queryKey: ['carteira-dias-sem-compra'], queryFn: buscarCarteiraDiasSemCompra });
  const limiteDias = diasQuery.data ?? DIAS_SEM_COMPRA_PADRAO;
  const condicoesQuery = useQuery({ queryKey: ['condicoes-pagamento'], queryFn: buscarCondicoesPagamento, retry: false });
  const pedidosHojeQuery = useQuery({
    queryKey: ['pedidos-venda-hoje', hoje],
    queryFn: () => listarMeusPedidosVenda({ data_inicio: hoje, data_fim: hoje, per_page: 500 }),
  });
  const naoVendasQuery = useQuery({ queryKey: ['nao-vendas', ha90, hoje], queryFn: () => listarMinhasNaoVendas({ de: ha90, ate: hoje }, usuario?.id) });
  const pedidosAppQuery = useQuery({
    queryKey: ['pedidos-venda-cliente', cliente.id],
    queryFn: () => listarMeusPedidosVenda({ ponto_venda_uuid: cliente.id, per_page: 30 }),
  });
  const pedidosErpQuery = useQuery({ queryKey: ['pedidos-loja', cliente.id], queryFn: () => buscarPedidosLoja(cliente.id), retry: false });
  const mixQuery = useQuery({ queryKey: ['mix-compras', cliente.id], queryFn: () => buscarMixCliente(cliente.id), retry: false, enabled: acoes.emitePedido });
  const tradeQuery = useQuery({ queryKey: ['ocorrencias-trade', cliente.id], queryFn: () => buscarOcorrenciasTrade(cliente.id), retry: false, enabled: acoes.emitePedido && comTrade });
  // Leitura comercial (docs/188): só com CLIENTE_LEITURA_COMERCIAL_APP ligado; sem internet, a última guardada.
  const leituraLigadaQuery = useQuery({ queryKey: ['parametro', CHAVE_LEITURA_CLIENTE], queryFn: buscarLeituraClienteHabilitada, enabled: acoes.emitePedido, staleTime: 5 * 60_000 });
  // Supervisor (docs/203): quem aprova pedido vê a mesma leitura no cliente de um RCA da equipe, com o
  // nome do vendedor no topo. O servidor decide a equipe; cliente de fora volta 404 e a ficha fica como antes.
  const supervisor = podeAprovarPedido(usuario);
  const leituraSupervisorQuery = useQuery({ queryKey: ['parametro', CHAVE_LEITURA_SUPERVISOR], queryFn: buscarLeituraSupervisorHabilitada, enabled: supervisor, staleTime: 5 * 60_000 });
  const pedeLeitura = (acoes.emitePedido && leituraLigadaQuery.data === true) || (supervisor && leituraSupervisorQuery.data === true);
  const leituraQuery = useQuery({
    queryKey: ['leitura-cliente', cliente.id],
    queryFn: () => buscarLeituraCliente(cliente.id),
    retry: false,
    enabled: pedeLeitura,
  });
  const leitura = pedeLeitura ? leituraQuery.data : undefined;
  const responsaveis = textoResponsaveis(leitura?.vendedores_responsaveis);
  // docs/206: quem só aprova abriu um cliente que não é de um RCA ativo da equipe — aviso no lugar
  // da leitura (a API manda o motivo; erro de rede ou outro erro não viram este aviso).
  const foraDaEquipe = pedeLeitura && !acoes.emitePedido && leituraQuery.isError && foraDaCarteiraDaEquipe(leituraQuery.error);
  // Cliente da equipe (docs/206): a carteira guardada no aparelho do supervisor não traz o crédito do
  // cliente de outro vendedor; o detalhe da API traz, e com ele a aba Financeiro (títulos e limite).
  const daEquipe = !!leitura?.vendedores_responsaveis?.length;
  const detalheEquipeQuery = useQuery({
    queryKey: ['ponto-venda-da-equipe', cliente.id],
    queryFn: () => buscarPontoVenda(cliente.id),
    retry: false,
    enabled: daEquipe && cliente.credito === undefined,
  });
  const detalheEquipe = daEquipe && cliente.credito === undefined ? detalheEquipeQuery.data : undefined;
  const clienteFicha: PontoVenda = detalheEquipe && detalheEquipe.credito !== undefined ? { ...cliente, credito: detalheEquipe.credito, comercial: detalheEquipe.comercial } : cliente;
  const veCredito = clienteFicha.credito !== undefined;
  // Aberta para o Financeiro (push do limite): o crédito do cliente da equipe chega depois, pelo
  // detalhe (docs/206); a aba abre quando ele chegar, se a pessoa ainda não trocou de aba.
  const abriuFinanceiro = useRef(aba === 'financeiro');
  useEffect(() => {
    if (abrirAba === 'financeiro' && veCredito && !abriuFinanceiro.current) {
      abriuFinanceiro.current = true;
      setAba((atual) => (atual === 'resumo' ? 'financeiro' : atual));
    }
  }, [abrirAba, veCredito]);
  // Títulos um a um (rota de títulos da integração). Sem acesso ou sem integração: fica o resumo do crédito.
  const titulosQuery = useQuery({ queryKey: ['titulos-cliente', cliente.id], queryFn: () => buscarTitulosCliente(cliente.id), retry: false, enabled: veCredito });
  // Pedidos de aumento de limite (docs/150): histórico na aba Financeiro e se o botão aparece.
  const limiteQuery = useQuery({ queryKey: ['pedidos-limite', cliente.id], queryFn: () => buscarPedidosLimite(cliente.id), retry: false, enabled: veCredito });
  const atalhoFinanceiroQuery = useQuery({ queryKey: ['parametro', CHAVE_ATALHO_FINANCEIRO], queryFn: buscarAtalhoFinanceiroHabilitado, enabled: veCredito, staleTime: 5 * 60_000 });
  // "Sem conexão" só quando o aparelho não alcançou o servidor; 403/500 com internet é outro texto.
  const erroDaAba = (q: { isError: boolean; error: unknown }): ErroDaAba => (!q.isError ? null : ehErroDeRede(q.error) ? 'rede' : 'servidor');
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(
    pedidosHojeQuery.refetch,
    naoVendasQuery.refetch,
    pedidosAppQuery.refetch,
    pedidosErpQuery.refetch,
    titulosQuery.refetch,
    limiteQuery.refetch,
    mixQuery.refetch,
    tradeQuery.refetch,
    leituraQuery.refetch,
  );
  const { pedidos: pedidosNaFila } = usePedidosNaFila();

  const naoVendas = (naoVendasQuery.data ?? []).filter((n) => n.ponto_venda?.id === cliente.id);
  const situacao = situacaoDoCliente(
    cliente.id,
    pedidosHojeQuery.data?.pedidos_venda ?? [],
    naoVendas.filter((n) => n.registrado_em && dataLocal(new Date(n.registrado_em)) === hoje),
    new Set(pedidosNaFila.map((p) => p.pontoVenda.id)),
  );
  const itemCarteira = { cliente, situacao, naRota: !!ordemServico };
  const r = resumoComercial(itemCarteira, hoje, limiteDias);
  const chips = chipsDoCliente(itemCarteira, hoje, limiteDias);
  const aviso = avisoDoCliente(r, formatarMoeda);
  const pedidosApp = pedidosAppQuery.data?.pedidos_venda ?? [];
  const pedidosErp = pedidosErpQuery.data ?? [];
  const ind = indicadoresDoCliente(pedidosApp, pedidosErp.map((p) => p.data_pedido), hoje);
  const credito = clienteFicha.credito ?? null;
  const comercial = clienteFicha.comercial;
  const condicoes = condicoesQuery.data;
  const nomePlano = (id: string | null | undefined) => (id ? condicoes?.planos_pagamento.find((p) => p.id === id)?.descricao : undefined);
  const nomeCobranca = (id: string | null | undefined) => (id ? condicoes?.cobrancas.find((c) => c.id === id)?.descricao : undefined);
  const nomeFilial = (id: string | null | undefined) => (id ? condicoes?.filiais?.find((f) => f.id === id)?.nome : undefined);
  const planosPermitidos = (comercial?.planos_permitidos ?? []).map(nomePlano).filter(Boolean).join(', ');
  // Dias desde a última compra: a do ERP (cadastro) ou a dos pedidos que o app conhece, a mais recente.
  const diasUltima = [r.diasSemCompra, ind.diasDesdeUltimaCompra].filter((d): d is number => d !== null).reduce<number | null>((m, d) => (m === null ? d : Math.min(m, d)), null);

  const iniciais = cliente.fantasia
    .split(/\s+/)
    .filter((p) => /^[A-Za-zÀ-ú]/.test(p))
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
  const endereco = [[cliente.endereco, cliente.numero].filter(Boolean).join(', '), cliente.bairro, [cliente.cidade, cliente.uf].filter(Boolean).join('/')]
    .filter(Boolean)
    .join(' · ');

  // Últimas compras: pedidos do app enviados e faturados do ERP, os 3 mais recentes.
  const ultimasCompras = [
    ...pedidosApp.filter((p) => p.status !== 'RASCUNHO' && p.status !== 'CANCELADO').map((p) => ({ id: p.id, data: dataLocal(new Date(p.created_at)), titulo: p.erp?.numero_pedido ? `Pedido ${p.erp.numero_pedido}` : 'Emitido no app', sub: `${p.total_itens ?? p.itens?.length ?? 0} itens`, valor: formatarMoeda(p.total) })),
    ...pedidosErp.map((p) => ({ id: p.id, data: p.data_pedido.slice(0, 10), titulo: p.numero_nf ? `NF ${p.numero_nf}` : `Pedido ${p.numero_pedido}`, sub: `${p.itens.length} itens · ${STATUS_ERP[p.status].toLowerCase()}`, valor: '' })),
  ]
    .sort((a, b) => b.data.localeCompare(a.data))
    .slice(0, 3);

  // Duplicar e acompanhar abrem as telas do pós-venda (docs/137): a de duplicar escolhe o cliente
  // (este ou outro da carteira), confere a internet e mostra "O que mudou" depois.
  const duplicar = (p: PedidoVenda) => navigation.navigate('DuplicarPedido', { pedidoId: p.id });
  // "Repetir este pedido" (de antes do protótipo, docs/120): abre um pedido novo deste cliente com os
  // itens do pedido escolhido, sem servidor — funciona sem internet e entra na fila offline. Segue a
  // regra do "Iniciar pedido" (visita obrigatória abre o check-in).
  const repetir = (p: PedidoVenda) =>
    acoes.incluirNoPedido(
      (p.itens ?? [])
        .filter((i) => i.produto)
        .map((i) => ({
          produto: {
            id: i.produto!.id,
            descricao: i.produto!.descricao,
            codigo_barras: i.produto!.codigo_barras,
            codigo_externo: i.produto!.codigo_externo,
            preco_tabela: i.preco_tabela,
            desconto_maximo_pct: i.desconto_maximo_pct,
          },
          quantidade: i.quantidade,
        })),
    );

  function acompanhar(p: PedidoVenda) {
    if (p.orcamento && p.status === 'RASCUNHO') navigation.navigate('Orcamento', { pedidoId: p.id });
    else navigation.navigate('AcompanhamentoPedido', { pedidoId: p.id });
  }

  const itemDoPedido = (produto: ProdutoFicha & { preco_tabela: number }) => ({
    produto: {
      id: produto.id,
      descricao: produto.descricao,
      codigo_barras: produto.codigo_barras,
      codigo_externo: produto.codigo_externo,
      preco_tabela: produto.preco_tabela,
      desconto_maximo_pct: produto.desconto_maximo_pct,
    },
    quantidade: 1,
  });

  function incluirNoPedido(produto: ProdutoFicha) {
    if (!podeIncluir(produto)) return;
    acoes.incluirNoPedido([itemDoPedido(produto)]);
  }

  // "Emitir pedido de reposição" (docs/168 §5): um pedido novo com todos os produtos em ruptura da
  // loja, 1 de cada; o vendedor acerta as quantidades no pedido. Mesmo caminho do "Incluir no pedido".
  function emitirReposicao(produtos: ProdutoFicha[]) {
    const itens = produtos.filter(podeIncluir).map(itemDoPedido);
    if (itens.length > 0) acoes.incluirNoPedido(itens);
  }

  // "Oportunidades neste cliente" (docs/188, protótipo V1): só com a leitura comercial ligada.
  const fontesOportunidade = { mix: mixQuery.data, parecidos: leitura?.parecidos ?? null, ocorrencias: comTrade ? tradeQuery.data?.ocorrencias : undefined };
  const oportunidades = leitura ? oportunidadesDoCliente(fontesOportunidade) : [];
  const produtosSugeridos = leitura ? produtosDasOportunidades(fontesOportunidade, podeIncluir) : [];
  const abrirOportunidade = (tipo: TipoOportunidade) => setAba(tipo === 'ruptura' ? 'trade' : 'mix');
  // "Montar pedido sugerido": um pedido novo com os produtos das oportunidades, 1 de cada.
  const montarPedidoSugerido = () => emitirReposicao(produtosSugeridos);

  function navegar() {
    const temCoordenada = Number.isFinite(cliente.latitude) && Number.isFinite(cliente.longitude) && (cliente.latitude !== 0 || cliente.longitude !== 0);
    const destino = temCoordenada ? `${cliente.latitude},${cliente.longitude}` : encodeURIComponent(endereco);
    if (!temCoordenada && !endereco) {
      Alert.alert('Sem endereço', 'O ERP não mandou endereço nem localização deste cliente.');
      return;
    }
    const abrir = (url: string) => void Linking.openURL(url).catch(() => Alert.alert('Não deu para abrir', 'Confira se o aplicativo de mapa está instalado.'));
    Alert.alert('Abrir navegação', cliente.fantasia, [
      { text: 'Google Maps', onPress: () => abrir(`https://www.google.com/maps/dir/?api=1&destination=${destino}`) },
      { text: 'Waze', onPress: () => abrir(temCoordenada ? `https://waze.com/ul?ll=${destino}&navigate=yes` : `https://waze.com/ul?q=${destino}&navigate=yes`) },
      { text: 'Voltar', style: 'cancel' },
    ]);
  }

  function ligarComprador(whatsapp: boolean) {
    const numero = (cliente.contato_telefone ?? '').replace(/\D/g, '');
    if (!numero) return;
    // WhatsApp precisa do DDI; o ERP manda só DDD + número.
    const url = whatsapp ? `https://wa.me/${numero.length <= 11 ? `55${numero}` : numero}` : `tel:${numero}`;
    void Linking.openURL(url).catch(() => Alert.alert('Comprador', cliente.contato_telefone!));
  }

  // "Compartilhar título" (docs/150): texto pelo compartilhar do celular (WhatsApp, SMS, e-mail).
  // Funciona sem internet; sem linha digitável nem PDF do boleto, que o ERP ainda não manda.
  function compartilharTitulo(t: TituloCliente) {
    void Share.share({ message: textoDoTituloParaCliente(t, cliente, hoje) }).catch(() => Alert.alert('Compartilhar título', 'Não deu para abrir o compartilhar do celular.'));
  }

  function ligar() {
    if (!cliente.telefone) return Alert.alert('Sem telefone', 'O ERP não mandou telefone deste cliente.');
    void Linking.openURL(`tel:${cliente.telefone.replace(/[^\d+]/g, '')}`).catch(() => Alert.alert('Telefone', cliente.telefone!));
  }

  const qtdTrade = tradeQuery.data?.ocorrencias.length ?? 0;
  const kpiUltimaCompra = (
    <Kpi
      rotulo="Última compra"
      valor={textoUltimaCompra(diasUltima)}
      sub={ind.frequenciaDias !== null ? `compra a cada ${ind.frequenciaDias} dias` : 'frequência sem dados'}
      cor={diasUltima !== null && diasUltima > limiteDias ? cores.acentoTexto : undefined}
    />
  );
  const kpiTicket = <Kpi rotulo="Ticket médio" valor={ind.ticketMedio !== null ? formatarMoeda(ind.ticketMedio) : '—'} sub="pedidos do app, 90 dias" />;
  const abas: [Aba, string][] = [
    ['resumo', 'Resumo'],
    ...(veCredito ? ([['financeiro', 'Financeiro']] as [Aba, string][]) : []),
    ['pedidos', 'Pedidos'],
    ...(acoes.emitePedido ? ([['mix', 'Mix']] as [Aba, string][]) : []),
    ...(acoes.emitePedido && comTrade ? ([['trade', qtdTrade ? `Trade (${qtdTrade})` : 'Trade']] as [Aba, string][]) : []),
    ...(acoes.emitePedido && comAssistente ? ([['assistente', 'Assistente']] as [Aba, string][]) : []),
  ];

  return (
    <View style={s.tela}>
      <StatusBar style="light" />
      <View style={[s.topo, { paddingTop: insets.top + espaco.xs }]}>
        <View style={s.barra}>
          <BotaoTopo icone="arrow-left" rotulo="Voltar" onPress={() => navigation.goBack()} />
          <View style={{ flex: 1 }} />
          <BotaoTopo icone="map-marker-check-outline" rotulo="Abrir visita (check-in)" onPress={acoes.abrirVisita} />
          <BotaoTopo icone="navigation-variant-outline" rotulo="Abrir navegação até o cliente" onPress={navegar} />
          <BotaoTopo icone="phone-outline" rotulo="Ligar para o cliente" onPress={ligar} />
        </View>
        <View style={s.quem}>
          <View style={s.iniciais}>
            <Text style={s.iniciaisTexto}>{iniciais || '·'}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.nome} numberOfLines={2}>
              {cliente.fantasia}
            </Text>
            <Text style={s.sub} numberOfLines={1}>
              {[cliente.codigo_externo ? `Cód. ${cliente.codigo_externo}` : null, cliente.razao_social !== cliente.fantasia ? cliente.razao_social : null].filter(Boolean).join(' · ')}
            </Text>
            {!!endereco && (
              <Text style={s.sub} numberOfLines={1}>
                {endereco}
              </Text>
            )}
          </View>
        </View>
        {!!responsaveis && (
          <View style={s.responsavel} accessibilityLabel={`Vendedor responsável: ${(leitura?.vendedores_responsaveis ?? []).join(', ')}`}>
            <MaterialCommunityIcons name="account-tie-outline" size={16} color={cores.onPrimaria} />
            <Text style={s.responsavelTexto} numberOfLines={2}>
              {responsaveis}
            </Text>
          </View>
        )}
        {chips.length > 0 && (
          <View style={s.chips}>
            {chips.map((c) => (
              <ChipSituacao key={c.chave} chip={c} grande />
            ))}
          </View>
        )}
      </View>

      <View style={s.abas}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.abasConteudo} accessibilityRole="tablist">
          {abas.map(([id, rotulo]) => (
            <Pressable key={id} style={[s.aba, aba === id && s.abaMarcada]} onPress={() => setAba(id)} accessibilityRole="tab" accessibilityState={{ selected: aba === id }}>
              <Text style={[s.abaTexto, aba === id && s.abaTextoMarcado]}>{rotulo}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <ScrollView contentContainerStyle={s.conteudo} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {aba === 'resumo' && (
          <>
            {foraDaEquipe && (
              <Aviso nivel="info" icone="account-off-outline">
                Este cliente não está na carteira de um vendedor ativo da sua equipe. Por isso a leitura comercial não aparece aqui.
              </Aviso>
            )}
            {!!aviso && (
              <Aviso nivel="impede" icone={r.bloqueado ? 'lock-outline' : 'alert-circle-outline'}>
                {aviso}
              </Aviso>
            )}
            {!!cliente.observacao_comercial && (
              <View style={s.recado}>
                <Text style={s.recadoRotulo}>Recado do ERP</Text>
                <Text style={s.recadoTexto}>{cliente.observacao_comercial}</Text>
              </View>
            )}
            {/* Atalho Financeiro (docs/195): vencido e a vencer à vista, abre a aba de títulos (#447). */}
            {veCredito && atalhoFinanceiroQuery.data === true && (
              <AtalhoFinanceiro
                atalho={atalhoFinanceiro(titulosQuery.data?.titulos, credito, hoje)}
                onPress={() => setAba('financeiro')}
              />
            )}
            {!!acoes.verSugestao && (
              <Pressable style={({ pressed }) => [s.sugestao, pressed && { opacity: 0.85 }]} onPress={acoes.verSugestao} accessibilityRole="button">
                <View style={s.sugestaoIcone}>
                  <MaterialCommunityIcons name="creation" size={22} color={cores.onPrimaria} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.sugestaoTitulo}>Ver sugestão de pedido</Text>
                  <Text style={s.sugestaoSub}>Itens pelo giro, pela frequência e pelo mix do cliente</Text>
                </View>
                <MaterialCommunityIcons name="chevron-right" size={20} color={cores.primariaEscura} />
              </Pressable>
            )}
            {/* Com a leitura comercial (docs/188), a grade segue o protótipo V1: última compra, ticket
                médio, mix comprado e comprado no ano; crédito e atraso continuam, depois. */}
            <View style={s.kpis}>
              {!!leitura && kpiUltimaCompra}
              {!!leitura && kpiTicket}
              {!!leitura && (
                <Kpi
                  rotulo="Mix comprado"
                  valor={mixQuery.data && mixQuery.data.sortimento_total > 0 ? `${mixQuery.data.comprando} de ${mixQuery.data.sortimento_total}` : '—'}
                  sub={mixQuery.data && mixQuery.data.sortimento_total > 0 ? 'itens do sortimento' : 'sem sortimento definido'}
                />
              )}
              {!!leitura && (
                <Kpi
                  rotulo={rotuloCompradoNoAno(leitura.ano)}
                  valor={leitura.ano.atual === null ? '—' : formatarMoeda(leitura.ano.atual)}
                  sub={textoVariacaoAno(leitura.ano).texto}
                  subCor={COR_TOM[textoVariacaoAno(leitura.ano).tom]}
                />
              )}
              <Kpi
                rotulo="Crédito disponível"
                valor={credito?.disponivel != null ? formatarMoeda(credito.disponivel) : '—'}
                sub={credito?.limite != null ? `limite ${formatarMoeda(credito.limite)}` : 'o ERP não mandou o limite'}
                cor={r.creditoEstourado ? cores.erroTexto : undefined}
              />
              {!leitura && kpiUltimaCompra}
              <Kpi
                rotulo="Em atraso"
                valor={credito?.titulos_vencidos ? formatarMoeda(credito.titulos_vencidos) : credito ? 'Nenhum' : '—'}
                sub={credito?.titulos_vencidos_qtd ? `${credito.titulos_vencidos_qtd} ${credito.titulos_vencidos_qtd === 1 ? 'título vencido' : 'títulos vencidos'}` : 'títulos vencidos'}
                cor={credito?.titulos_vencidos ? cores.erroTexto : undefined}
              />
              {!leitura && kpiTicket}
            </View>
            {!!leitura && <EvolucaoDasCompras leitura={leitura} />}
            {!!leitura && (
              <OportunidadesDoCliente
                oportunidades={oportunidades}
                onAbrir={acoes.emitePedido ? abrirOportunidade : null}
                onMontarPedido={acoes.emitePedido && !responsaveis && produtosSugeridos.length > 0 ? montarPedidoSugerido : null}
              />
            )}
            {!!leitura && <ExecucaoDoTrade leitura={leitura} onAbrirTrade={acoes.emitePedido && comTrade ? () => setAba('trade') : null} />}
            {ultimasCompras.length > 0 && (
              <Grupo titulo="Últimas compras">
                {ultimasCompras.map((c, i) => (
                  <Celula key={c.id} primeira={i === 0} rotulo={`${dataBr(c.data).slice(0, 5)} · ${c.titulo}`} sub={c.sub} valor={c.valor || undefined} />
                ))}
              </Grupo>
            )}
            <Grupo titulo="Condições">
              <Celula primeira rotulo="Plano padrão" valor={nomePlano(comercial?.plano_pagamento_padrao_id) ?? '—'} />
              <Celula rotulo="Cobrança padrão" valor={nomeCobranca(comercial?.cobranca_padrao_id) ?? '—'} />
              {comercial && <Celula rotulo="Planos permitidos" valor={planosPermitidos || 'Todos'} />}
              {!!nomeFilial(comercial?.filial_id) && <Celula rotulo="Filial que fatura" valor={nomeFilial(comercial?.filial_id)} />}
              {!!(cliente.contato_nome || cliente.contato_telefone) && (
                <Celula rotulo={cliente.contato_nome ? `Comprador: ${cliente.contato_nome}` : 'Comprador'} sub={cliente.contato_telefone ?? null}>
                  {!!cliente.contato_telefone && (
                    <View style={{ flexDirection: 'row', gap: espaco.sm }}>
                      <Pressable style={s.acaoContato} onPress={() => ligarComprador(false)} accessibilityRole="button" accessibilityLabel="Ligar para o comprador" hitSlop={4}>
                        <MaterialCommunityIcons name="phone-outline" size={20} color={cores.primaria} />
                      </Pressable>
                      <Pressable style={s.acaoContato} onPress={() => ligarComprador(true)} accessibilityRole="button" accessibilityLabel="Chamar o comprador no WhatsApp" hitSlop={4}>
                        <MaterialCommunityIcons name="whatsapp" size={20} color={cores.primaria} />
                      </Pressable>
                    </View>
                  )}
                </Celula>
              )}
              {!!cliente.cliente_desde && <Celula rotulo="Cliente desde" sub={haQuanto(cliente.cliente_desde, hoje, true)} valor={dataBr(cliente.cliente_desde)} />}
              {!!cliente.ultima_compra_em && <Celula rotulo="Última compra no ERP" sub={haQuanto(cliente.ultima_compra_em, hoje, false)} valor={dataBr(cliente.ultima_compra_em)} />}
            </Grupo>
            {naoVendas.length > 0 && (
              <Grupo titulo="Não vendas recentes">
                {naoVendas.slice(0, 3).map((n, i) => (
                  <Celula key={n.id} primeira={i === 0} rotulo={n.motivo?.descricao ?? 'Sem motivo'} valor={n.registrado_em ? new Date(n.registrado_em).toLocaleDateString('pt-BR') : ''} />
                ))}
              </Grupo>
            )}
            <Grupo titulo="Cadastro do ERP">
              <Celula primeira rotulo="Razão social" valor={cliente.razao_social} />
              <Celula rotulo="CNPJ" sub={cliente.tipo_pessoa === 'F' ? 'Pessoa física' : cliente.tipo_pessoa === 'J' ? 'Pessoa jurídica' : null} valor={cliente.cnpj ?? '—'} />
              {!!cliente.inscricao_estadual && <Celula rotulo="Inscrição estadual" valor={cliente.inscricao_estadual} />}
              <Celula rotulo="Código no ERP" valor={cliente.codigo_externo ?? '—'} />
              <Celula
                rotulo="Endereço"
                sub={[cliente.complemento, cliente.bairro, [cliente.cidade, cliente.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ') || null}
                valor={[cliente.endereco, cliente.numero].filter(Boolean).join(', ') || '—'}
                onPress={navegar}
              />
              <LinhaLocalizacao cliente={cliente} onCorrigir={() => navigation.navigate('CorrigirLocalizacao', { cliente })} />
              {!!cliente.ponto_referencia && <Celula rotulo="Referência" valor={cliente.ponto_referencia} />}
              <Celula rotulo="Telefone" valor={cliente.telefone ?? '—'} onPress={cliente.telefone ? ligar : undefined} />
              {!!cliente.email && <Celula rotulo="E-mail" valor={cliente.email} />}
              {!!cliente.email_nfe && cliente.email_nfe !== cliente.email && <Celula rotulo="E-mail da NF-e" valor={cliente.email_nfe} />}
            </Grupo>
          </>
        )}

        {aba === 'financeiro' && (
          <AbaFinanceiro
            cliente={clienteFicha}
            hoje={hoje}
            titulos={titulosQuery.data}
            carregando={titulosQuery.isLoading}
            erro={erroDaAba(titulosQuery)}
            onTentar={() => void titulosQuery.refetch()}
            limite={limiteQuery.data}
            onPedirAumento={limiteQuery.data?.pode_pedir ? () => navigation.navigate('LimiteAumento', { cliente }) : null}
            onCompartilhar={compartilharTitulo}
          />
        )}

        {aba === 'pedidos' && (
          <>
            <View style={s.filtros}>
              {(
                [
                  ['todos', 'Todos'],
                  ['app', 'Emitidos no app'],
                  ['erp', 'Faturados'],
                ] as [FiltroPedidos, string][]
              ).map(([id, rotulo]) => (
                <Pressable key={id} style={[s.filtro, filtro === id && s.filtroMarcado]} onPress={() => setFiltro(id)} accessibilityRole="button" accessibilityState={{ selected: filtro === id }}>
                  <Text style={[s.filtroTexto, filtro === id && { color: cores.onPrimaria }]}>{rotulo}</Text>
                </Pressable>
              ))}
            </View>
            <View style={s.kpis}>
              <Kpi valor={formatarMoeda(ind.compradoEm90Dias)} rotulo="Emitido no app em 90 dias" />
              <Kpi valor={`${ind.pedidosEm90Dias} ${ind.pedidosEm90Dias === 1 ? 'pedido' : 'pedidos'}`} rotulo="No app em 90 dias" />
            </View>
            {pedidosAppQuery.isLoading || pedidosErpQuery.isLoading ? (
              <ActivityIndicator color={cores.primaria} />
            ) : (
              <>
                {filtro !== 'erp' &&
                  pedidosApp.map((p) => (
                    <PedidoApp
                      key={p.id}
                      pedido={p}
                      aberto={aberto === p.id}
                      onAlternar={() => setAberto(aberto === p.id ? null : p.id)}
                      onAcompanhar={() => acompanhar(p)}
                      onDuplicar={acoes.emitePedido && (p.itens?.length ?? 0) > 0 ? () => duplicar(p) : undefined}
                      onRepetir={acoes.emitePedido && (p.itens ?? []).some((i) => i.produto) ? () => repetir(p) : undefined}
                    />
                  ))}
                {filtro !== 'app' && pedidosErp.length > 0 && (
                  <View style={s.lista}>
                    {pedidosErp.map((p, i) => (
                      <PedidoErp key={p.id} pedido={p} primeiro={i === 0} aberto={aberto === p.id} onAlternar={() => setAberto(aberto === p.id ? null : p.id)} />
                    ))}
                  </View>
                )}
                {(filtro === 'app' ? pedidosApp.length : filtro === 'erp' ? pedidosErp.length : pedidosApp.length + pedidosErp.length) === 0 && (
                  <Text style={s.vazio}>{textoPedidosVazio(filtro, falhaDaLista(pedidosAppQuery), falhaDaLista(pedidosErpQuery))}</Text>
                )}
              </>
            )}
          </>
        )}

        {aba === 'mix' && (
          <AbaMix
            mix={mixQuery.data}
            carregando={mixQuery.isLoading}
            erro={erroDaAba(mixQuery)}
            onTentar={() => void mixQuery.refetch()}
            onVerSugestao={acoes.verSugestao}
            parecidos={leitura?.parecidos ?? null}
            onIncluir={acoes.emitePedido ? incluirNoPedido : null}
          />
        )}

        {aba === 'trade' && !!produtoSugeridoId && (
          <AvisoRupturaDoPush
            ocorrencia={tradeQuery.data?.ocorrencias.find((o) => o.tipo === 'RUPTURA' && o.produto?.id === produtoSugeridoId) ?? null}
            estado={estadoDoAvisoRuptura(tradeQuery, abertoEm)}
            erro={tradeQuery.data?.doCache ? 'rede' : erroDaAba(tradeQuery)}
            onTentar={() => void tradeQuery.refetch()}
            onIncluir={acoes.emitePedido ? incluirNoPedido : null}
          />
        )}
        {aba === 'trade' && (
          <AbaTrade
            dados={tradeQuery.data}
            carregando={tradeQuery.isLoading}
            erro={erroDaAba(tradeQuery)}
            onTentar={() => void tradeQuery.refetch()}
            onIncluir={acoes.emitePedido ? incluirNoPedido : null}
            onEmitirReposicao={acoes.emitePedido ? emitirReposicao : null}
          />
        )}
        {aba === 'assistente' && <AbaAssistente fantasia={cliente.fantasia} onPerguntar={(pergunta) => navigation.navigate('Assistente', { cliente, pergunta })} />}
      </ScrollView>

      <View style={[s.rodape, { paddingBottom: Math.max(insets.bottom, espaco.md) }]}>
        {acoes.emitePedido && (!cadastroPendente || orcamentoPendente) && (
          <Pressable
            style={({ pressed }) => [s.botaoPri, pressed && { backgroundColor: cores.primariaEscura }]}
            onPress={cadastroPendente ? acoes.iniciarOrcamento : acoes.iniciarPedido}
            accessibilityRole="button"
            accessibilityHint={acoes.dicaIniciar ?? undefined}
          >
            <MaterialCommunityIcons name="plus" size={20} color={cores.onPrimaria} />
            <Text style={s.botaoPriTexto}>{cadastroPendente ? 'Salvar orçamento' : 'Iniciar pedido'}</Text>
          </Pressable>
        )}
        {!!cadastroPendente && (
          <Pressable onPress={() => navigation.navigate('ClienteNovoAcompanhar', { id: cadastroPendente.id })} accessibilityRole="button">
            <Text style={s.dica}>
              {orcamentoPendente
                ? 'Cliente novo aguardando aprovação: por enquanto, só orçamento; o pedido libera quando aprovar. Toque para acompanhar o cadastro.'
                : 'Cliente novo aguardando aprovação: o pedido libera quando aprovar. Toque para acompanhar o cadastro.'}
            </Text>
          </Pressable>
        )}
        {!!acoes.dicaIniciar && <Text style={s.dica}>{acoes.dicaIniciar}</Text>}
        <View style={s.botoes}>
          {!!acoes.pedidoPorFoto && (!cadastroPendente || orcamentoPendente) && (
            <Pressable style={({ pressed }) => [s.botaoSec, s.botaoFoto, pressed && { opacity: 0.85 }]} onPress={acoes.pedidoPorFoto} accessibilityRole="button" accessibilityHint={acoes.dicaPorFoto ?? undefined}>
              <MaterialCommunityIcons name="camera-outline" size={18} color={cores.primariaEscura} />
              <Text style={[s.botaoSecTexto, { color: cores.primariaEscura }]}>Pedido por foto</Text>
            </Pressable>
          )}
          {/* Não venda é de quem emite pedido (a API recusa para quem só aprova, docs/206). */}
          {acoes.emitePedido && (
            <Pressable style={({ pressed }) => [s.botaoSec, pressed && { opacity: 0.85 }]} onPress={acoes.registrarNaoVenda} accessibilityRole="button">
              <Text style={s.botaoSecTexto}>Registrar não venda</Text>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

/** AAAA-MM-DD → DD/MM/AAAA (data pura, sem fuso). */
function dataBr(data: string): string {
  const [ano, mes, dia] = data.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

/** "há 11 dias", "há 3 meses", "7 anos" (cliente desde). */
function haQuanto(data: string, hoje: string, desde: boolean): string {
  const dias = Math.round((Date.parse(hoje) - Date.parse(data.slice(0, 10))) / 86400000);
  if (dias < 0) return '';
  if (dias === 0) return 'hoje';
  const meses = Math.floor(dias / 30.44);
  const anos = Math.floor(dias / 365.25);
  const texto = anos >= 1 ? `${anos} ${anos === 1 ? 'ano' : 'anos'}` : meses >= 1 ? `${meses} ${meses === 1 ? 'mês' : 'meses'}` : `${dias} ${dias === 1 ? 'dia' : 'dias'}`;
  return desde ? texto : `há ${texto}`;
}

function BotaoTopo({ icone, rotulo, onPress }: { icone: keyof typeof MaterialCommunityIcons.glyphMap; rotulo: string; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [s.botaoTopo, pressed && { backgroundColor: cores.ticketChipBorda }]} onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityLabel={rotulo}>
      <MaterialCommunityIcons name={icone} size={22} color={cores.ticketTexto} />
    </Pressable>
  );
}

const COR_TOM = { alta: cores.sucessoTexto, queda: cores.erroTexto, neutro: cores.textoSecundario } as const;

function Kpi({ valor, rotulo, sub, cor, subCor }: { valor: string; rotulo: string; sub?: string; cor?: string; subCor?: string }) {
  return (
    <View style={s.kpi}>
      <Text style={s.kpiRotulo}>{rotulo}</Text>
      <Text style={[s.kpiValor, cor ? { color: cor } : null]} numberOfLines={1} adjustsFontSizeToFit>
        {valor}
      </Text>
      {!!sub && <Text style={[s.kpiSub, subCor ? { color: subCor } : null]}>{sub}</Text>}
    </View>
  );
}

function PedidoApp({
  pedido: p,
  aberto,
  onAlternar,
  onAcompanhar,
  onDuplicar,
  onRepetir,
  duplicando,
}: {
  pedido: PedidoVenda;
  aberto: boolean;
  onAlternar: () => void;
  onAcompanhar: () => void;
  onDuplicar?: () => void;
  onRepetir?: () => void;
  duplicando?: boolean;
}) {
  const status = STATUS_PEDIDO_VENDA[p.status];
  const selo = seloErp(p.erp) ?? status;
  const qtd = p.total_itens ?? p.itens?.length ?? 0;
  return (
    <View style={s.cartaoPedido}>
      <Pressable style={({ pressed }) => [s.pedido, pressed && { opacity: 0.8 }]} onPress={onAlternar} accessibilityRole="button" accessibilityState={{ expanded: aberto }} accessibilityHint="Mostra os itens">
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={{ flexDirection: 'row', gap: espaco.sm, alignItems: 'baseline' }}>
            <Text style={[s.pedidoTitulo, { flex: 1 }]} numberOfLines={1}>
              {p.erp?.numero_pedido ? `Pedido ${p.erp.numero_pedido}` : 'Emitido no app'}
            </Text>
            <Text style={s.pedidoValor}>{formatarMoeda(p.total)}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: espaco.sm, alignItems: 'center' }}>
            <Text style={[s.pedidoSub, { flex: 1 }]}>{`${new Date(p.created_at).toLocaleDateString('pt-BR')} · ${qtd} ${qtd === 1 ? 'item' : 'itens'}`}</Text>
            <View style={[s.tag, { backgroundColor: selo.fundo }]}>
              <Text style={[s.tagTexto, { color: selo.cor }]}>{selo.label}</Text>
            </View>
          </View>
        </View>
      </Pressable>
      {aberto && (
        <View style={s.itens}>
          {(p.itens ?? []).map((i) => (
            <View key={i.id} style={s.item}>
              <Text style={s.itemQtd}>{paraCampo(i.quantidade)} un</Text>
              <Text style={s.itemNome} numberOfLines={2}>
                {i.produto?.descricao ?? '—'}
              </Text>
              <Text style={s.itemValor}>{formatarMoeda(i.subtotal)}</Text>
            </View>
          ))}
          {!!onRepetir && (
            <Pressable style={({ pressed }) => [s.pedidoBotao, s.pedidoBotaoSec, s.repetir, pressed && { opacity: 0.85 }]} onPress={onRepetir} accessibilityRole="button" accessibilityHint="Abre um pedido novo com estes itens. Funciona sem internet.">
              <Text style={s.pedidoBotaoSecTexto}>Repetir este pedido</Text>
            </Pressable>
          )}
        </View>
      )}
      <View style={s.pedidoBotoes}>
        <Pressable style={({ pressed }) => [s.pedidoBotao, s.pedidoBotaoSec, pressed && { opacity: 0.85 }]} onPress={onAcompanhar} accessibilityRole="button">
          <Text style={s.pedidoBotaoSecTexto}>Acompanhar</Text>
        </Pressable>
        {!!onDuplicar && (
          <Pressable style={({ pressed }) => [s.pedidoBotao, s.pedidoBotaoDup, pressed && { opacity: 0.85 }]} onPress={onDuplicar} disabled={duplicando} accessibilityRole="button">
            {duplicando ? <ActivityIndicator color={cores.primariaEscura} /> : <Text style={s.pedidoBotaoDupTexto}>Duplicar pedido</Text>}
          </Pressable>
        )}
      </View>
    </View>
  );
}

function PedidoErp({ pedido: p, aberto, onAlternar, primeiro }: { pedido: PedidoLoja; aberto: boolean; onAlternar: () => void; primeiro?: boolean }) {
  return (
    <View style={[!primeiro && s.divisor]}>
      <Pressable style={({ pressed }) => [s.pedidoErp, pressed && { backgroundColor: cores.fundo }]} onPress={onAlternar} accessibilityRole="button" accessibilityState={{ expanded: aberto }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.pedidoData}>{diaMes(p.data_pedido)}</Text>
          <Text style={s.pedidoSub} numberOfLines={1}>
            Faturado · {p.numero_nf ? `NF ${p.numero_nf}` : `pedido ${p.numero_pedido}`}
            {p.entregue_em ? ` · entregue em ${diaMesInstante(p.entregue_em)}` : ''}
          </Text>
        </View>
        <Etiqueta nivel={p.status === 'ENTREGUE' ? 'info' : p.status === 'ATRASADO' ? 'impede' : 'avisa'}>{STATUS_ERP[p.status]}</Etiqueta>
      </Pressable>
      {!!p.reposicao && <ReposicaoDoPedido reposicao={p.reposicao} aberto={aberto} />}
      {aberto && (
        <View style={s.itens}>
          {p.itens.map((i) => (
            <View key={i.id} style={s.item}>
              <Text style={s.itemQtd}>{paraCampo(i.quantidade)} un</Text>
              <Text style={s.itemNome} numberOfLines={2}>
                {i.descricao_produto}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

// Reposição do promotor depois da entrega (docs/173 §2, protótipo tela 12): o vendedor vê se a
// mercadoria chegou à gôndola. Aberto, mostra a foto e o que não deu para repor.
function ReposicaoDoPedido({ reposicao: r, aberto }: { reposicao: NonNullable<PedidoLoja['reposicao']>; aberto: boolean }) {
  const selo = seloReposicaoDoPedido(r);
  const base = String(apiClient.defaults.baseURL ?? '').replace(/\/$/, '');
  return (
    <View style={s.reposicao}>
      <View style={s.chips}>
        <Etiqueta nivel={selo.nivel}>{selo.texto}</Etiqueta>
        {r.status === 'CONCLUIDA' && r.total > 0 && <Text style={s.pedidoSub}>{`${r.repostos} de ${r.total} repostos`}</Text>}
      </View>
      {aberto && r.tem_foto && <ImagemAutenticada uri={`${base}/reposicoes/${r.id}/foto`} style={s.reposicaoFoto} />}
      {aberto &&
        r.nao_repostos.map((i) => (
          <Text key={i.descricao} style={s.reposicaoNaoDeu}>
            {i.descricao}: não deu, {i.motivo.toLowerCase()}
          </Text>
        ))}
    </View>
  );
}

function AtalhoFinanceiro({ atalho, onPress }: { atalho: ReturnType<typeof atalhoFinanceiro>; onPress: () => void }) {
  return (
    <Pressable
      style={({ pressed }) => [s.atalhoFin, atalho.temVencido && s.atalhoFinVencido, pressed && { opacity: 0.85 }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Financeiro: ${atalho.texto}. Ver títulos`}
    >
      <View style={[s.atalhoFinIcone, atalho.temVencido && { backgroundColor: cores.erroTexto }]}>
        <MaterialCommunityIcons name="cash-multiple" size={22} color={cores.onPrimaria} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[s.atalhoFinTitulo, atalho.temVencido && { color: cores.erroTexto }]}>Financeiro</Text>
        <Text style={s.atalhoFinSub}>{atalho.texto}</Text>
      </View>
      <Text style={s.atalhoFinAcao}>Ver títulos</Text>
      <MaterialCommunityIcons name="chevron-right" size={20} color={cores.textoSecundario} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  atalhoFin: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, borderRadius: raio.md + 2, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda },
  atalhoFinVencido: { backgroundColor: cores.erroFundo, borderColor: cores.erroBorda },
  atalhoFinIcone: { width: 40, height: 40, borderRadius: raio.md, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center' },
  atalhoFinTitulo: { ...tipografia.destaque, color: cores.texto },
  atalhoFinSub: { fontSize: 12, color: cores.textoSecundario },
  atalhoFinAcao: { ...tipografia.legenda, color: cores.primaria },
  reposicao: { paddingHorizontal: espaco.lg, paddingBottom: espaco.sm, gap: espaco.xs },
  reposicaoFoto: { width: 120, height: 120, borderRadius: raio.md },
  reposicaoNaoDeu: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.erroTexto },
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { backgroundColor: cores.primaria, paddingHorizontal: espaco.lg, paddingBottom: espaco.md, gap: espaco.sm },
  barra: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs, marginLeft: -espaco.sm },
  botaoTopo: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.ticketChip },
  quem: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  iniciais: { width: 48, height: 48, borderRadius: 24, backgroundColor: cores.primariaMedia, alignItems: 'center', justifyContent: 'center' },
  iniciaisTexto: { color: cores.primariaTexto, fontWeight: '800', fontSize: 17 },
  nome: { ...tipografia.titulo, fontSize: 19, color: cores.onPrimaria },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.primariaMedia },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  responsavel: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: cores.primariaEscura, borderRadius: raio.pill, paddingHorizontal: espaco.sm, paddingVertical: 4 },
  responsavelTexto: { ...tipografia.destaque, fontSize: 13, color: cores.onPrimaria, flexShrink: 1 },
  abas: { backgroundColor: cores.fundoCard, borderBottomWidth: 1, borderBottomColor: cores.borda },
  abasConteudo: { flexGrow: 1, paddingHorizontal: espaco.sm },
  aba: { flexGrow: 1, alignItems: 'center', paddingHorizontal: espaco.md, paddingTop: espaco.md, paddingBottom: espaco.sm, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  abaMarcada: { borderBottomColor: cores.primaria },
  abaTexto: { ...tipografia.legenda, fontSize: 13.5, color: cores.textoSecundario },
  abaTextoMarcado: { color: cores.primaria, fontWeight: '800' },
  conteudo: { padding: espaco.lg, gap: espaco.md, paddingBottom: espaco.xl },
  sugestao: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, borderRadius: raio.md + 2, backgroundColor: cores.primariaClara, borderWidth: 1, borderColor: cores.primariaBorda },
  sugestaoIcone: { width: 40, height: 40, borderRadius: raio.md, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center' },
  sugestaoTitulo: { ...tipografia.destaque, color: cores.primariaTexto },
  sugestaoSub: { fontSize: 12, color: cores.textoSecundario },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  kpi: { flexBasis: '46%', flexGrow: 1, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: 10 },
  kpiRotulo: { fontSize: 12, color: cores.textoSecundario },
  kpiValor: { fontSize: 17, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  kpiSub: { fontSize: 11, color: cores.textoSecundario },
  filtros: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  filtro: { paddingHorizontal: espaco.md, height: 34, justifyContent: 'center', borderRadius: raio.pill, borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard },
  filtroMarcado: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  filtroTexto: { ...tipografia.legenda, fontSize: 13, color: cores.texto },
  lista: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, overflow: 'hidden' },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  cartaoPedido: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md + 2, padding: espaco.md, gap: espaco.sm },
  pedido: { flexDirection: 'row', alignItems: 'center' },
  pedidoTitulo: { ...tipografia.destaque, color: cores.texto },
  pedidoErp: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.md },
  pedidoData: { ...tipografia.destaque, fontSize: 14, color: cores.texto, fontVariant: ['tabular-nums'] },
  pedidoSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  pedidoValor: { ...tipografia.destaque, color: cores.texto, fontVariant: ['tabular-nums'] },
  pedidoBotoes: { flexDirection: 'row', gap: espaco.sm },
  pedidoBotao: { flex: 1, height: 40, borderRadius: raio.sm + 2, alignItems: 'center', justifyContent: 'center' },
  pedidoBotaoSec: { borderWidth: 1, borderColor: cores.bordaForte },
  pedidoBotaoSecTexto: { fontSize: 13, fontWeight: '700', color: cores.texto },
  pedidoBotaoDup: { backgroundColor: cores.primariaClara },
  repetir: { flex: 0, alignSelf: 'stretch', marginTop: espaco.sm },
  pedidoBotaoDupTexto: { fontSize: 13, fontWeight: '700', color: cores.primariaEscura },
  tag: { paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  tagTexto: { fontSize: 11, fontWeight: '700' },
  itens: { paddingHorizontal: espaco.xs, paddingBottom: espaco.xs, gap: 6 },
  item: { flexDirection: 'row', gap: espaco.md, alignItems: 'baseline' },
  itemQtd: { minWidth: 56, fontSize: 13, fontWeight: '800', color: cores.primaria, fontVariant: ['tabular-nums'] },
  itemNome: { flex: 1, fontSize: 13, color: cores.texto },
  itemValor: { fontSize: 12.5, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  recado: { backgroundColor: cores.acentoClaro, borderWidth: 1, borderColor: cores.acentoBorda, borderRadius: raio.md, padding: espaco.md, gap: 2 },
  recadoRotulo: { ...tipografia.rotulo, fontSize: 11, color: cores.acentoTexto },
  recadoTexto: { ...tipografia.corpoSecundario, color: cores.acentoTexto, lineHeight: 19 },
  acaoContato: { width: 40, height: 40, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, alignItems: 'center', justifyContent: 'center' },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.lg, textAlign: 'center' },
  rodape: { backgroundColor: cores.fundoCard, borderTopWidth: 1, borderTopColor: cores.borda, paddingHorizontal: espaco.lg, paddingTop: espaco.md, gap: espaco.sm },
  botaoPri: { height: 52, borderRadius: raio.md + 2, backgroundColor: cores.primaria, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm },
  botaoPriTexto: { ...tipografia.botao, fontSize: 16, color: cores.onPrimaria },
  botoes: { flexDirection: 'row', gap: espaco.sm },
  botaoSec: { flex: 1, height: 46, borderRadius: raio.md, borderWidth: 1, borderColor: cores.bordaForte, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  botaoFoto: { borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara },
  botaoSecTexto: { fontSize: 14, fontWeight: '700', color: cores.texto },
  dica: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, textAlign: 'center' },
});
