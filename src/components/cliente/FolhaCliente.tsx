import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { avisoDoCliente, chipsDoCliente, resumoComercial, textoUltimaCompra } from '../../lib/carteiraVendedor';
import type { ItemCarteira } from '../../lib/carteira';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import { ChipSituacao } from './ChipSituacao';
import { useAcoesCliente } from './useAcoesCliente';

// Folha rápida ao tocar no cliente da carteira (decisão 4 do protótipo #434, docs/138): resumo,
// aviso de bloqueio/crédito e as ações "Iniciar pedido", "Abrir ficha", "Pedido por foto" e
// "Registrar não venda". Tudo com o que a carteira já tem no aparelho — abre sem internet.
export function FolhaCliente({ item, hoje, limiteDias, onFechar }: { item: ItemCarteira | null; hoje: string; limiteDias: number; onFechar: () => void }) {
  const insets = useSafeAreaInsets();
  const acoes = useAcoesCliente(item?.cliente ?? null, item?.ordemServico);
  if (!item) return null;
  const { cliente } = item;
  const r = resumoComercial(item, hoje, limiteDias);
  const aviso = avisoDoCliente(r, formatarMoeda);
  const fechar = (acao: () => unknown) => () => {
    onFechar();
    acao();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onFechar} statusBarTranslucent>
      <Pressable style={s.fundo} onPress={onFechar} accessibilityLabel="Fechar" />
      <View style={[s.folha, { paddingBottom: insets.bottom + espaco.lg }]} accessibilityViewIsModal>
        <View style={s.alca} />
        <View style={{ gap: 2 }}>
          <Text style={s.nome}>{cliente.fantasia}</Text>
          <Text style={s.sub} numberOfLines={1}>
            {[cliente.codigo_externo && `Cód. ${cliente.codigo_externo}`, cliente.bairro, cliente.cidade].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <View style={s.chips}>
          {chipsDoCliente(item, hoje, limiteDias).map((c) => (
            <ChipSituacao key={c.chave} chip={c} grande />
          ))}
        </View>
        <View style={s.kpis}>
          <Kpi rotulo="Crédito disp." valor={r.creditoDisponivel !== null ? formatarMoeda(r.creditoDisponivel) : '—'} cor={r.creditoEstourado ? cores.erroTexto : undefined} />
          <Kpi rotulo="Última compra" valor={textoUltimaCompra(r.diasSemCompra)} cor={r.semCompra ? cores.acentoTexto : undefined} />
          <Kpi rotulo="Limite" valor={r.limite !== null ? formatarMoeda(r.limite) : '—'} />
        </View>
        {!!aviso && (
          <View style={s.aviso}>
            <Text style={s.avisoTexto}>{aviso}</Text>
          </View>
        )}
        {acoes.emitePedido && (
          <Pressable style={({ pressed }) => [s.primario, pressed && { backgroundColor: cores.primariaEscura }]} onPress={fechar(acoes.iniciarPedido)} accessibilityRole="button">
            <MaterialCommunityIcons name="plus" size={20} color={cores.onPrimaria} />
            <Text style={s.primarioTexto}>Iniciar pedido</Text>
          </Pressable>
        )}
        {!!acoes.dicaIniciar && <Text style={s.dica}>{acoes.dicaIniciar}</Text>}
        <View style={s.linha}>
          <Pressable style={({ pressed }) => [s.secundario, pressed && { opacity: 0.85 }]} onPress={fechar(acoes.abrirFicha)} accessibilityRole="button">
            <Text style={s.secundarioTexto}>Abrir ficha</Text>
          </Pressable>
          {!!acoes.pedidoPorFoto && (
            <Pressable style={({ pressed }) => [s.secundario, s.foto, pressed && { opacity: 0.85 }]} onPress={fechar(acoes.pedidoPorFoto)} accessibilityRole="button" accessibilityHint={acoes.dicaPorFoto ?? undefined}>
              <MaterialCommunityIcons name="camera-outline" size={18} color={cores.primariaEscura} />
              <Text style={[s.secundarioTexto, { color: cores.primariaEscura }]}>Pedido por foto</Text>
            </Pressable>
          )}
        </View>
        <Pressable onPress={fechar(acoes.registrarNaoVenda)} hitSlop={8} accessibilityRole="button" style={s.naoVenda}>
          <Text style={s.naoVendaTexto}>Registrar não venda</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

function Kpi({ rotulo, valor, cor }: { rotulo: string; valor: string; cor?: string }) {
  return (
    <View style={s.kpi}>
      <Text style={s.kpiRotulo}>{rotulo}</Text>
      <Text style={[s.kpiValor, cor ? { color: cor } : null]} numberOfLines={1} adjustsFontSizeToFit>
        {valor}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: cores.veu },
  folha: { backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, paddingHorizontal: espaco.lg, paddingTop: espaco.sm, gap: espaco.md },
  alca: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: cores.bordaForte },
  nome: { ...tipografia.subtitulo, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  kpis: { flexDirection: 'row', gap: espaco.sm },
  kpi: { flex: 1, backgroundColor: cores.fundo, borderRadius: raio.sm + 2, padding: espaco.sm },
  kpiRotulo: { fontSize: 11, color: cores.textoSecundario },
  kpiValor: { fontSize: 14, fontWeight: '700', color: cores.texto, fontVariant: ['tabular-nums'] },
  aviso: { backgroundColor: cores.erroFundo, borderWidth: 1, borderColor: cores.erroBorda, borderRadius: raio.sm + 2, padding: espaco.md },
  avisoTexto: { ...tipografia.corpoSecundario, color: cores.erroForte, lineHeight: 18 },
  primario: { height: 52, borderRadius: raio.md + 2, backgroundColor: cores.primaria, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm },
  primarioTexto: { ...tipografia.botao, fontSize: 16, color: cores.onPrimaria },
  dica: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, textAlign: 'center', marginTop: -espaco.xs },
  linha: { flexDirection: 'row', gap: espaco.sm },
  secundario: { flex: 1, height: 46, borderRadius: raio.md, borderWidth: 1, borderColor: cores.bordaForte, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  foto: { borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara },
  secundarioTexto: { fontSize: 14, fontWeight: '700', color: cores.texto },
  naoVenda: { alignSelf: 'center', paddingVertical: espaco.xs },
  naoVendaTexto: { fontSize: 14, fontWeight: '600', color: cores.textoSecundario, textDecorationLine: 'underline' },
});
