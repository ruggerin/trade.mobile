import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type NavigationProp, useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './base/Texto';
import { buscarHistoricoLoja, buscarPedidosLoja, type EventoHistorico, type PedidoLoja, type VisitaHistorico } from '../lib/api/historicoLoja';
import { diaMes, statusDoPedido } from '../lib/pedidoLoja';
import { SeloStatus } from '../screens/PedidoDetalheScreen';
import { cores, espaco, neutro, raio } from '../theme';

// Tela mínima que qualquer uma das três stacks que usam este painel (PontosVendaStack,
// AgendaStack, e indiretamente HistoricoStack) precisa ter — navegar assim, DENTRO da stack
// atual, em vez de pular pra aba Histórico, faz o "voltar" da tela de detalhe voltar pra loja/
// visita que o promotor estava vendo, não pro índice do Histórico. Ver docs/29-NOTIFICACOES-MOBILE.md.
type NavegacaoComVisitaDetalhe = NavigationProp<{ VisitaDetalhe: { visitaId: string }; PedidoDetalhe: { pedidoId: string } }>;

const MAX_ITENS_POR_PEDIDO = 4;

function dataCurta(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function duracaoMin(inicioISO: string, fimISO: string): string {
  const min = Math.max(0, Math.round((new Date(fimISO).getTime() - new Date(inicioISO).getTime()) / 60_000));
  return min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}min` : `${min} min`;
}

/**
 * Aba "Histórico da loja" (docs/28 §4): pedidos do ERP, últimas rupturas/alertas e as últimas
 * visitas — só consulta. Online-only: sem rede mostra um aviso em vez de quebrar o fluxo de visita.
 */
export function HistoricoLojaPanel({ pontoVendaUuid, comPedidos = true }: { pontoVendaUuid: string; comPedidos?: boolean }) {
  const navigation = useNavigation<NavegacaoComVisitaDetalhe>();
  const historicoQuery = useQuery({
    queryKey: ['historico-loja', pontoVendaUuid],
    queryFn: () => buscarHistoricoLoja(pontoVendaUuid),
    staleTime: 60_000,
    retry: false,
  });
  const pedidosQuery = useQuery({
    queryKey: ['pedidos-loja', pontoVendaUuid],
    queryFn: () => buscarPedidosLoja(pontoVendaUuid),
    staleTime: 60_000,
    retry: false,
    // Com a aba Pedidos no detalhe da loja (PainelLoja), os pedidos saem daqui.
    enabled: comPedidos,
  });

  if (historicoQuery.isLoading && (!comPedidos || pedidosQuery.isLoading)) {
    return (
      <View style={styles.painel}>
        <ActivityIndicator color={cores.primaria} />
      </View>
    );
  }

  if (historicoQuery.isError && (!comPedidos || pedidosQuery.isError)) {
    return (
      <View style={styles.painel}>
        <Text style={styles.vazio}>Não foi possível carregar o histórico agora. Ele precisa de conexão.</Text>
      </View>
    );
  }

  const pedidos = comPedidos ? (pedidosQuery.data ?? []) : [];
  const rupturas = historicoQuery.data?.rupturas ?? [];
  const alertas = historicoQuery.data?.alertas ?? [];
  const visitas = historicoQuery.data?.visitas ?? [];

  if (pedidos.length === 0 && rupturas.length === 0 && alertas.length === 0 && visitas.length === 0) {
    return (
      <View style={styles.painel}>
        <Text style={styles.vazio}>Ainda não há histórico para esta loja.</Text>
      </View>
    );
  }

  return (
    <View style={styles.painel}>
      {pedidos.length > 0 && (
        <Secao titulo="Pedidos">
          {pedidos.slice(0, 5).map((pedido) => (
            <PedidoLojaCartao key={pedido.id} pedido={pedido} onAbrir={() => navigation.navigate('PedidoDetalhe', { pedidoId: pedido.id })} />
          ))}
        </Secao>
      )}
      {rupturas.length > 0 && (
        <Secao titulo="Últimas rupturas">
          {rupturas.map((e) => (
            <Evento key={e.id} evento={e} />
          ))}
        </Secao>
      )}
      {alertas.length > 0 && (
        <Secao titulo="Últimos alertas">
          {alertas.map((e) => (
            <Evento key={e.id} evento={e} />
          ))}
        </Secao>
      )}
      {visitas.length > 0 && (
        <Secao titulo="Últimas visitas">
          {visitas.map((v) => (
            <VisitaLinha
              key={v.id}
              visita={v}
              onAbrir={() => navigation.navigate('VisitaDetalhe', { visitaId: v.id })}
            />
          ))}
        </Secao>
      )}
    </View>
  );
}

// Cartão com data em coluna (dia grande + mês abreviado) — mesmo desenho do protótipo Claude
// Design (Checkin.dc.html, "Histórico da loja") e das outras listas de "últimas visitas" já
// refeitas nesta rodada (VisitaAndamentoScreen "Loja", VisitaDetalheScreen).
function VisitaLinha({ visita, onAbrir }: { visita: VisitaHistorico; onAbrir: () => void }) {
  const data = new Date(visita.inicio_data);
  return (
    <Pressable style={({ pressed }) => [styles.cartaoData, pressed && styles.cartaoPressionado]} onPress={onAbrir}>
      <View style={styles.dataColuna}>
        <Text style={styles.dataDia}>{String(data.getDate()).padStart(2, '0')}</Text>
        <Text style={styles.dataMes}>{MESES[data.getMonth()]}</Text>
      </View>
      <View style={styles.cartaoTextos}>
        <Text style={styles.cartaoTitulo}>{visita.promotor ?? 'Promotor'}</Text>
        {!!visita.fim_data && <Text style={styles.linhaFraca}>{duracaoMin(visita.inicio_data, visita.fim_data)}</Text>}
      </View>
      <MaterialCommunityIcons name="chevron-right" size={18} color={neutro[400]} />
    </Pressable>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <View style={styles.secao}>
      <Text style={styles.secaoTitulo}>{titulo}</Text>
      <View style={styles.secaoLista}>{children}</View>
    </View>
  );
}

// Toque abre o detalhe (docs/54 §5 Fase 2) — itens completos e linha do tempo das datas.
export function PedidoLojaCartao({ pedido, onAbrir }: { pedido: PedidoLoja; onAbrir: () => void }) {
  const extras = pedido.itens.length - MAX_ITENS_POR_PEDIDO;
  const status = statusDoPedido(pedido);
  return (
    <Pressable style={({ pressed }) => [styles.cartao, pressed && styles.cartaoPressionado]} onPress={onAbrir}>
      <View style={styles.pedidoTopo}>
        <Text style={styles.cartaoTitulo}>Pedido {pedido.numero_pedido}</Text>
        <SeloStatus pedido={pedido} />
      </View>
      <Text style={styles.linhaFraca}>
        Emitido em {diaMes(pedido.data_pedido)}
        {status !== 'ENTREGUE' && pedido.data_previsao_entrega
          ? ` · ${status === 'ATRASADO' ? 'previsto pra' : 'previsão'} ${diaMes(pedido.data_previsao_entrega)}`
          : ''}
      </Text>
      {pedido.itens.slice(0, MAX_ITENS_POR_PEDIDO).map((item) => (
        <Text key={item.id} style={styles.linha}>
          {Number(item.quantidade).toLocaleString('pt-BR', { maximumFractionDigits: 3 })}× {item.descricao_produto}
        </Text>
      ))}
      <View style={styles.pedidoTopo}>
        <Text style={styles.linhaFraca}>{extras > 0 ? `+ ${extras} item(ns)` : ' '}</Text>
        <Text style={styles.verDetalhe}>Ver detalhe</Text>
      </View>
    </Pressable>
  );
}

function Evento({ evento }: { evento: EventoHistorico }) {
  return (
    <View style={styles.cartao}>
      <View style={styles.pedidoTopo}>
        <Text style={styles.cartaoTitulo}>{evento.produto ?? evento.tipo_registro ?? 'Registro'}</Text>
        <Text style={styles.linhaFraca}>{dataCurta(evento.ocorrido_em)}</Text>
      </View>
      {evento.resolvido && <Text style={styles.seloResolvido}>Resolvido</Text>}
      {!!(evento.observacao || evento.promotor) && (
        <Text style={styles.linhaFraca} numberOfLines={2}>
          {[evento.promotor, evento.observacao].filter(Boolean).join(' — ')}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  painel: { padding: espaco.lg, gap: espaco.lg },
  vazio: { fontSize: 13, color: cores.textoTerciario, textAlign: 'center', marginTop: espaco.xl },
  secao: { gap: espaco.sm },
  secaoLista: { gap: 6 },
  secaoTitulo: { fontSize: 11, fontWeight: '800', color: neutro[500], textTransform: 'uppercase' },
  linha: { fontSize: 13, color: cores.texto },
  linhaFraca: { fontSize: 12, color: cores.textoSecundario },
  cartao: {
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.fundoCard,
    padding: 10,
    gap: 2,
  },
  cartaoPressionado: { backgroundColor: neutro[50] },
  cartaoTitulo: { fontSize: 14, fontWeight: '700', color: cores.texto },
  cartaoData: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.fundoCard,
    paddingHorizontal: espaco.md,
    paddingVertical: 6,
    minHeight: 48,
  },
  dataColuna: { width: 36, alignItems: 'center' },
  dataDia: { fontSize: 17, fontWeight: '800', color: cores.texto, lineHeight: 20 },
  dataMes: { fontSize: 10, fontWeight: '700', color: neutro[500], textTransform: 'uppercase' },
  cartaoTextos: { flex: 1, minWidth: 0 },
  pedidoTopo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: espaco.sm },
  verDetalhe: { fontSize: 12, fontWeight: '700', color: cores.primaria },
  seloResolvido: {
    alignSelf: 'flex-start',
    backgroundColor: cores.sucessoFundo,
    color: cores.sucesso,
    fontSize: 11,
    fontWeight: '700',
    borderRadius: raio.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
});
