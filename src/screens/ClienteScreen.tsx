import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useLayoutEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePedidosNaFila } from '../components/PedidosNaFila';
import { dataLocal } from '../lib/acompanhamentos';
import { buscarCondicoesPagamento } from '../lib/api/condicoesPagamento';
import { buscarPedidosLoja, type PedidoLoja } from '../lib/api/historicoLoja';
import { listarMinhasNaoVendas } from '../lib/api/naoVendas';
import { buscarPedidoSemVisitaPermitido } from '../lib/api/parametros';
import { listarMeusPedidosVenda } from '../lib/api/pedidosVenda';
import { buscarTitulosCliente } from '../lib/api/pontosVenda';
import { useAuth } from '../lib/auth/AuthContext';
import { SITUACAO_CLIENTE, situacaoDoCliente } from '../lib/carteira';
import { diaMes } from '../lib/pedidoLoja';
import { formatarMoeda, paraCampo, seloErp, STATUS_PEDIDO_VENDA } from '../lib/pedidoVenda';
import { indicadoresDoCliente } from '../lib/resumoVendedor';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import type { VendasStackParamList } from '../navigation/VendasStack';
import { cores, espaco, raio, tipografia } from '../theme';
import type { OrdemServico, PedidoVenda, PontoVenda } from '../types/api';
import { Aviso, Celula, Etiqueta, Grupo } from './pedidoVenda/ui';

export type ClienteParams = { cliente: PontoVenda; ordemServico?: OrdemServico };
type Props = NativeStackScreenProps<VendasStackParamList, 'Cliente'>;
type Aba = 'resumo' | 'financeiro' | 'pedidos' | 'cadastro';
type FiltroPedidos = 'todos' | 'app' | 'erp';

const ABAS: [Aba, string][] = [
  ['resumo', 'Resumo'],
  ['financeiro', 'Financeiro'],
  ['pedidos', 'Pedidos'],
  ['cadastro', 'Cadastro'],
];
const STATUS_ERP: Record<PedidoLoja['status'], string> = { A_CAMINHO: 'A caminho', ATRASADO: 'Atrasado', ENTREGUE: 'Entregue', PENDENTE: 'A caminho' };

// Ficha do cliente no modo vendas (docs/120, protótipo "Ficha do Cliente Horus"): dois caminhos —
// abrir a visita (check-in) ou emitir o pedido direto (quando a empresa ou o perfil permite pedido
// sem visita) — com o financeiro, o histórico de pedidos e o cadastro do ERP à mão. Só leitura.
export function ClienteScreen({ navigation, route }: Props) {
  const { cliente, ordemServico } = route.params;
  const insets = useSafeAreaInsets();
  const hoje = useMemo(() => dataLocal(new Date()), []);
  const ha90 = useMemo(() => dataLocal(new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)), []);
  const { usuario } = useAuth();
  const [aba, setAba] = useState<Aba>('resumo');
  const [filtro, setFiltro] = useState<FiltroPedidos>('todos');
  const [aberto, setAberto] = useState<string | null>(null);

  useLayoutEffect(() => navigation.setOptions({ headerShown: false }), [navigation]);

  const semVisitaQuery = useQuery({ queryKey: ['pedido-sem-visita-permitido', usuario?.id], queryFn: () => buscarPedidoSemVisitaPermitido(usuario) });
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
  // Títulos um a um (rota de títulos da integração). Sem acesso ou sem integração: fica o resumo do crédito.
  const titulosQuery = useQuery({ queryKey: ['titulos-cliente', cliente.id], queryFn: () => buscarTitulosCliente(cliente.id), retry: false, enabled: cliente.credito !== undefined });
  const titulos = titulosQuery.data?.titulos ?? [];
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(pedidosHojeQuery.refetch, naoVendasQuery.refetch, pedidosAppQuery.refetch, pedidosErpQuery.refetch, titulosQuery.refetch);
  const { pedidos: pedidosNaFila } = usePedidosNaFila();

  const naoVendas = (naoVendasQuery.data ?? []).filter((n) => n.ponto_venda?.id === cliente.id);
  const situacao =
    SITUACAO_CLIENTE[
      situacaoDoCliente(
        cliente.id,
        pedidosHojeQuery.data?.pedidos_venda ?? [],
        naoVendas.filter((n) => n.registrado_em && dataLocal(new Date(n.registrado_em)) === hoje),
        new Set(pedidosNaFila.map((p) => p.pontoVenda.id)),
      )
    ];
  const pedidosApp = pedidosAppQuery.data?.pedidos_venda ?? [];
  const pedidosErp = pedidosErpQuery.data ?? [];
  const ind = indicadoresDoCliente(pedidosApp, pedidosErp.map((p) => p.data_pedido), hoje);
  const credito = cliente.credito ?? null;
  const comercial = cliente.comercial;
  const condicoes = condicoesQuery.data;
  const nomePlano = (id: string | null | undefined) => (id ? condicoes?.planos_pagamento.find((p) => p.id === id)?.descricao : undefined);
  const nomeCobranca = (id: string | null | undefined) => (id ? condicoes?.cobrancas.find((c) => c.id === id)?.descricao : undefined);
  const nomeFilial = (id: string | null | undefined) => (id ? condicoes?.filiais?.find((f) => f.id === id)?.nome : undefined);
  const planosPermitidos = (comercial?.planos_permitidos ?? []).map(nomePlano).filter(Boolean).join(', ');
  // Empresa ou perfil sem pedido fora de visita: o pedido nasce dentro da visita (o servidor confere).
  const podeSemVisita = semVisitaQuery.data ?? false;

  const iniciais = cliente.fantasia
    .split(/\s+/)
    .filter((p) => /^[A-Za-zÀ-ú]/.test(p))
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
  const endereco = [[cliente.endereco, cliente.numero].filter(Boolean).join(', '), cliente.bairro, [cliente.cidade, cliente.uf].filter(Boolean).join('/')]
    .filter(Boolean)
    .join(' · ');

  // Itens do pedido antigo, no formato da "repetir última compra" (lib: linhasDaUltimaCompra).
  const repetir = (p: PedidoVenda) =>
    navigation.navigate('PedidoVenda', {
      pontoVenda: { id: cliente.id, fantasia: cliente.fantasia },
      repetirItens: (p.itens ?? [])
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
    });
  const abrirVisita = () => navigation.navigate('PontoVendaCheckin', { pontoVenda: cliente, ordemServico });
  const emitirPedido = () => navigation.navigate('PedidoVenda', { pontoVenda: { id: cliente.id, fantasia: cliente.fantasia } });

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

  function ligar() {
    if (!cliente.telefone) return Alert.alert('Sem telefone', 'O ERP não mandou telefone deste cliente.');
    void Linking.openURL(`tel:${cliente.telefone.replace(/[^\d+]/g, '')}`).catch(() => Alert.alert('Telefone', cliente.telefone!));
  }

  return (
    <View style={s.tela}>
      <StatusBar style="light" />
      <View style={[s.topo, { paddingTop: insets.top + espaco.xs }]}>
        <View style={s.barra}>
          <BotaoTopo icone="arrow-left" rotulo="Voltar" onPress={() => navigation.goBack()} />
          <View style={{ flex: 1 }} />
          <BotaoTopo icone="navigation-variant-outline" rotulo="Abrir navegação" onPress={navegar} />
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
              {[cliente.razao_social !== cliente.fantasia ? cliente.razao_social : null, cliente.codigo_externo ? `cód. ${cliente.codigo_externo}` : null].filter(Boolean).join(' · ')}
            </Text>
            {!!endereco && (
              <Text style={s.sub} numberOfLines={1}>
                {endereco}
              </Text>
            )}
          </View>
        </View>
        <View style={s.chips}>
          {comercial && <Chip texto={comercial.bloqueado ? 'Bloqueado no ERP' : 'Liberado'} tom={comercial.bloqueado ? 'erro' : 'ok'} />}
          <Chip texto={`Hoje: ${situacao.label}`} tom="ambar" />
          {ind.diasDesdeUltimaCompra !== null && <Chip texto={ind.diasDesdeUltimaCompra === 0 ? 'Comprou hoje' : `Última compra há ${ind.diasDesdeUltimaCompra} ${ind.diasDesdeUltimaCompra === 1 ? 'dia' : 'dias'}`} />}
        </View>
      </View>

      <View style={s.abas} accessibilityRole="tablist">
        {ABAS.map(([id, rotulo]) => (
          <Pressable key={id} style={[s.aba, aba === id && s.abaMarcada]} onPress={() => setAba(id)} accessibilityRole="tab" accessibilityState={{ selected: aba === id }}>
            <Text style={[s.abaTexto, aba === id && s.abaTextoMarcado]}>{rotulo}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={s.conteudo} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {aba === 'resumo' && (
          <>
            {comercial?.bloqueado && <Aviso nivel="impede" icone="lock-outline">{`Cliente bloqueado no ERP${comercial.motivo_bloqueio ? `: ${comercial.motivo_bloqueio}` : '.'}`}</Aviso>}
            <View style={s.kpis}>
              <Kpi valor={credito?.disponivel != null ? formatarMoeda(credito.disponivel) : '—'} rotulo="crédito disponível" />
              <Kpi
                valor={credito?.titulos_vencidos ? formatarMoeda(credito.titulos_vencidos) : 'Nenhum'}
                rotulo={credito?.titulos_vencidos_qtd ? `${credito.titulos_vencidos_qtd} ${credito.titulos_vencidos_qtd === 1 ? 'título vencido' : 'títulos vencidos'}` : 'título vencido'}
                alerta={!!credito?.titulos_vencidos}
              />
              <Kpi valor={ind.frequenciaDias !== null ? `a cada ${ind.frequenciaDias} dias` : '—'} rotulo="frequência de compra" />
              <Kpi valor={ind.ticketMedio !== null ? formatarMoeda(ind.ticketMedio) : '—'} rotulo="ticket médio (90 dias)" />
            </View>
            {pedidosApp[0] && (
              <Grupo titulo="Último pedido">
                <PedidoApp pedido={pedidosApp[0]} aberto={aberto === pedidosApp[0].id} onAlternar={() => setAberto(aberto === pedidosApp[0].id ? null : pedidosApp[0].id)} onAbrir={() => navigation.navigate('PedidoVenda', { pedidoId: pedidosApp[0].id })} onRepetir={() => repetir(pedidosApp[0])} primeiro />
              </Grupo>
            )}
            {comercial && (
              <Grupo titulo="Condições do cliente">
                <Celula primeira rotulo="Plano padrão" valor={nomePlano(comercial.plano_pagamento_padrao_id) ?? '—'} />
                <Celula rotulo="Cobrança padrão" valor={nomeCobranca(comercial.cobranca_padrao_id) ?? '—'} />
                {!!nomeFilial(comercial.filial_id) && <Celula rotulo="Filial que fatura" valor={nomeFilial(comercial.filial_id)} />}
              </Grupo>
            )}
            {naoVendas.length > 0 && (
              <Grupo titulo="Não vendas recentes">
                {naoVendas.slice(0, 3).map((n, i) => (
                  <Celula key={n.id} primeira={i === 0} rotulo={n.motivo?.descricao ?? 'Sem motivo'} valor={n.registrado_em ? new Date(n.registrado_em).toLocaleDateString('pt-BR') : ''} />
                ))}
              </Grupo>
            )}
          </>
        )}

        {aba === 'financeiro' && (
          <>
            {comercial?.bloqueado ? (
              <Aviso nivel="impede" icone="lock-outline">{`Bloqueado no ERP${comercial.motivo_bloqueio ? `: ${comercial.motivo_bloqueio}` : '.'}`}</Aviso>
            ) : credito ? (
              <Aviso nivel="ok">{`Liberado para vender. Atualizado pelo ERP em ${new Date(credito.atualizado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.`}</Aviso>
            ) : null}
            {credito ? (
              <Grupo titulo="Crédito">
                <CartaoCredito limite={credito.limite} disponivel={credito.disponivel} vencido={credito.titulos_vencidos} />
              </Grupo>
            ) : (
              <Text style={s.vazio}>O ERP ainda não mandou o crédito deste cliente.</Text>
            )}
            {credito && (
              <Grupo titulo={titulos.length ? `Títulos em aberto (${titulos.length})` : 'Títulos'}>
                {titulos.length > 0 ? (
                  titulos.map((t, i) => (
                    <Celula
                      key={t.codigo_externo}
                      primeira={i === 0}
                      rotulo={[t.documento ? `Doc. ${t.documento}` : t.codigo_externo, t.parcela ? `parcela ${t.parcela}` : null].filter(Boolean).join(' · ')}
                      sub={`${t.vencido ? 'Venceu em' : 'Vence em'} ${diaMes(t.vencimento)}/${t.vencimento.slice(0, 4)}${t.cobranca ? ` · ${t.cobranca}` : ''}`}
                      valor={formatarMoeda(t.valor)}
                      corValor={t.vencido ? cores.erroTexto : undefined}
                    />
                  ))
                ) : (
                  // Sem a lista do ERP (ainda não integrada): o resumo que vem com o crédito.
                  <Celula
                    primeira
                    rotulo="Vencidos"
                    sub={credito.titulos_vencidos_qtd ? `${credito.titulos_vencidos_qtd} ${credito.titulos_vencidos_qtd === 1 ? 'título' : 'títulos'}` : null}
                    valor={credito.titulos_vencidos ? formatarMoeda(credito.titulos_vencidos) : 'Nenhum'}
                    corValor={credito.titulos_vencidos ? cores.erroTexto : undefined}
                  />
                )}
              </Grupo>
            )}
            {comercial && (
              <Grupo titulo="Pode comprar com">
                <Celula primeira rotulo="Planos permitidos" valor={planosPermitidos || 'Todos'} />
                <Celula rotulo="Plano padrão" valor={nomePlano(comercial.plano_pagamento_padrao_id) ?? '—'} />
                <Celula rotulo="Cobrança padrão" valor={nomeCobranca(comercial.cobranca_padrao_id) ?? '—'} />
              </Grupo>
            )}
          </>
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
                  <Text style={[s.filtroTexto, filtro === id && { color: cores.branco }]}>{rotulo}</Text>
                </Pressable>
              ))}
            </View>
            <View style={s.kpis}>
              <Kpi valor={formatarMoeda(ind.compradoEm90Dias)} rotulo="emitido no app em 90 dias" />
              <Kpi valor={`${ind.pedidosEm90Dias} ${ind.pedidosEm90Dias === 1 ? 'pedido' : 'pedidos'}`} rotulo="no app em 90 dias" />
            </View>
            {pedidosAppQuery.isLoading || pedidosErpQuery.isLoading ? (
              <ActivityIndicator color={cores.primaria} />
            ) : (
              <View style={s.lista}>
                {filtro !== 'erp' &&
                  pedidosApp.map((p, i) => (
                    <PedidoApp
                      key={p.id}
                      pedido={p}
                      primeiro={i === 0}
                      aberto={aberto === p.id}
                      onAlternar={() => setAberto(aberto === p.id ? null : p.id)}
                      onAbrir={() => navigation.navigate('PedidoVenda', { pedidoId: p.id })}
                      onRepetir={() => repetir(p)}
                    />
                  ))}
                {filtro !== 'app' &&
                  pedidosErp.map((p, i) => (
                    <PedidoErp key={p.id} pedido={p} primeiro={i === 0 && (filtro === 'erp' || pedidosApp.length === 0)} aberto={aberto === p.id} onAlternar={() => setAberto(aberto === p.id ? null : p.id)} />
                  ))}
                {(filtro === 'app' ? pedidosApp.length : filtro === 'erp' ? pedidosErp.length : pedidosApp.length + pedidosErp.length) === 0 && (
                  <Text style={s.vazio}>{pedidosAppQuery.isError ? 'Sem conexão para buscar os pedidos.' : 'Nenhum pedido ainda.'}</Text>
                )}
              </View>
            )}
          </>
        )}

        {aba === 'cadastro' && (
          <>
            <Pressable style={({ pressed }) => [s.navegar, pressed && { opacity: 0.85 }]} onPress={navegar} accessibilityRole="button">
              <MaterialCommunityIcons name="navigation-variant" size={22} color={cores.onPrimaria} />
              <View style={{ flex: 1 }}>
                <Text style={s.navegarTitulo}>Abrir navegação</Text>
                <Text style={s.navegarSub} numberOfLines={1}>
                  {endereco || 'Pela localização do cliente'}
                </Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color={cores.onPrimaria} />
            </Pressable>
            {!!cliente.observacao_comercial && (
              <View style={s.recado}>
                <Text style={s.recadoRotulo}>Recado do ERP</Text>
                <Text style={s.recadoTexto}>{cliente.observacao_comercial}</Text>
              </View>
            )}
            {!!(cliente.contato_nome || cliente.contato_telefone) && (
              <Grupo titulo="Comprador">
                <Celula primeira rotulo={cliente.contato_nome ?? 'Comprador'} sub={cliente.contato_telefone ?? null}>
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
              </Grupo>
            )}
            {!!(cliente.cliente_desde || cliente.ultima_compra_em) && (
              <Grupo titulo="Relacionamento">
                {!!cliente.cliente_desde && <Celula primeira rotulo="Cliente desde" sub={haQuanto(cliente.cliente_desde, hoje, true)} valor={dataBr(cliente.cliente_desde)} />}
                {!!cliente.ultima_compra_em && (
                  <Celula primeira={!cliente.cliente_desde} rotulo="Última compra" sub={haQuanto(cliente.ultima_compra_em, hoje, false)} valor={dataBr(cliente.ultima_compra_em)} />
                )}
              </Grupo>
            )}
            <Grupo titulo="Do ERP">
              <Celula primeira rotulo="Razão social" valor={cliente.razao_social} />
              <Celula rotulo="CNPJ" sub={cliente.tipo_pessoa === 'F' ? 'Pessoa física' : cliente.tipo_pessoa === 'J' ? 'Pessoa jurídica' : null} valor={cliente.cnpj ?? '—'} />
              {!!cliente.inscricao_estadual && <Celula rotulo="Inscrição estadual" valor={cliente.inscricao_estadual} />}
              <Celula rotulo="Código no ERP" valor={cliente.codigo_externo ?? '—'} />
              <Celula
                rotulo="Endereço"
                sub={[cliente.complemento, [cliente.cidade, cliente.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ') || null}
                valor={[cliente.endereco, cliente.numero].filter(Boolean).join(', ') || '—'}
              />
              {!!cliente.ponto_referencia && <Celula rotulo="Referência" valor={cliente.ponto_referencia} />}
              <Celula rotulo="Telefone" valor={cliente.telefone ?? '—'} onPress={cliente.telefone ? ligar : undefined} />
              {!!cliente.email && <Celula rotulo="E-mail" valor={cliente.email} />}
              {!!cliente.email_nfe && cliente.email_nfe !== cliente.email && <Celula rotulo="E-mail da NF-e" valor={cliente.email_nfe} />}
              {!!nomeFilial(comercial?.filial_id) && <Celula rotulo="Filial que fatura" valor={nomeFilial(comercial?.filial_id)} />}
            </Grupo>
          </>
        )}
      </ScrollView>

      <View style={[s.rodape, { paddingBottom: Math.max(insets.bottom, espaco.md) }]}>
        <View style={s.botoes}>
          <Pressable style={({ pressed }) => [s.botao, s.botaoSec, pressed && { opacity: 0.85 }]} onPress={abrirVisita} accessibilityRole="button">
            <MaterialCommunityIcons name="map-marker-check-outline" size={20} color={cores.primaria} />
            <Text style={[s.botaoTexto, { color: cores.primaria }]}>Abrir visita</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [s.botao, s.botaoPri, !podeSemVisita && { opacity: 0.45 }, pressed && { backgroundColor: cores.primariaEscura }]}
            onPress={emitirPedido}
            disabled={!podeSemVisita}
            accessibilityRole="button"
            accessibilityHint={podeSemVisita ? undefined : 'Abra a visita para emitir o pedido.'}
          >
            <MaterialCommunityIcons name="plus" size={20} color={cores.onPrimaria} />
            <Text style={s.botaoTexto}>Emitir pedido</Text>
          </Pressable>
        </View>
        {!podeSemVisita && semVisitaQuery.isSuccess && <Text style={s.dica}>Para este perfil, o pedido é emitido dentro da visita.</Text>}
        <Pressable onPress={() => navigation.navigate('NaoVenda', { cliente: { id: cliente.id, fantasia: cliente.fantasia } })} hitSlop={8} accessibilityRole="button">
          <Text style={s.naoVendeu}>Passei e não vendeu</Text>
        </Pressable>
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
    <Pressable style={({ pressed }) => [s.botaoTopo, pressed && { backgroundColor: cores.ticketChip }]} onPress={onPress} hitSlop={4} accessibilityRole="button" accessibilityLabel={rotulo}>
      <MaterialCommunityIcons name={icone} size={23} color={cores.ticketTexto} />
    </Pressable>
  );
}

function Chip({ texto, tom }: { texto: string; tom?: 'ok' | 'erro' | 'ambar' }) {
  const fundo = tom === 'ok' ? 'rgba(22,163,74,0.25)' : tom === 'erro' ? 'rgba(220,38,38,0.32)' : cores.ticketChip;
  return (
    <View style={[s.chip, { backgroundColor: fundo }]}>
      <Text style={[s.chipTexto, tom === 'ambar' && { color: cores.ticketChipMarcado }]}>{texto}</Text>
    </View>
  );
}

function Kpi({ valor, rotulo, alerta }: { valor: string; rotulo: string; alerta?: boolean }) {
  return (
    <View style={s.kpi}>
      <Text style={[s.kpiValor, alerta && { color: cores.acentoTexto }]} numberOfLines={1} adjustsFontSizeToFit>
        {valor}
      </Text>
      <Text style={s.kpiRotulo}>{rotulo}</Text>
    </View>
  );
}

function CartaoCredito({ limite, disponivel, vencido }: { limite: number | null; disponivel: number | null; vencido: number | null }) {
  const usado = limite !== null && disponivel !== null ? Math.max(0, limite - disponivel) : 0;
  const venc = Math.min(vencido ?? 0, usado);
  const pct = (v: number): `${number}%` => `${limite ? Math.min(100, (v / limite) * 100) : 0}%`;
  return (
    <View style={s.credito}>
      <View style={s.creditoTopo}>
        <Text style={s.creditoRotulo}>Disponível</Text>
        <Text style={[s.creditoValor, (disponivel ?? 0) < 0 && { color: cores.erroTexto }]}>{disponivel !== null ? formatarMoeda(disponivel) : '—'}</Text>
      </View>
      {!!limite && (
        <>
          <View style={s.medidor}>
            <View style={{ width: pct(venc), backgroundColor: cores.erro }} />
            <View style={{ width: pct(usado - venc), backgroundColor: cores.textoTerciario }} />
          </View>
          <View style={s.legenda}>
            <Legenda cor={cores.erro} texto={`Vencido ${formatarMoeda(venc)}`} />
            <Legenda cor={cores.textoTerciario} texto={`A vencer ${formatarMoeda(usado - venc)}`} />
          </View>
          <Text style={s.legendaTexto}>Limite {formatarMoeda(limite)}</Text>
        </>
      )}
    </View>
  );
}

function Legenda({ cor, texto }: { cor: string; texto: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: cor }} />
      <Text style={s.legendaTexto}>{texto}</Text>
    </View>
  );
}

function PedidoApp({
  pedido: p,
  aberto,
  onAlternar,
  onAbrir,
  onRepetir,
  primeiro,
}: {
  pedido: PedidoVenda;
  aberto: boolean;
  onAlternar: () => void;
  onAbrir: () => void;
  onRepetir?: () => void;
  primeiro?: boolean;
}) {
  const status = STATUS_PEDIDO_VENDA[p.status];
  const erp = seloErp(p.erp);
  return (
    <View style={[!primeiro && s.divisor]}>
      <Pressable style={({ pressed }) => [s.pedido, pressed && { backgroundColor: cores.fundo }]} onPress={onAlternar} accessibilityRole="button" accessibilityState={{ expanded: aberto }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.pedidoData}>{new Date(p.created_at).toLocaleDateString('pt-BR')}</Text>
          <Text style={s.pedidoSub} numberOfLines={1}>
            Emitido no app{p.erp?.numero_pedido ? ` · nº ${p.erp.numero_pedido} no ERP` : ''}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Text style={s.pedidoValor}>{formatarMoeda(p.total)}</Text>
          <View style={[s.tag, { backgroundColor: (erp ?? status).fundo }]}>
            <Text style={[s.tagTexto, { color: (erp ?? status).cor }]}>{(erp ?? status).label}</Text>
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
          <View style={{ flexDirection: 'row', gap: espaco.sm, flexWrap: 'wrap' }}>
            <Pressable style={s.verPedido} onPress={onAbrir} accessibilityRole="button">
              <Text style={s.verPedidoTexto}>Abrir o pedido</Text>
            </Pressable>
            {!!onRepetir && (p.itens?.length ?? 0) > 0 && (
              <Pressable style={s.verPedido} onPress={onRepetir} accessibilityRole="button">
                <Text style={s.verPedidoTexto}>Repetir este pedido</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

function PedidoErp({ pedido: p, aberto, onAlternar, primeiro }: { pedido: PedidoLoja; aberto: boolean; onAlternar: () => void; primeiro?: boolean }) {
  return (
    <View style={[!primeiro && s.divisor]}>
      <Pressable style={({ pressed }) => [s.pedido, pressed && { backgroundColor: cores.fundo }]} onPress={onAlternar} accessibilityRole="button" accessibilityState={{ expanded: aberto }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.pedidoData}>{diaMes(p.data_pedido)}</Text>
          <Text style={s.pedidoSub} numberOfLines={1}>
            Faturado · {p.numero_nf ? `NF ${p.numero_nf}` : `pedido ${p.numero_pedido}`}
            {p.entregue_em ? ` · entregue em ${diaMes(p.entregue_em.slice(0, 10))}` : ''}
          </Text>
        </View>
        <Etiqueta nivel={p.status === 'ENTREGUE' ? 'info' : p.status === 'ATRASADO' ? 'impede' : 'avisa'}>{STATUS_ERP[p.status]}</Etiqueta>
      </Pressable>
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

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { backgroundColor: cores.ticket, paddingHorizontal: espaco.lg, paddingBottom: espaco.md, gap: espaco.sm },
  barra: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs, marginLeft: -espaco.sm },
  botaoTopo: { width: 42, height: 42, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center' },
  quem: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  iniciais: { width: 52, height: 52, borderRadius: raio.md, backgroundColor: cores.ticketChip, alignItems: 'center', justifyContent: 'center' },
  iniciaisTexto: { color: cores.ticketTexto, fontWeight: '800', fontSize: 18 },
  nome: { ...tipografia.titulo, color: cores.ticketTexto },
  sub: { ...tipografia.corpoSecundario, fontSize: 12.5, color: cores.ticketTextoSecundario },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.xs },
  chip: { paddingHorizontal: espaco.sm, paddingVertical: 4, borderRadius: raio.pill },
  chipTexto: { fontSize: 11.5, fontWeight: '700', color: cores.ticketTexto },
  abas: { flexDirection: 'row', backgroundColor: cores.fundoCard, borderBottomWidth: 1, borderBottomColor: cores.borda },
  aba: { flex: 1, alignItems: 'center', paddingTop: espaco.md, paddingBottom: espaco.sm, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  abaMarcada: { borderBottomColor: cores.primaria },
  abaTexto: { ...tipografia.legenda, fontSize: 13.5, color: cores.textoSecundario },
  abaTextoMarcado: { color: cores.primaria, fontWeight: '800' },
  conteudo: { padding: espaco.lg, gap: espaco.lg, paddingBottom: espaco.xl },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.md },
  kpi: { flexBasis: '46%', flexGrow: 1, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.md },
  kpiValor: { fontSize: 17, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  kpiRotulo: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  credito: { padding: espaco.lg, gap: espaco.sm },
  creditoTopo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  creditoRotulo: { ...tipografia.corpo, color: cores.textoSecundario },
  creditoValor: { fontSize: 22, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  medidor: { flexDirection: 'row', height: 10, borderRadius: raio.pill, backgroundColor: cores.divisor, overflow: 'hidden' },
  legenda: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.md },
  legendaTexto: { fontSize: 12, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  filtros: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  filtro: { paddingHorizontal: espaco.md, height: 32, justifyContent: 'center', borderRadius: raio.pill, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard },
  filtroMarcado: { backgroundColor: cores.texto, borderColor: cores.texto },
  filtroTexto: { ...tipografia.legenda, fontSize: 13, color: cores.textoSecundario },
  lista: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, overflow: 'hidden' },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  pedido: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.md },
  pedidoData: { ...tipografia.destaque, fontSize: 14, color: cores.texto, fontVariant: ['tabular-nums'] },
  pedidoSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  pedidoValor: { ...tipografia.destaque, color: cores.texto, fontVariant: ['tabular-nums'] },
  tag: { paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  tagTexto: { fontSize: 11, fontWeight: '700' },
  itens: { paddingHorizontal: espaco.lg, paddingBottom: espaco.md, gap: 6 },
  item: { flexDirection: 'row', gap: espaco.md, alignItems: 'baseline' },
  itemQtd: { minWidth: 56, fontSize: 13, fontWeight: '800', color: cores.primaria, fontVariant: ['tabular-nums'] },
  itemNome: { flex: 1, fontSize: 13, color: cores.texto },
  itemValor: { fontSize: 12.5, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  verPedido: { alignSelf: 'flex-start', marginTop: espaco.xs, paddingHorizontal: espaco.md, paddingVertical: 7, borderRadius: raio.sm, backgroundColor: cores.primariaClara },
  verPedidoTexto: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
  recado: { backgroundColor: cores.acentoClaro, borderWidth: 1, borderColor: cores.acentoBorda, borderRadius: raio.md, padding: espaco.md, gap: 2 },
  recadoRotulo: { ...tipografia.rotulo, fontSize: 11, color: cores.acentoTexto },
  recadoTexto: { ...tipografia.corpoSecundario, color: cores.acentoTexto, lineHeight: 19 },
  acaoContato: { width: 40, height: 40, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, alignItems: 'center', justifyContent: 'center' },
  navegar: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, backgroundColor: cores.primaria, borderRadius: raio.lg, padding: espaco.lg },
  navegarTitulo: { ...tipografia.destaque, color: cores.onPrimaria },
  navegarSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.primariaMedia },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.lg },
  rodape: { backgroundColor: cores.fundoCard, borderTopWidth: 1, borderTopColor: cores.borda, paddingHorizontal: espaco.lg, paddingTop: espaco.md, gap: espaco.sm, alignItems: 'center' },
  botoes: { flexDirection: 'row', gap: espaco.md, alignSelf: 'stretch' },
  botao: { flex: 1, height: 52, borderRadius: raio.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm },
  botaoSec: { backgroundColor: cores.primariaClara },
  botaoPri: { backgroundColor: cores.primaria },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
  dica: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, textAlign: 'center' },
  naoVendeu: { ...tipografia.legenda, fontSize: 13, color: cores.textoSecundario, paddingVertical: 2 },
});
