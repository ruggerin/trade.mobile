import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/base/Texto';
import type { ItemForaSugestao } from '../../lib/api/sugestaoPedido';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { marcarTodos, resumo, SELO_MOTIVO, somarUm, subtotalDoItem, todosMarcados, type ItemEscolha } from '../../lib/sugestaoPedido';
import { cores, espaco, raio, tipografia } from '../../theme';

// Corpo de uma aba da tela "Sugestão de pedido" (docs/139): aviso fixo, contagem com
// "Marcar/Desmarcar todos", os itens (selo do motivo, texto, quantidade editável) e "Ficaram fora".
// Os estados (carregando, sem conexão, erro, vazio) vêm prontos da tela.

export type EstadoAba =
  | { tipo: 'carregando' }
  | { tipo: 'sem_conexao'; texto: string }
  | { tipo: 'erro'; texto: string }
  | { tipo: 'vazio'; titulo: string; texto: string }
  | { tipo: 'pronto' };

export function ListaSugestao({
  estado,
  aviso,
  itens,
  fora,
  onMudar,
  onTentarDeNovo,
}: {
  estado: EstadoAba;
  aviso: string;
  itens: ItemEscolha[];
  fora: ItemForaSugestao[];
  onMudar: (itens: ItemEscolha[]) => void;
  onTentarDeNovo?: () => void;
}) {
  if (estado.tipo === 'carregando') {
    return (
      <View style={s.centro}>
        <ActivityIndicator color={cores.primaria} />
        <Text style={s.centroTexto}>Montando a sugestão…</Text>
      </View>
    );
  }
  if (estado.tipo !== 'pronto') {
    const semConexao = estado.tipo === 'sem_conexao';
    return (
      <View style={s.centro}>
        <MaterialCommunityIcons
          name={semConexao ? 'wifi-off' : estado.tipo === 'erro' ? 'alert-circle-outline' : 'lightbulb-outline'}
          size={40}
          color={cores.textoTerciario}
        />
        <Text style={s.centroTitulo}>{semConexao ? 'Sem conexão' : estado.tipo === 'erro' ? 'Não deu para montar a sugestão' : estado.titulo}</Text>
        <Text style={s.centroTexto}>{estado.texto}</Text>
        {(semConexao || estado.tipo === 'erro') && onTentarDeNovo && (
          <Pressable style={s.botaoSuave} onPress={onTentarDeNovo} accessibilityRole="button">
            <MaterialCommunityIcons name="refresh" size={18} color={cores.primaria} />
            <Text style={s.botaoSuaveTexto}>Tentar de novo</Text>
          </Pressable>
        )}
      </View>
    );
  }

  const { marcados } = resumo(itens);
  const todos = todosMarcados(itens);
  const mudarItem = (produtoId: string, f: (i: ItemEscolha) => ItemEscolha) => onMudar(itens.map((i) => (i.produtoId === produtoId ? f(i) : i)));

  return (
    <ScrollView contentContainerStyle={s.conteudo} keyboardShouldPersistTaps="handled">
      <View style={s.aviso}>
        <MaterialCommunityIcons name="information-outline" size={18} color={cores.primaria} />
        <Text style={s.avisoTexto}>{aviso}</Text>
      </View>

      <View style={s.barra}>
        <Text style={s.contagem}>{`${marcados} de ${itens.length} marcados`}</Text>
        <Pressable onPress={() => onMudar(marcarTodos(itens, !todos))} accessibilityRole="button" hitSlop={8}>
          <Text style={s.todos}>{todos ? 'Desmarcar todos' : 'Marcar todos'}</Text>
        </Pressable>
      </View>

      {itens.map((i) => {
        const selo = SELO_MOTIVO[i.selo];
        return (
          <View key={i.produtoId} style={[s.item, { borderColor: i.marcado ? cores.primariaBorda : cores.borda }]}>
            <View style={s.topo}>
              <Pressable
                style={[s.caixa, i.marcado && s.caixaMarcada]}
                onPress={() => mudarItem(i.produtoId, (x) => ({ ...x, marcado: !x.marcado }))}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: i.marcado }}
                accessibilityLabel={`Incluir ${i.descricao}`}
                hitSlop={8}
              >
                {i.marcado && <MaterialCommunityIcons name="check" size={16} color={cores.onPrimaria} />}
              </Pressable>
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Text style={s.nome} numberOfLines={2}>
                  {i.descricao}
                </Text>
                <View style={[s.selo, { backgroundColor: selo.fundo }]} accessibilityLabel={`Motivo: ${selo.rotulo}`} accessible>
                  <MaterialCommunityIcons name={selo.icone} size={12} color={selo.cor} />
                  <Text style={[s.seloTexto, { color: selo.cor }]}>{selo.rotulo}</Text>
                </View>
                <Text style={s.motivo}>{i.motivo}</Text>
              </View>
            </View>
            <View style={s.rodapeItem}>
              <View style={s.passo}>
                <Pressable style={s.passoBotao} onPress={() => mudarItem(i.produtoId, (x) => somarUm(x, -1))} accessibilityRole="button" accessibilityLabel="Diminuir quantidade">
                  <MaterialCommunityIcons name="minus" size={18} color={cores.primaria} />
                </Pressable>
                <TextInput
                  style={s.qtd}
                  value={i.quantidade}
                  onChangeText={(t) => mudarItem(i.produtoId, (x) => ({ ...x, quantidade: t }))}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                  accessibilityLabel={`Quantidade sugerida em ${i.unidade}`}
                />
                <Pressable style={s.passoBotao} onPress={() => mudarItem(i.produtoId, (x) => somarUm(x, 1))} accessibilityRole="button" accessibilityLabel="Aumentar quantidade">
                  <MaterialCommunityIcons name="plus" size={18} color={cores.primaria} />
                </Pressable>
              </View>
              <Text style={s.unidade}>{i.unidade}</Text>
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <Text style={s.subtotal}>{formatarMoeda(subtotalDoItem(i))}</Text>
                <Text style={s.cada}>{`${formatarMoeda(i.preco * i.fator)} cada`}</Text>
              </View>
            </View>
          </View>
        );
      })}

      {fora.length > 0 && (
        <View style={s.fora}>
          <Text style={s.foraTitulo}>Ficaram fora da sugestão</Text>
          {fora.map((f) => (
            <Text key={f.produto.id} style={s.foraTexto}>{`• ${f.produto.descricao}: ${f.fora}`}</Text>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  conteudo: { padding: espaco.lg, gap: espaco.md, paddingBottom: espaco.xxl },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: espaco.xl, gap: espaco.sm },
  centroTitulo: { ...tipografia.subtitulo, color: cores.texto, textAlign: 'center' },
  centroTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
  botaoSuave: { flexDirection: 'row', gap: espaco.sm, alignItems: 'center', justifyContent: 'center', height: 44, borderRadius: raio.md, backgroundColor: cores.primariaClara, paddingHorizontal: espaco.lg, marginTop: espaco.sm },
  botaoSuaveTexto: { ...tipografia.botao, color: cores.primaria },
  aviso: { flexDirection: 'row', gap: espaco.sm, padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.primariaClara, alignItems: 'flex-start' },
  avisoTexto: { ...tipografia.corpoSecundario, color: cores.primariaEscura, flex: 1 },
  barra: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  contagem: { ...tipografia.corpoSecundario, color: cores.textoSecundario, fontWeight: '600' },
  todos: { ...tipografia.corpoSecundario, color: cores.primaria, fontWeight: '700' },
  item: { backgroundColor: cores.fundoCard, borderWidth: 1, borderRadius: raio.lg, padding: espaco.md, gap: espaco.sm },
  topo: { flexDirection: 'row', gap: espaco.md, alignItems: 'flex-start' },
  caixa: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: cores.textoTerciario, backgroundColor: cores.fundoCard, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  caixaMarcada: { borderColor: cores.primaria, backgroundColor: cores.primaria },
  nome: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  selo: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: raio.pill },
  seloTexto: { fontSize: 11, fontWeight: '700' },
  motivo: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  rodapeItem: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  passo: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, overflow: 'hidden' },
  passoBotao: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.primariaClara },
  qtd: { width: 52, height: 36, textAlign: 'center', ...tipografia.destaque, color: cores.texto, padding: 0 },
  unidade: { ...tipografia.legenda, color: cores.textoSecundario },
  subtotal: { ...tipografia.destaque, color: cores.texto, fontVariant: ['tabular-nums'] },
  cada: { fontSize: 11, color: cores.textoTerciario, fontVariant: ['tabular-nums'] },
  fora: { padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.divisor, gap: 4 },
  foraTitulo: { ...tipografia.legenda, color: cores.textoSecundario },
  foraTexto: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
});
