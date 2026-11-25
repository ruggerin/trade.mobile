import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { dataLocal } from '../lib/acompanhamentos';
import { listarMinhasNaoVendas } from '../lib/api/naoVendas';
import { buscarPedidoSemVisitaPermitido } from '../lib/api/parametros';
import { listarMeusPedidosVenda } from '../lib/api/pedidosVenda';
import { SITUACAO_CLIENTE, situacaoDoCliente } from '../lib/carteira';
import { formatarMoeda, STATUS_PEDIDO_VENDA } from '../lib/pedidoVenda';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import { usePedidosNaFila } from '../components/PedidosNaFila';
import type { VendasStackParamList } from '../navigation/VendasStack';
import type { OrdemServico, PontoVenda } from '../types/api';
import { cores, espaco, raio, tipografia } from '../theme';

export type ClienteParams = { cliente: PontoVenda; ordemServico?: OrdemServico };
type Props = NativeStackScreenProps<VendasStackParamList, 'Cliente'>;

// Ficha do cliente no modo vendas (docs/120). O cadastro é espelho do ERP: aqui só se lê. Crédito,
// títulos e última compra chegam com a camada comercial do Winthor (Fase 2 do plano).
export function ClienteScreen({ navigation, route }: Props) {
  const { cliente, ordemServico } = route.params;
  const hoje = useMemo(() => dataLocal(new Date()), []);

  const semVisitaQuery = useQuery({ queryKey: ['pedido-sem-visita-permitido'], queryFn: buscarPedidoSemVisitaPermitido });
  const pedidosHojeQuery = useQuery({
    queryKey: ['pedidos-venda-hoje', hoje],
    queryFn: () => listarMeusPedidosVenda({ data_inicio: hoje, data_fim: hoje, per_page: 500 }),
  });
  const naoVendasQuery = useQuery({
    queryKey: ['nao-vendas', hoje],
    queryFn: () => listarMinhasNaoVendas({ de: hoje, ate: hoje }),
  });
  const pedidosClienteQuery = useQuery({
    queryKey: ['pedidos-venda-cliente', cliente.id],
    queryFn: () => listarMeusPedidosVenda({ ponto_venda_uuid: cliente.id, per_page: 5 }),
  });
  useRecarregarAoFocar(pedidosHojeQuery.refetch, naoVendasQuery.refetch, pedidosClienteQuery.refetch);
  const { pedidos: pedidosNaFila } = usePedidosNaFila();

  const situacao =
    SITUACAO_CLIENTE[
      situacaoDoCliente(
        cliente.id,
        pedidosHojeQuery.data?.pedidos_venda ?? [],
        naoVendasQuery.data ?? [],
        new Set(pedidosNaFila.map((p) => p.pontoVenda.id)),
      )
    ];
  // Sem PEDIDO_VENDA_SEM_VISITA_PERMITIDO, o pedido só nasce dentro da visita: o botão leva ao check-in.
  const pedidoDireto = semVisitaQuery.data ?? false;

  const novoPedido = () => {
    if (pedidoDireto) {
      navigation.navigate('PedidoVenda', { pontoVenda: { id: cliente.id, fantasia: cliente.fantasia } });
    } else {
      navigation.navigate('PontoVendaCheckin', { pontoVenda: cliente, ordemServico });
    }
  };

  const endereco = [
    [cliente.endereco, cliente.numero].filter(Boolean).join(', '),
    cliente.bairro,
    [cliente.cidade, cliente.uf].filter(Boolean).join(' - '),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.conteudo}>
      <View style={styles.cabecalho}>
        <Text style={styles.nome}>{cliente.fantasia}</Text>
        <Text style={styles.textoSecundario}>{cliente.razao_social}</Text>
        <View style={[styles.chip, { backgroundColor: situacao.fundo }]}>
          <Text style={[styles.chipTexto, { color: situacao.cor }]}>Hoje: {situacao.label}</Text>
        </View>
      </View>

      <View style={styles.acoes}>
        <Pressable
          style={({ pressed }) => [styles.botaoPrincipal, pressed && { opacity: 0.85 }]}
          onPress={novoPedido}
          disabled={semVisitaQuery.isLoading}
        >
          <MaterialCommunityIcons name={pedidoDireto ? 'cart-plus' : 'map-marker-check-outline'} size={20} color={cores.onPrimaria} />
          <Text style={styles.botaoPrincipalTexto}>{pedidoDireto ? 'Novo pedido' : 'Fazer check-in para vender'}</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.botaoSecundario, pressed && { opacity: 0.85 }]}
          onPress={() => navigation.navigate('NaoVenda', { cliente: { id: cliente.id, fantasia: cliente.fantasia } })}
        >
          <MaterialCommunityIcons name="close-circle-outline" size={20} color={cores.erroTexto} />
          <Text style={styles.botaoSecundarioTexto}>Não vendeu</Text>
        </Pressable>
      </View>

      <Secao titulo="Cadastro (do ERP)">
        <Linha rotulo="Código" valor={cliente.codigo_externo} />
        <Linha rotulo="CNPJ" valor={cliente.cnpj} />
        <Linha rotulo="Endereço" valor={endereco} />
        <Linha rotulo="Telefone" valor={cliente.telefone} />
        <Linha rotulo="E-mail" valor={cliente.email} />
      </Secao>

      <Secao titulo="Crédito e títulos">
        <Text style={styles.textoSecundario}>Chega com a integração do Winthor.</Text>
      </Secao>

      <Secao titulo="Últimos pedidos">
        {pedidosClienteQuery.isLoading ? (
          <ActivityIndicator color={cores.primaria} />
        ) : pedidosClienteQuery.isError ? (
          <Text style={styles.textoSecundario}>Sem conexão para buscar os pedidos.</Text>
        ) : (pedidosClienteQuery.data?.pedidos_venda.length ?? 0) === 0 ? (
          <Text style={styles.textoSecundario}>Nenhum pedido ainda.</Text>
        ) : (
          pedidosClienteQuery.data!.pedidos_venda.map((p) => (
            <Pressable key={p.id} style={styles.pedido} onPress={() => navigation.navigate('PedidoVenda', { pedidoId: p.id })}>
              <Text style={styles.pedidoData}>{new Date(p.created_at).toLocaleDateString('pt-BR')}</Text>
              <Text style={[styles.pedidoStatus, { color: STATUS_PEDIDO_VENDA[p.status].cor }]}>
                {STATUS_PEDIDO_VENDA[p.status].label}
              </Text>
              <Text style={styles.pedidoTotal}>{formatarMoeda(p.total)}</Text>
            </Pressable>
          ))
        )}
      </Secao>
    </ScrollView>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <View style={styles.secao}>
      <Text style={styles.secaoTitulo}>{titulo}</Text>
      {children}
    </View>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string | null | undefined }) {
  if (!valor) return null;
  return (
    <View style={styles.linha}>
      <Text style={styles.linhaRotulo}>{rotulo}</Text>
      <Text style={styles.linhaValor}>{valor}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { padding: espaco.lg, gap: espaco.lg, paddingBottom: espaco.xxl },
  cabecalho: { gap: 2 },
  nome: { ...tipografia.titulo, color: cores.texto },
  textoSecundario: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  chip: { alignSelf: 'flex-start', borderRadius: raio.pill, paddingHorizontal: 10, paddingVertical: 3, marginTop: espaco.sm },
  chipTexto: { ...tipografia.legenda },
  acoes: { gap: espaco.sm },
  botaoPrincipal: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espaco.sm,
    backgroundColor: cores.primaria,
    borderRadius: raio.md,
    paddingVertical: 14,
  },
  botaoPrincipalTexto: { ...tipografia.botao, color: cores.onPrimaria },
  botaoSecundario: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espaco.sm,
    backgroundColor: cores.fundoCard,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.erroBorda,
    paddingVertical: 12,
  },
  botaoSecundarioTexto: { ...tipografia.botao, color: cores.erroTexto },
  secao: {
    backgroundColor: cores.fundoCard,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.borda,
    padding: espaco.md,
    gap: espaco.sm,
  },
  secaoTitulo: { ...tipografia.rotulo, color: cores.textoSecundario, textTransform: 'uppercase' },
  linha: { flexDirection: 'row', gap: espaco.md },
  linhaRotulo: { ...tipografia.corpoSecundario, color: cores.textoSecundario, width: 80 },
  linhaValor: { ...tipografia.corpo, color: cores.texto, flex: 1 },
  pedido: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingVertical: 6 },
  pedidoData: { ...tipografia.corpo, color: cores.texto, width: 90 },
  pedidoStatus: { ...tipografia.legenda, flex: 1 },
  pedidoTotal: { ...tipografia.destaque, color: cores.texto },
});
