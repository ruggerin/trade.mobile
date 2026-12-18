import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../../components/base/Texto';
import { infoAlerta } from '../../../lib/encerramentoVisita';
import { resumoRupturas, tituloRupturas, type ModoRupturaNaoIncluida, type MotivoRuptura, type RupturaNoPedido } from '../../../lib/rupturasPedido';
import { cores, espaco, raio, tipografia } from '../../../theme';

// Bloco "Rupturas do trade · X de Y no pedido" da aba Fechar do vendedor (docs/168, Praxis #462).
// A ruptura com o produto no pedido aparece como "No pedido" (automático); a que ficou fora pede o
// motivo, com "Incluir no pedido" ao lado. Some sem nenhuma ruptura vendável na loja.
export function RupturasDoTrade({
  rupturas,
  motivos,
  modo,
  editavel,
  incluindo,
  onMotivo,
  onIncluir,
}: {
  rupturas: RupturaNoPedido[];
  motivos: MotivoRuptura[];
  modo: ModoRupturaNaoIncluida;
  editavel: boolean;
  incluindo: string | null;
  onMotivo: (r: RupturaNoPedido, motivo: MotivoRuptura) => void;
  onIncluir: (r: RupturaNoPedido) => void;
}) {
  if (rupturas.length === 0) return null;
  const resumo = resumoRupturas(rupturas);
  const pendente = resumo.semMotivo > 0 && modo !== 'NADA';
  const corBorda = pendente ? (modo === 'IMPEDE' ? cores.erroBorda : cores.acentoBorda) : cores.borda;

  return (
    <View style={[s.cartao, { borderColor: corBorda }]} accessibilityLabel={tituloRupturas(resumo)}>
      <View style={s.topo}>
        <View style={[s.icone, { backgroundColor: resumo.fora ? cores.erroFundo : cores.sucessoFundo }]}>
          <MaterialCommunityIcons name={resumo.fora ? 'package-variant-remove' : 'check'} size={20} color={resumo.fora ? cores.erroTexto : cores.sucesso} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.titulo}>{tituloRupturas(resumo)}</Text>
          <Text style={s.sub}>
            {resumo.fora === 0
              ? 'Todas as rupturas da loja estão no pedido.'
              : resumo.semMotivo
                ? `Diga por que ${resumo.semMotivo === 1 ? 'a ruptura ficou' : `as ${resumo.semMotivo} rupturas ficaram`} fora, ou inclua no pedido.`
                : 'Motivo informado em todas as que ficaram fora.'}
          </Text>
        </View>
      </View>

      {rupturas.map((r) => (
        <View key={r.produtoId} style={s.linha}>
          <View style={s.linhaTopo}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.produto} numberOfLines={2}>
                {r.descricao}
              </Text>
              {!!infoAlerta(r.alerta) && <Text style={s.info}>{infoAlerta(r.alerta)}</Text>}
            </View>
            {r.situacao === 'INCLUIDO' ? (
              <View style={[s.selo, { backgroundColor: cores.sucessoFundo }]}>
                <MaterialCommunityIcons name="check" size={14} color={cores.sucessoTexto} />
                <Text style={[s.seloTexto, { color: cores.sucessoTexto }]}>No pedido</Text>
              </View>
            ) : (
              editavel && (
                <Pressable
                  style={({ pressed }) => [s.incluir, pressed && { backgroundColor: cores.primariaMedia }]}
                  onPress={() => onIncluir(r)}
                  disabled={incluindo === r.registroId}
                  accessibilityRole="button"
                  accessibilityLabel={`Incluir ${r.descricao} no pedido`}
                >
                  <MaterialCommunityIcons name="plus" size={16} color={cores.primaria} />
                  <Text style={s.incluirTexto}>{incluindo === r.registroId ? 'Incluindo…' : 'Incluir no pedido'}</Text>
                </Pressable>
              )
            )}
          </View>
          {r.situacao === 'NAO_INCLUIDO' && (
            <View style={{ gap: espaco.xs }}>
              <Text style={[s.pergunta, !r.escolha && pendente && { color: modo === 'IMPEDE' ? cores.erroTexto : cores.acentoTexto }]}>Por que ficou fora do pedido?</Text>
              <View style={s.motivos}>
                {motivos.map((m) => {
                  const marcado = !!r.escolha && r.escolha.motivo === m.descricao && r.escolha.motivoId === m.id;
                  return (
                    <Pressable
                      key={`${m.id ?? 'padrao'}:${m.descricao}`}
                      style={[s.motivo, marcado && s.motivoMarcado]}
                      onPress={() => onMotivo(r, m)}
                      disabled={!editavel}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: marcado, disabled: !editavel }}
                    >
                      <Text style={[s.motivoTexto, marcado && s.motivoTextoMarcado]}>{m.descricao}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  cartao: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1.5, padding: espaco.md, gap: espaco.md },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  icone: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  titulo: { ...tipografia.destaque, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  linha: { borderTopWidth: 1, borderTopColor: cores.divisor, paddingTop: espaco.md, gap: espaco.sm },
  linhaTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  produto: { ...tipografia.corpo, color: cores.texto, fontWeight: '600' },
  info: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  selo: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: espaco.sm, height: 28, borderRadius: raio.pill },
  seloTexto: { ...tipografia.legenda, fontSize: 12 },
  incluir: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: espaco.md,
    minHeight: 40,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.primariaBorda,
    backgroundColor: cores.primariaClara,
  },
  incluirTexto: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
  pergunta: { ...tipografia.legenda, color: cores.textoSecundario },
  motivos: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  motivo: { paddingHorizontal: espaco.md, minHeight: 40, justifyContent: 'center', borderRadius: raio.pill, borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard },
  motivoMarcado: { borderColor: cores.primaria, backgroundColor: cores.primariaClara },
  motivoTexto: { ...tipografia.corpoSecundario, color: cores.texto },
  motivoTextoMarcado: { color: cores.primaria, fontWeight: '600' },
});
