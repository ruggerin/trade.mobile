import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../../components/base/Texto';
import { numeroCampanha } from '../../../lib/campanhasVenda';
import type { ResumoPedido } from '../../../lib/pedidoCampanhaFlex';
import { formatarMoeda } from '../../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../../theme';
import { Celula, Grupo } from '../ui';

// Fechar do vendedor com campanhas e saldo flex (docs/160, protótipo V3 "PedidoFechar"): valor de
// tabela, desconto de campanha, o desconto do vendedor (que sai do saldo flex), as campanhas
// aplicadas com o atalho para completar a faixa, os brindes e o saldo que fica.

export interface PropsCampanhasFlex {
  resumo: ResumoPedido;
  onCompletar: ((produtoId: string, falta: number) => void) | null;
  onExtrato: (() => void) | null;
  /**
   * Ponto de extensão: cartões que ficam ao lado do "Saldo flex" (a "Comissão prevista", docs/156,
   * entra aqui pela frente dela). Sem nada, o saldo ocupa a linha.
   */
  cartoesExtras?: ReactNode;
}

const sinal = (v: number) => (v > 0 ? '−' : '+');

/** As linhas de valores do grupo "Resumo" (no lugar do "Desconto" único de antes). */
export function ValoresCampanhasFlex({ resumo }: { resumo: ResumoPedido }) {
  const flex = resumo.flex;
  return (
    <>
      <Celula rotulo="Valor de tabela" valor={formatarMoeda(resumo.tabela)} />
      {resumo.descontoCampanha > 0.004 && <Celula rotulo="Desconto de campanha" valor={`−${formatarMoeda(resumo.descontoCampanha)}`} />}
      {Math.abs(resumo.seuDesconto) > 0.004 && (
        <Celula
          rotulo={resumo.seuDesconto > 0 ? (flex ? 'Seu desconto (saldo flex)' : 'Seu desconto') : flex ? 'Acréscimo (volta ao saldo flex)' : 'Acréscimo'}
          valor={`${sinal(resumo.seuDesconto)}${formatarMoeda(Math.abs(resumo.seuDesconto))}`}
        />
      )}
      {resumo.brindes.length > 0 && (
        <Celula rotulo="Brindes (bonificação)" valor={`${resumo.brindes.length} ${resumo.brindes.length === 1 ? 'item' : 'itens'} · R$ 0,00`} />
      )}
      <Celula rotulo="Total" valor={formatarMoeda(resumo.total)} />
    </>
  );
}

export function CampanhasEFlexFechar({ resumo, onCompletar, onExtrato, cartoesExtras }: PropsCampanhasFlex) {
  const flex = resumo.flex;
  return (
    <>
      {resumo.aplicadas.length > 0 && (
        <View style={s.cartao} accessibilityLabel="Campanhas aplicadas">
          <Text style={s.titulo}>Campanhas aplicadas</Text>
          {resumo.aplicadas.map((a) => (
            <View key={a.campanhaId} style={{ gap: espaco.sm }}>
              <View style={s.linhaCampanha}>
                <View style={[s.selo, a.tipo === 'BRINDE' && s.seloBrinde]}>
                  <Text style={[s.seloTexto, a.tipo === 'BRINDE' && { color: cores.sucessoTexto }]}>{a.selo}</Text>
                </View>
                <Text style={s.texto}>
                  <Text style={{ fontWeight: '700' }}>{a.nome}. </Text>
                  {a.texto}
                </Text>
              </View>
              {a.completar && onCompletar && (
                <Pressable style={s.completar} onPress={() => onCompletar(a.completar!.produtoId, a.completar!.falta)} accessibilityRole="button">
                  <MaterialCommunityIcons name="plus-circle-outline" size={18} color={cores.primaria} />
                  <Text style={s.completarTexto}>{a.completar.rotulo}</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      )}

      {resumo.brindes.length > 0 && (
        <Grupo titulo="Brindes da campanha">
          {resumo.brindes.map((b, i) => (
            <View key={`${b.campanhaId}:${b.produtoId}`} style={[s.brinde, i > 0 && s.divisor]}>
              <MaterialCommunityIcons name="gift-outline" size={20} color={cores.sucessoTexto} />
              <View style={{ flex: 1 }}>
                <Text style={s.brindeNome}>
                  {numeroCampanha(b.quantidade)} un. · {b.descricao}
                </Text>
                <Text style={s.brindeSub}>Bonificação, R$ 0,00. {b.motivo}</Text>
              </View>
            </View>
          ))}
        </Grupo>
      )}

      {(flex || cartoesExtras) && (
        <View style={s.cartoes}>
          {flex && (
            <Pressable
              style={[s.saldo, flex.saldoConhecido && !flex.coberto && { borderColor: flex.impedeEnvio ? cores.erroBorda : cores.acentoBorda }]}
              onPress={onExtrato ?? undefined}
              disabled={!onExtrato}
              accessibilityRole={onExtrato ? 'button' : undefined}
              accessibilityLabel={`Saldo flex: ${flex.liquido < 0 ? 'sai' : 'volta'} ${formatarMoeda(Math.abs(flex.liquido))}, ${flex.saldoConhecido ? `você fica com ${formatarMoeda(flex.saldoApos)}` : 'saldo não carregado, o servidor confere no envio'}`}
            >
              <Text style={s.saldoRotulo}>Saldo flex</Text>
              <Text style={[s.saldoValor, { color: flex.liquido < 0 ? cores.erroTexto : flex.liquido > 0 ? cores.sucessoTexto : cores.texto }]}>
                {flex.liquido === 0 ? 'R$ 0,00' : `${flex.liquido > 0 ? '+' : '−'}${formatarMoeda(Math.abs(flex.liquido))}`}
              </Text>
              {flex.saldoConhecido ? (
                <Text style={[s.saldoSub, flex.saldoApos < 0 && { color: cores.erroTexto }]}>você fica com {formatarMoeda(flex.saldoApos)}</Text>
              ) : (
                <Text style={s.saldoSub}>Saldo não carregado: o servidor confere no envio.</Text>
              )}
              {flex.saldoConhecido && !flex.coberto && (
                <Text style={[s.saldoSub, { color: flex.impedeEnvio ? cores.erroTexto : cores.acentoTexto }]}>
                  {flex.impedeEnvio ? 'Passa do limite: reduza o desconto para enviar.' : 'Passa do limite: vai para autorização.'}
                </Text>
              )}
              {onExtrato && <Text style={s.saldoLink}>Ver extrato ›</Text>}
            </Pressable>
          )}
          {cartoesExtras}
        </View>
      )}
    </>
  );
}

const s = StyleSheet.create({
  cartao: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, padding: espaco.md, gap: espaco.md },
  titulo: { ...tipografia.destaque, color: cores.texto },
  linhaCampanha: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start' },
  selo: { paddingHorizontal: espaco.sm, height: 24, justifyContent: 'center', borderRadius: raio.pill, backgroundColor: cores.primariaClara },
  seloBrinde: { backgroundColor: cores.sucessoFundo },
  seloTexto: { ...tipografia.legenda, fontSize: 12, color: cores.primaria },
  texto: { ...tipografia.corpoSecundario, flex: 1, color: cores.texto, lineHeight: 19 },
  completar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.xs, minHeight: 44, borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara },
  completarTexto: { ...tipografia.legenda, fontSize: 14, color: cores.primaria },
  brinde: { flexDirection: 'row', gap: espaco.sm, padding: espaco.md, alignItems: 'flex-start' },
  brindeNome: { ...tipografia.destaque, color: cores.texto },
  brindeSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  cartoes: { flexDirection: 'row', gap: espaco.md },
  saldo: { flex: 1, backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, padding: espaco.md, gap: 2 },
  saldoRotulo: { ...tipografia.legenda, color: cores.textoSecundario },
  saldoValor: { ...tipografia.subtitulo, fontVariant: ['tabular-nums'] },
  saldoSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  saldoLink: { ...tipografia.legenda, fontSize: 13, color: cores.primaria, marginTop: espaco.xs },
});
