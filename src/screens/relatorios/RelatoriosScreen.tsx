import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { dataLocal } from '../../lib/acompanhamentos';
import { buscarMinhasMetas } from '../../lib/api/metas';
import { buscarResumoRelatorios } from '../../lib/api/relatoriosVendedor';
import { indicadorGeral, periodoDe } from '../../lib/metas';
import { mensagemErroPedido } from '../../lib/pedidoVenda';
import { gruposDeRelatorios, type ItemRelatorio } from '../../lib/relatoriosVendedor';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { VendasStackParamList } from '../../navigation/VendasStack';
import { cores, espaco, raio, tipografia } from '../../theme';

type Props = NativeStackScreenProps<VendasStackParamList, 'Relatorios'>;

// Relatórios do vendedor (docs/148, Praxis #457, protótipo V2 "Relatorios"): lista em grupos, cada
// linha com uma prévia do mês. As prévias vêm prontas da API (GET /relatorios/vendedor/resumo) e da
// meta (GET /metas). Só aparece relatório que abre.
export function RelatoriosScreen({ navigation }: Props) {
  const hoje = dataLocal(new Date());
  const periodo = periodoDe(new Date());
  const resumoQuery = useQuery({ queryKey: ['relatorios-vendedor', 'resumo', hoje], queryFn: () => buscarResumoRelatorios(hoje), retry: false });
  const metasQuery = useQuery({ queryKey: ['metas', periodo], queryFn: () => buscarMinhasMetas(periodo), retry: false });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(resumoQuery.refetch, metasQuery.refetch);

  const metas = metasQuery.data?.metas ?? [];
  const grupos = gruposDeRelatorios(resumoQuery.data, indicadorGeral(metas, 'valor'), metas.length > 0);
  const atualizado = resumoQuery.data ? new Date(resumoQuery.data.atualizado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : null;
  // O servidor respondeu (404 da API ainda sem a rota, 403, 500): a mensagem dele, não "sem conexão".
  const erro = resumoQuery.error;
  const textoDoErro =
    axios.isAxiosError(erro) && erro.response
      ? mensagemErroPedido(erro, 'Não foi possível buscar os números agora. Puxe para baixo para tentar de novo.')
      : 'Sem conexão: os números aparecem quando a internet voltar.';

  return (
    <ScrollView style={s.tela} contentContainerStyle={s.corpo} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
      <Text style={s.topo}>
        {atualizado ? `Seus números do mês · atualizado às ${atualizado}` : resumoQuery.isLoading ? 'Carregando seus números…' : textoDoErro}
      </Text>
      {grupos.map((g) => (
        <View key={g.titulo} style={{ gap: espaco.sm }}>
          <Text style={s.grupo}>{g.titulo}</Text>
          {g.itens.map((r) => (
            <Linha key={r.destino} item={r} onPress={() => navigation.navigate(r.destino)} />
          ))}
        </View>
      ))}
      <Text style={s.nota}>Os relatórios abrem no período atual, com troca de período no topo. As contas são feitas no servidor, com os pedidos que você enviou.</Text>
    </ScrollView>
  );
}

function Linha({ item, onPress }: { item: ItemRelatorio; onPress: () => void }) {
  const corValor = item.tom === 'erro' ? cores.erroTexto : item.tom === 'atencao' ? cores.acentoEscuro : cores.texto;
  const rotulo = [item.nome, item.descricao, item.valor, item.sub].filter(Boolean).join('. ');
  return (
    <Pressable style={({ pressed }) => [s.linha, pressed && { backgroundColor: cores.primariaClara, borderColor: cores.primariaMedia }]} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${rotulo}. Abrir`}>
      <View style={s.icone}>
        <MaterialCommunityIcons name={item.icone} size={22} color={cores.primaria} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={s.nome}>{item.nome}</Text>
        <Text style={s.descricao}>{item.descricao}</Text>
      </View>
      {item.valor !== null && (
        <View style={{ alignItems: 'flex-end', gap: 2, flexShrink: 0 }}>
          <Text style={[s.valor, { color: corValor }]}>{item.valor}</Text>
          {!!item.sub && <Text style={s.descricao}>{item.sub}</Text>}
        </View>
      )}
      <MaterialCommunityIcons name="chevron-right" size={20} color={cores.textoTerciario} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { padding: espaco.lg, gap: espaco.md },
  topo: { ...tipografia.corpoSecundario, fontSize: 13, color: cores.textoSecundario },
  grupo: { ...tipografia.rotulo, fontSize: 12, color: cores.primariaEscura, paddingTop: espaco.sm, paddingHorizontal: 2 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, minHeight: 64, borderRadius: raio.lg, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda },
  icone: { width: 40, height: 40, borderRadius: raio.md, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  nome: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  descricao: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  valor: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  nota: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, paddingTop: espaco.sm, paddingHorizontal: 4 },
});
