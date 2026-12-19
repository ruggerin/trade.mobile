import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/base/Texto';
import { buscarPedidoVenda } from '../../lib/api/pedidosVenda';
import { listarPontosVenda } from '../../lib/api/pontosVenda';
import { duplicarPedidoVenda } from '../../lib/api/posVendaPedido';
import { tituloDoPedido } from '../../lib/esteiraPedido';
import { useEstaOnline } from '../../lib/network';
import { mensagemErroPedido } from '../../lib/pedidoVenda';
import { useDebounce } from '../../lib/useDebounce';
import { gerarUuidLocal } from '../../lib/uuid';
import type { NavegacaoPosVenda } from '../../navigation/rotasPosVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import { Aviso, Botao, dataHora, EstadoServidor, moedaBR, Rodape, TopoTicket, ui } from './ui';

type Props = NativeStackScreenProps<NavegacaoPosVenda, 'DuplicarPedido'>;
type Para = 'mesmo' | 'outro';

// Duplicar pedido (docs/137 §4, docs/136 §2.1, protótipo "Duplicar"): mesmo cliente ou outro da carteira.
// O servidor recalcula pela tabela de hoje e devolve o que mudou; precisa de internet.
export function DuplicarPedidoScreen({ navigation, route }: Props) {
  const { pedidoId } = route.params;
  const online = useEstaOnline();
  const [para, setPara] = useState<Para>('mesmo');
  const [busca, setBusca] = useState('');
  const buscaDebounced = useDebounce(busca, 300);
  const [destino, setDestino] = useState<{ id: string; fantasia: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Um uuid por destino: um toque duplo devolve a mesma cópia, e trocar de cliente depois de duplicar
  // cria outra (o mesmo uuid devolveria a primeira).
  const uuids = useRef(new Map<string, string>());

  const query = useQuery({ queryKey: ['pedido-venda', pedidoId, 'acompanhamento'], queryFn: () => buscarPedidoVenda(pedidoId) });
  const clientesQuery = useQuery({
    queryKey: ['pontos-venda', 'duplicar', buscaDebounced],
    queryFn: () => listarPontosVenda(buscaDebounced || undefined),
    enabled: para === 'outro',
  });
  const pedido = query.data?.pedido_venda;

  if (!pedido) {
    return (
      <View style={ui.tela}>
        <TopoTicket titulo="Duplicar pedido" onVoltar={() => navigation.goBack()} rotuloVoltar="Cancelar e voltar" />
        {query.isLoading ? (
          <ActivityIndicator style={{ marginTop: espaco.xl }} size="large" color={cores.primaria} />
        ) : (
          <EstadoServidor online={online} mensagem={mensagemErroPedido(query.error, 'Não foi possível abrir o pedido.')} onTentar={() => void query.refetch()} />
        )}
      </View>
    );
  }

  const mesmoCliente = pedido.ponto_venda ?? null;
  const alvo = para === 'mesmo' ? mesmoCliente : destino;
  const itens = pedido.itens?.length ?? pedido.total_itens ?? 0;
  const clientes = (clientesQuery.data?.pontos_venda ?? []).filter((c) => c.id !== mesmoCliente?.id).slice(0, 30);

  async function continuar() {
    if (!pedido || !alvo || enviando) return;
    if (!online) {
      setErro('Sem conexão. Duplicar precisa de internet: o servidor confere preço, estoque e regras do cliente de hoje.');
      return;
    }
    setErro(null);
    setEnviando(true);
    let uuid = uuids.current.get(alvo.id);
    if (!uuid) {
      uuid = gerarUuidLocal();
      uuids.current.set(alvo.id, uuid);
    }
    try {
      const resposta = await duplicarPedidoVenda(pedido.id, {
        uuid_aparelho: uuid,
        ...(para === 'outro' ? { ponto_venda_uuid: alvo.id } : {}),
      });
      navigation.replace('OQueMudou', {
        origem: 'duplicar',
        pedido: resposta.pedido_venda,
        mudancas: resposta.mudancas,
        anterior: { titulo: tituloDoPedido(pedido), cliente: pedido.ponto_venda?.fantasia ?? '—', total: pedido.total, itens, criadoEm: pedido.created_at },
      });
    } catch (e) {
      setErro(mensagemErroPedido(e, 'Não foi possível duplicar o pedido.'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <View style={ui.tela}>
      <TopoTicket titulo="Duplicar pedido" onVoltar={() => navigation.goBack()} rotuloVoltar="Cancelar e voltar" />
      <ScrollView contentContainerStyle={ui.corpo} keyboardShouldPersistTaps="handled">
        <View style={s.origem}>
          <Text style={s.rotulo}>Copiar itens do</Text>
          <Text style={s.origemTitulo}>
            {tituloDoPedido(pedido)} · {pedido.ponto_venda?.fantasia ?? '—'}
          </Text>
          <Text style={s.origemSub}>
            {[dataHora(pedido.created_at).slice(0, 5), `${itens} ${itens === 1 ? 'item' : 'itens'}`, moedaBR(pedido.total), pedido.plano_pagamento?.descricao].filter(Boolean).join(' · ')}
          </Text>
        </View>

        <Text style={s.legenda}>Para qual cliente?</Text>
        <View style={{ gap: espaco.sm }} accessibilityRole="radiogroup">
          <Opcao marcada={para === 'mesmo'} titulo="Mesmo cliente" sub={mesmoCliente?.fantasia ?? '—'} onPress={() => setPara('mesmo')} />
          <Opcao marcada={para === 'outro'} titulo="Outro cliente" sub={destino ? destino.fantasia : 'Escolha na sua carteira'} onPress={() => setPara('outro')} />
        </View>

        {para === 'outro' && (
          <View style={{ gap: espaco.sm }}>
            <View style={s.busca}>
              <MaterialCommunityIcons name="magnify" size={20} color={cores.textoTerciario} />
              <TextInput
                style={s.buscaCampo}
                value={busca}
                onChangeText={setBusca}
                placeholder="Buscar cliente da carteira"
                placeholderTextColor={cores.textoTerciario}
                accessibilityLabel="Buscar cliente da carteira"
                autoCorrect={false}
              />
            </View>
            {clientesQuery.isLoading ? (
              <ActivityIndicator color={cores.primaria} />
            ) : clientes.length === 0 ? (
              <Text style={s.vazio}>Nenhum cliente encontrado na carteira.</Text>
            ) : (
              clientes.map((c) => {
                const marcado = destino?.id === c.id;
                return (
                  <Pressable
                    key={c.id}
                    style={[s.cliente, marcado && s.marcado]}
                    onPress={() => setDestino({ id: c.id, fantasia: c.fantasia })}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: marcado }}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.clienteNome} numberOfLines={1}>
                        {c.fantasia}
                      </Text>
                      <Text style={s.clienteSub} numberOfLines={1}>
                        {[c.codigo_externo ? `Cód. ${c.codigo_externo}` : null, c.bairro].filter(Boolean).join(' · ') || c.cidade}
                      </Text>
                    </View>
                    {marcado && <MaterialCommunityIcons name="check-circle" size={22} color={cores.primaria} />}
                  </Pressable>
                );
              })
            )}
          </View>
        )}

        <Aviso
          texto={`Os preços são recalculados pela tabela de hoje${para === 'outro' ? ', com a tabela, o plano e as regras do cliente novo' : ''}. Descontos negociados não são copiados. Na próxima tela você vê o que mudou antes de abrir o pedido.`}
        />
        {!!erro && <Aviso tom="erro" icone="alert-circle-outline" texto={erro} />}
      </ScrollView>
      <Rodape>
        <Botao titulo="Continuar" icone="arrow-right" onPress={() => void continuar()} ocupado={enviando} desabilitado={!alvo} />
      </Rodape>
    </View>
  );
}

function Opcao({ marcada, titulo, sub, onPress }: { marcada: boolean; titulo: string; sub: string; onPress: () => void }) {
  return (
    <Pressable style={[s.opcao, marcada && s.marcado]} onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: marcada }}>
      <View style={[s.anel, marcada && { borderColor: cores.primaria }]}>{marcada && <View style={s.miolo} />}</View>
      <View style={{ flex: 1 }}>
        <Text style={s.opcaoTitulo}>{titulo}</Text>
        <Text style={s.clienteSub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  origem: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.lg, gap: 2 },
  rotulo: { ...tipografia.rotulo, color: cores.textoSecundario },
  origemTitulo: { ...tipografia.destaque, color: cores.texto },
  origemSub: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  legenda: { ...tipografia.subtitulo, color: cores.texto, marginTop: espaco.sm },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, backgroundColor: cores.fundoCard, borderWidth: 1.5, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.lg },
  marcado: { borderColor: cores.primaria, backgroundColor: cores.primariaClara },
  anel: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: cores.textoTerciario, alignItems: 'center', justifyContent: 'center' },
  miolo: { width: 10, height: 10, borderRadius: 5, backgroundColor: cores.primaria },
  opcaoTitulo: { ...tipografia.destaque, color: cores.texto },
  busca: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: espaco.md },
  buscaCampo: { flex: 1, minHeight: 46, ...tipografia.corpo, color: cores.texto },
  cliente: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, padding: espaco.md },
  clienteNome: { ...tipografia.destaque, fontSize: 14.5, color: cores.texto },
  clienteSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center', padding: espaco.md },
});
