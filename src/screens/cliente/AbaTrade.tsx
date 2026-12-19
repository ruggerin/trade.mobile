import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import type { ErroDaAba, OcorrenciasTrade, OcorrenciaTrade, ProdutoFicha } from '../../lib/api/fichaCliente';
import { cores, espaco, raio, tipografia } from '../../theme';

// Aba Trade da ficha do cliente (docs/138): rupturas e alertas abertos que o promotor registrou na
// loja (GET /pontos-venda/{uuid}/ocorrencias-trade). Só leitura: o "Ciente" do vendedor ainda não
// existe no servidor (quem fecha o alerta é o gestor, no Painel de Atividades). Ruptura com produto
// vendável ganha "Incluir no pedido"; com alguma, "Emitir pedido de reposição" abre o pedido com todos
// os produtos em ruptura de uma vez (docs/168 §5, Praxis #462).
export function AbaTrade({
  dados,
  carregando,
  erro,
  onTentar,
  onIncluir,
  onEmitirReposicao,
}: {
  dados: OcorrenciasTrade | undefined;
  carregando: boolean;
  erro: ErroDaAba;
  onTentar: () => void;
  onIncluir: ((produto: ProdutoFicha) => void) | null;
  onEmitirReposicao: ((produtos: ProdutoFicha[]) => void) | null;
}) {
  if (carregando) return <ActivityIndicator color={cores.primaria} />;
  if (!dados) {
    return (
      <View style={s.vazio}>
        <Text style={s.vazioTexto}>{erro === 'rede' ? 'Sem conexão: as ocorrências do promotor aparecem quando a rede voltar.' : 'Não foi possível carregar as ocorrências. O servidor não respondeu como esperado; tente de novo.'}</Text>
        <Pressable style={s.tentar} onPress={onTentar} accessibilityRole="button">
          <Text style={s.tentarTexto}>Tentar de novo</Text>
        </Pressable>
      </View>
    );
  }
  if (dados.ocorrencias.length === 0) {
    return <Text style={s.vazioTexto}>{`Nenhuma ruptura nem alerta aberto do promotor nesta loja nos últimos ${dados.dias} dias.`}</Text>;
  }

  const reposicao = onEmitirReposicao ? produtosDeReposicao(dados.ocorrencias) : [];
  return (
    <>
      {reposicao.length > 0 && (
        <Pressable
          style={({ pressed }) => [s.reposicao, pressed && { backgroundColor: cores.primariaEscura }]}
          onPress={() => onEmitirReposicao?.(reposicao)}
          accessibilityRole="button"
          accessibilityLabel={`Emitir pedido de reposição com ${reposicao.length} ${reposicao.length === 1 ? 'produto' : 'produtos'} em ruptura`}
        >
          <Text style={s.reposicaoTexto}>Emitir pedido de reposição</Text>
          <Text style={s.reposicaoSub}>{reposicao.length === 1 ? 'Abre o pedido com o produto em ruptura' : `Abre o pedido com os ${reposicao.length} produtos em ruptura`}</Text>
        </Pressable>
      )}
      <Text style={s.resumo}>{`Do promotor nos últimos ${dados.dias} dias · ${dados.ocorrencias.length} ${dados.ocorrencias.length === 1 ? 'ocorrência aberta' : 'ocorrências abertas'}`}</Text>
      {dados.ocorrencias.map((o) => (
        <Ocorrencia key={o.id} o={o} onIncluir={onIncluir} />
      ))}
    </>
  );
}

/** Produtos das rupturas que podem entrar no pedido (vendáveis), sem repetir o mesmo produto. */
export function produtosDeReposicao(ocorrencias: OcorrenciaTrade[]): (ProdutoFicha & { preco_tabela: number })[] {
  const vistos = new Set<string>();
  const produtos: (ProdutoFicha & { preco_tabela: number })[] = [];
  for (const o of ocorrencias) {
    if (o.tipo !== 'RUPTURA' || !podeIncluir(o.produto) || vistos.has(o.produto.id)) continue;
    vistos.add(o.produto.id);
    produtos.push(o.produto);
  }
  return produtos;
}

export function podeIncluir(p: ProdutoFicha | null): p is ProdutoFicha & { preco_tabela: number } {
  return !!p && p.ativo && p.preco_tabela !== null && p.preco_tabela > 0;
}

function Ocorrencia({ o, onIncluir }: { o: OcorrenciaTrade; onIncluir: ((produto: ProdutoFicha) => void) | null }) {
  const ruptura = o.tipo === 'RUPTURA';
  const quando = o.visita_em ?? o.ocorrido_em;
  const data = quando ? new Date(quando).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : null;
  const texto = [o.observacao, [o.promotor && `Registrado por ${o.promotor}`, data && `em ${data}`].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  return (
    <View style={s.cartao}>
      <View style={[s.selo, { backgroundColor: ruptura ? cores.erroFundo : cores.acentoMedio }]}>
        <Text style={[s.seloTexto, { color: ruptura ? cores.erroTexto : cores.acentoTexto }]}>{ruptura ? 'Ruptura' : (o.tipo_registro ?? 'Alerta')}</Text>
      </View>
      <Text style={s.titulo}>{o.produto?.descricao ?? o.tipo_registro ?? 'Ocorrência'}</Text>
      {!!texto && <Text style={s.texto}>{texto}</Text>}
      {ruptura && onIncluir && podeIncluir(o.produto) && (
        <Pressable style={({ pressed }) => [s.incluir, pressed && { opacity: 0.85 }]} onPress={() => onIncluir(o.produto!)} accessibilityRole="button">
          <Text style={s.incluirTexto}>Incluir no pedido</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  resumo: { fontSize: 12, color: cores.textoSecundario },
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md + 2, padding: espaco.md, gap: 6 },
  selo: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: raio.pill },
  seloTexto: { fontSize: 11, fontWeight: '700' },
  titulo: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  texto: { fontSize: 12, color: cores.textoSecundario, lineHeight: 17 },
  incluir: { alignSelf: 'flex-start', marginTop: 2, height: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: raio.sm + 2, backgroundColor: cores.primariaClara },
  incluirTexto: { fontSize: 13, fontWeight: '700', color: cores.primariaEscura },
  reposicao: { minHeight: 56, justifyContent: 'center', alignItems: 'center', paddingHorizontal: espaco.md, paddingVertical: espaco.sm, borderRadius: raio.md, backgroundColor: cores.primaria, gap: 2 },
  reposicaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
  reposicaoSub: { fontSize: 12, color: cores.onPrimaria },
  vazio: { alignItems: 'center', gap: espaco.md, padding: espaco.lg },
  vazioTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center', padding: espaco.md },
  tentar: { paddingHorizontal: espaco.lg, paddingVertical: 10, borderRadius: raio.sm, backgroundColor: cores.primariaClara },
  tentarTexto: { fontWeight: '700', color: cores.primaria },
});
