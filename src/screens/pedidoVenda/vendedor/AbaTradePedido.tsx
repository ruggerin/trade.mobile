import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../../components/base/Texto';
import { ChipTipo } from '../../../components/encerramento/ocorrencias';
import { infoAlerta, nomeAlerta, origemDasOcorrencias, rupturaVendavel, type AlertaAberto } from '../../../lib/encerramentoVisita';
import { cores, espaco, raio, tipografia } from '../../../theme';

// Aba Trade do pedido do vendedor (docs/161, protótipo V3 PedidoTrade.dc.html). Só com
// PEDIDO_VENDA_ALERTAS_TRADE ligado. Rupturas com "Incluir no pedido" (vira "No pedido ✓"); o resto
// é "para você saber". Ruptura que entra no pedido conta como atendida no ciente ao encerrar.

export function AbaTradePedido({
  alertas,
  carregando,
  erro,
  noPedido,
  incluindo,
  onIncluir,
}: {
  alertas: AlertaAberto[];
  carregando: boolean;
  erro: boolean;
  /** Produtos que já estão nas linhas do pedido. */
  noPedido: ReadonlySet<string>;
  incluindo: string | null;
  onIncluir: (alerta: AlertaAberto) => void;
}) {
  if (carregando) return <ActivityIndicator style={{ marginTop: espaco.xl }} color={cores.primaria} />;
  if (erro && !alertas.length) return <Text style={s.vazio}>Não deu para buscar as ocorrências do trade agora. Elas aparecem quando a internet voltar.</Text>;
  if (!alertas.length) return <Text style={s.vazio}>Nenhuma ocorrência aberta do trade nesta loja.</Text>;

  const rupturas = alertas.filter((a) => a.tipo === 'RUPTURA');
  const outras = alertas.filter((a) => a.tipo !== 'RUPTURA');
  const origem = origemDasOcorrencias(alertas);

  return (
    <ScrollView contentContainerStyle={s.conteudo} testID="aba-trade-pedido">
      {rupturas.length > 0 && (
        <View style={{ gap: espaco.sm }}>
          <Text style={s.secao}>Faltando na gôndola</Text>
          <Text style={s.ajuda}>{origem ? `${origem}. ` : ''}Toque para levar ao pedido.</Text>
          {rupturas.map((a) => {
            const no = !!a.produto && noPedido.has(a.produto.id);
            const vendavel = rupturaVendavel(a);
            return (
              <View key={a.id} style={[s.cartao, !no && vendavel && s.cartaoRuptura]}>
                <ChipTipo alerta={a} />
                <Text style={s.nome}>{nomeAlerta(a)}</Text>
                <Text style={s.ajuda}>{infoAlerta(a)}</Text>
                {vendavel ? (
                  <Botao no={no} rotulo="Incluir no pedido" ocupado={incluindo === a.id} onPress={() => onIncluir(a)} cheio />
                ) : (
                  <Text style={s.ajuda}>Fora do catálogo de venda: só para você saber.</Text>
                )}
              </View>
            );
          })}
        </View>
      )}

      {outras.length > 0 && (
        <View style={{ gap: espaco.sm }}>
          <Text style={s.secao}>Outras ocorrências</Text>
          <Text style={s.ajuda}>Para você saber antes de falar com o comprador.</Text>
          {outras.map((a) => {
            const no = !!a.produto && noPedido.has(a.produto.id);
            // Estoque baixo na gôndola de produto vendável também pode ir ao pedido (protótipo V3).
            const incluir = a.tipo === 'ESTOQUE_GONDOLA' && !!a.produto?.vendavel;
            return (
              <View key={a.id} style={[s.cartao, s.cartaoLinha]}>
                <View style={{ flex: 1, gap: 4 }}>
                  <ChipTipo alerta={a} />
                  <Text style={s.nome}>{nomeAlerta(a)}</Text>
                  {infoAlerta(a) ? <Text style={s.ajuda}>{infoAlerta(a)}</Text> : null}
                </View>
                {incluir && <Botao no={no} rotulo="+ Incluir" ocupado={incluindo === a.id} onPress={() => onIncluir(a)} />}
              </View>
            );
          })}
        </View>
      )}

      <Text style={s.nota}>Ao encerrar a visita você vai dar ciente nestas ocorrências. Ruptura que entrar no pedido já conta como atendida.</Text>
    </ScrollView>
  );
}

function Botao({ no, rotulo, ocupado, onPress, cheio }: { no: boolean; rotulo: string; ocupado: boolean; onPress: () => void; cheio?: boolean }) {
  if (no) {
    return (
      <View style={[s.botao, s.botaoNo]} accessibilityLabel="Já está no pedido">
        <Text style={[s.botaoTexto, { color: cores.sucessoTexto }]}>No pedido ✓</Text>
      </View>
    );
  }
  return (
    <Pressable style={[s.botao, cheio ? s.botaoCheio : s.botaoClaro]} onPress={onPress} disabled={ocupado} accessibilityRole="button">
      {ocupado ? (
        <ActivityIndicator color={cheio ? cores.onPrimaria : cores.primaria} />
      ) : (
        <Text style={[s.botaoTexto, { color: cheio ? cores.onPrimaria : cores.primaria }]}>{rotulo}</Text>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  conteudo: { padding: espaco.lg, gap: espaco.xl, paddingBottom: espaco.xxl },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center', marginTop: espaco.xl, paddingHorizontal: espaco.lg },
  secao: { ...tipografia.destaque, color: cores.texto },
  ajuda: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  nota: { ...tipografia.corpoSecundario, color: cores.textoSecundario, fontStyle: 'italic' },
  cartao: { gap: espaco.xs, padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda },
  cartaoRuptura: { borderColor: cores.erroBorda },
  cartaoLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  nome: { ...tipografia.destaque, color: cores.texto },
  botao: { minHeight: 40, paddingHorizontal: espaco.md, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1, marginTop: espaco.xs },
  botaoCheio: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  botaoClaro: { backgroundColor: cores.primariaClara, borderColor: cores.primariaBorda },
  botaoNo: { backgroundColor: cores.sucessoFundo, borderColor: cores.sucesso },
  botaoTexto: { ...tipografia.botao, fontSize: 14 },
});
