import { useQuery } from '@tanstack/react-query';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { buscarDoTrade } from '../../lib/api/alertasCarteira';
import { buscarPontoVenda } from '../../lib/api/pontosVenda';
import { useAuth } from '../../lib/auth/AuthContext';
import { lerPontosVendaCache } from '../../lib/db/pontosVendaCache';
import { ROTULO_TIPO, rotuloAbertas, textoDoAlerta, tomDoTipo, type AlertaDaCarteira } from '../../lib/doTrade';
import type { PontoVenda } from '../../types/api';
import { cores, espaco, raio, tipografia } from '../../theme';

// "Do trade na sua carteira" (docs/159, protótipo V3 "Inicio"): o que os promotores viram nas lojas da
// carteira do vendedor (rupturas, validade, estoque baixo, preço), pela regra do docs/154. Só com
// ALERTAS_TRADE_VENDEDOR ligado na empresa. Sem internet, a última lista guardada. Tocar abre a ficha
// do cliente.

export function alertasDoTradeLigados(usuario: { empresa?: { alertas_trade_vendedor?: boolean } | null } | null | undefined): boolean {
  return usuario?.empresa?.alertas_trade_vendedor === true;
}

export function useDoTrade() {
  const { usuario } = useAuth();
  const ligado = alertasDoTradeLigados(usuario);
  const query = useQuery({
    queryKey: ['alertas-carteira', usuario?.id],
    queryFn: () => buscarDoTrade(usuario!.id),
    enabled: ligado && !!usuario?.id,
    retry: false,
  });
  return { ligado, ...query };
}

/** A ficha precisa da loja inteira: da carteira guardada no aparelho (sem internet) ou da API. */
export async function lojaParaFicha(clienteId: string): Promise<PontoVenda | null> {
  const guardada = (await lerPontosVendaCache().catch(() => [] as PontoVenda[])).find((p) => p.id === clienteId);
  if (guardada) return guardada;
  return buscarPontoVenda(clienteId).catch(() => null);
}

export function useAbrirFichaDoAlerta(navegar: (cliente: PontoVenda) => void) {
  return async (a: AlertaDaCarteira) => {
    const loja = await lojaParaFicha(a.cliente.id);
    if (loja) navegar(loja);
    else Alert.alert('Cliente fora do celular', 'Esta loja ainda não está na carteira baixada neste celular. Sincronize com internet e tente de novo.');
  };
}

export function LinhaDoTrade({ alerta, primeira, onPress }: { alerta: AlertaDaCarteira; primeira: boolean; onPress: () => void }) {
  const tom = tomDoTipo(alerta.tipo) === 'erro' ? { fundo: cores.erroFundo, cor: cores.erroTexto } : { fundo: cores.acentoClaro, cor: cores.acentoTexto };
  const cliente = alerta.cliente.fantasia ?? 'Cliente';
  const texto = textoDoAlerta(alerta);
  return (
    <Pressable
      style={({ pressed }) => [s.linha, !primeira && s.divisor, pressed && { backgroundColor: cores.fundo }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${ROTULO_TIPO[alerta.tipo]} em ${cliente}: ${texto}. Abrir a ficha do cliente`}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <View style={s.linhaTopo}>
          <View style={[s.tag, { backgroundColor: tom.fundo }]}>
            <Text style={[s.tagTexto, { color: tom.cor }]}>{ROTULO_TIPO[alerta.tipo]}</Text>
          </View>
          <Text style={s.cliente} numberOfLines={1}>
            {cliente}
          </Text>
        </View>
        <Text style={s.texto} numberOfLines={2}>
          {texto}
        </Text>
      </View>
    </Pressable>
  );
}

export function BlocoDoTrade({ onAbrirFicha, onVerTodas, maximo = 3 }: { onAbrirFicha: (cliente: PontoVenda) => void; onVerTodas: () => void; maximo?: number }) {
  const doTrade = useDoTrade();
  const abrir = useAbrirFichaDoAlerta(onAbrirFicha);
  const dados = doTrade.data;
  if (!doTrade.ligado || !dados?.habilitado) return null;

  return (
    <View style={{ gap: espaco.sm }}>
      <View style={s.topo}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.titulo}>Do trade na sua carteira</Text>
          <Text style={s.sub}>o que os promotores viram nas lojas</Text>
        </View>
        {dados.total > 0 && (
          <Pressable onPress={onVerTodas} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${rotuloAbertas(dados.total)}. Ver todas`}>
            <Text style={s.acao}>{rotuloAbertas(dados.total)} ›</Text>
          </Pressable>
        )}
      </View>
      <View style={s.lista}>
        {dados.alertas.length === 0 ? (
          <Text style={s.vazio}>Nenhuma ocorrência aberta nas lojas da sua carteira.</Text>
        ) : (
          dados.alertas.slice(0, maximo).map((a, i) => <LinhaDoTrade key={a.id} alerta={a} primeira={i === 0} onPress={() => void abrir(a)} />)
        )}
      </View>
    </View>
  );
}

export const estilosDoTrade = StyleSheet.create({
  lista: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, overflow: 'hidden' },
});

const s = StyleSheet.create({
  topo: { flexDirection: 'row', alignItems: 'flex-end', gap: espaco.sm, paddingHorizontal: 2 },
  titulo: { ...tipografia.subtitulo, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  acao: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
  lista: estilosDoTrade.lista,
  linha: { paddingHorizontal: espaco.lg, paddingVertical: espaco.md },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  linhaTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  tag: { paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  tagTexto: { fontSize: 11, fontWeight: '700' },
  cliente: { ...tipografia.destaque, fontSize: 14.5, color: cores.texto, flex: 1 },
  texto: { ...tipografia.corpoSecundario, fontSize: 12.5, color: cores.textoSecundario },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.lg },
});
