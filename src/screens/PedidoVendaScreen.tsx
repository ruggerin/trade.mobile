import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Share,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEspacoInferior } from '../lib/useEspacoInferior';
import {
  acaoPedidoVenda,
  atualizarPedidoVenda,
  buscarPedidoVenda,
  buscarUltimaCompra,
  criarPedidoVenda,
  type PedidoVendaDetailResponse,
  type UltimaCompra,
} from '../lib/api/pedidosVenda';
import { buscarPedidoIntegracaoErp, buscarPedidoSemVisitaPermitido, buscarPedidoVendaOffline } from '../lib/api/parametros';
import { listarPontosVenda } from '../lib/api/pontosVenda';
import { buscarCondicoesPagamento, type CondicoesPagamento } from '../lib/api/condicoesPagamento';
import { buscarProdutosParaPedido } from '../lib/api/produtosAuditoria';
import { avisoDoItem, avisoDoPagamento, cobrancasDoPlano, embalagemInicial, emUnidades } from '../lib/condicoesVenda';
import { useAuth } from '../lib/auth/AuthContext';
import { ehErroDeRede } from '../lib/db/database';
import { criarPedidoLocal } from '../lib/db/filaPedidosVenda';
import { processarFilaEnvio } from '../lib/filaEnvio';
import { estaOnline } from '../lib/network';
import { gerarUuidLocal } from '../lib/uuid';
import {
  formatarMoeda,
  haQuantoTempo,
  itensParaRepetir,
  mensagemErroPedido,
  textoDoPedidoParaCliente,
  numeroDigitado,
  paraCampo,
  precoMinimo,
  seloErp,
  STATUS_PEDIDO_VENDA,
} from '../lib/pedidoVenda';
import { mascararMoeda, numeroParaMoeda } from '../lib/mascaraMoeda';
import { useDebounce } from '../lib/useDebounce';
import type { EmbalagemProduto, PedidoVenda, ProdutoCatalogo } from '../types/api';
import { cores, espaco, raio, sombraCard, sombraFlutuante, tipografia } from '../theme';

// Registrada em PedidosStack (aba "Pedidos") e também em PontosVendaStack/AgendaStack, pra abrir
// de dentro da visita sem navegação cross-tab — mesmo padrão de VisitaDetalheScreen.
export type PedidoVendaParams = {
  // Presente = abre um pedido existente; ausente = pedido novo.
  pedidoId?: string;
  // Pedido novo a partir da visita já nasce com a loja (e a visita, se já sincronizou).
  pontoVenda?: { id: string; fantasia: string };
  visitaServidorId?: string | null;
  // Visita deste aparelho: com o check-in ainda sem sinal, o pedido na fila espera ele subir.
  visitaLocalId?: string | null;
};
type Props = NativeStackScreenProps<{ PedidoVenda: PedidoVendaParams | undefined }, 'PedidoVenda'>;

interface LinhaItem {
  produtoId: string;
  descricao: string;
  codigo: string | null;
  precoTabela: number;
  descontoMaximoPct: number | null;
  // Na embalagem escolhida ("2" caixas); a API recebe em unidade (docs/120).
  quantidade: string;
  preco: string;
  embalagens: EmbalagemProduto[];
  embalagem: string | null;
  fator: number;
  multiplo: number | null;
  aceitaFracao: boolean | null;
  estoque: number | null;
}

// Sem dado comercial (pedido aberto do servidor, última compra): unidade, sem regra.
const SEM_DADOS_DE_VENDA = { embalagens: [], embalagem: null, fator: 1, multiplo: null, aceitaFracao: null, estoque: null };

function unidadesDaLinha(l: LinhaItem): number {
  return emUnidades(numeroDigitado(l.quantidade), l.fator);
}

function linhasDoPedido(pedido: PedidoVenda): LinhaItem[] {
  return (pedido.itens ?? []).map((i) => ({
    produtoId: i.produto?.id ?? '',
    descricao: i.produto?.descricao ?? '—',
    codigo: i.produto?.codigo_externo ?? i.produto?.codigo_barras ?? null,
    // Snapshot do pedido — o servidor revalida contra o catálogo atual no envio.
    precoTabela: i.preco_tabela,
    descontoMaximoPct: i.desconto_maximo_pct,
    ...SEM_DADOS_DE_VENDA,
    embalagem: i.codigo_barras_embalagem ?? null,
    fator: i.fator_embalagem && i.fator_embalagem > 0 ? i.fator_embalagem : 1,
    quantidade: paraCampo(i.fator_embalagem && i.fator_embalagem > 0 ? i.quantidade / i.fator_embalagem : i.quantidade),
    preco: numeroParaMoeda(i.preco),
  }));
}

// docs/38-PEDIDO-VENDEDOR.md §8 — o vendedor monta o pedido (produto, quantidade, preço). Preço
// abaixo de tabela × (1 − desconto máximo) não trava a digitação: o botão vira "Solicitar
// autorização" e o pedido vai pra fila de quem aprova. Online na v1 (sem fila offline).
export function PedidoVendaScreen({ route, navigation }: Props) {
  const params = route.params ?? {};
  const insets = useSafeAreaInsets();
  // Dentro das abas a barra já cuida da área segura de baixo (ver useEspacoInferior).
  const espacoInferior = useEspacoInferior();
  const queryClient = useQueryClient();
  const [pedidoId, setPedidoId] = useState<string | undefined>(params.pedidoId);
  const [pontoVenda, setPontoVenda] = useState(params.pontoVenda ?? null);
  const [linhas, setLinhas] = useState<LinhaItem[]>([]);
  const [observacao, setObservacao] = useState('');
  const [alterado, setAlterado] = useState(false);
  const [escolhendoProduto, setEscolhendoProduto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const { usuario } = useAuth();
  // Pedido novo nasce com um uuid do aparelho (docs/120): se a rede cair no meio, a fila reenvia
  // o mesmo pedido e o servidor devolve o que já existe, sem duplicar.
  const uuidAparelho = useRef(params.pedidoId ? null : gerarUuidLocal()).current;
  const offlineQuery = useQuery({ queryKey: ['pedido-venda-offline'], queryFn: buscarPedidoVendaOffline });
  // Plano e cobrança (docs/120): null = padrão do cliente (o servidor preenche).
  const [planoId, setPlanoId] = useState<string | null>(null);
  const [cobrancaId, setCobrancaId] = useState<string | null>(null);
  const condicoesQuery = useQuery({ queryKey: ['condicoes-pagamento'], queryFn: buscarCondicoesPagamento, retry: false });
  const condicoes = condicoesQuery.data;
  // Crédito do cliente vem na carteira (cache offline).
  const carteiraQuery = useQuery({ queryKey: ['pontos-venda', 'carteira'], queryFn: () => listarPontosVenda() });
  const podeEnfileirar = (offlineQuery.data ?? false) && uuidAparelho !== null && !!usuario;

  const query = useQuery({
    queryKey: ['pedidos-venda', pedidoId],
    queryFn: () => buscarPedidoVenda(pedidoId!),
    enabled: !!pedidoId,
  });
  const pedido = query.data?.pedido_venda ?? null;
  // Pedido NOVO sem visita (solto, ou visita cujo check-in ainda não sincronizou) só com
  // PEDIDO_VENDA_SEM_VISITA_PERMITIDO ligado — o backend recusa de qualquer jeito.
  const semVisitaQuery = useQuery({
    queryKey: ['pedido-sem-visita-permitido'],
    queryFn: buscarPedidoSemVisitaPermitido,
    enabled: !params.pedidoId && !params.visitaServidorId,
  });
  // Fila do ERP ligada: produto sem código do ERP fica bloqueado na busca (docs/118 §7).
  const integracaoErpQuery = useQuery({ queryKey: ['pedido-integracao-erp'], queryFn: buscarPedidoIntegracaoErp });
  const exigeCodigoErp = integracaoErpQuery.data ?? false;
  const permissoes = query.data?.permissoes;
  // Pedido novo: oferece repetir a última compra do cliente (docs/120). Só online; sem rede some.
  const ultimaCompraQuery = useQuery({
    queryKey: ['ultima-compra', pontoVenda?.id],
    queryFn: () => buscarUltimaCompra(pontoVenda!.id),
    enabled: !pedidoId && !!pontoVenda,
    retry: false,
  });
  const editavel = !pedidoId || !!permissoes?.editar;

  // Carrega o estado do servidor na grade — só quando não há edição local pendente (senão um
  // refetch em segundo plano apagaria o que o vendedor está digitando).
  useEffect(() => {
    if (pedido && !alterado) {
      setLinhas(linhasDoPedido(pedido));
      setObservacao(pedido.observacao ?? '');
      setPlanoId(pedido.plano_pagamento?.id ?? null);
      setCobrancaId(pedido.cobranca?.id ?? null);
      if (pedido.ponto_venda) setPontoVenda({ id: pedido.ponto_venda.id, fantasia: pedido.ponto_venda.fantasia });
    }
  }, [pedido, alterado]);

  useEffect(() => {
    navigation.setOptions({ title: pedidoId ? 'Pedido' : 'Novo pedido' });
  }, [navigation, pedidoId]);

  const calculo = useMemo(() => {
    let total = 0;
    let abaixo = 0;
    let invalidos = 0;
    for (const l of linhas) {
      const q = unidadesDaLinha(l);
      const p = numeroDigitado(l.preco);
      if (!(q > 0) || !(p > 0)) {
        invalidos++;
        continue;
      }
      total += q * p;
      if (p < precoMinimo(l.precoTabela, l.descontoMaximoPct)) abaixo++;
    }
    return { total, abaixo, invalidos };
  }, [linhas]);

  function mudar(atualizar: (atual: LinhaItem[]) => LinhaItem[]) {
    setLinhas(atualizar);
    setAlterado(true);
    setErro(null);
  }

  function adicionarProduto(produto: ProdutoCatalogo) {
    setEscolhendoProduto(false);
    if (produto.preco_tabela === null || produto.preco_tabela === undefined) return;
    if (exigeCodigoErp && !produto.codigo_externo) return;
    const existente = linhas.findIndex((l) => l.produtoId === produto.id);
    if (existente >= 0) {
      // Produto repetido = soma 1 na linha existente (o backend recusa linha duplicada).
      mudar((atual) =>
        atual.map((l, i) =>
          i === existente ? { ...l, quantidade: paraCampo((numeroDigitado(l.quantidade) || 0) + 1) } : l,
        ),
      );
      return;
    }
    const embalagem = embalagemInicial(produto.embalagens);
    mudar((atual) => [
      ...atual,
      {
        produtoId: produto.id,
        descricao: produto.descricao,
        codigo: produto.codigo_externo ?? produto.codigo_barras ?? null,
        precoTabela: produto.preco_tabela!,
        descontoMaximoPct: produto.desconto_maximo_pct ?? null,
        quantidade: '1',
        preco: numeroParaMoeda(produto.preco_tabela!),
        embalagens: produto.embalagens ?? [],
        embalagem: embalagem?.codigo_barras ?? null,
        fator: embalagem && embalagem.fator > 0 ? embalagem.fator : 1,
        multiplo: produto.multiplo_venda ?? null,
        aceitaFracao: produto.aceita_fracao ?? null,
        estoque: produto.estoque_disponivel ?? null,
      },
    ]);
  }

  function aplicar(data: PedidoVendaDetailResponse) {
    queryClient.setQueryData(['pedidos-venda', data.pedido_venda.id], data);
    void queryClient.invalidateQueries({ queryKey: ['pedidos-venda-lista'] });
    setLinhas(linhasDoPedido(data.pedido_venda));
    setObservacao(data.pedido_venda.observacao ?? '');
    setAlterado(false);
    if (!pedidoId) {
      setPedidoId(data.pedido_venda.id);
      navigation.setParams({ pedidoId: data.pedido_venda.id });
    }
  }

  // Grava o que está na tela (se mudou) e devolve o id do pedido no servidor.
  async function salvar(): Promise<string> {
    const itens = linhas.map((l) => ({
      produto_uuid: l.produtoId,
      quantidade: unidadesDaLinha(l),
      preco: numeroDigitado(l.preco),
      ...(l.embalagem ? { codigo_barras_embalagem: l.embalagem } : {}),
    }));
    // Escolhido pelo vendedor; null = o padrão do cliente (o servidor preenche, também na edição).
    const pagamento = { plano_pagamento_uuid: planoId, cobranca_uuid: cobrancaId };
    if (!pedidoId) {
      const data = await criarPedidoVenda({
        ponto_venda_uuid: pontoVenda!.id,
        visita_uuid: params.visitaServidorId ?? null,
        observacao: observacao.trim() || null,
        itens,
        ...pagamento,
        ...(uuidAparelho ? { uuid_aparelho: uuidAparelho } : {}),
      });
      aplicar(data);
      return data.pedido_venda.id;
    }
    if (alterado) {
      aplicar(await atualizarPedidoVenda(pedidoId, { observacao: observacao.trim() || null, itens, ...pagamento }));
    }
    return pedidoId;
  }

  function validar(): boolean {
    if (!pontoVenda) {
      setErro('Escolha a loja do pedido.');
      return false;
    }
    if (linhas.length === 0) {
      setErro('Adicione pelo menos um produto.');
      return false;
    }
    if (calculo.invalidos > 0) {
      setErro('Confira quantidade e preço — precisam ser maiores que zero.');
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
    } finally {
      setSalvando(false);
    }
  }

  function salvarRascunho() {
    if (!validar()) return;
    void executar(async () => {
      await salvar();
      Alert.alert('Rascunho salvo', 'Você pode continuar depois pela aba Pedidos.');
    }, 'Não foi possível salvar o pedido.');
  }

  // Sem internet (PEDIDO_VENDA_OFFLINE): grava no aparelho e a fila de envio manda depois.
  async function enfileirar() {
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
    });
    void queryClient.invalidateQueries({ queryKey: ['pedidos-venda-fila'] });
    void processarFilaEnvio(usuario!.id).catch(() => {});
    Alert.alert('Pedido na fila', 'Sem internet agora. O pedido fica salvo no aparelho e é enviado sozinho quando a rede voltar.');
    navigation.goBack();
  }

  function enviar() {
    if (!validar()) return;
    const confirmar = () =>
      void executar(async () => {
        // Já sabe que está sem rede: nem tenta. Só quando o servidor ainda não tem edição desta tela
        // por gravar (senão a fila mandaria a versão antiga).
        if (podeEnfileirar && (!pedidoId || !alterado) && !(await estaOnline())) {
          await enfileirar();
          return;
        }
        let id: string;
        try {
          id = await salvar();
        } catch (err) {
          if (podeEnfileirar && !pedidoId && ehErroDeRede(err)) return enfileirar();
          throw err;
        }
        let data: PedidoVendaDetailResponse;
        try {
          data = await acaoPedidoVenda(id, 'enviar');
        } catch (err) {
          // O servidor já tem o pedido como está na tela: a fila repete o "enviar" pelo mesmo uuid.
          if (podeEnfileirar && ehErroDeRede(err)) return enfileirar();
          throw err;
        }
        aplicar(data);
        Alert.alert(
          data.pedido_venda.status === 'PENDENTE_AUTORIZACAO' ? 'Autorização solicitada' : 'Pedido enviado',
          data.pedido_venda.status === 'PENDENTE_AUTORIZACAO'
            ? 'O pedido tem preço abaixo do mínimo e foi para a fila de autorização. Você acompanha o status aqui.'
            : 'Nenhum item abaixo do mínimo — o pedido já está aprovado.',
        );
      }, 'Não foi possível enviar o pedido.');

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

  function cancelarPedido() {
    Alert.alert('Cancelar pedido?', 'Cancelamento é definitivo — para refazer, é um pedido novo.', [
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
      {
        text: 'Concluir',
        onPress: () => void executar(async () => aplicar(await acaoPedidoVenda(pedidoId!, 'concluir')), 'Não foi possível concluir.'),
      },
    ]);
  }

  if (pedidoId && query.isLoading) {
    return (
      <View style={styles.centro}>
        <ActivityIndicator size="large" color={cores.primaria} />
      </View>
    );
  }
  if (pedidoId && query.isError && !pedido) {
    return (
      <View style={styles.centro}>
        <Text style={styles.textoSecundario}>{mensagemErroPedido(query.error, 'Não foi possível carregar o pedido.')}</Text>
        <Pressable style={styles.botaoPrimario} onPress={() => void query.refetch()}>
          <Text style={styles.botaoPrimarioTexto}>Tentar novamente</Text>
        </Pressable>
      </View>
    );
  }

  if (!pedidoId && !params.visitaServidorId && semVisitaQuery.isSuccess && !semVisitaQuery.data) {
    return (
      <View style={styles.centro}>
        <MaterialCommunityIcons name="storefront-outline" size={40} color={cores.textoTerciario} />
        <Text style={[styles.textoCorpo, { textAlign: 'center' }]}>
          {params.pontoVenda
            ? 'O check-in desta visita ainda não chegou ao servidor. Assim que sincronizar, você consegue tirar o pedido.'
            : 'Sua empresa só permite tirar pedido durante uma visita. Faça check-in na loja e toque em "Tirar pedido".'}
        </Text>
        <Pressable style={styles.botaoPrimario} onPress={() => navigation.goBack()}>
          <Text style={styles.botaoPrimarioTexto}>Voltar</Text>
        </Pressable>
      </View>
    );
  }

  if (!pontoVenda) {
    return <EscolherLoja onEscolher={(pv) => setPontoVenda(pv)} />;
  }

  const status = pedido ? STATUS_PEDIDO_VENDA[pedido.status] : null;
  const erp = seloErp(pedido?.erp);
  const noErp = pedido?.erp?.situacao === 'RECEBIDO' || pedido?.erp?.situacao === 'IMPORTADO';
  const pedidoErp = pedido?.erp?.pedido;
  const mostrarEnviar = !pedidoId || !!permissoes?.enviar || (pedido?.status === 'APROVADO' && alterado);

  return (
    <KeyboardAvoidingView style={styles.container} behavior="padding">
      <ScrollView contentContainerStyle={styles.conteudo} keyboardShouldPersistTaps="handled">
        <View style={styles.cabecalho}>
          <View style={{ flex: 1 }}>
            <Text style={styles.loja} numberOfLines={1}>
              {pontoVenda.fantasia}
            </Text>
            <Text style={styles.textoSecundario}>
              {params.visitaServidorId || pedido?.visita_id ? 'Pedido da visita' : 'Pedido fora de visita'}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            {status && (
              <View style={[styles.chip, { backgroundColor: status.fundo }]}>
                <Text style={[styles.chipTexto, { color: status.cor }]}>{status.label}</Text>
              </View>
            )}
            {erp && (
              <View style={[styles.chip, { backgroundColor: erp.fundo }]}>
                <Text style={[styles.chipTexto, { color: erp.cor }]}>{erp.label}</Text>
              </View>
            )}
          </View>
        </View>

        <PagamentoDoPedido
          condicoes={condicoes}
          editavel={editavel}
          planoId={planoId}
          cobrancaId={cobrancaId}
          onPlano={(id) => {
            setPlanoId(id);
            // A cobrança escolhida que não aceita o plano novo volta para o padrão.
            if (id && cobrancaId && condicoes && !cobrancasDoPlano(condicoes.cobrancas, id).some((c) => c.id === cobrancaId)) {
              setCobrancaId(null);
            }
            setAlterado(true);
          }}
          onCobranca={(id) => {
            setCobrancaId(id);
            setAlterado(true);
          }}
          aviso={avisoDoPagamento(
            calculo.total,
            condicoes?.planos_pagamento.find((p) => p.id === planoId) ?? null,
            condicoes?.cobrancas.find((c) => c.id === cobrancaId) ?? null,
            carteiraQuery.data?.pontos_venda.find((p) => p.id === pontoVenda.id)?.credito?.disponivel,
          )}
          credito={carteiraQuery.data?.pontos_venda.find((p) => p.id === pontoVenda.id)?.credito ?? null}
        />

        {pedido?.erp?.situacao === 'ERRO' && (
          <Aviso icone="alert-circle-outline" cor={cores.erroTexto} fundo={cores.erroFundo}>
            {`O ERP recusou o pedido${pedido.erp.mensagem ? `: ${pedido.erp.mensagem}` : '.'} Corrija e envie de novo, ou fale com o escritório.`}
          </Aviso>
        )}
        {pedido?.erp?.situacao === 'AGUARDANDO' && (
          <Aviso icone="clock-outline" cor={cores.primaria} fundo={cores.primariaClara}>
            Pedido aprovado e na fila do ERP. Se precisar mudar algo, faça agora: depois que o ERP receber, a correção é feita lá.
          </Aviso>
        )}
        {noErp && pedido?.status !== 'CANCELADO' && (
          <Aviso icone="check-circle-outline" cor={cores.sucesso} fundo={cores.sucessoFundo}>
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
          <Aviso icone="clock-outline" cor={cores.acentoTexto} fundo={cores.acentoClaro}>
            Aguardando autorização de preço. O pedido não pode ser editado até alguém aprovar ou rejeitar.
          </Aviso>
        )}
        {pedido?.status === 'APROVADO' && editavel && !pedido.erp?.situacao && (
          <Aviso icone="information-outline" cor={cores.primaria} fundo={cores.primariaClara}>
            Pedido aprovado. Se você mudar algo, ele volta para rascunho e precisa ser enviado de novo.
          </Aviso>
        )}
        {erro && (
          <Aviso icone="alert-circle-outline" cor={cores.erroTexto} fundo={cores.erroFundo}>
            {erro}
          </Aviso>
        )}

        <Text style={styles.secaoLabel}>Itens</Text>
        {editavel && linhas.length === 0 && ultimaCompraQuery.data && (
          <RepetirUltimaCompra
            ultima={ultimaCompraQuery.data}
            exigeCodigoErp={exigeCodigoErp}
            onRepetir={(itens) =>
              mudar(() =>
                itens.map((i) => ({
                  produtoId: i.produto.id,
                  descricao: i.produto.descricao,
                  codigo: i.produto.codigo_externo ?? i.produto.codigo_barras ?? null,
                  precoTabela: i.produto.preco_tabela,
                  descontoMaximoPct: i.produto.desconto_maximo_pct,
                  quantidade: paraCampo(i.quantidade),
                  preco: numeroParaMoeda(i.produto.preco_tabela),
                  ...SEM_DADOS_DE_VENDA,
                })),
              )
            }
          />
        )}
        {linhas.length === 0 && <Text style={styles.textoSecundario}>Nenhum produto ainda.</Text>}
        {linhas.map((l, idx) => (
          <LinhaItemCard
            key={l.produtoId}
            linha={l}
            editavel={editavel}
            onMudar={(campo, valor) => mudar((atual) => atual.map((x, i) => (i === idx ? { ...x, [campo]: valor } : x)))}
            onEmbalagem={(e) =>
              mudar((atual) => atual.map((x, i) => (i === idx ? { ...x, embalagem: e.codigo_barras, fator: e.fator > 0 ? e.fator : 1 } : x)))
            }
            onRemover={() => mudar((atual) => atual.filter((_, i) => i !== idx))}
          />
        ))}
        {editavel && (
          <Pressable style={styles.botaoAdicionar} onPress={() => setEscolhendoProduto(true)}>
            <MaterialCommunityIcons name="plus" size={20} color={cores.primaria} />
            <Text style={styles.botaoAdicionarTexto}>Adicionar produto</Text>
          </Pressable>
        )}

        <Text style={styles.secaoLabel}>Observação</Text>
        {editavel ? (
          <TextInput
            style={[styles.input, styles.inputMultilinha]}
            placeholder="Ex.: entregar na segunda, falar com o gerente"
            value={observacao}
            onChangeText={(v) => {
              setObservacao(v);
              setAlterado(true);
            }}
            multiline
          />
        ) : (
          <Text style={styles.textoCorpo}>{observacao || '—'}</Text>
        )}

        {!!pedido?.historico?.length && (
          <>
            <Text style={styles.secaoLabel}>Histórico</Text>
            {pedido.historico.map((h) => (
              <View key={h.id} style={styles.historicoItem}>
                <Text style={styles.textoCorpo}>{h.descricao}</Text>
                <Text style={styles.textoSecundario}>
                  {new Date(h.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                  {h.usuario ? ` · ${h.usuario.nome}` : h.acao.includes('_ERP') ? ' · ERP' : ''}
                </Text>
                {h.motivo && h.acao !== 'MENSAGEM_ERP' && <Text style={styles.historicoMotivo}>Motivo: {h.motivo}</Text>}
              </View>
            ))}
          </>
        )}

        {/* Cópia para o cliente (docs/120): depois de enviado, pelo compartilhar do celular. */}
        {pedido && pedido.status !== 'RASCUNHO' && pedido.status !== 'CANCELADO' && (
          <Pressable
            style={styles.linkCompartilhar}
            onPress={() =>
              void Share.share({ message: textoDoPedidoParaCliente(pedido, usuario?.empresa?.nome_fantasia) }).catch(() => {})
            }
          >
            <MaterialCommunityIcons name="share-variant-outline" size={18} color={cores.primaria} />
            <Text style={styles.linkCompartilharTexto}>Enviar cópia ao cliente</Text>
          </Pressable>
        )}

        {pedidoId && permissoes?.cancelar && (
          <Pressable style={styles.linkPerigo} onPress={cancelarPedido} disabled={salvando}>
            <Text style={styles.linkPerigoTexto}>Cancelar pedido</Text>
          </Pressable>
        )}
      </ScrollView>

      <View style={[styles.rodape, { paddingBottom: Math.max(espacoInferior, espaco.md) }]}>
        <View style={styles.rodapeTotal}>
          <Text style={styles.textoSecundario}>
            {linhas.length} {linhas.length === 1 ? 'item' : 'itens'}
            {calculo.abaixo > 0 && editavel ? ` · ${calculo.abaixo} abaixo do mínimo` : ''}
          </Text>
          <Text style={styles.total}>{formatarMoeda(calculo.total)}</Text>
        </View>
        <View style={styles.rodapeBotoes}>
          {editavel && (
            <Pressable
              style={[styles.botaoSecundario, (salvando || (!!pedidoId && !alterado)) && styles.botaoDesabilitado]}
              onPress={salvarRascunho}
              disabled={salvando || (!!pedidoId && !alterado)}
            >
              <Text style={styles.botaoSecundarioTexto}>Salvar</Text>
            </Pressable>
          )}
          {editavel && mostrarEnviar && (
            <Pressable
              style={[styles.botaoPrimario, { flex: 1 }, calculo.abaixo > 0 && styles.botaoAcento, salvando && styles.botaoDesabilitado]}
              onPress={enviar}
              disabled={salvando}
            >
              {salvando ? (
                <ActivityIndicator color={cores.onPrimaria} />
              ) : (
                <Text style={styles.botaoPrimarioTexto}>{calculo.abaixo > 0 ? 'Solicitar autorização' : 'Enviar pedido'}</Text>
              )}
            </Pressable>
          )}
          {permissoes?.concluir && !alterado && (
            <Pressable style={[styles.botaoPrimario, { flex: 1 }, styles.botaoSucesso]} onPress={concluirPedido} disabled={salvando}>
              <Text style={styles.botaoPrimarioTexto}>Concluir pedido</Text>
            </Pressable>
          )}
        </View>
      </View>

      <EscolherProdutoModal
        exigeCodigoErp={exigeCodigoErp}
        visivel={escolhendoProduto}
        onFechar={() => setEscolhendoProduto(false)}
        onEscolher={adicionarProduto}
      />
    </KeyboardAvoidingView>
  );
}

function LinhaItemCard({
  linha,
  editavel,
  onMudar,
  onEmbalagem,
  onRemover,
}: {
  linha: LinhaItem;
  editavel: boolean;
  onMudar: (campo: 'quantidade' | 'preco', valor: string) => void;
  onEmbalagem: (embalagem: EmbalagemProduto) => void;
  onRemover: () => void;
}) {
  const minimo = precoMinimo(linha.precoTabela, linha.descontoMaximoPct);
  const preco = numeroDigitado(linha.preco);
  const quantidade = unidadesDaLinha(linha);
  const abaixo = preco > 0 && preco < minimo;
  const subtotal = quantidade > 0 && preco > 0 ? quantidade * preco : null;
  const aviso = avisoDoItem(quantidade, linha);
  const escolhida = linha.embalagens.find((e) => e.codigo_barras === linha.embalagem);
  const rotuloEmbalagem = escolhida?.unidade ?? (linha.fator > 1 ? `× ${paraCampo(linha.fator)}` : null);

  return (
    <View style={[styles.itemCard, abaixo && styles.itemCardAbaixo]}>
      <View style={styles.itemTopo}>
        <View style={{ flex: 1 }}>
          <Text style={styles.itemDescricao}>{linha.descricao}</Text>
          <Text style={styles.textoSecundario}>
            Tabela {formatarMoeda(linha.precoTabela)} · mínimo {formatarMoeda(minimo)}
            {linha.estoque !== null ? ` · estoque ${paraCampo(Math.max(0, linha.estoque))} un` : ''}
          </Text>
        </View>
        {editavel && (
          <Pressable onPress={onRemover} hitSlop={10}>
            <MaterialCommunityIcons name="close" size={20} color={cores.textoTerciario} />
          </Pressable>
        )}
      </View>
      {editavel && linha.embalagens.length > 1 && (
        <View style={styles.embalagens}>
          {linha.embalagens.map((e) => {
            const marcada = e.codigo_barras === linha.embalagem;
            return (
              <Pressable key={e.codigo_barras} style={[styles.embalagem, marcada && styles.embalagemMarcada]} onPress={() => onEmbalagem(e)}>
                <Text style={[styles.embalagemTexto, marcada && styles.embalagemTextoMarcada]}>
                  {e.unidade ?? e.descricao ?? e.codigo_barras}
                  {e.fator > 1 ? ` · ${paraCampo(e.fator)}` : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={styles.itemCampos}>
        <View style={{ flex: 1 }}>
          <Text style={styles.campoLabel}>Qtd.{rotuloEmbalagem ? ` (${rotuloEmbalagem})` : ''}</Text>
          {editavel ? (
            <TextInput
              style={styles.input}
              value={linha.quantidade}
              onChangeText={(v) => onMudar('quantidade', v)}
              keyboardType="decimal-pad"
              selectTextOnFocus
            />
          ) : (
            <Text style={styles.textoCorpo}>{linha.quantidade}</Text>
          )}
        </View>
        <View style={{ flex: 1.3 }}>
          <Text style={styles.campoLabel}>Preço (R$)</Text>
          {editavel ? (
            <TextInput
              style={[styles.input, abaixo && styles.inputAbaixo]}
              value={linha.preco}
              // Máscara de R$ (só dígitos, a vírgula anda sozinha) — numeroDigitado() já entende "1.234,56".
              onChangeText={(v) => onMudar('preco', mascararMoeda(v))}
              keyboardType="number-pad"
              selectTextOnFocus
            />
          ) : (
            <Text style={[styles.textoCorpo, abaixo && { color: cores.acentoTexto, fontWeight: '700' }]}>
              {formatarMoeda(preco)}
            </Text>
          )}
        </View>
        <View style={{ flex: 1.2, alignItems: 'flex-end' }}>
          <Text style={styles.campoLabel}>Subtotal</Text>
          <Text style={styles.itemSubtotal}>{formatarMoeda(subtotal)}</Text>
        </View>
      </View>
      {linha.fator > 1 && quantidade > 0 && (
        <Text style={styles.textoSecundario}>= {paraCampo(quantidade)} unidades</Text>
      )}
      {aviso && (
        <View style={styles.itemAviso}>
          <MaterialCommunityIcons name="alert-outline" size={14} color={cores.acentoTexto} />
          <Text style={styles.itemAvisoTexto}>{aviso}</Text>
        </View>
      )}
      {abaixo && (
        <View style={styles.itemAviso}>
          <MaterialCommunityIcons name="alert-outline" size={14} color={cores.acentoTexto} />
          <Text style={styles.itemAvisoTexto}>Abaixo do mínimo — vai precisar de autorização</Text>
        </View>
      )}
    </View>
  );
}

// Plano e cobrança do pedido (docs/120). Só aparece quando a empresa tem planos ou cobranças.
function PagamentoDoPedido({
  condicoes,
  editavel,
  planoId,
  cobrancaId,
  onPlano,
  onCobranca,
  aviso,
  credito,
}: {
  condicoes: CondicoesPagamento | undefined;
  editavel: boolean;
  planoId: string | null;
  cobrancaId: string | null;
  onPlano: (id: string | null) => void;
  onCobranca: (id: string | null) => void;
  aviso: string | null;
  credito: { disponivel: number | null; titulos_vencidos: number | null } | null;
}) {
  const planos = condicoes?.planos_pagamento ?? [];
  const cobrancas = cobrancasDoPlano(condicoes?.cobrancas ?? [], planoId);
  if (planos.length === 0 && cobrancas.length === 0 && !credito) return null;

  const Escolha = ({ id, rotulo, marcado, onPress }: { id: string; rotulo: string; marcado: boolean; onPress: () => void }) => (
    <Pressable key={id} style={[styles.embalagem, marcado && styles.embalagemMarcada]} onPress={onPress} disabled={!editavel}>
      <Text style={[styles.embalagemTexto, marcado && styles.embalagemTextoMarcada]}>{rotulo}</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: espaco.sm }}>
      {planos.length > 0 && (
        <>
          <Text style={styles.secaoLabel}>Plano de pagamento</Text>
          <View style={styles.embalagens}>
            <Escolha id="padrao" rotulo="Padrão do cliente" marcado={planoId === null} onPress={() => onPlano(null)} />
            {planos.map((p) => (
              <Escolha key={p.id} id={p.id} rotulo={p.descricao} marcado={p.id === planoId} onPress={() => onPlano(p.id)} />
            ))}
          </View>
        </>
      )}
      {cobrancas.length > 0 && (
        <>
          <Text style={styles.secaoLabel}>Cobrança</Text>
          <View style={styles.embalagens}>
            <Escolha id="padrao" rotulo="Padrão do cliente" marcado={cobrancaId === null} onPress={() => onCobranca(null)} />
            {cobrancas.map((c) => (
              <Escolha key={c.id} id={c.id} rotulo={c.descricao} marcado={c.id === cobrancaId} onPress={() => onCobranca(c.id)} />
            ))}
          </View>
        </>
      )}
      {credito && credito.disponivel !== null && (
        <Text style={styles.textoSecundario}>
          Crédito disponível {formatarMoeda(credito.disponivel)}
          {credito.titulos_vencidos ? ` · vencido ${formatarMoeda(credito.titulos_vencidos)}` : ''}
        </Text>
      )}
      {aviso && (
        <Aviso icone="alert-outline" cor={cores.acentoTexto} fundo={cores.acentoClaro}>
          {aviso}
        </Aviso>
      )}
    </View>
  );
}

function RepetirUltimaCompra({
  ultima,
  exigeCodigoErp,
  onRepetir,
}: {
  ultima: UltimaCompra;
  exigeCodigoErp: boolean;
  onRepetir: (itens: UltimaCompra['itens']) => void;
}) {
  const itens = itensParaRepetir(ultima, exigeCodigoErp);
  const fora = ultima.itens_fora + (ultima.itens.length - itens.length);
  const [ano, mes, dia] = ultima.data.split('-');
  return (
    <View style={styles.ultimaCompra}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.ultimaCompraTitulo}>
          Última compra · {dia}/{mes}/{ano}
          {ultima.numero_pedido ? ` · nº ${ultima.numero_pedido}` : ''}
        </Text>
        <Text style={styles.textoSecundario}>
          {itens.length} {itens.length === 1 ? 'item' : 'itens'} com o preço de hoje
          {fora > 0 ? ` · ${fora} fora de venda` : ''}
        </Text>
      </View>
      {itens.length > 0 && (
        <Pressable style={styles.ultimaCompraBotao} onPress={() => onRepetir(itens)}>
          <MaterialCommunityIcons name="repeat" size={18} color={cores.onPrimaria} />
          <Text style={styles.ultimaCompraBotaoTexto}>Repetir</Text>
        </Pressable>
      )}
    </View>
  );
}

function Aviso({
  icone,
  cor,
  fundo,
  children,
}: {
  icone: keyof typeof MaterialCommunityIcons.glyphMap;
  cor: string;
  fundo: string;
  children: ReactNode;
}) {
  return (
    <View style={[styles.aviso, { backgroundColor: fundo }]}>
      <MaterialCommunityIcons name={icone} size={18} color={cor} />
      <Text style={[styles.avisoTexto, { color: cor }]}>{children}</Text>
    </View>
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
    <View style={styles.container}>
      <View style={styles.conteudo}>
        <Text style={styles.secaoLabel}>Para qual loja é o pedido?</Text>
        <TextInput style={styles.input} placeholder="Buscar loja" value={busca} onChangeText={setBusca} autoFocus />
      </View>
      {query.isLoading ? (
        <ActivityIndicator style={{ marginTop: espaco.lg }} color={cores.primaria} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: espaco.lg }} keyboardShouldPersistTaps="handled">
          {(query.data?.pontos_venda ?? []).map((pv) => (
            <Pressable key={pv.id} style={styles.opcao} onPress={() => onEscolher({ id: pv.id, fantasia: pv.fantasia })}>
              <Text style={styles.itemDescricao}>{pv.fantasia}</Text>
              {!!pv.bairro && <Text style={styles.textoSecundario}>{pv.bairro}</Text>}
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

// Produto sem preço configurado aparece, mas bloqueado (decisão §10 pergunta 2) — o vendedor
// entende por que não consegue vender em vez de achar que o produto sumiu do catálogo.
function EscolherProdutoModal({
  visivel,
  onFechar,
  onEscolher,
  exigeCodigoErp,
}: {
  visivel: boolean;
  onFechar: () => void;
  onEscolher: (produto: ProdutoCatalogo) => void;
  exigeCodigoErp: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [busca, setBusca] = useState('');
  const buscaDebounced = useDebounce(busca, 300);
  const query = useQuery({
    queryKey: ['produtos-catalogo', 'pedido-venda', buscaDebounced],
    queryFn: () => buscarProdutosParaPedido(buscaDebounced),
    enabled: visivel,
  });

  return (
    <Modal visible={visivel} animationType="slide" onRequestClose={onFechar}>
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <View style={styles.modalCabecalho}>
          <Text style={styles.modalTitulo}>Adicionar produto</Text>
          <Pressable onPress={onFechar} hitSlop={10}>
            <MaterialCommunityIcons name="close" size={24} color={cores.texto} />
          </Pressable>
        </View>
        <View style={{ paddingHorizontal: espaco.lg }}>
          <TextInput
            style={styles.input}
            placeholder="Nome, código de barras ou código"
            value={busca}
            onChangeText={setBusca}
            autoFocus
          />
        </View>
        {query.isLoading ? (
          <ActivityIndicator style={{ marginTop: espaco.lg }} color={cores.primaria} />
        ) : (
          <ScrollView
            contentContainerStyle={{ padding: espaco.lg, paddingBottom: insets.bottom + espaco.lg }}
            keyboardShouldPersistTaps="handled"
          >
            {query.isError && <Text style={styles.textoSecundario}>{mensagemErroPedido(query.error, 'Erro ao buscar.')}</Text>}
            {query.data?.doCache && (
              <Text style={styles.textoSecundario}>
                Sem internet: catálogo salvo no aparelho
                {query.data.atualizadoEm ? `, atualizado ${haQuantoTempo(query.data.atualizadoEm)}` : ''}. O preço é
                conferido de novo no envio.
              </Text>
            )}
            {(query.data?.produtos ?? []).map((p) => {
              const semPreco = p.preco_tabela === null || p.preco_tabela === undefined;
              const semCodigo = exigeCodigoErp && !p.codigo_externo;
              const bloqueado = semPreco || semCodigo;
              return (
                <Pressable
                  key={p.id}
                  style={[styles.opcao, bloqueado && styles.opcaoBloqueada]}
                  onPress={() => !bloqueado && onEscolher(p)}
                  disabled={bloqueado}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemDescricao, bloqueado && { color: cores.textoTerciario }]}>{p.descricao}</Text>
                    <Text style={styles.textoSecundario}>{p.codigo_externo ?? p.codigo_barras ?? ''}</Text>
                  </View>
                  <Text style={bloqueado ? styles.semPreco : styles.precoOpcao}>
                    {semPreco ? 'Sem preço configurado' : semCodigo ? 'Sem código do ERP' : formatarMoeda(p.preco_tabela)}
                  </Text>
                </Pressable>
              );
            })}
            {query.isSuccess && (query.data?.produtos ?? []).length === 0 && (
              <Text style={styles.textoSecundario}>Nenhum produto encontrado.</Text>
            )}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { padding: espaco.lg, gap: espaco.sm },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: espaco.xl, gap: espaco.md },
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, marginBottom: espaco.sm },
  loja: { ...tipografia.subtitulo, color: cores.texto },
  chip: { borderRadius: raio.pill, paddingHorizontal: 10, paddingVertical: 4 },
  chipTexto: { ...tipografia.legenda },
  secaoLabel: { ...tipografia.rotulo, color: cores.textoSecundario, marginTop: espaco.md },
  textoSecundario: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  textoCorpo: { ...tipografia.corpo, color: cores.texto },
  aviso: { flexDirection: 'row', gap: espaco.sm, padding: espaco.md, borderRadius: raio.md, alignItems: 'flex-start' },
  avisoTexto: { ...tipografia.corpoSecundario, flex: 1 },
  input: {
    backgroundColor: cores.fundoCard,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.sm,
    paddingHorizontal: espaco.md,
    paddingVertical: 10,
    fontSize: 15,
    color: cores.texto,
  },
  inputMultilinha: { minHeight: 72, textAlignVertical: 'top' },
  inputAbaixo: { borderColor: cores.acento, backgroundColor: cores.acentoClaro },
  itemCard: {
    backgroundColor: cores.fundoCard,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
    padding: espaco.md,
    gap: espaco.sm,
    ...sombraCard,
  },
  itemCardAbaixo: { borderColor: cores.acentoBorda },
  itemTopo: { flexDirection: 'row', gap: espaco.sm },
  itemDescricao: { ...tipografia.destaque, color: cores.texto },
  itemCampos: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-end' },
  campoLabel: { ...tipografia.legenda, color: cores.textoSecundario, marginBottom: 2 },
  itemSubtotal: { ...tipografia.destaque, color: cores.texto, paddingVertical: 10 },
  itemAviso: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  itemAvisoTexto: { ...tipografia.legenda, color: cores.acentoTexto },
  botaoAdicionar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espaco.xs,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: cores.primariaBorda,
    borderRadius: raio.md,
    paddingVertical: espaco.md,
  },
  botaoAdicionarTexto: { ...tipografia.botao, color: cores.primaria },
  embalagens: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.xs },
  embalagem: {
    borderRadius: raio.pill,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.fundoCard,
    paddingHorizontal: espaco.md,
    paddingVertical: 6,
  },
  embalagemMarcada: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  embalagemTexto: { ...tipografia.legenda, color: cores.textoSecundario },
  embalagemTextoMarcada: { color: cores.onPrimaria },
  ultimaCompra: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.md,
    backgroundColor: cores.primariaClara,
    borderRadius: raio.md,
    padding: espaco.md,
  },
  ultimaCompraTitulo: { ...tipografia.destaque, color: cores.primariaEscura },
  ultimaCompraBotao: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.xs,
    backgroundColor: cores.primaria,
    borderRadius: raio.pill,
    paddingHorizontal: espaco.md,
    paddingVertical: espaco.sm,
  },
  ultimaCompraBotaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
  historicoItem: { borderLeftWidth: 2, borderLeftColor: cores.borda, paddingLeft: espaco.md, paddingVertical: 4 },
  historicoMotivo: { ...tipografia.corpoSecundario, color: cores.texto, marginTop: 2 },
  linkPerigo: { alignSelf: 'center', padding: espaco.md, marginTop: espaco.md },
  linkCompartilhar: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs, alignSelf: 'center', padding: espaco.md, marginTop: espaco.md },
  linkCompartilharTexto: { ...tipografia.botao, color: cores.primaria },
  linkPerigoTexto: { ...tipografia.botao, color: cores.erroTexto },
  rodape: {
    backgroundColor: cores.fundoCard,
    borderTopWidth: 1,
    borderTopColor: cores.borda,
    paddingHorizontal: espaco.lg,
    paddingTop: espaco.md,
    gap: espaco.sm,
    ...sombraFlutuante,
  },
  rodapeTotal: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  total: { ...tipografia.titulo, color: cores.texto },
  rodapeBotoes: { flexDirection: 'row', gap: espaco.sm },
  botaoPrimario: {
    backgroundColor: cores.primaria,
    borderRadius: raio.md,
    paddingVertical: 14,
    paddingHorizontal: espaco.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoAcento: { backgroundColor: cores.acentoEscuro },
  botaoSucesso: { backgroundColor: cores.sucesso },
  botaoPrimarioTexto: { ...tipografia.botao, color: cores.onPrimaria },
  botaoSecundario: {
    borderWidth: 1,
    borderColor: cores.primariaBorda,
    borderRadius: raio.md,
    paddingVertical: 14,
    paddingHorizontal: espaco.lg,
    alignItems: 'center',
  },
  botaoSecundarioTexto: { ...tipografia.botao, color: cores.primaria },
  botaoDesabilitado: { opacity: 0.5 },
  modalCabecalho: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: espaco.lg,
  },
  modalTitulo: { ...tipografia.titulo, color: cores.texto },
  opcao: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    backgroundColor: cores.fundoCard,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
    padding: espaco.md,
    marginBottom: espaco.sm,
  },
  opcaoBloqueada: { backgroundColor: cores.divisor },
  precoOpcao: { ...tipografia.destaque, color: cores.primaria },
  semPreco: { ...tipografia.legenda, color: cores.textoTerciario },
});
