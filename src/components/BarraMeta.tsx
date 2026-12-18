import { StyleSheet, View } from 'react-native';
import { Text } from './base/Texto';
import type { IndicadorMeta, ResultadoIndicador } from '../lib/api/metas';
import { type DiasUteis, percentualBarra, SITUACAO_META, type Situacao, situacaoMeta } from '../lib/metas';
import { formatarMoeda } from '../lib/pedidoVenda';
import { cores, espaco, raio } from '../theme';

const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

export function formatarIndicador(indicador: IndicadorMeta, valor: number): string {
  if (indicador === 'valor') return formatarMoeda(valor).replace(/,\d\d$/, '');
  return indicador === 'quantidade' ? `${inteiro.format(valor)} un` : inteiro.format(valor);
}

const TOM: Record<Situacao, { fundo: string; texto: string; barra: string }> = {
  batida: { fundo: cores.sucesso, texto: cores.branco, barra: cores.sucesso },
  no_ritmo: { fundo: cores.sucessoFundo, texto: cores.sucessoTexto, barra: cores.sucesso },
  abaixo: { fundo: cores.acentoClaro, texto: cores.acentoTexto, barra: cores.acento },
  nao_batida: { fundo: cores.acentoClaro, texto: cores.acentoTexto, barra: cores.acento },
};

export function SeloSituacao({ situacao }: { situacao: Situacao }) {
  return (
    <View style={[s.selo, { backgroundColor: TOM[situacao].fundo }]}>
      <Text style={[s.seloTexto, { color: TOM[situacao].texto }]}>{SITUACAO_META[situacao]}</Text>
    </View>
  );
}

/** Trilho com o realizado e o traço do ritmo (onde a barra deveria estar hoje). */
export function Trilho({ pct, ritmo, cor, fundo, corRitmo, altura = 6 }: { pct: number; ritmo: number | null; cor: string; fundo: string; corRitmo: string; altura?: number }) {
  return (
    <View style={{ height: altura, borderRadius: altura / 2, backgroundColor: fundo }}>
      <View style={{ width: `${pct}%`, height: altura, borderRadius: altura / 2, backgroundColor: cor }} />
      {ritmo !== null && <View style={[s.ritmo, { left: `${ritmo}%`, backgroundColor: corRitmo, top: -3, bottom: -3 }]} />}
    </View>
  );
}

/** Linha de lista de uma meta: nome, situação, %, barra e realizado de previsto. */
export function LinhaMeta({ nome, resultado, dias, primeira }: { nome: string; resultado: ResultadoIndicador; dias: DiasUteis; primeira?: boolean }) {
  const situacao = situacaoMeta(resultado, dias);
  const { indicador, previsto, realizado } = resultado;
  const diferenca = realizado - previsto;
  return (
    <View
      style={[s.linha, !primeira && s.divisor]}
      accessible
      accessibilityLabel={`${nome}: ${Math.round(resultado.percentual ?? 0)}%, ${formatarIndicador(indicador, realizado)} de ${formatarIndicador(indicador, previsto)}, ${SITUACAO_META[situacao]}`}
    >
      <View style={s.l1}>
        <Text style={s.nome} numberOfLines={1}>
          {nome}
        </Text>
        <SeloSituacao situacao={situacao} />
        <Text style={s.pct}>{Math.round(resultado.percentual ?? 0)}%</Text>
      </View>
      <Trilho pct={percentualBarra(resultado)} ritmo={dias.aberto ? dias.ritmo : null} cor={TOM[situacao].barra} fundo={cores.divisor} corRitmo={cores.textoSecundario} />
      <View style={s.l3}>
        <Text style={s.sub}>
          {formatarIndicador(indicador, realizado)} de {formatarIndicador(indicador, previsto)}
        </Text>
        <Text style={s.sub}>{diferenca >= 0 ? `+${formatarIndicador(indicador, diferenca)}` : `falta ${formatarIndicador(indicador, -diferenca)}`}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  selo: { paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  seloTexto: { fontSize: 11, fontWeight: '700' },
  ritmo: { position: 'absolute', width: 2, borderRadius: 1, opacity: 0.8 },
  linha: { paddingHorizontal: espaco.lg, paddingVertical: espaco.md, gap: 6 },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  l1: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  nome: { flex: 1, minWidth: 0, fontSize: 14, fontWeight: '600', color: cores.texto },
  pct: { fontSize: 14, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'], minWidth: 40, textAlign: 'right' },
  l3: { flexDirection: 'row', justifyContent: 'space-between', gap: espaco.sm },
  sub: { fontSize: 12, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
});
