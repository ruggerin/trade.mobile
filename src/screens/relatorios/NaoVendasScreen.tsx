import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { dataLocal } from '../../lib/acompanhamentos';
import { listarPontosVenda } from '../../lib/api/pontosVenda';
import { buscarNaoVendas, type FiltroPeriodo, type MotivoNaoVenda } from '../../lib/api/relatoriosVendedor';
import { diaMes, PERIODOS_DO_MES, textoPct } from '../../lib/relatoriosVendedor';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { VendasStackParamList } from '../../navigation/VendasStack';
import { cores, espaco, raio } from '../../theme';
import { Cartao, EstadoConsulta, estilosRelatorio as e, SeletorPeriodo } from './ui';

type Props = NativeStackScreenProps<VendasStackParamList, 'RelatorioNaoVendas'>;

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// Não vendas por motivo (docs/197 §2, protótipo V2 "Relatorios"): no período, quantas não vendas o
// vendedor registrou em cada motivo, o % do total e os clientes de cada motivo. Tocar no motivo abre
// a lista de clientes; tocar no cliente abre a ficha. As contas são da API.
export function NaoVendasScreen({ navigation }: Props) {
  const hoje = dataLocal(new Date());
  const [filtro, setFiltro] = useState<FiltroPeriodo>({ periodo: 'mes' });
  const [aberto, setAberto] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['relatorios-vendedor', 'nao-vendas', filtro, hoje], queryFn: () => buscarNaoVendas(filtro, hoje), retry: false });
  const carteiraQuery = useQuery({ queryKey: ['pontos-venda', 'carteira'], queryFn: () => listarPontosVenda() });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch);
  const d = query.data;
  // Abre o primeiro motivo (o mais comum) até o vendedor escolher outro.
  const motivoAberto = aberto ?? d?.motivos[0]?.id ?? null;

  return (
    <View style={e.tela}>
      <SeletorPeriodo
        opcoes={PERIODOS_DO_MES}
        filtro={filtro}
        onMudar={(f) => {
          setFiltro(f);
          setAberto(null);
        }}
      />
      <ScrollView contentContainerStyle={e.corpo} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        {!d ? (
          <EstadoConsulta carregando={query.isLoading} erro={query.error} onTentar={() => void query.refetch()} />
        ) : (
          <>
            <Cartao rotulo="Não vendas por motivo">
              <Text style={e.rotulo}>{d.periodo.rotulo}</Text>
              <Text style={s.grande}>{plural(d.total.nao_vendas, 'não venda', 'não vendas')}</Text>
              <Text style={e.sub}>
                {d.total.nao_vendas === 0
                  ? 'Nenhuma não venda registrada neste período.'
                  : `${plural(d.total.clientes, 'cliente', 'clientes')} · ${plural(d.total.motivos, 'motivo', 'motivos')}`}
              </Text>
            </Cartao>

            {d.motivos.length > 0 && (
              <View style={{ gap: espaco.sm }}>
                <Text style={e.titulo}>Motivos, do mais comum para o menos</Text>
                {d.motivos.map((m) => (
                  <Motivo
                    key={m.id}
                    motivo={m}
                    aberto={motivoAberto === m.id}
                    onAlternar={() => setAberto(motivoAberto === m.id ? '' : m.id)}
                    onCliente={(id) => {
                      const loja = carteiraQuery.data?.pontos_venda.find((p) => p.id === id);
                      if (loja) navigation.navigate('Cliente', { cliente: loja });
                    }}
                    podeAbrir={(id) => !!carteiraQuery.data?.pontos_venda.some((p) => p.id === id)}
                  />
                ))}
                <Text style={e.sub}>Conta cada "Não vendeu" que você registrou, na ficha do cliente ou ao encerrar a visita.</Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Motivo({
  motivo,
  aberto,
  onAlternar,
  onCliente,
  podeAbrir,
}: {
  motivo: MotivoNaoVenda;
  aberto: boolean;
  onAlternar: () => void;
  onCliente: (id: string) => void;
  podeAbrir: (id: string) => boolean;
}) {
  const pct = motivo.pct ?? 0;
  return (
    <View style={e.lista}>
      <Pressable
        onPress={onAlternar}
        style={({ pressed }) => [s.motivo, pressed && { backgroundColor: cores.fundo }]}
        accessibilityRole="button"
        accessibilityState={{ expanded: aberto }}
        accessibilityLabel={`${motivo.descricao}: ${plural(motivo.nao_vendas, 'não venda', 'não vendas')}, ${textoPct(motivo.pct)} do total. ${aberto ? 'Esconder clientes' : 'Ver clientes'}`}
      >
        <View style={s.motivoTopo}>
          <Text style={[e.linhaTexto, { flex: 1 }]} numberOfLines={2}>
            {motivo.descricao}
          </Text>
          <Text style={e.valor}>{motivo.nao_vendas}</Text>
          <Text style={[e.sub, s.pct]}>{textoPct(motivo.pct)}</Text>
          <MaterialCommunityIcons name={aberto ? 'chevron-up' : 'chevron-down'} size={22} color={cores.textoSecundario} />
        </View>
        <View style={s.trilho}>
          <View style={[s.barra, { width: `${Math.min(100, Math.max(0, pct))}%` }]} />
        </View>
        <Text style={e.sub}>{plural(motivo.clientes_total, 'cliente', 'clientes')}</Text>
      </Pressable>
      {aberto &&
        motivo.clientes.map((c) => {
          const abre = podeAbrir(c.id);
          return (
            <Pressable
              key={c.id}
              disabled={!abre}
              onPress={() => onCliente(c.id)}
              style={({ pressed }) => [e.linha, e.divisor, pressed && { backgroundColor: cores.fundo }]}
              accessibilityRole={abre ? 'button' : undefined}
              accessibilityLabel={`${c.fantasia}, ${plural(c.nao_vendas, 'não venda', 'não vendas')}, última em ${diaMes(c.ultima)}${abre ? '. Abrir cliente' : ''}`}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={e.linhaTexto} numberOfLines={1}>
                  {c.fantasia}
                </Text>
                <Text style={e.sub}>
                  {c.bairro ? `${c.bairro} · ` : ''}última em {diaMes(c.ultima)}
                </Text>
              </View>
              <Text style={e.valor}>{c.nao_vendas}×</Text>
              {abre && <MaterialCommunityIcons name="chevron-right" size={20} color={cores.textoTerciario} />}
            </Pressable>
          );
        })}
      {aberto && motivo.clientes_total > motivo.clientes.length && (
        <Text style={[e.sub, e.divisor, { padding: espaco.md }]}>
          Mostrando {motivo.clientes.length} de {motivo.clientes_total} clientes.
        </Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  grande: { fontSize: 28, fontWeight: '800', color: cores.texto, fontVariant: ['tabular-nums'] },
  motivo: { padding: espaco.md, gap: espaco.xs, minHeight: 64 },
  motivoTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  pct: { minWidth: 44, textAlign: 'right' },
  trilho: { height: 8, borderRadius: raio.sm, backgroundColor: cores.erroFundo, overflow: 'hidden' },
  barra: { height: 8, backgroundColor: cores.erro },
});
