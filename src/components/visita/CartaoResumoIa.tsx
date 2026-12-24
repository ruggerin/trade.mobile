import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { ErroAssistente } from '../../lib/api/assistente';
import { buscarSituacaoResumoVisita, gerarResumoVisita } from '../../lib/api/resumoVisitaIa';
import { partesDoTexto, telaDoEstado } from '../../lib/assistente';
import { useAuth } from '../../lib/auth/AuthContext';
import { lerConsultaCache, salvarConsultaCache } from '../../lib/db/consultasCache';
import { useEstaOnline } from '../../lib/network';
import { chaveResumoVisita, linhasDoResumo, resumoDoCliente, textoGeradoEm, type ResumoGuardado } from '../../lib/resumoVisitaIa';
import { cores, espaco, raio, tipografia } from '../../theme';

/** O cartão aparece? Só com VISITA_VENDEDOR_RESUMO_IA e a IA ligados (docs/198 §1). */
export function useResumoVisitaDisponivel(): boolean {
  const { usuario } = useAuth();
  const query = useQuery({ queryKey: ['resumo-visita-ia-situacao', usuario?.id], queryFn: buscarSituacaoResumoVisita, enabled: !!usuario?.id, retry: false, staleTime: 5 * 60_000 });
  return query.data?.disponivel === true;
}

// Cartão "Resumo da visita" no topo da visita do vendedor (protótipo V1 "Sugestão da IA", docs/198 §1).
// A IA só é chamada no toque em "Gerar resumo da visita": nunca sozinha. O último resumo do cliente
// fica no aparelho e aparece sem internet, com a data em que foi gerado.
// "Montar pedido sugerido" (o botão do protótipo) abre o pedido da visita na Sugestão de pedido
// (docs/139, PEDIDO_VENDA_SUGESTAO): sem ela ligada, `onMontarPedido` vem null e o botão não aparece.
export function CartaoResumoIa({ pontoVendaId, onMontarPedido = null }: { pontoVendaId: string; onMontarPedido?: (() => void) | null }) {
  const { usuario } = useAuth();
  const online = useEstaOnline();
  const chave = chaveResumoVisita(usuario?.id ?? 'anon', pontoVendaId);
  const [resumo, setResumo] = useState<ResumoGuardado | null>(null);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<{ estado: ErroAssistente['estado']; mensagem: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    void lerConsultaCache<ResumoGuardado>(chave)
      .catch(() => null)
      .then((g) => {
        if (vivo) setResumo(resumoDoCliente(g, pontoVendaId));
      });
    return () => {
      vivo = false;
    };
  }, [chave, pontoVendaId]);

  async function gerar() {
    if (gerando) return;
    setGerando(true);
    setErro(null);
    try {
      const r = await gerarResumoVisita(pontoVendaId);
      const guardado: ResumoGuardado = { texto: r.texto, gerado_em: r.gerado_em, ponto_venda_id: r.ponto_venda_id };
      setResumo(guardado);
      void salvarConsultaCache(chave, guardado).catch(() => undefined);
    } catch (err) {
      const e = err instanceof ErroAssistente ? err : new ErroAssistente('tentar_de_novo', 'Não consegui gerar o resumo agora. Tente de novo em instantes.');
      setErro({ estado: e.estado, mensagem: e.message });
    } finally {
      setGerando(false);
    }
  }

  const estadoErro = erro
    ? erro.estado === 'limite_dia'
      ? { titulo: 'Os resumos de hoje acabaram', texto: erro.mensagem }
      : telaDoEstado(erro.estado, erro.mensagem)
    : null;

  return (
    <View style={s.cartao} accessibilityLabel="Resumo da visita">
      <View style={s.cabeca}>
        <MaterialCommunityIcons name="creation" size={20} color={cores.primaria} />
        <Text style={s.titulo}>Resumo da visita</Text>
        <View style={s.selo}>
          <Text style={s.seloTexto}>IA</Text>
        </View>
      </View>

      {resumo ? (
        <View style={s.linhas}>
          {linhasDoResumo(resumo.texto).map((l, n) => (
            <View key={n} style={l.destaque ? s.destaque : s.linha}>
              {!l.destaque && <View style={s.ponto} />}
              <Text style={[s.texto, { flex: 1 }]}>
                {partesDoTexto(l.texto).map((p, i) => (
                  <Text key={i} style={p.negrito ? s.negrito : undefined}>
                    {p.texto}
                  </Text>
                ))}
              </Text>
            </View>
          ))}
          <Text style={s.nota}>
            {textoGeradoEm(resumo.gerado_em)}
            {!online ? ' · sem internet, é o último resumo guardado' : ''}
          </Text>
        </View>
      ) : (
        <Text style={s.nota}>O que o cliente costuma comprar, o que parou, rupturas abertas, títulos vencidos e a última visita, num resumo curto antes de entrar.</Text>
      )}

      {!!estadoErro && (
        <View style={s.erro} accessibilityRole="alert">
          <Text style={s.erroTitulo}>{estadoErro.titulo}</Text>
          {!!estadoErro.texto && <Text style={s.texto}>{estadoErro.texto}</Text>}
        </View>
      )}

      {gerando ? (
        <View style={s.gerando}>
          <ActivityIndicator color={cores.primaria} />
          <Text style={s.texto}>Lendo os dados do cliente e consultando a IA…</Text>
        </View>
      ) : (
        <Pressable
          style={({ pressed }) => [resumo ? s.botaoSec : s.botao, !online && s.botaoDesligado, pressed && s.pressionado]}
          onPress={() => void gerar()}
          disabled={!online}
          accessibilityRole="button"
          accessibilityState={{ disabled: !online }}
        >
          <Text style={resumo ? s.botaoSecTexto : s.botaoTexto}>{!online ? 'Precisa de internet para gerar' : resumo ? 'Gerar de novo' : 'Gerar resumo da visita'}</Text>
        </Pressable>
      )}

      {!!resumo && !!onMontarPedido && (
        <Pressable style={({ pressed }) => [s.botao, s.botaoComIcone, pressed && s.pressionado]} onPress={onMontarPedido} accessibilityRole="button">
          <MaterialCommunityIcons name="cart-plus" size={18} color={cores.onPrimaria} />
          <Text style={s.botaoTexto}>Montar pedido sugerido</Text>
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  cartao: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.primariaBorda, padding: espaco.lg, gap: espaco.sm },
  cabeca: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  titulo: { ...tipografia.destaque, color: cores.texto, flex: 1 },
  selo: { backgroundColor: cores.primariaMedia, borderRadius: raio.pill, paddingHorizontal: espaco.sm, paddingVertical: 1 },
  seloTexto: { ...tipografia.legenda, color: cores.primariaTexto },
  linhas: { gap: espaco.xs },
  linha: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  ponto: { width: 6, height: 6, borderRadius: 3, backgroundColor: cores.primaria, marginTop: 8 },
  destaque: { backgroundColor: cores.primariaClara, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: espaco.sm },
  texto: { ...tipografia.corpo, color: cores.texto },
  negrito: { fontWeight: '700' },
  nota: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  erro: { gap: espaco.xs, backgroundColor: cores.acentoClaro, borderWidth: 1, borderColor: cores.acentoBorda, borderRadius: raio.md, padding: espaco.md },
  erroTitulo: { ...tipografia.destaque, color: cores.acentoTexto },
  gerando: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, paddingVertical: espaco.sm },
  botao: { alignItems: 'center', backgroundColor: cores.primaria, borderRadius: raio.md, paddingVertical: espaco.md },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria },
  botaoComIcone: { flexDirection: 'row', justifyContent: 'center', gap: espaco.sm },
  botaoSec: { alignItems: 'center', borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard, borderRadius: raio.md, paddingVertical: espaco.md },
  botaoSecTexto: { ...tipografia.botao, color: cores.texto },
  botaoDesligado: { opacity: 0.6 },
  pressionado: { opacity: 0.85 },
});
