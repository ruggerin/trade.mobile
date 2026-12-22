import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  agruparPorPrazo,
  corDoPrazo,
  noFiltroSemana,
  resumoConclusao,
  resumoSemana,
  rotuloPrazo,
  suaSemanaLigada,
  textoProva,
  tituloFiltroSemana,
  travadaPeloGestor,
  type AcaoNaTela,
  type FiltroSemana,
} from '../../lib/minhasAcoes';
import { useMinhasAcoes } from '../../lib/useMinhasAcoes';
import { useAuth } from '../../lib/auth/AuthContext';
import { SeloIaCartao } from '../../components/acoes/SeloIa';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { RotasAcoesParamList } from '../../navigation/rotasAcoes';
import { cores, espaco, raio, tipografia } from '../../theme';

type Aba = 'abertas' | 'concluidas';

// "Minhas ações" (docs/172 §3.2, protótipo telas 5 e 8): as etapas de plano de ação com o usuário,
// abertas por prazo (atrasadas, hoje, próximos dias) e concluídas nos últimos 30 dias. Mesma tela no
// app do promotor. Sem internet, a última lista guardada com o que foi feito no aparelho por cima.
export function MinhasAcoesScreen() {
  const navigation = useNavigation<NavigationProp<RotasAcoesParamList>>();
  const insets = useSafeAreaInsets();
  const m = useMinhasAcoes();
  const { usuario } = useAuth();
  // PLANO_ACAO_SUA_SEMANA desligado (o padrão): sem faixa e sem filtro, a tela de antes.
  const comSemana = suaSemanaLigada(usuario);
  const [aba, setAba] = useState<Aba>('abertas');
  // "Sua semana" (docs/189 §3): tocar um número filtra a lista; tocar de novo (ou numa aba) limpa.
  const [filtroEscolhido, setFiltro] = useState<FiltroSemana | null>(null);
  const filtro = comSemana ? filtroEscolhido : null;
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(m.recarregar);

  const semana = resumoSemana(m.abertas, m.concluidas, m.hoje);
  const filtradas = filtro ? (filtro === 'feitas' ? m.concluidas : m.abertas).filter((a) => noFiltroSemana(a, filtro, m.hoje)) : [];

  const grupos = filtro
    ? filtradas.length
      ? [{ grupo: filtro === 'feitas' ? 'feitas' : filtro === 'ate_sexta' ? 'proximos' : filtro, titulo: tituloFiltroSemana(filtro, filtradas.length), itens: filtradas }]
      : []
    : aba === 'abertas'
      ? agruparPorPrazo(m.abertas, m.hoje)
      : m.concluidas.length
        ? [{ grupo: 'feitas', titulo: `Concluídas nos últimos 30 dias · ${m.concluidas.length}`, itens: m.concluidas }]
        : [];

  return (
    <View style={s.tela}>
      <StatusBar style="light" />
      <View style={[s.topo, { paddingTop: insets.top + espaco.sm }]}>
        <View style={s.topoLinha}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Voltar ao Início" style={s.voltar}>
            <MaterialCommunityIcons name="chevron-left" size={26} color={cores.ticketTexto} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={s.titulo}>Minhas ações</Text>
            <Text style={s.subtitulo}>Etapas de plano de ação com você</Text>
          </View>
        </View>
        <View style={s.abas} accessibilityRole="tablist">
          {(
            [
              ['abertas', `Abertas · ${m.abertas.length}`],
              ['concluidas', `Concluídas · ${m.concluidas.length}`],
            ] as [Aba, string][]
          ).map(([id, rotulo]) => (
            <Pressable
              key={id}
              onPress={() => {
                setAba(id);
                setFiltro(null);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: aba === id && !filtro }}
              style={[s.aba, aba === id && !filtro && s.abaAtiva]}
            >
              <Text style={[s.abaTexto, aba === id && !filtro && { color: cores.ticketTexto }]}>{rotulo}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <ScrollView contentContainerStyle={[s.corpo, { paddingBottom: insets.bottom + espaco.xl }]} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {m.recusadas.map((r) => (
          <View key={r.id} style={s.recusa} accessibilityRole="alert">
            <Text style={s.recusaTexto}>Uma ação feita no celular não foi aceita: {r.erro}</Text>
            <Pressable onPress={() => void m.descartar(r)} accessibilityRole="button" style={s.recusaBotao}>
              <Text style={s.recusaBotaoTexto}>Descartar</Text>
            </Pressable>
          </View>
        ))}
        {comSemana && !!m.dados && (
          <View style={s.semana} accessibilityLabel="Sua semana">
            <Text style={s.semanaTitulo}>Sua semana</Text>
            <View style={s.semanaLinha}>
              {semana.map((c) => {
                const ativo = filtro === c.filtro;
                return (
                  <Pressable
                    key={c.filtro}
                    onPress={() => setFiltro(ativo ? null : c.filtro)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: ativo }}
                    accessibilityLabel={`${c.valor} ${c.rotulo}${ativo ? ', filtro ligado' : ''}`}
                    style={[s.semanaItem, ativo && s.semanaItemAtivo]}
                  >
                    <Text style={[s.semanaValor, { color: COR_SEMANA[c.filtro] }]}>{c.valor}</Text>
                    <Text style={s.semanaRotulo}>{c.rotulo}</Text>
                  </Pressable>
                );
              })}
            </View>
            {!!filtro && (
              <Pressable onPress={() => setFiltro(null)} accessibilityRole="button" hitSlop={8} style={s.semanaLimpar}>
                <Text style={s.semanaLimparTexto}>Mostrar todas</Text>
              </Pressable>
            )}
          </View>
        )}
        {m.carregando && !m.dados ? (
          <ActivityIndicator color={cores.primaria} style={{ marginTop: espaco.xl }} />
        ) : !m.dados ? (
          <Text style={s.vazioTexto}>Sem conexão. Conecte-se uma vez para baixar as suas ações; depois elas abrem sem internet.</Text>
        ) : grupos.length === 0 && filtro ? (
          <Text style={s.vazioTexto}>Nada aqui nesta semana.</Text>
        ) : grupos.length === 0 ? (
          aba === 'abertas' ? (
            <View style={s.vazio}>
              <View style={s.vazioIcone}>
                <MaterialCommunityIcons name="checkbox-marked-outline" size={34} color={cores.sucesso} />
              </View>
              <Text style={s.vazioTitulo}>Nenhuma ação pendente</Text>
              <Text style={s.vazioTexto}>Quando o gestor colocar você como responsável de uma etapa, ela aparece aqui e você recebe um aviso no celular no dia do prazo.</Text>
            </View>
          ) : (
            <Text style={s.vazioTexto}>Nenhuma ação concluída nos últimos 30 dias.</Text>
          )
        ) : (
          grupos.map((g) => (
            <View key={g.grupo} style={{ gap: espaco.sm }}>
              <Text style={[s.grupo, { color: g.grupo === 'atrasadas' ? cores.erroTexto : g.grupo === 'hoje' ? cores.acentoTexto : g.grupo === 'feitas' ? cores.sucessoTexto : cores.texto }]}>
                {g.titulo}
              </Text>
              {g.itens.map((a) => (
                <CartaoAcao key={a.id} acao={a} hoje={m.hoje} onPress={() => navigation.navigate('AcaoDetalhe', { etapaId: a.id })} />
              ))}
            </View>
          ))
        )}
        {aba === 'abertas' && <Text style={s.nota}>Quem cria e fecha o plano continua sendo o gestor, no admin.</Text>}
      </ScrollView>
    </View>
  );
}

export function CartaoAcao({ acao, hoje, onPress }: { acao: AcaoNaTela; hoje: string; onPress: () => void }) {
  const finalizada = acao.status === 'FEITA' || acao.status === 'CANCELADA';
  const grupo = finalizada ? (acao.status === 'FEITA' ? 'feita' : 'cancelada') : agruparPorPrazo([acao], hoje)[0]?.grupo ?? 'proximos';
  const cor = corDoPrazo(grupo);
  const quando = acao.feita_em ?? acao.atualizada_em;
  const selo = finalizada
    ? `${acao.status === 'FEITA' ? 'Feita' : 'Cancelada'}${quando ? ` ${quando.slice(8, 10)}/${quando.slice(5, 7)}` : ''}`
    : acao.status === 'BLOQUEADA'
      ? travadaPeloGestor(acao)
        ? 'Travada pelo gestor'
        : 'Travada'
      : rotuloPrazo(acao, hoje);
  const prova = finalizada ? resumoConclusao(acao) : acao.status === 'BLOQUEADA' ? `Travada: ${acao.motivo ?? 'aguardando o gestor'}` : textoProva(acao);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.cartao, { borderColor: cor.borda }, pressed && { backgroundColor: cores.fundo }]}>
      <View style={s.cartaoTopo}>
        <View style={[s.selo, { backgroundColor: acao.status === 'BLOQUEADA' ? cores.erroFundo : cor.fundo }]}>
          <Text style={[s.seloTexto, { color: acao.status === 'BLOQUEADA' ? cores.erroTexto : cor.texto }]}>{selo}</Text>
        </View>
        <Text style={s.etapa}>
          Etapa {acao.ordem} de {acao.total_etapas}
        </Text>
      </View>
      <Text style={s.cartaoTitulo}>{acao.titulo}</Text>
      <SeloIaCartao acao={acao} />
      {!!acao.ponto_venda?.fantasia && <Text style={s.loja}>{acao.ponto_venda.fantasia}</Text>}
      {!!acao.plano && <Text style={s.plano}>Plano: {acao.plano.titulo}</Text>}
      <View style={s.provaLinha}>
        {acao.local?.status === 'PENDENTE' && <MaterialCommunityIcons name="cloud-upload-outline" size={16} color={cores.acentoEscuro} />}
        <Text style={[s.prova, { color: finalizada ? cores.sucessoTexto : cores.primariaEscura }, acao.status === 'CANCELADA' && { color: cores.textoSecundario }]}>
          {acao.local?.status === 'PENDENTE' ? `${prova} · na fila do celular` : prova}
        </Text>
      </View>
    </Pressable>
  );
}

// Cor de cada número da faixa (protótipo: atrasada em vermelho, hoje em âmbar, feitas em verde).
const COR_SEMANA: Record<FiltroSemana, string> = {
  atrasadas: cores.erroTexto,
  hoje: cores.acentoTexto,
  ate_sexta: cores.texto,
  feitas: cores.sucessoTexto,
};

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { backgroundColor: cores.ticket, paddingHorizontal: espaco.lg, gap: espaco.sm },
  topoLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  voltar: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -espaco.sm },
  titulo: { fontSize: 18, fontWeight: '700', color: cores.ticketTexto },
  subtitulo: { fontSize: 12, color: cores.ticketTextoSecundario },
  abas: { flexDirection: 'row' },
  aba: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent' },
  abaAtiva: { borderBottomColor: cores.ticketMeta },
  abaTexto: { fontSize: 14, fontWeight: '700', color: cores.ticketTextoSecundario },
  corpo: { padding: espaco.lg, gap: 14 },
  grupo: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderRadius: raio.lg, paddingHorizontal: 14, paddingVertical: espaco.md, gap: 6 },
  cartaoTopo: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  selo: { paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  seloTexto: { fontSize: 11, fontWeight: '700' },
  etapa: { fontSize: 12, color: cores.textoSecundario },
  cartaoTitulo: { ...tipografia.destaque, lineHeight: 20, color: cores.texto },
  loja: { fontSize: 13, color: cores.texto },
  plano: { fontSize: 12, color: cores.textoSecundario },
  provaLinha: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  prova: { fontSize: 12, fontWeight: '600' },
  recusa: { backgroundColor: cores.erroFundo, borderWidth: 1, borderColor: cores.erroBorda, borderRadius: raio.md, padding: espaco.md, gap: espaco.sm },
  recusaTexto: { fontSize: 13, lineHeight: 18, color: cores.erroForte },
  recusaBotao: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' },
  recusaBotaoTexto: { fontSize: 14, fontWeight: '700', color: cores.erroTexto },
  vazio: { alignItems: 'center', gap: espaco.md, paddingVertical: espaco.xxl, paddingHorizontal: espaco.lg },
  vazioIcone: { width: 72, height: 72, borderRadius: 36, backgroundColor: cores.sucessoFundo, alignItems: 'center', justifyContent: 'center' },
  vazioTitulo: { ...tipografia.titulo, color: cores.texto },
  vazioTexto: { ...tipografia.corpoSecundario, fontSize: 14, lineHeight: 21, color: cores.textoSecundario, textAlign: 'center' },
  semana: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, paddingHorizontal: 14, paddingVertical: espaco.md, gap: espaco.sm },
  semanaTitulo: { fontSize: 13, fontWeight: '700', color: cores.texto },
  semanaLinha: { flexDirection: 'row', gap: 6 },
  semanaItem: { flex: 1, minHeight: 52, paddingHorizontal: 6, paddingVertical: 4, borderRadius: raio.md, borderWidth: 1, borderColor: 'transparent', justifyContent: 'center' },
  semanaItemAtivo: { borderColor: cores.primaria, backgroundColor: cores.fundo },
  semanaValor: { fontSize: 20, fontWeight: '800' },
  semanaRotulo: { fontSize: 12, color: cores.textoSecundario },
  semanaLimpar: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  semanaLimparTexto: { fontSize: 13, fontWeight: '700', color: cores.primariaEscura },
  nota: { fontSize: 12, lineHeight: 17, color: cores.textoSecundario, paddingHorizontal: espaco.xs },
});
