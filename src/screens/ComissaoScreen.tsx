import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { buscarComissaoPrevista } from '../lib/api/comissaoPrevista';
import { COR_SITUACAO, comissaoDaLinha, faturadoDaLinha, mesesDaTela, resumoDoMes, textoAtualizado, textoPct } from '../lib/comissaoPrevista';
import { useEstaOnline } from '../lib/network';
import { formatarMoeda } from '../lib/pedidoVenda';
import { useRecarregarAoFocar } from '../lib/useRecarregarAoFocar';
import type { VendasStackParamList } from '../navigation/VendasStack';
import { cores, espaco, raio, tipografia } from '../theme';
import { EstadoConsulta } from './relatorios/ui';

type Props = NativeStackScreenProps<VendasStackParamList, 'Comissao'>;

// Comissão prevista (docs/163, Praxis #446, protótipo V3 "Comissao"): mês atual × mês fechado,
// transmitido × faturado e a lista por pedido. A conta é do servidor; sem internet abre com o último
// dado guardado do mês. Só aparece com PEDIDO_VENDA_COMISSAO ligado (o atalho é o cartão do Início).
export function ComissaoScreen({ navigation }: Props) {
  const agora = new Date();
  const meses = mesesDaTela(agora);
  const [mes, setMes] = useState(meses[0].mes);
  const online = useEstaOnline();
  const query = useQuery({ queryKey: ['comissao-prevista', mes], queryFn: () => buscarComissaoPrevista(mes), retry: false });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);
  const r = query.data;
  const d = r && r.habilitado ? r : null;
  const resumo = d ? resumoDoMes(d) : null;
  const atualizado = d ? textoAtualizado(d.atualizado_em, agora) : null;

  return (
    <View style={s.tela}>
      <ScrollView contentContainerStyle={s.corpo} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        <View style={s.aviso}>
          <MaterialCommunityIcons name="information-outline" size={20} color={cores.acentoTexto} />
          <Text style={s.avisoTexto}>
            <Text style={{ fontWeight: '800' }}>É uma previsão.</Text> A comissão oficial é a do ERP. O % de cada item é o que o ERP manda: o do produto, senão o seu.
          </Text>
        </View>

        <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel="Mês">
          {meses.map((m) => {
            const ativo = m.mes === mes;
            return (
              <Pressable
                key={m.mes}
                onPress={() => setMes(m.mes)}
                style={[s.chip, ativo && s.chipAtivo]}
                accessibilityRole="radio"
                accessibilityState={{ selected: ativo }}
                accessibilityLabel={m.nome}
              >
                <Text style={[s.chipTexto, ativo && s.chipTextoAtivo]}>{m.nome}</Text>
              </Pressable>
            );
          })}
        </View>

        {r && !r.habilitado ? (
          <Text style={s.vazio}>A comissão prevista não está ligada para a sua empresa.</Text>
        ) : !d || !resumo ? (
          <EstadoConsulta carregando={query.isLoading} erro={query.error} onTentar={() => void query.refetch()} />
        ) : (
          <>
            {(atualizado || !online) && (
              <Text style={s.atualizado}>
                {atualizado}
                {!online ? ' · sem internet, mostrando o último dado guardado' : ''}
              </Text>
            )}

            <View style={s.cartao} accessibilityLabel="Resumo do mês">
              <View style={{ gap: 2 }}>
                <Text style={s.rotulo}>{resumo.rotulo}</Text>
                <Text style={s.grande}>{resumo.prevista}</Text>
                <Text style={s.sub}>{resumo.sub}</Text>
              </View>
              <View style={s.duas}>
                <View style={[s.bloco, { backgroundColor: cores.primariaClara }]}>
                  <Text style={[s.blocoRotulo, { color: cores.primariaTexto }]}>Transmitido</Text>
                  <Text style={s.blocoValor}>{formatarMoeda(d.transmitido.valor)}</Text>
                  <Text style={s.blocoSub}>comissão {d.tem_dado ? formatarMoeda(d.transmitido.comissao) : '—'}</Text>
                </View>
                <View style={[s.bloco, { backgroundColor: cores.sucessoFundo }]}>
                  <Text style={[s.blocoRotulo, { color: cores.sucessoTexto }]}>Faturado</Text>
                  <Text style={s.blocoValor}>{formatarMoeda(d.faturado.valor)}</Text>
                  <Text style={s.blocoSub}>comissão {d.tem_dado ? formatarMoeda(d.faturado.comissao) : '—'}</Text>
                </View>
              </View>
              <Text style={s.sub}>Transmitido inclui pedidos que ainda não faturaram. Corte, devolução e pedido cancelado tiram do faturado.</Text>
              {d.tem_dado && d.transmitido.pedidos_sem_percentual > 0 && (
                <Text style={s.sub}>
                  {d.transmitido.pedidos_sem_percentual} {d.transmitido.pedidos_sem_percentual === 1 ? 'pedido tem' : 'pedidos têm'} item sem % do ERP: esses itens ficam fora da conta.
                </Text>
              )}
            </View>

            <View style={s.lista} accessibilityLabel="Por pedido">
              <Text style={s.listaTitulo}>Por pedido</Text>
              {d.pedidos.length === 0 ? (
                <Text style={s.vazio}>Nenhum pedido transmitido neste mês.</Text>
              ) : (
                d.pedidos.map((p) => {
                  const cor = COR_SITUACAO[p.situacao];
                  const numero = p.numero_pedido_erp ?? (p.numero !== null ? String(p.numero) : null);
                  const faturado = faturadoDaLinha(p);
                  return (
                    <Pressable
                      key={p.id}
                      style={({ pressed }) => [s.linha, pressed && { backgroundColor: cores.primariaClara }]}
                      onPress={() => navigation.navigate('AcompanhamentoPedido', { pedidoId: p.id })}
                      accessibilityRole="button"
                      accessibilityLabel={`${p.cliente ?? 'Cliente'}, pedido ${numero ?? ''}, ${p.situacao_rotulo}, comissão ${comissaoDaLinha(p)}${faturado ? `, ${faturado}` : ''}. Abrir acompanhamento`}
                    >
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={s.linhaTitulo} numberOfLines={1}>
                          {p.cliente ?? 'Cliente'}
                        </Text>
                        <Text style={s.sub} numberOfLines={1}>
                          {[numero ? `Pedido ${numero}` : null, formatarMoeda(p.valor), textoPct(p.percentual)].filter(Boolean).join(' · ')}
                        </Text>
                        {faturado && (
                          <Text style={s.sub} numberOfLines={1}>
                            {faturado}
                          </Text>
                        )}
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 3 }}>
                        <Text style={s.linhaValor}>{comissaoDaLinha(p)}</Text>
                        <View style={[s.selo, { backgroundColor: cor.fundo }]}>
                          <Text style={[s.seloTexto, { color: cor.cor }]}>{p.situacao_rotulo}</Text>
                        </View>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </View>

            <Text style={s.rodape}>Redução da comissão por faixa de desconto fica de fora até a regra vir do ERP.</Text>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { padding: espaco.lg, gap: espaco.md },
  aviso: { flexDirection: 'row', gap: espaco.sm, padding: espaco.md, borderRadius: raio.lg, backgroundColor: cores.acentoClaro, borderWidth: 1, borderColor: cores.acentoBorda },
  avisoTexto: { flex: 1, fontSize: 13, lineHeight: 19, color: cores.acentoTexto },
  chips: { flexDirection: 'row', gap: espaco.sm },
  chip: { minHeight: 36, paddingHorizontal: espaco.md, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard, justifyContent: 'center' },
  chipAtivo: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  chipTexto: { fontSize: 13, fontWeight: '700', color: cores.texto },
  chipTextoAtivo: { color: cores.onPrimaria },
  atualizado: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, paddingHorizontal: 2 },
  cartao: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, padding: espaco.lg, gap: espaco.md },
  rotulo: { fontSize: 13, fontWeight: '600', color: cores.textoSecundario },
  grande: { fontSize: 28, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, lineHeight: 17, color: cores.textoSecundario },
  duas: { flexDirection: 'row', gap: espaco.sm },
  bloco: { flex: 1, borderRadius: raio.md, paddingVertical: espaco.sm, paddingHorizontal: espaco.md, gap: 2 },
  blocoRotulo: { fontSize: 12, fontWeight: '700' },
  blocoValor: { fontSize: 15, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  blocoSub: { fontSize: 12, color: cores.texto },
  lista: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, overflow: 'hidden' },
  listaTitulo: { ...tipografia.subtitulo, fontSize: 14, color: cores.texto, paddingHorizontal: espaco.lg, paddingTop: espaco.md, paddingBottom: espaco.xs },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.md, borderTopWidth: 1, borderTopColor: cores.divisor, minHeight: 56 },
  linhaTitulo: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  linhaValor: { fontSize: 14, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  selo: { paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  seloTexto: { fontSize: 11, fontWeight: '700' },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.lg },
  rodape: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, paddingHorizontal: espaco.xs },
});
