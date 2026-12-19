import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { buscarPontosDaVisita } from '../../lib/api/pontosVendedor';
import { useAuth } from '../../lib/auth/AuthContext';
import { formatarPontos, pontosVendedorVisivel, progressoDesafio, valorDaLinha } from '../../lib/pontosVendedor';
import { amber, cores, espaco, primaria, raio, verde } from '../../theme';
import type { DesafioVendedor } from '../../types/api';

/**
 * "Pontos desta visita" + "Desafio da semana" (protótipo V3, VisitaEncerrada; docs/162 §6). Bloco
 * para a tela de visita encerrada do vendedor: recebe a visita (uuid do servidor) e/ou os pedidos
 * dela (uuid do servidor ou do aparelho) e pede ao servidor o que cada critério deu. Sem o
 * parâmetro ligado não desenha nada. Sem internet: a última resposta guardada ou o aviso de que os
 * pontos aparecem quando o pedido subir.
 */
export function PontosDaVisita({ visitaId, pedidos, onAbrirPontuacao }: { visitaId?: string | null; pedidos?: string[]; onAbrirPontuacao?: () => void }) {
  const { usuario } = useAuth();
  const visivel = pontosVendedorVisivel(usuario);
  const temChave = Boolean(visitaId) || (pedidos?.length ?? 0) > 0;
  const query = useQuery({
    queryKey: ['xp-vendedor', 'visita', visitaId ?? null, (pedidos ?? []).join(',')],
    queryFn: () => buscarPontosDaVisita({ visita: visitaId, pedidos }),
    enabled: visivel && temChave,
    retry: false,
  });

  if (!visivel) return null;
  const p = query.data;

  return (
    <View style={s.caixa}>
      <View style={s.cartao} accessibilityLabel="Pontos desta visita">
        <View style={s.topo}>
          <MaterialCommunityIcons name="trophy-outline" size={20} color={primaria[800]} />
          <Text style={s.titulo}>Pontos desta visita</Text>
          <Text style={s.total}>{p ? (p.total > 0 ? `+${formatarPontos(p.total)}` : '0 pts') : '—'}</Text>
        </View>
        {!p && (
          <Text style={s.aviso}>
            {query.isLoading && temChave ? 'Conferindo os pontos...' : 'Os pontos desta visita aparecem quando o pedido chegar ao servidor.'}
          </Text>
        )}
        {p?.linhas.map((l) => {
          const v = valorDaLinha(l);
          return (
            <View key={l.chave} style={[s.linha, v.ganhou ? s.linhaOk : s.linhaEspera]}>
              <MaterialCommunityIcons name={v.ganhou ? 'check' : 'dots-horizontal'} size={18} color={v.ganhou ? verde[700] : cores.textoSecundario} />
              <Text style={[s.rotulo, !v.ganhou && s.rotuloEspera]}>{l.rotulo}</Text>
              <Text style={[s.valor, v.ganhou ? s.valorOk : s.valorEspera]}>{v.texto}</Text>
            </View>
          );
        })}
        {p && <Text style={s.nota}>“Sem corte” só conta quando o pedido faturar inteiro.</Text>}
      </View>

      {p?.desafio && <BlocoDesafio desafio={p.desafio} />}

      {onAbrirPontuacao && (
        <Pressable style={({ pressed }) => [s.botao, pressed && { backgroundColor: primaria[100] }]} onPress={onAbrirPontuacao} accessibilityRole="button">
          <Text style={s.botaoTexto}>Minha pontuação</Text>
        </Pressable>
      )}
    </View>
  );
}

function BlocoDesafio({ desafio }: { desafio: DesafioVendedor }) {
  const pr = progressoDesafio(desafio);
  return (
    <View style={s.desafio} accessibilityLabel={`Desafio da semana: ${desafio.titulo}, ${pr.texto}`}>
      <Text style={s.desafioRotulo}>Desafio da semana</Text>
      <Text style={s.desafioTitulo}>{desafio.titulo}</Text>
      <View style={s.trilho}>
        <View style={[s.trilhoCheio, { width: `${pr.pct}%` }]} />
      </View>
      <Text style={s.desafioTexto}>{pr.texto}</Text>
      {pr.premio && <Text style={s.desafioPremio}>Prêmio: {pr.premio}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  caixa: { gap: espaco.sm },
  cartao: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: primaria[200], padding: espaco.md, gap: 6 },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  titulo: { flex: 1, fontSize: 16, fontWeight: '800', color: primaria[900] },
  total: { fontSize: 20, fontWeight: '900', color: primaria[700] },
  aviso: { fontSize: 14, color: cores.textoSecundario },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, padding: 10, borderRadius: raio.sm },
  linhaOk: { backgroundColor: verde[50] },
  linhaEspera: { backgroundColor: cores.divisor },
  rotulo: { flex: 1, fontSize: 14, fontWeight: '600', color: cores.texto },
  rotuloEspera: { color: cores.textoSecundario },
  valor: { fontSize: 14, fontWeight: '800' },
  valorOk: { color: verde[700] },
  valorEspera: { color: cores.textoSecundario },
  nota: { fontSize: 12, color: cores.textoSecundario },
  desafio: { backgroundColor: amber[50], borderRadius: raio.lg, borderWidth: 1, borderColor: amber[200], padding: espaco.md, gap: 6 },
  desafioRotulo: { fontSize: 12, fontWeight: '800', color: amber[800], textTransform: 'uppercase', letterSpacing: 0.4 },
  desafioTitulo: { fontSize: 15, fontWeight: '700', color: cores.texto },
  trilho: { height: 8, borderRadius: 4, backgroundColor: amber[100], overflow: 'hidden' },
  trilhoCheio: { height: 8, borderRadius: 4, backgroundColor: amber[500] },
  desafioTexto: { fontSize: 13, color: amber[900] },
  desafioPremio: { fontSize: 13, fontWeight: '700', color: amber[800] },
  botao: { minHeight: 48, borderRadius: raio.md, borderWidth: 1, borderColor: primaria[300], alignItems: 'center', justifyContent: 'center', backgroundColor: primaria[50] },
  botaoTexto: { fontSize: 16, fontWeight: '700', color: primaria[700] },
});
