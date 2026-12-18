import { useQuery } from '@tanstack/react-query';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { buscarCartoesRuptura } from '../../lib/api/rupturasAviso';
import { useAuth } from '../../lib/auth/AuthContext';
import { cartoesVisiveis, rotuloRupturas, textoDoCartao, type CartaoRuptura } from '../../lib/cartoesRuptura';
import { listarPedidosLocais } from '../../lib/db/filaPedidosVenda';
import { destinoRuptura } from '../../lib/rupturasPedido';
import type { PontoVenda } from '../../types/api';
import { cores, espaco, raio, tipografia } from '../../theme';
import { estilosDoTrade, lojaParaFicha } from './BlocoDoTrade';

// "Rupturas nas suas lojas" (docs/177 §D, Praxis #428): o aviso de ruptura ao vendedor em forma de
// cartão no Início, no padrão do "Do trade na sua carteira". Só com RUPTURA_AVISO_VENDEDOR ligado e
// RUPTURA_AVISO_VENDEDOR_MODO = CARTAO ou AMBOS (o servidor diz em `habilitado`). Sem internet, a
// última lista guardada, sem o que passou da validade e sem o produto que já está num pedido da fila.
// O toque abre o cliente na aba Trade com o produto sugerido para o pedido (o mesmo destino do push).

export const CHAVE_CARTOES_RUPTURA = 'rupturas-avisos';

export function useCartoesRuptura() {
  const { usuario } = useAuth();
  return useQuery({
    queryKey: [CHAVE_CARTOES_RUPTURA, usuario?.id],
    queryFn: async () => {
      const [resposta, fila] = await Promise.all([buscarCartoesRuptura(usuario!.id), listarPedidosLocais(usuario!.id).catch(() => [])]);
      return { resposta, fila };
    },
    enabled: !!usuario?.id,
    retry: false,
  });
}

export function BlocoRupturasDoAviso({
  onAbrirCliente,
  maximo = 3,
  agora = new Date(),
}: {
  onAbrirCliente: (cliente: PontoVenda, destino: { abrirAba?: 'trade'; produtoSugeridoId: string | null }) => void;
  maximo?: number;
  agora?: Date;
}) {
  const query = useCartoesRuptura();
  const cartoes = cartoesVisiveis(query.data?.resposta, query.data?.fila ?? [], agora);
  if (!query.data?.resposta.habilitado || cartoes.length === 0) return null;

  const abrir = async (c: CartaoRuptura) => {
    const loja = await lojaParaFicha(c.cliente.id);
    if (loja) onAbrirCliente(loja, destinoRuptura({ produto_id: c.produto.id, expira_em: c.expira_em }, agora));
  };

  return (
    <View style={{ gap: espaco.sm }}>
      <View style={s.topo}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.titulo}>Rupturas nas suas lojas</Text>
          <Text style={s.sub}>o trade encontrou em falta: inclua no pedido</Text>
        </View>
        <Text style={s.contagem}>{rotuloRupturas(cartoes.length)}</Text>
      </View>
      <View style={estilosDoTrade.lista}>
        {cartoes.slice(0, maximo).map((c, i) => {
          const cliente = c.cliente.fantasia ?? 'Cliente';
          return (
            <Pressable
              key={c.id}
              style={({ pressed }) => [s.linha, i > 0 && s.divisor, pressed && { backgroundColor: cores.fundo }]}
              onPress={() => void abrir(c)}
              accessibilityRole="button"
              accessibilityLabel={`Ruptura em ${cliente}: ${textoDoCartao(c)}. Abrir o cliente para emitir pedido com o item`}
            >
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <View style={s.linhaTopo}>
                  <View style={s.tag}>
                    <Text style={s.tagTexto}>Ruptura</Text>
                  </View>
                  <Text style={s.cliente} numberOfLines={1}>
                    {cliente}
                  </Text>
                </View>
                <Text style={s.texto} numberOfLines={2}>
                  {textoDoCartao(c)}
                </Text>
              </View>
              <Text style={s.acao}>Incluir no pedido ›</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  topo: { flexDirection: 'row', alignItems: 'flex-end', gap: espaco.sm, paddingHorizontal: 2 },
  titulo: { ...tipografia.subtitulo, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  contagem: { ...tipografia.legenda, fontSize: 13, color: cores.erroTexto },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, paddingHorizontal: espaco.lg, paddingVertical: espaco.md },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  linhaTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  tag: { paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill, backgroundColor: cores.erroFundo },
  tagTexto: { fontSize: 11, fontWeight: '700', color: cores.erroTexto },
  cliente: { ...tipografia.destaque, fontSize: 14.5, color: cores.texto, flex: 1 },
  texto: { ...tipografia.corpoSecundario, fontSize: 12.5, color: cores.textoSecundario },
  acao: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
});
