import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { usePedidosNaFila } from '../components/PedidosNaFila';
import { buscarPoliticaSaldoFlex } from '../lib/api/parametros';
import { buscarMeuSaldoFlex } from '../lib/api/saldoFlex';
import { formatarMoeda, mensagemErroPedido } from '../lib/pedidoVenda';
import { filaParaFlex, liquidoDaFila, montarExtrato, POLITICA_DESLIGADA, textoCredito, type FiltroExtrato } from '../lib/saldoFlex';
import { useEspacoInferior } from '../lib/useEspacoInferior';
import { cores, espaco, raio, tipografia } from '../theme';

// Extrato do saldo flex do vendedor (docs/160, protótipo V3 "ExtratoFlex"). Aberto pelo cartão
// "Saldo flex" do Início e pelo Fechar do pedido. Funciona sem internet: o extrato é a última
// resposta guardada e os pedidos da fila do aparelho entram no topo, marcados "No aparelho · confere
// ao enviar" (o servidor é quem lança).

const FILTROS: [FiltroExtrato, string][] = [
  ['todos', 'Todos'],
  ['saidas', 'Saídas'],
  ['entradas', 'Entradas'],
];

export function ExtratoFlexScreen() {
  const espacoInferior = useEspacoInferior();
  const [filtro, setFiltro] = useState<FiltroExtrato>('todos');
  const politicaQuery = useQuery({ queryKey: ['politica-saldo-flex'], queryFn: buscarPoliticaSaldoFlex });
  const politica = politicaQuery.data ?? POLITICA_DESLIGADA;
  const saldoQuery = useQuery({ queryKey: ['saldo-flex'], queryFn: buscarMeuSaldoFlex, retry: false });
  const { pedidos } = usePedidosNaFila();
  const fila = filaParaFlex(pedidos);
  const naFila = liquidoDaFila(fila);

  if (saldoQuery.isLoading) {
    return (
      <View style={s.centro}>
        <ActivityIndicator size="large" color={cores.primaria} />
      </View>
    );
  }
  if (saldoQuery.isError && !saldoQuery.data) {
    return (
      <View style={s.centro}>
        <Text style={s.vazio}>{mensagemErroPedido(saldoQuery.error, 'Não foi possível carregar o saldo. Abra com internet uma vez para guardar no aparelho.')}</Text>
        <Pressable style={s.botao} onPress={() => void saldoQuery.refetch()} accessibilityRole="button">
          <Text style={s.botaoTexto}>Tentar de novo</Text>
        </Pressable>
      </View>
    );
  }

  const dados = saldoQuery.data!;
  const saldo = Math.round((dados.saldo + naFila) * 100) / 100;
  const movimentos = montarExtrato(dados.movimentos, fila, filtro);
  const limite = politica.limite_negativo;

  return (
    <ScrollView
      style={s.tela}
      contentContainerStyle={{ padding: espaco.lg, gap: espaco.md, paddingBottom: espacoInferior + espaco.xl }}
      refreshControl={<RefreshControl refreshing={saldoQuery.isRefetching} onRefresh={() => void saldoQuery.refetch()} />}
    >
      <View style={s.cartao} accessibilityLabel={`Saldo agora: ${formatarMoeda(saldo)}`}>
        <Text style={s.rotulo}>Saldo agora</Text>
        <Text style={[s.saldo, { color: saldo < 0 ? cores.erroTexto : cores.sucessoTexto }]}>{formatarMoeda(saldo)}</Text>
        <Text style={s.sub}>
          {naFila !== 0 ? 'já descontados os pedidos do aparelho, que conferem ao enviar' : 'seu saldo para dar desconto'}
        </Text>
        <View style={s.regras}>
          <Regra rotulo="Vender abaixo da tabela" valor="sai do saldo" />
          <Regra rotulo="Vender acima da tabela" valor={textoCredito(politica.credito_pct)} />
          <Regra
            rotulo="Pode ficar negativo até"
            valor={limite > 0 ? `−${formatarMoeda(limite)}` : 'não pode ficar negativo'}
          />
          <Regra rotulo="Passou do limite" valor={politica.sem_saldo === 'IMPEDE' ? 'o pedido não é enviado' : 'vai para autorização do gestor'} />
          <Regra rotulo="Desconto de campanha" valor="não sai do saldo" />
        </View>
      </View>

      <View style={s.filtros} accessibilityRole="radiogroup" accessibilityLabel="Filtrar movimentos">
        {FILTROS.map(([id, nome]) => (
          <Pressable key={id} style={[s.filtro, filtro === id && s.filtroMarcado]} onPress={() => setFiltro(id)} accessibilityRole="radio" accessibilityState={{ checked: filtro === id }}>
            <Text style={[s.filtroTexto, filtro === id && { color: cores.onPrimaria }]}>{nome}</Text>
          </Pressable>
        ))}
      </View>

      <View style={s.lista}>
        {movimentos.length === 0 ? (
          <Text style={[s.vazio, { padding: espaco.lg }]}>Nenhum movimento {filtro === 'saidas' ? 'de saída' : filtro === 'entradas' ? 'de entrada' : 'ainda'}.</Text>
        ) : (
          movimentos.map((m, i) => (
            <View key={m.id} style={[s.mov, i > 0 && s.divisor]}>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={s.movTitulo} numberOfLines={2}>
                  {m.titulo}
                </Text>
                <Text style={s.movTexto}>{[m.data, m.texto].filter(Boolean).join(' · ')}</Text>
                {m.local && (
                  <View style={s.local}>
                    <Text style={s.localTexto}>No aparelho · confere ao enviar</Text>
                  </View>
                )}
              </View>
              <Text style={[s.movValor, { color: m.valor < 0 ? cores.erroTexto : cores.sucessoTexto }]}>
                {m.valor < 0 ? '−' : '+'}
                {formatarMoeda(Math.abs(m.valor))}
              </Text>
            </View>
          ))
        )}
      </View>

      <Text style={s.nota}>O gestor ajusta o saldo pelo admin, sempre com motivo. Os últimos 100 movimentos aparecem aqui.</Text>
    </ScrollView>
  );
}

function Regra({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={s.regra}>
      <Text style={s.regraRotulo}>{rotulo}</Text>
      <Text style={s.regraValor}>{valor}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: espaco.xl, gap: espaco.md, backgroundColor: cores.fundo },
  cartao: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, padding: espaco.md, gap: 2 },
  rotulo: { ...tipografia.legenda, color: cores.textoSecundario },
  saldo: { fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'] },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  regras: { marginTop: espaco.sm, paddingTop: espaco.sm, borderTopWidth: 1, borderTopColor: cores.divisor, gap: espaco.xs },
  regra: { flexDirection: 'row', justifyContent: 'space-between', gap: espaco.md },
  regraRotulo: { ...tipografia.corpoSecundario, fontSize: 13, color: cores.textoSecundario, flexShrink: 0 },
  regraValor: { ...tipografia.corpoSecundario, fontSize: 13, fontWeight: '600', color: cores.texto, textAlign: 'right', flexShrink: 1 },
  filtros: { flexDirection: 'row', gap: espaco.sm },
  filtro: { height: 36, paddingHorizontal: espaco.md, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard, justifyContent: 'center' },
  filtroMarcado: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  filtroTexto: { ...tipografia.legenda, fontSize: 13, color: cores.texto },
  lista: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, overflow: 'hidden' },
  mov: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  movTitulo: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  movTexto: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  movValor: { ...tipografia.destaque, fontSize: 15, fontVariant: ['tabular-nums'] },
  local: { alignSelf: 'flex-start', paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill, backgroundColor: cores.acentoMedio, marginTop: 2 },
  localTexto: { ...tipografia.legenda, fontSize: 11, color: cores.acentoTexto },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
  nota: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, paddingHorizontal: espaco.xs },
  botao: { height: 48, paddingHorizontal: espaco.xl, borderRadius: raio.md, backgroundColor: cores.primaria, justifyContent: 'center' },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
});
