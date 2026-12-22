import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import type { LeituraCliente, ParecidosCompram } from '../../lib/api/leituraCliente';
import type { ProdutoFicha } from '../../lib/api/fichaCliente';
import {
  barrasDaEvolucao,
  descricaoDaEvolucao,
  motivoDoParecido,
  notaDoMesParcial,
  type Oportunidade,
  rotuloCurtoDoMes,
  situacaoDoParecido,
  subDosParecidos,
  temEvolucao,
  textoDataDaLeitura,
  textoExecucaoTrade,
  textoPeriodoAno,
  type TipoOportunidade,
} from '../../lib/leituraCliente';
import { cores, espaco, raio, tipografia } from '../../theme';
import { podeIncluir } from './AbaTrade';

// Leitura comercial na ficha do cliente (docs/188, protótipo V1): no Resumo, "Comprado no ano" na
// grade de indicadores, a evolução das compras, "Oportunidades neste cliente" (PAROU, PARECIDOS,
// RUPTURA e "Montar pedido sugerido") e a linha "Execução do trade nesta loja"; a lista inteira de
// "Clientes parecidos compram" fica na aba Mix. Atrás de CLIENTE_LEITURA_COMERCIAL_APP; sem internet, a última leitura
// guardada com a data dela.

const ALTURA = 84;

/**
 * Resumo: "Evolução das compras" (12 meses fechados com o ano anterior), abaixo dos indicadores — o
 * "Comprado no ano" é um dos indicadores da grade, como no protótipo. O mês do primeiro dado do ERP,
 * quando só tem parte do mês, sai mais claro e com a nota embaixo.
 */
export function EvolucaoDasCompras({ leitura }: { leitura: LeituraCliente }) {
  const barras = barrasDaEvolucao(leitura.meses, ALTURA);
  const comGrafico = temEvolucao(leitura.meses);
  const nota = notaDoMesParcial(leitura.meses, leitura.faturamento_desde);
  if (!comGrafico && !leitura.doCache) return null;
  return (
    <View style={s.cartao} accessibilityLabel="Evolução das compras">
      {!!leitura.doCache && (
        <View style={s.cache}>
          <MaterialCommunityIcons name="cloud-off-outline" size={14} color={cores.textoSecundario} />
          <Text style={s.cacheTexto}>{`${textoDataDaLeitura(leitura.gerado_em)} · sem conexão agora`}</Text>
        </View>
      )}
      {comGrafico ? (
        <>
          <View style={s.linhaEntre}>
            <Text style={s.titulo}>Evolução das compras</Text>
            <View style={s.legenda}>
              <View style={[s.quadrado, { backgroundColor: cores.primaria }]} />
              <Text style={s.sub}>12 meses</Text>
              <View style={[s.quadrado, { backgroundColor: cores.primariaBorda, marginLeft: espaco.sm }]} />
              <Text style={s.sub}>ano anterior</Text>
            </View>
          </View>
          <View style={s.grafico} accessible accessibilityRole="image" accessibilityLabel={descricaoDaEvolucao(leitura.meses)}>
            {leitura.meses.map((m, i) => (
              <View key={m.mes} style={s.coluna}>
                <View style={[s.barra, { height: barras[i].anterior, backgroundColor: cores.primariaBorda }, m.ano_anterior_parcial && s.parcial]} />
                <View style={[s.barra, { height: barras[i].atual, backgroundColor: cores.primaria }, m.parcial && s.parcial]} />
              </View>
            ))}
          </View>
          <View style={s.eixo}>
            {leitura.meses.map((m) => (
              <Text key={m.mes} style={s.eixoTexto} numberOfLines={1}>
                {rotuloCurtoDoMes(m.mes)}
              </Text>
            ))}
          </View>
          <Text style={s.sub}>{`Faturado pelo ERP, sem devoluções · ${leitura.meses[0]?.rotulo ?? ''} a ${leitura.meses[leitura.meses.length - 1]?.rotulo ?? ''}`}</Text>
          {!!nota && <Text style={s.sub}>{nota}</Text>}
        </>
      ) : (
        <Text style={s.sub}>O ERP ainda não mandou compras deste cliente.</Text>
      )}
      <Text style={s.sub}>{`Comprado no ano: ${textoPeriodoAno(leitura.ano)}`}</Text>
    </View>
  );
}

const COR_ETIQUETA: Record<TipoOportunidade, { fundo: string; texto: string }> = {
  parou: { fundo: cores.acentoClaro, texto: cores.acentoTexto },
  parecidos: { fundo: cores.primariaClara, texto: cores.primariaTexto },
  ruptura: { fundo: cores.erroFundo, texto: cores.erroTexto },
};

/**
 * Resumo: "Oportunidades neste cliente" (protótipo V1) — o primeiro item de PAROU, PARECIDOS e
 * RUPTURA; a linha abre a aba com a lista inteira. "Montar pedido sugerido" abre um pedido novo com os
 * produtos dessas leituras (1 de cada).
 */
export function OportunidadesDoCliente({
  oportunidades,
  onAbrir,
  onMontarPedido,
}: {
  oportunidades: Oportunidade[];
  onAbrir: ((tipo: TipoOportunidade) => void) | null;
  onMontarPedido: (() => void) | null;
}) {
  if (oportunidades.length === 0) return null;
  return (
    <View style={[s.cartao, { gap: espaco.sm }]} accessibilityLabel="Oportunidades neste cliente">
      <Text style={s.titulo}>Oportunidades neste cliente</Text>
      {oportunidades.map((o) => {
        const cor = COR_ETIQUETA[o.tipo];
        const resto = o.total - 1;
        return (
          <Pressable
            key={o.tipo}
            style={({ pressed }) => [s.oportunidade, pressed && !!onAbrir && { opacity: 0.85 }]}
            onPress={onAbrir ? () => onAbrir(o.tipo) : undefined}
            disabled={!onAbrir}
            accessibilityRole={onAbrir ? 'button' : undefined}
            accessibilityLabel={`${o.etiqueta}: ${o.titulo}`}
          >
            <View style={[s.etiqueta, { backgroundColor: cor.fundo }]}>
              <Text style={[s.etiquetaTexto, { color: cor.texto }]}>{o.etiqueta}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.linhaNome} numberOfLines={2}>
                {o.titulo}
              </Text>
              <Text style={s.sub}>{o.sub}</Text>
              {resto > 0 && <Text style={s.sub}>{resto === 1 ? 'e mais 1' : `e mais ${resto}`}</Text>}
            </View>
          </Pressable>
        );
      })}
      {!!onMontarPedido && (
        <Pressable style={({ pressed }) => [s.montar, pressed && { opacity: 0.85 }]} onPress={onMontarPedido} accessibilityRole="button">
          <Text style={s.montarTexto}>Montar pedido sugerido</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Sinergia: a execução do trade na loja; o toque abre a aba Trade da ficha. */
export function ExecucaoDoTrade({ leitura, onAbrirTrade }: { leitura: LeituraCliente; onAbrirTrade: (() => void) | null }) {
  if (!leitura.trade) return null;
  const t = leitura.trade;
  const alerta = t.rupturas_abertas > 0;
  return (
    <Pressable
      style={({ pressed }) => [s.trade, pressed && !!onAbrirTrade && { opacity: 0.85 }]}
      onPress={onAbrirTrade ?? undefined}
      disabled={!onAbrirTrade}
      accessibilityRole={onAbrirTrade ? 'button' : undefined}
      accessibilityLabel={`Execução do trade nesta loja: ${textoExecucaoTrade(t)}`}
      accessibilityHint={onAbrirTrade ? 'Abre a aba Trade' : undefined}
    >
      <View style={[s.tradeIcone, alerta && { backgroundColor: cores.erroFundo }]}>
        <MaterialCommunityIcons name="storefront-outline" size={20} color={alerta ? cores.erroTexto : cores.primaria} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.titulo}>Execução do trade nesta loja</Text>
        <Text style={[s.sub, alerta && { color: cores.erroTexto }]}>{textoExecucaoTrade(t)}</Text>
      </View>
      {!!onAbrirTrade && <MaterialCommunityIcons name="chevron-right" size={20} color={cores.textoSecundario} />}
    </Pressable>
  );
}

/** Aba Mix: "Clientes parecidos compram", com "+" para incluir no pedido. */
export function GrupoParecidos({ parecidos, onIncluir }: { parecidos: ParecidosCompram; onIncluir: ((produto: ProdutoFicha) => void) | null }) {
  if (parecidos.total_parecidas === 0) return null;
  const restantes = parecidos.total_produtos - parecidos.itens.length;
  return (
    <View style={s.grupo} accessibilityLabel="Clientes parecidos compram">
      <View style={s.grupoTopo}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <MaterialCommunityIcons name="account-group-outline" size={16} color={cores.primariaTexto} />
          <Text style={[s.grupoTitulo, { color: cores.primariaTexto }]}>Clientes parecidos compram</Text>
        </View>
        <Text style={s.sub}>{subDosParecidos(parecidos)}</Text>
      </View>
      {parecidos.itens.length === 0 ? (
        <Text style={[s.sub, s.linha]}>Este cliente já compra o que as lojas parecidas compram.</Text>
      ) : (
        parecidos.itens.map((item, i) => {
          const produto = item.produto;
          const incluir = onIncluir && produto && podeIncluir(produto) ? () => onIncluir(produto) : null;
          return (
            <View key={produto?.id ?? `${item.descricao}-${i}`} style={s.linha}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.linhaNome} numberOfLines={2}>
                  {item.descricao}
                </Text>
                <Text style={s.sub}>{`${motivoDoParecido(item, parecidos)} · ${situacaoDoParecido(item)}`}</Text>
              </View>
              {incluir && (
                <Pressable style={({ pressed }) => [s.mais, pressed && { opacity: 0.85 }]} onPress={incluir} accessibilityRole="button" accessibilityLabel={`Incluir ${item.descricao} no pedido`} hitSlop={6}>
                  <MaterialCommunityIcons name="plus" size={20} color={cores.onPrimaria} />
                </Pressable>
              )}
            </View>
          );
        })
      )}
      {restantes > 0 && <Text style={[s.sub, s.linha]}>{`e mais ${restantes}`}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, padding: espaco.md, gap: 4 },
  cache: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 2 },
  cacheTexto: { fontSize: 11, color: cores.textoSecundario },
  rotulo: { fontSize: 12, color: cores.textoSecundario },
  valor: { fontSize: 22, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  variacao: { fontSize: 13, fontWeight: '700' },
  sub: { fontSize: 12, color: cores.textoSecundario },
  titulo: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  linhaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: espaco.sm, marginTop: espaco.md },
  legenda: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  quadrado: { width: 10, height: 10, borderRadius: 2 },
  grafico: { height: ALTURA + 6, flexDirection: 'row', alignItems: 'flex-end', gap: 4, borderBottomWidth: 1, borderBottomColor: cores.borda, marginTop: espaco.sm },
  coluna: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 1 },
  barra: { width: '45%', borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  eixo: { flexDirection: 'row', gap: 4 },
  eixoTexto: { flex: 1, textAlign: 'center', fontSize: 11, color: cores.textoSecundario },
  trade: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, padding: espaco.md, minHeight: 56 },
  tradeIcone: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.primariaClara },
  grupo: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md + 2 },
  grupoTopo: { paddingHorizontal: espaco.md, paddingTop: espaco.md, paddingBottom: 6, gap: 2 },
  grupoTitulo: { fontSize: 14, fontWeight: '700' },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: espaco.md, paddingVertical: 9, borderTopWidth: 1, borderTopColor: cores.divisor },
  linhaNome: { fontSize: 13, fontWeight: '600', color: cores.texto },
  parcial: { opacity: 0.45 },
  oportunidade: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, minHeight: 44 },
  etiqueta: { borderRadius: raio.sm, paddingHorizontal: 6, paddingVertical: 2, marginTop: 1 },
  etiquetaTexto: { fontSize: 10, fontWeight: '700' },
  montar: { minHeight: 44, borderRadius: raio.md, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  montarTexto: { fontSize: 14, fontWeight: '600', color: cores.primariaTexto },
  mais: { width: 40, height: 40, borderRadius: 20, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center' },
});
