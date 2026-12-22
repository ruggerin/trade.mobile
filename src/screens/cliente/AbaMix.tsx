import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import type { ErroDaAba, LinhaMixComprado, MixCliente, ProdutoFicha } from '../../lib/api/fichaCliente';
import type { ParecidosCompram } from '../../lib/api/leituraCliente';
import { cores, espaco, raio, tipografia } from '../../theme';
import { GrupoParecidos } from './LeituraCliente';

type Icone = keyof typeof MaterialCommunityIcons.glyphMap;

// Aba Mix da ficha do cliente (docs/138, #460): quanto do sortimento da loja ele compra e o que
// parou ou nunca comprou. Dados do servidor (GET /pontos-venda/{uuid}/mix-compras), com a última
// resposta guardada para abrir sem internet.
export function AbaMix({
  mix,
  carregando,
  erro,
  onTentar,
  onVerSugestao,
  parecidos = null,
  onIncluir = null,
}: {
  mix: MixCliente | undefined;
  carregando: boolean;
  /** 'rede' só quando o aparelho não alcançou o servidor; erro com resposta (403, 500) é 'servidor'. */
  erro: ErroDaAba;
  onTentar: () => void;
  onVerSugestao: (() => void) | null;
  /** "Clientes parecidos compram" (docs/188): só com CLIENTE_LEITURA_COMERCIAL_APP ligado. */
  parecidos?: ParecidosCompram | null;
  onIncluir?: ((produto: ProdutoFicha) => void) | null;
}) {
  if (carregando) return <ActivityIndicator color={cores.primaria} />;
  if (!mix) {
    return (
      <View style={s.vazio}>
        <Text style={s.vazioTexto}>{erro === 'rede' ? 'Sem conexão: o mix do cliente aparece quando a rede voltar.' : 'Não foi possível carregar o mix. O servidor não respondeu como esperado; tente de novo.'}</Text>
        <Pressable style={s.tentar} onPress={onTentar} accessibilityRole="button">
          <Text style={s.tentarTexto}>Tentar de novo</Text>
        </Pressable>
      </View>
    );
  }
  if (mix.sortimento_total === 0) {
    return (
      <View style={s.vazio}>
        <MaterialCommunityIcons name="view-grid-outline" size={36} color={cores.textoTerciario} />
        <Text style={s.vazioTexto}>Este cliente ainda não tem sortimento definido. O mix aparece quando a empresa cadastrar o sortimento da loja.</Text>
        {!!parecidos && (
          <View style={{ alignSelf: 'stretch' }}>
            <GrupoParecidos parecidos={parecidos} onIncluir={onIncluir} />
          </View>
        )}
      </View>
    );
  }

  const frequencia = (l: LinhaMixComprado) =>
    l.frequencia_dias ? `a cada ${l.frequencia_dias} ${l.frequencia_dias === 1 ? 'dia' : 'dias'}` : `última há ${l.dias_desde_ultima} ${l.dias_desde_ultima === 1 ? 'dia' : 'dias'}`;

  return (
    <>
      <View style={s.cartao}>
        <Text style={s.titulo}>{`Compra ${mix.comprando} de ${mix.sortimento_total} ${mix.sortimento_total === 1 ? 'item' : 'itens'} do sortimento`}</Text>
        <View style={s.barra} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: mix.percentual }}>
          <View style={[s.barraCheia, { width: `${mix.percentual}%` }]} />
        </View>
        <Text style={s.sub}>{`${mix.percentual}% · compras dos últimos ${mix.janela_dias} dias, do ERP e do app`}</Text>
      </View>

      <Grupo
        icone="check"
        cor={cores.sucessoTexto}
        titulo="Compra sempre"
        sub={`${mix.comprando} ${mix.comprando === 1 ? 'item' : 'itens'} · comprou nos últimos ${mix.dias_parou} dias`}
        total={mix.comprando}
        linhas={mix.compra_sempre.map((l) => ({ id: l.produto.id, nome: l.produto.descricao, info: frequencia(l) }))}
      />
      <Grupo
        icone="clock-outline"
        cor={cores.acentoTexto}
        titulo="Parou de comprar"
        sub={`Comprava e não compra há mais de ${mix.dias_parou} dias`}
        total={mix.parou_total ?? mix.parou_de_comprar.length}
        linhas={mix.parou_de_comprar.map((l) => ({ id: l.produto.id, nome: l.produto.descricao, info: `última há ${l.dias_desde_ultima} dias` }))}
      />
      <Grupo
        icone="plus"
        cor={cores.primariaTexto}
        titulo="Nunca comprou"
        sub="Está no sortimento e ele nunca levou"
        total={mix.nunca_comprou_total ?? mix.nunca_comprou.length}
        linhas={mix.nunca_comprou.map((l) => ({ id: l.produto.id, nome: l.produto.descricao, info: l.produto.codigo_externo ? `cód. ${l.produto.codigo_externo}` : '' }))}
      />
      {!!parecidos && <GrupoParecidos parecidos={parecidos} onIncluir={onIncluir} />}

      {!!onVerSugestao && (
        <Pressable style={({ pressed }) => [s.sugestao, pressed && { opacity: 0.85 }]} onPress={onVerSugestao} accessibilityRole="button">
          <Text style={s.sugestaoTexto}>Ver sugestão de pedido</Text>
        </Pressable>
      )}
    </>
  );
}

// O servidor já corta cada lista (mix.limite_lista, hoje 30) e manda o total à parte.
const LIMITE_LINHAS = 30;

function Grupo({ icone, cor, titulo, sub, total, linhas }: { icone: Icone; cor: string; titulo: string; sub: string; total: number; linhas: { id: string; nome: string; info: string }[] }) {
  const mostradas = linhas.slice(0, LIMITE_LINHAS);
  const restantes = Math.max(total, linhas.length) - mostradas.length;
  return (
    <View style={s.grupo} accessibilityLabel={titulo}>
      <View style={s.grupoTopo}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <MaterialCommunityIcons name={icone} size={16} color={cor} />
          <Text style={[s.grupoTitulo, { color: cor }]}>{titulo}</Text>
        </View>
        <Text style={s.sub}>{sub}</Text>
      </View>
      {linhas.length === 0 ? (
        <Text style={[s.linhaInfo, s.linha]}>Nenhum item.</Text>
      ) : (
        mostradas.map((l) => (
          <View key={l.id} style={s.linha}>
            <Text style={s.linhaNome} numberOfLines={2}>
              {l.nome}
            </Text>
            {!!l.info && <Text style={s.linhaInfo}>{l.info}</Text>}
          </View>
        ))
      )}
      {restantes > 0 && <Text style={[s.linhaInfo, s.linha]}>{`e mais ${restantes}`}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md + 2, padding: espaco.md, gap: espaco.sm },
  titulo: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  barra: { height: 8, borderRadius: 4, backgroundColor: cores.primariaMedia, overflow: 'hidden' },
  barraCheia: { height: '100%', backgroundColor: cores.primaria },
  sub: { fontSize: 12, color: cores.textoSecundario },
  grupo: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md + 2 },
  grupoTopo: { paddingHorizontal: espaco.md, paddingTop: espaco.md, paddingBottom: 6, gap: 2 },
  grupoTitulo: { fontSize: 14, fontWeight: '700' },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: espaco.md, paddingVertical: 9, borderTopWidth: 1, borderTopColor: cores.divisor },
  linhaNome: { flex: 1, fontSize: 13, fontWeight: '600', color: cores.texto },
  linhaInfo: { fontSize: 12, color: cores.textoSecundario, textAlign: 'right' },
  sugestao: { height: 46, borderRadius: raio.md, backgroundColor: cores.primariaClara, borderWidth: 1, borderColor: cores.primariaBorda, alignItems: 'center', justifyContent: 'center' },
  sugestaoTexto: { fontSize: 14, fontWeight: '700', color: cores.primariaEscura },
  vazio: { alignItems: 'center', gap: espaco.md, padding: espaco.lg },
  vazioTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
  tentar: { paddingHorizontal: espaco.lg, paddingVertical: 10, borderRadius: raio.sm, backgroundColor: cores.primariaClara },
  tentarTexto: { fontWeight: '700', color: cores.primaria },
});
