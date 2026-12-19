import { useQuery } from '@tanstack/react-query';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buscarPedidoIntegracaoErp } from '../../lib/api/parametros';
import { buscarUltimaCompra } from '../../lib/api/pedidosVenda';
import { buscarSugestaoPedido } from '../../lib/api/sugestaoPedido';
import { ehErroDeRede } from '../../lib/db/database';
import { formatarMoeda } from '../../lib/pedidoVenda';
import {
  itensDaSugestao,
  itensDaUltimaCompra,
  paraIncluir,
  resumo,
  ultimaCompraEscolhida,
  type IncluirNoPedido,
  type ItemEscolha,
} from '../../lib/sugestaoPedido';
import { cores, espaco, raio, tipografia } from '../../theme';
import type { PedidoVendaParams } from '../PedidoVendaScreen';
import { ListaSugestao, type EstadoAba } from './ListaSugestao';

// Tela "Sugestão de pedido" do modo vendedor (docs/139, protótipo da tarefa #434). Duas abas:
// "Sugestão inteligente" (servidor, só online) e "Repetir última compra" (a mesma última compra de
// antes, com o cache do aparelho). "Adicionar" volta ao pedido em edição com os itens marcados; o
// pedido monta as linhas e soma ao que já está.

export type SugestaoPedidoParams = {
  pontoVendaUuid: string;
  // Pedido já salvo que está em edição (só informativo: os itens voltam para a tela do pedido).
  pedidoUuid?: string;
  fantasia?: string;
};

type Props = NativeStackScreenProps<{ SugestaoPedido: SugestaoPedidoParams; PedidoVenda: PedidoVendaParams | undefined }, 'SugestaoPedido'>;

type Aba = 'inteligente' | 'ultima';

const AVISO_INTELIGENTE = 'É uma sugestão, montada pelo histórico de compras, giro, mix e trade. Confira cada item: quem decide o pedido é você.';

function mensagemDoErro(err: unknown): string {
  const r = (err as { response?: { data?: { message?: string } } })?.response;
  return r?.data?.message ?? 'Tente de novo em instantes.';
}

export function SugestaoPedidoScreen({ route, navigation }: Props) {
  const { pontoVendaUuid, pedidoUuid, fantasia } = route.params;
  const insets = useSafeAreaInsets();
  const [aba, setAba] = useState<Aba>('inteligente');
  const [sugeridos, setSugeridos] = useState<ItemEscolha[] | null>(null);
  const [ultimos, setUltimos] = useState<ItemEscolha[] | null>(null);

  const integracaoErpQuery = useQuery({ queryKey: ['pedido-integracao-erp'], queryFn: buscarPedidoIntegracaoErp });
  const exigeCodigoErp = integracaoErpQuery.data ?? false;
  const sugestaoQuery = useQuery({
    queryKey: ['sugestao-pedido', pontoVendaUuid],
    queryFn: () => buscarSugestaoPedido(pontoVendaUuid),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  // Mesma consulta (e cache offline) do "Repetir a última compra" do pedido.
  const ultimaQuery = useQuery({ queryKey: ['ultima-compra', pontoVendaUuid], queryFn: () => buscarUltimaCompra(pontoVendaUuid), retry: false });

  // Monta a lista uma vez; um refetch depois não apaga o que o vendedor já marcou e mudou.
  useEffect(() => {
    const dados = sugestaoQuery.data;
    if (dados) setSugeridos((atual) => atual ?? itensDaSugestao(dados));
  }, [sugestaoQuery.data]);
  const erpConhecido = integracaoErpQuery.isSuccess || integracaoErpQuery.isError;
  useEffect(() => {
    if (!erpConhecido || !ultimaQuery.isSuccess) return;
    const dados = ultimaQuery.data;
    setUltimos((atual) => atual ?? (dados ? itensDaUltimaCompra(dados, exigeCodigoErp) : []));
  }, [ultimaQuery.data, ultimaQuery.isSuccess, exigeCodigoErp, erpConhecido]);

  const estadoInteligente: EstadoAba = useMemo(() => {
    if (sugestaoQuery.isError) {
      return ehErroDeRede(sugestaoQuery.error)
        ? { tipo: 'sem_conexao', texto: 'A sugestão inteligente precisa de internet. A aba "Repetir última compra" funciona com o que já está no aparelho.' }
        : { tipo: 'erro', texto: mensagemDoErro(sugestaoQuery.error) };
    }
    if (!sugeridos) return { tipo: 'carregando' };
    if (!sugeridos.length) {
      return {
        tipo: 'vazio',
        titulo: 'Ainda não há sugestão para este cliente',
        texto: 'A sugestão usa o histórico de compras, o trade e o mix do cliente. Quando houver dados, ela aparece aqui.',
      };
    }
    return { tipo: 'pronto' };
  }, [sugestaoQuery.isError, sugestaoQuery.error, sugeridos]);

  const estadoUltima: EstadoAba = useMemo(() => {
    if (ultimaQuery.isError) {
      return ehErroDeRede(ultimaQuery.error)
        ? { tipo: 'sem_conexao', texto: 'A última compra deste cliente ainda não foi baixada para o aparelho. Conecte-se para ver.' }
        : { tipo: 'erro', texto: mensagemDoErro(ultimaQuery.error) };
    }
    if (!ultimos) return { tipo: 'carregando' };
    if (!ultimos.length) {
      const fora = ultimaQuery.data?.itens_fora ?? 0;
      return {
        tipo: 'vazio',
        titulo: 'Nada para repetir',
        texto: fora > 0 ? `Os itens da última compra estão fora de venda (${fora}).` : 'Este cliente ainda não tem compra registrada.',
      };
    }
    return { tipo: 'pronto' };
  }, [ultimaQuery.isError, ultimaQuery.error, ultimaQuery.data, ultimos]);

  const itens = (aba === 'inteligente' ? sugeridos : ultimos) ?? [];
  const pronto = (aba === 'inteligente' ? estadoInteligente : estadoUltima).tipo === 'pronto';
  const { n, total } = resumo(itens);
  const ultima = ultimaQuery.data ?? null;
  const avisoUltima = ultima
    ? `Os itens da última compra (${ultima.data.slice(8, 10)}/${ultima.data.slice(5, 7)}) com o preço de hoje. Confira antes de adicionar.${
        ultima.itens_fora > 0 ? ` ${ultima.itens_fora} ${ultima.itens_fora === 1 ? 'item está fora de venda e fica' : 'itens estão fora de venda e ficam'} de fora.` : ''
      }`
    : '';

  function adicionar() {
    const chave = `${Date.now()}`;
    const incluir: IncluirNoPedido =
      aba === 'inteligente'
        ? { chave, origem: 'SUGESTAO', itens: paraIncluir(itens) }
        : { chave, origem: 'ULTIMA_COMPRA', itens: ultima ? ultimaCompraEscolhida(ultima, itens) : [] };
    navigation.popTo('PedidoVenda', { incluirNoPedido: incluir }, { merge: true });
  }

  return (
    <View style={{ flex: 1, backgroundColor: cores.fundo }}>
      <View style={s.cabecalho}>
        <Text style={s.cliente} numberOfLines={1}>
          {`${fantasia ?? 'Cliente'} · ${pedidoUuid ? 'pedido em edição' : 'pedido novo'}`}
        </Text>
        <View style={s.abas} accessibilityRole="tablist">
          {(
            [
              ['inteligente', 'Sugestão inteligente'],
              ['ultima', 'Repetir última compra'],
            ] as const
          ).map(([chave, nome]) => (
            <Pressable
              key={chave}
              style={[s.aba, aba === chave && s.abaAtiva]}
              onPress={() => setAba(chave)}
              accessibilityRole="tab"
              accessibilityState={{ selected: aba === chave }}
            >
              <Text style={[s.abaTexto, aba === chave && s.abaTextoAtivo]}>{nome}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {aba === 'inteligente' ? (
        <ListaSugestao
          estado={estadoInteligente}
          aviso={AVISO_INTELIGENTE}
          itens={sugeridos ?? []}
          fora={sugestaoQuery.data?.ficaram_fora ?? []}
          onMudar={setSugeridos}
          onTentarDeNovo={() => void sugestaoQuery.refetch()}
        />
      ) : (
        <ListaSugestao estado={estadoUltima} aviso={avisoUltima} itens={ultimos ?? []} fora={[]} onMudar={setUltimos} onTentarDeNovo={() => void ultimaQuery.refetch()} />
      )}

      {pronto && (
        <View style={[s.rodape, { paddingBottom: espaco.md + insets.bottom }]}>
          <Pressable
            style={[s.botao, n === 0 && s.botaoDesligado]}
            onPress={adicionar}
            disabled={n === 0}
            accessibilityRole="button"
            accessibilityState={{ disabled: n === 0 }}
          >
            <Text style={s.botaoTexto}>{`Adicionar ${n} ${n === 1 ? 'item' : 'itens'} ao pedido · ${formatarMoeda(total)}`}</Text>
          </Pressable>
          <Text style={s.nota}>Os itens entram no pedido e você ainda pode mudar tudo antes de emitir.</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  cabecalho: { backgroundColor: cores.fundoCard, borderBottomWidth: 1, borderBottomColor: cores.borda, paddingTop: espaco.sm },
  cliente: { ...tipografia.corpoSecundario, color: cores.textoSecundario, paddingHorizontal: espaco.lg },
  abas: { flexDirection: 'row', marginTop: espaco.sm },
  aba: { flex: 1, alignItems: 'center', paddingVertical: espaco.md, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  abaAtiva: { borderBottomColor: cores.primaria },
  abaTexto: { ...tipografia.corpoSecundario, fontWeight: '600', color: cores.textoSecundario },
  abaTextoAtivo: { color: cores.primariaEscura, fontWeight: '700' },
  rodape: { backgroundColor: cores.fundoCard, borderTopWidth: 1, borderTopColor: cores.borda, paddingHorizontal: espaco.lg, paddingTop: espaco.md, gap: espaco.xs },
  botao: { height: 52, borderRadius: raio.md, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center', paddingHorizontal: espaco.md },
  botaoDesligado: { opacity: 0.5 },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
  nota: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, textAlign: 'center' },
});
