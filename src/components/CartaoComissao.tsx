import { useQuery } from '@tanstack/react-query';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from './base/Texto';
import { buscarComissaoLigada, buscarComissaoPrevista } from '../lib/api/comissaoPrevista';
import { cartaoInicio, mesesDaTela } from '../lib/comissaoPrevista';
import { cores, espaco, raio, tipografia } from '../theme';

// Cartão "Comissão prevista" do Início do vendedor (docs/163, protótipo V3 "Inicio"). Só com
// PEDIDO_VENDA_COMISSAO ligado (do cache sem internet). O número é o do mês sobre o transmitido,
// da última resposta guardada; sem nenhuma (primeira vez sem internet) o cartão não aparece.
// `metade`: divide a linha com o "Saldo flex" no Início (integração V3, docs/164).
export function CartaoComissao({ onAbrir, metade = false }: { onAbrir: () => void; metade?: boolean }) {
  const mes = mesesDaTela(new Date())[0].mes;
  const ligada = useQuery({ queryKey: ['comissao-ligada'], queryFn: buscarComissaoLigada, retry: false });
  const query = useQuery({
    queryKey: ['comissao-prevista', mes],
    queryFn: () => buscarComissaoPrevista(mes),
    enabled: ligada.data === true,
    retry: false,
  });
  const cartao = ligada.data ? cartaoInicio(query.data) : null;
  if (!cartao) return null;

  return (
    <Pressable
      style={({ pressed }) => [s.cartao, metade && s.metade, pressed && s.pressionado]}
      onPress={onAbrir}
      accessibilityRole="button"
      accessibilityLabel={`Comissão prevista: ${cartao.valor}, ${cartao.sub}. Ver detalhe`}
    >
      <Text style={s.rotulo}>Comissão prevista</Text>
      <Text style={s.valor}>{cartao.valor}</Text>
      <Text style={s.sub}>{cartao.sub}</Text>
      <Text style={s.acao}>Ver detalhe ›</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.md, gap: 4 },
  metade: { flex: 1, minWidth: 0 },
  pressionado: { backgroundColor: cores.primariaClara, borderColor: cores.primariaMedia },
  rotulo: { ...tipografia.rotulo, color: cores.textoSecundario },
  valor: { fontSize: 19, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  acao: { fontSize: 13, fontWeight: '700', color: cores.primaria, marginTop: 2 },
});
