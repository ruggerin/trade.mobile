import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buscarProdutosParaPedido } from '../../../lib/api/produtosAuditoria';
import { embalagemInicial } from '../../../lib/condicoesVenda';
import { formatarMoeda, mensagemErroPedido } from '../../../lib/pedidoVenda';
import { useDebounce } from '../../../lib/useDebounce';
import { cores, espaco, raio, tipografia } from '../../../theme';
import type { ProdutoCatalogo } from '../../../types/api';
import { dadosDoCatalogo, type CondicoesDoItem } from '../linhas';
import { Miniatura } from '../ui';
import { Botao, pf, Topo } from './comum';

function detalheDoProduto(p: ProdutoCatalogo, c: CondicoesDoItem): string {
  const emb = embalagemInicial(p.embalagens);
  const preco = dadosDoCatalogo(p, c).preco.precoTabela;
  return [
    p.codigo_externo ? `Cód. ${p.codigo_externo}` : null,
    emb && emb.fator > 1 ? `${(emb.unidade ?? 'emb.').toLowerCase()} com ${emb.fator}` : 'unidade',
    preco !== null ? formatarMoeda(preco) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Por que o produto não pode entrar no pedido (null = pode). */
export function bloqueioDoProduto(p: ProdutoCatalogo, c: CondicoesDoItem, exigeCodigoErp: boolean): string | null {
  if (exigeCodigoErp && !p.codigo_externo) return 'Sem código do ERP';
  const { preco, naFilial } = dadosDoCatalogo(p, c);
  if (preco.precoTabela === null) return 'Sem preço';
  if (naFilial.bloqueado) return 'Bloqueado nesta filial';
  return null;
}

// Trocar o produto de um item lido, ou acrescentar o que a leitura não pegou (protótipo Trocar):
// a mesma busca do pedido (nome, código ou código de barras, com ou sem internet), com os
// sugeridos da leitura no topo.
export function TrocarProduto({
  visivel,
  titulo,
  escrito,
  sugeridos,
  condicoes,
  exigeCodigoErp,
  onEscolher,
  onFechar,
}: {
  visivel: boolean;
  titulo: string;
  escrito: string | null;
  sugeridos: ProdutoCatalogo[];
  condicoes: CondicoesDoItem;
  exigeCodigoErp: boolean;
  onEscolher: (p: ProdutoCatalogo) => void;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [busca, setBusca] = useState('');
  const [escolhido, setEscolhido] = useState<ProdutoCatalogo | null>(sugeridos[0] ?? null);
  const termo = useDebounce(busca.trim(), 300);

  useEffect(() => {
    if (visivel) {
      setBusca('');
      setEscolhido(sugeridos[0] ?? null);
    }
    // Só ao abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visivel]);

  const query = useQuery({
    queryKey: ['produtos-catalogo', 'pedido-por-foto', termo],
    queryFn: () => buscarProdutosParaPedido(termo, 1),
    enabled: visivel && termo.length > 0,
  });
  const lista = termo ? (query.data?.produtos ?? []) : sugeridos;
  const sugeridoId = sugeridos[0]?.id;

  return (
    <Modal visible={visivel} animationType="slide" presentationStyle="fullScreen" onRequestClose={onFechar}>
      <View style={pf.tela}>
        <Topo titulo={titulo} sub={escrito ? `Escrito: “${escrito}”` : null} topo={insets.top} onFechar={onFechar} rotuloFechar="Voltar" icone="arrow-left" />
        <View style={s.topoBusca}>
          <View style={s.busca}>
            <MaterialCommunityIcons name="magnify" size={20} color={cores.textoSecundario} />
            <TextInput
              style={s.buscaInput}
              value={busca}
              onChangeText={setBusca}
              placeholder="Nome, código ou código de barras"
              placeholderTextColor={cores.textoTerciario}
              autoCorrect={false}
              autoFocus={sugeridos.length === 0}
              returnKeyType="search"
              accessibilityLabel="Buscar produto"
            />
            {!!busca && (
              <Pressable onPress={() => setBusca('')} hitSlop={10} accessibilityLabel="Limpar a busca">
                <MaterialCommunityIcons name="close-circle" size={18} color={cores.textoTerciario} />
              </Pressable>
            )}
          </View>
          <Text style={pf.rotulo}>{termo ? 'Resultados' : sugeridos.length ? 'Sugeridos pela leitura' : 'Busque o produto'}</Text>
          {query.data?.doCache && termo && <Text style={pf.ajuda}>Sem internet: busca no catálogo do aparelho.</Text>}
        </View>
        {termo && query.isLoading ? (
          <ActivityIndicator style={{ marginTop: espaco.xl }} color={cores.primaria} />
        ) : (
          <FlatList
            data={lista}
            keyExtractor={(p) => p.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: espaco.lg, paddingBottom: espaco.xl, gap: espaco.sm }}
            ListEmptyComponent={
              <Text style={[pf.ajuda, { textAlign: 'center', marginTop: espaco.xl }]}>
                {query.isError ? mensagemErroPedido(query.error, 'Não foi possível buscar.') : termo ? 'Nenhum produto encontrado.' : 'Digite o nome, o código ou o código de barras.'}
              </Text>
            }
            renderItem={({ item: p }) => {
              const marcado = escolhido?.id === p.id;
              const bloqueio = bloqueioDoProduto(p, condicoes, exigeCodigoErp);
              return (
                <Pressable
                  style={[s.opcao, marcado && s.opcaoMarcada, !!bloqueio && { opacity: 0.5 }]}
                  onPress={() => setEscolhido(p)}
                  disabled={!!bloqueio}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: marcado, disabled: !!bloqueio }}
                  accessibilityLabel={`${p.descricao}${bloqueio ? `, ${bloqueio}` : ''}`}
                >
                  <Miniatura descricao={p.descricao} tamanho={40} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={s.nome} numberOfLines={2}>
                      {p.descricao}
                    </Text>
                    <Text style={s.detalhe}>{bloqueio ?? detalheDoProduto(p, condicoes)}</Text>
                  </View>
                  {p.id === sugeridoId && !termo && <Text style={s.selo}>Sugerido</Text>}
                </Pressable>
              );
            }}
          />
        )}
        <View style={[pf.rodape, { paddingBottom: Math.max(insets.bottom, espaco.lg) }]}>
          <Botao rotulo="Usar este produto" icone="check" onPress={() => escolhido && onEscolher(escolhido)} desabilitado={!escolhido || !!bloqueioDoProduto(escolhido, condicoes, exigeCodigoErp)} />
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  topoBusca: { padding: espaco.lg, gap: espaco.sm },
  busca: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, height: 48, paddingHorizontal: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard },
  buscaInput: { ...tipografia.corpo, flex: 1, color: cores.texto, paddingVertical: 0 },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard },
  opcaoMarcada: { borderWidth: 2, borderColor: cores.primaria, backgroundColor: cores.primariaClara },
  nome: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  detalhe: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  selo: { ...tipografia.legenda, color: cores.primariaEscura, backgroundColor: cores.primariaMedia, borderRadius: raio.pill, paddingHorizontal: espaco.sm, paddingVertical: 2, overflow: 'hidden' },
});
