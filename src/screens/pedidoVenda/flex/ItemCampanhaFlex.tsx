import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { Text } from '../../../components/base/Texto';
import { numeroCampanha } from '../../../lib/campanhasVenda';
import type { SimulacaoItem } from '../../../lib/pedidoCampanhaFlex';
import { formatarMoeda } from '../../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../../theme';

// Tela do item com campanha e saldo flex (docs/160, protótipo V3 "ItemPreco"): a faixa da campanha
// que o item pegou e a próxima, e o saldo flex antes deste item, quanto sai ou volta e com quanto
// fica. Calculado no aparelho, sem internet; o servidor confere ao enviar.

const assinado = (v: number) => (v === 0 ? 'R$ 0,00' : `${v > 0 ? '+' : '−'}${formatarMoeda(Math.abs(v))}`);

export function CampanhaDoItem({ sim, fator }: { sim: SimulacaoItem; fator: number }) {
  const c = sim.campanha;
  if (!c && !sim.proxima) return null;
  return (
    <View style={s.campanha} accessibilityLabel="Campanha do item">
      <MaterialCommunityIcons name={c?.tipo === 'BRINDE' ? 'gift-outline' : 'tag-outline'} size={20} color={cores.primaria} />
      <View style={{ flex: 1, gap: 2 }}>
        {c && c.tipo === 'PROGRESSIVO' && c.precoCampanha !== null && (
          <Text style={s.campanhaTitulo}>
            {c.nome}: −{numeroCampanha(c.descontoPct ?? 0)}% · {formatarMoeda(c.precoCampanha * fator)}
            {fator > 1 ? ` a embalagem` : ''}
          </Text>
        )}
        {c && c.tipo === 'BRINDE' && <Text style={s.campanhaTitulo}>{c.nome}: este item conta para o brinde</Text>}
        {c?.motivo && <Text style={s.campanhaTexto}>{c.motivo}</Text>}
        {sim.proxima && <Text style={[s.campanhaTexto, { color: cores.primaria, fontWeight: '700' }]}>{sim.proxima}</Text>}
        {c?.tipo === 'PROGRESSIVO' && <Text style={s.campanhaTexto}>Desconto de campanha não sai do seu saldo flex.</Text>}
      </View>
    </View>
  );
}

export function SaldoFlexDoItem({ sim, quantidadeTexto, diferencaTexto }: { sim: SimulacaoItem; quantidadeTexto: string; diferencaTexto: string }) {
  const f = sim.flex;
  if (!f) return null;
  if (!f.saldoConhecido) {
    // Sem o saldo no aparelho: mostra o que o item mexe, sem inventar o "antes" e o "fica com".
    return (
      <View style={s.flex} accessibilityLabel="Saldo flex">
        <Text style={s.flexTitulo}>Saldo flex</Text>
        <View style={s.linha}>
          <Text style={s.rotulo}>{f.valor < 0 ? 'Sai do saldo' : f.valor > 0 ? 'Volta ao saldo' : 'Este item'}</Text>
          <Text style={[s.valor, { color: f.valor < 0 ? cores.erroTexto : f.valor > 0 ? cores.sucessoTexto : cores.texto }]}>{assinado(f.valor)}</Text>
        </View>
        <Text style={s.explica}>Saldo ainda não carregado no aparelho. O servidor confere no envio.</Text>
      </View>
    );
  }
  const negativo = f.depois < 0;
  const rotulo = f.valor < 0 ? 'Sai do saldo' : f.valor > 0 ? 'Volta ao saldo' : 'Este item';
  const explicacao =
    f.valor < 0
      ? `${quantidadeTexto} × ${diferencaTexto} abaixo da ${sim.situacao.precoCampanha !== null ? 'campanha' : 'tabela'}. Desconta no aparelho e confere ao enviar.`
      : f.valor > 0
        ? `${numeroCampanha(f.creditoPct)}% do que passou da tabela volta para o seu saldo.`
        : 'No preço de tabela o saldo não muda.';
  return (
    <View style={[s.flex, negativo && { borderColor: cores.erroBorda }]} accessibilityLabel="Saldo flex">
      <Text style={s.flexTitulo}>Saldo flex</Text>
      <View style={s.linha}>
        <Text style={s.rotulo}>Antes deste item</Text>
        <Text style={s.valor}>{formatarMoeda(f.antes)}</Text>
      </View>
      <View style={s.linha}>
        <Text style={s.rotulo}>{rotulo}</Text>
        <Text style={[s.valor, { color: f.valor < 0 ? cores.erroTexto : f.valor > 0 ? cores.sucessoTexto : cores.texto }]}>{assinado(f.valor)}</Text>
      </View>
      <View style={[s.linha, s.total]}>
        <Text style={s.totalTexto}>Fica com</Text>
        <Text style={[s.totalTexto, { color: negativo ? cores.erroTexto : cores.sucessoTexto }]}>{formatarMoeda(f.depois)}</Text>
      </View>
      <Text style={s.explica}>{explicacao}</Text>
    </View>
  );
}

/** Avisos do flex no item: estouro do limite (AUTORIZA ou IMPEDE) e saldo negativo dentro do limite. */
export function avisosFlexDoItem(sim: SimulacaoItem | null): { nivel: 'impede' | 'avisa' | 'info'; texto: string }[] {
  const f = sim?.flex;
  if (!f) return [];
  const limite = formatarMoeda(f.limite);
  if (!f.saldoConhecido) return f.valor < 0 ? [{ nivel: 'info', texto: 'Saldo flex não carregado no aparelho: o servidor confere no envio.' }] : [];
  if (f.impedeEnvio) return [{ nivel: 'impede', texto: `Passa do limite negativo de −${limite}. Suba o preço ou diminua a quantidade.` }];
  if (f.requerAutorizacao) return [{ nivel: 'avisa', texto: `Passa do limite negativo de −${limite}. O pedido vai para o gestor autorizar o uso do flex.` }];
  if (f.depois < 0) return [{ nivel: 'info', texto: `O saldo fica negativo, dentro do limite de −${limite}. Os próximos descontos ficam travados até o saldo voltar.` }];
  return [];
}

const s = StyleSheet.create({
  campanha: { flexDirection: 'row', gap: espaco.sm, padding: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara },
  campanhaTitulo: { ...tipografia.destaque, color: cores.primariaTexto },
  campanhaTexto: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.texto },
  flex: { gap: espaco.sm, padding: espaco.md, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard },
  flexTitulo: { ...tipografia.destaque, color: cores.texto },
  linha: { flexDirection: 'row', justifyContent: 'space-between', gap: espaco.md },
  rotulo: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  valor: { ...tipografia.corpoSecundario, fontWeight: '700', color: cores.texto, fontVariant: ['tabular-nums'] },
  total: { paddingTop: espaco.sm, borderTopWidth: 1, borderTopColor: cores.divisor },
  totalTexto: { ...tipografia.destaque, fontSize: 16, color: cores.texto, fontVariant: ['tabular-nums'] },
  explica: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
});
