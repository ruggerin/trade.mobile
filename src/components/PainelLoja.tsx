import { type NavigationProp, useNavigation } from '@react-navigation/native';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './base/Texto';
import { buscarMixCliente, type ErroDaAba } from '../lib/api/fichaCliente';
import { buscarPedidosLojaPagina } from '../lib/api/historicoLoja';
import { buscarPromotorVeComprasLoja } from '../lib/api/parametros';
import { ehErroDeRede } from '../lib/db/database';
import { AbaMix } from '../screens/cliente/AbaMix';
import { cores, espaco, neutro, raio } from '../theme';
import type { PontoVenda } from '../types/api';
import { AbasLoja, type AbaLoja } from './AbasLoja';
import { DadosCadastraisLoja } from './DadosCadastraisLoja';
import { HistoricoLojaPanel, PedidoLojaCartao } from './HistoricoLojaPanel';

export type AbaPainelLoja = 'DADOS' | 'MIX' | 'PEDIDOS' | 'HISTORICO';

const erroDe = (q: { isError: boolean; error: unknown }): ErroDaAba => (!q.isError ? null : ehErroDeRede(q.error) ? 'rede' : 'servidor');

/**
 * Detalhe da loja no app do promotor: Dados, Mix (o que a loja compra), Pedidos e Histórico.
 * Usado antes do check-in (PontoVendaCheckinScreen) e na aba Loja da visita. Mix e Pedidos só
 * aparecem com PROMOTOR_VE_COMPRAS_LOJA ligado; desligado, os pedidos voltam para o Histórico.
 */
export function PainelLoja({
  pontoVenda,
  pontoVendaUuid,
  aba,
  onAba,
}: {
  pontoVenda?: PontoVenda | null;
  pontoVendaUuid: string;
  aba: AbaPainelLoja;
  onAba: (aba: AbaPainelLoja) => void;
}) {
  const comprasQuery = useQuery({ queryKey: ['parametro', 'PROMOTOR_VE_COMPRAS_LOJA'], queryFn: buscarPromotorVeComprasLoja, staleTime: 5 * 60_000 });
  const veCompras = comprasQuery.data ?? false;

  const abas: AbaLoja<AbaPainelLoja>[] = [
    ...(pontoVenda ? [{ chave: 'DADOS' as const, rotulo: 'Dados', icone: 'store-outline' as const }] : []),
    ...(veCompras
      ? [
          { chave: 'MIX' as const, rotulo: 'Mix', icone: 'view-grid-outline' as const },
          { chave: 'PEDIDOS' as const, rotulo: 'Pedidos', icone: 'receipt-text-outline' as const },
        ]
      : []),
    { chave: 'HISTORICO', rotulo: 'Histórico', icone: 'history' },
  ];
  // Aba que sumiu (parâmetro desligado, loja sem dados) cai na primeira que existe.
  const ativa = abas.some((a) => a.chave === aba) ? aba : abas[0].chave;

  return (
    <View>
      <AbasLoja abas={abas} ativa={ativa} onChange={onAba} />
      {ativa === 'DADOS' && pontoVenda ? (
        <DadosCadastraisLoja pontoVenda={pontoVenda} />
      ) : ativa === 'MIX' ? (
        <MixDaLoja pontoVendaUuid={pontoVendaUuid} />
      ) : ativa === 'PEDIDOS' ? (
        <PedidosDaLoja pontoVendaUuid={pontoVendaUuid} />
      ) : (
        <HistoricoLojaPanel pontoVendaUuid={pontoVendaUuid} comPedidos={!veCompras} />
      )}
    </View>
  );
}

function MixDaLoja({ pontoVendaUuid }: { pontoVendaUuid: string }) {
  const mixQuery = useQuery({ queryKey: ['mix-compras', pontoVendaUuid], queryFn: () => buscarMixCliente(pontoVendaUuid), retry: false });
  return (
    <View style={s.painel}>
      <AbaMix mix={mixQuery.data} carregando={mixQuery.isLoading} erro={erroDe(mixQuery)} onTentar={() => void mixQuery.refetch()} onVerSugestao={null} />
    </View>
  );
}

type NavegacaoPedido = NavigationProp<{ PedidoDetalhe: { pedidoId: string } }>;

function PedidosDaLoja({ pontoVendaUuid }: { pontoVendaUuid: string }) {
  const navigation = useNavigation<NavegacaoPedido>();
  const query = useInfiniteQuery({
    queryKey: ['pedidos-loja-paginas', pontoVendaUuid],
    queryFn: ({ pageParam }) => buscarPedidosLojaPagina(pontoVendaUuid, pageParam),
    initialPageParam: 1,
    getNextPageParam: (ultima) => (ultima.pagina < ultima.ultimaPagina ? ultima.pagina + 1 : undefined),
    retry: false,
  });

  if (query.isLoading) {
    return (
      <View style={s.painel}>
        <ActivityIndicator color={cores.primaria} />
      </View>
    );
  }
  if (!query.data) {
    return (
      <View style={s.painel}>
        <Text style={s.vazio}>
          {erroDe(query) === 'rede' ? 'Sem conexão: os pedidos da loja aparecem quando a rede voltar.' : 'Não foi possível carregar os pedidos agora.'}
        </Text>
        <Pressable style={s.botao} onPress={() => void query.refetch()} accessibilityRole="button">
          <Text style={s.botaoTexto}>Tentar de novo</Text>
        </Pressable>
      </View>
    );
  }

  const pedidos = query.data.pages.flatMap((p) => p.pedidos);
  const total = query.data.pages[0]?.total ?? 0;
  if (pedidos.length === 0) {
    return (
      <View style={s.painel}>
        <Text style={s.vazio}>Ainda não há pedidos desta loja. Eles chegam do ERP pela integração.</Text>
      </View>
    );
  }

  return (
    <View style={s.painel}>
      <Text style={s.contagem}>{`${pedidos.length} de ${total} ${total === 1 ? 'pedido' : 'pedidos'}, do mais recente`}</Text>
      <View style={s.lista}>
        {pedidos.map((pedido) => (
          <PedidoLojaCartao key={pedido.id} pedido={pedido} onAbrir={() => navigation.navigate('PedidoDetalhe', { pedidoId: pedido.id })} />
        ))}
      </View>
      {query.hasNextPage && (
        <Pressable
          style={s.botao}
          onPress={() => void query.fetchNextPage()}
          disabled={query.isFetchingNextPage}
          accessibilityRole="button"
        >
          {query.isFetchingNextPage ? <ActivityIndicator color={cores.primaria} /> : <Text style={s.botaoTexto}>Carregar mais pedidos</Text>}
        </Pressable>
      )}
      {query.isFetchNextPageError && <Text style={s.vazio}>Não foi possível carregar mais pedidos. Confira a conexão.</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  painel: { padding: espaco.lg, gap: espaco.md },
  lista: { gap: espaco.sm },
  contagem: { fontSize: 13, color: neutro[500] },
  vazio: { fontSize: 14, color: neutro[500], textAlign: 'center' },
  botao: {
    alignSelf: 'center',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: espaco.lg,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.primaria,
  },
  botaoTexto: { color: cores.primaria, fontWeight: '600' },
});
