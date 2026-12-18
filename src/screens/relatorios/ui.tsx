import { MaterialCommunityIcons } from '@expo/vector-icons';
import axios from 'axios';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/base/Texto';
import { mensagemErroPedido } from '../../lib/pedidoVenda';
import type { FiltroPeriodo, PeriodoRelatorio } from '../../lib/api/relatoriosVendedor';
import { diaMes, filtroDasDatas, mascararData } from '../../lib/relatoriosVendedor';
import { cores, espaco, raio, tipografia } from '../../theme';

// Peças comuns das telas de relatório do vendedor (docs/148): troca de período no topo, cartão e
// estados de carregando/erro.

/**
 * Chips de período. "Escolher datas" abre os dois campos (DD/MM/AAAA) e o botão "Ver período": não
 * há seletor de data nativo no app e não entra dependência nova (OTA).
 */
export function SeletorPeriodo({ opcoes, filtro, onMudar }: { opcoes: { id: PeriodoRelatorio; nome: string }[]; filtro: FiltroPeriodo; onMudar: (f: FiltroPeriodo) => void }) {
  const [abrirDatas, setAbrirDatas] = useState(false);
  const [de, setDe] = useState(filtro.de ? isoParaTexto(filtro.de) : '');
  const [ate, setAte] = useState(filtro.ate ? isoParaTexto(filtro.ate) : '');
  const [erro, setErro] = useState<string | null>(null);
  const datasAtivas = filtro.periodo === 'datas';

  function escolher(id: PeriodoRelatorio) {
    if (id === 'datas') {
      setAbrirDatas(true);
      return;
    }
    setAbrirDatas(false);
    setErro(null);
    onMudar({ periodo: id });
  }

  function verPeriodo() {
    const r = filtroDasDatas(de, ate);
    if ('erro' in r) {
      setErro(r.erro);
      return;
    }
    setErro(null);
    setAbrirDatas(false);
    onMudar(r.filtro);
  }

  return (
    <View style={s.seletor}>
      <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel="Período">
        {opcoes.map((p) => {
          const ativo = p.id === 'datas' ? datasAtivas || abrirDatas : filtro.periodo === p.id && !abrirDatas;
          const nome = p.id === 'datas' && datasAtivas && filtro.de && filtro.ate ? `${diaMes(filtro.de)} a ${diaMes(filtro.ate)}` : p.nome;
          return (
            <Pressable
              key={p.id}
              onPress={() => escolher(p.id)}
              style={[s.chip, ativo && s.chipAtivo]}
              accessibilityRole="radio"
              accessibilityState={{ selected: ativo }}
              accessibilityLabel={nome}
            >
              <Text style={[s.chipTexto, ativo && s.chipTextoAtivo]}>{nome}</Text>
            </Pressable>
          );
        })}
      </View>
      {abrirDatas && (
        <View style={s.datas}>
          <View style={s.linhaDatas}>
            <CampoData rotulo="De" valor={de} onMudar={setDe} />
            <CampoData rotulo="Até" valor={ate} onMudar={setAte} />
          </View>
          {!!erro && <Text style={s.erroDatas}>{erro}</Text>}
          <View style={s.linhaDatas}>
            <Pressable style={[s.botao, s.botaoSecundario]} onPress={() => { setAbrirDatas(false); setErro(null); }} accessibilityRole="button">
              <Text style={s.botaoSecundarioTexto}>Cancelar</Text>
            </Pressable>
            <Pressable style={[s.botao, s.botaoPrimario]} onPress={verPeriodo} accessibilityRole="button">
              <Text style={s.botaoPrimarioTexto}>Ver período</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

function CampoData({ rotulo, valor, onMudar }: { rotulo: string; valor: string; onMudar: (v: string) => void }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={s.rotuloCampo}>{rotulo}</Text>
      <TextInput
        value={valor}
        onChangeText={(t) => onMudar(mascararData(t))}
        placeholder="DD/MM/AAAA"
        placeholderTextColor={cores.textoTerciario}
        keyboardType="number-pad"
        maxLength={10}
        style={s.campo}
        accessibilityLabel={`Data ${rotulo.toLowerCase()}`}
      />
    </View>
  );
}

const isoParaTexto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function Cartao({ children, rotulo }: { children: ReactNode; rotulo?: string }) {
  return (
    <View style={s.cartao} accessibilityLabel={rotulo}>
      {children}
    </View>
  );
}

/** Carregando, ou erro com "Tentar de novo". `null` quando há dado para mostrar. */
export function EstadoConsulta({ carregando, erro, onTentar }: { carregando: boolean; erro: unknown; onTentar: () => void }) {
  if (carregando) return <ActivityIndicator style={{ marginTop: espaco.xl }} color={cores.primaria} />;
  return (
    <View style={s.erro}>
      <MaterialCommunityIcons name="cloud-off-outline" size={28} color={cores.textoSecundario} />
      <Text style={s.erroTexto}>
        {axios.isAxiosError(erro) && !erro.response ? 'Sem internet, e este período ainda não foi aberto neste aparelho.' : mensagemErroPedido(erro, 'Não foi possível carregar o relatório.')}
      </Text>
      <Text style={s.erroSub}>O relatório é calculado no servidor: precisa de internet na primeira vez que abre cada período.</Text>
      <Pressable style={[s.botao, s.botaoPrimario, { alignSelf: 'stretch' }]} onPress={onTentar} accessibilityRole="button">
        <Text style={s.botaoPrimarioTexto}>Tentar de novo</Text>
      </Pressable>
    </View>
  );
}

export const estilosRelatorio = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { padding: espaco.lg, gap: espaco.md },
  titulo: { ...tipografia.subtitulo, fontSize: 15, color: cores.texto },
  rotulo: { ...tipografia.destaque, fontSize: 13, color: cores.primariaEscura },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingHorizontal: espaco.lg, paddingVertical: espaco.md, minHeight: 48 },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  linhaTexto: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  valor: { fontSize: 14, fontWeight: '700', color: cores.texto, fontVariant: ['tabular-nums'] },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, padding: espaco.lg },
  lista: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, overflow: 'hidden' },
});

const s = StyleSheet.create({
  seletor: { backgroundColor: cores.fundoCard, borderBottomWidth: 1, borderBottomColor: cores.borda, paddingHorizontal: espaco.lg, paddingVertical: espaco.md, gap: espaco.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  chip: { minHeight: 36, paddingHorizontal: espaco.md, borderRadius: raio.pill, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard, justifyContent: 'center' },
  chipAtivo: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  chipTexto: { fontSize: 13, fontWeight: '700', color: cores.texto },
  chipTextoAtivo: { color: cores.onPrimaria },
  datas: { gap: espaco.sm },
  linhaDatas: { flexDirection: 'row', gap: espaco.sm },
  rotuloCampo: { ...tipografia.legenda, color: cores.textoSecundario },
  campo: { borderWidth: 1, borderColor: cores.bordaForte, borderRadius: raio.md, paddingHorizontal: espaco.md, minHeight: 44, fontSize: 15, color: cores.texto, backgroundColor: cores.fundoCard },
  erroDatas: { ...tipografia.corpoSecundario, fontSize: 13, color: cores.erroTexto },
  botao: { flex: 1, minHeight: 44, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: espaco.md },
  botaoPrimario: { backgroundColor: cores.primaria },
  botaoPrimarioTexto: { ...tipografia.botao, color: cores.onPrimaria },
  botaoSecundario: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.bordaForte },
  botaoSecundarioTexto: { ...tipografia.botao, color: cores.texto },
  cartao: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, padding: espaco.lg, gap: espaco.sm },
  erro: { alignItems: 'center', gap: espaco.sm, padding: espaco.xl },
  erroTexto: { ...tipografia.destaque, color: cores.texto, textAlign: 'center' },
  erroSub: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center', marginBottom: espaco.sm },
});
