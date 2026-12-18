import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConcluirEtapa } from '../../components/acoes/ConcluirEtapa';
import { PorQueIa } from '../../components/acoes/SeloIa';
import { lojaParaFicha } from '../../components/inicio/BlocoDoTrade';
import { concluiForaDaVisita, paraConcluir, resumoConclusao, rotuloAtraso, rotuloPrazo, travadaPeloGestor, type EtapaDoPlano } from '../../lib/minhasAcoes';
import { rotaExiste } from '../../lib/navegacaoVendedor';
import { telefoneParaDiscar } from '../../lib/prioridades';
import { useMinhasAcoes } from '../../lib/useMinhasAcoes';
import type { RotasAcoesParamList } from '../../navigation/rotasAcoes';
import { cores, espaco, raio, tipografia } from '../../theme';

function ddmm(iso: string | null | undefined): string {
  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '';
}

// Detalhe da etapa (docs/172 §3.3, protótipo tela 6): prazo, o que pede para concluir, recado do
// gestor, de onde veio o plano e as etapas dele. A etapa que pede foto ou pedido se conclui dentro
// da visita ("Iniciar visita para concluir"); as outras, aqui mesmo. "Não consigo fazer" trava a etapa
// com o motivo, que o gestor vê no plano.
export function AcaoDetalheScreen() {
  const navigation = useNavigation<NavigationProp<RotasAcoesParamList>>();
  const { etapaId } = useRoute<RouteProp<RotasAcoesParamList, 'AcaoDetalhe'>>().params;
  const insets = useSafeAreaInsets();
  const m = useMinhasAcoes();
  const [travando, setTravando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [abrindo, setAbrindo] = useState(false);

  const acao = m.abertas.find((a) => a.id === etapaId) ?? m.concluidas.find((a) => a.id === etapaId) ?? null;

  const topo = (titulo: string) => (
    <View style={[s.topo, { paddingTop: insets.top + espaco.sm }]}>
      <StatusBar style="light" />
      <View style={s.topoLinha}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Voltar" style={s.voltar}>
          <MaterialCommunityIcons name="chevron-left" size={26} color={cores.ticketTexto} />
        </Pressable>
        <Text style={s.topoTitulo}>{titulo}</Text>
      </View>
    </View>
  );

  if (!acao) {
    return (
      <View style={s.tela}>
        {topo('Ação')}
        {m.carregando ? (
          <ActivityIndicator color={cores.primaria} style={{ marginTop: espaco.xl }} />
        ) : (
          <Text style={[s.legenda, { padding: espaco.lg, textAlign: 'center' }]}>Esta etapa não está mais com você (o gestor pode ter mudado o plano). Volte para Minhas ações.</Text>
        )}
      </View>
    );
  }

  const finalizada = acao.status === 'FEITA' || acao.status === 'CANCELADA';
  const travada = acao.status === 'BLOQUEADA';
  // Trava posta pelo gestor no admin: só ele destrava (o servidor recusa concluir, travar e "não se aplica").
  const peloGestor = travadaPeloGestor(acao);
  const atraso = !finalizada ? rotuloAtraso(acao, m.hoje) : null;
  const pv = acao.ponto_venda;
  const discar = telefoneParaDiscar(pv?.telefone);
  const naVisita = !concluiForaDaVisita(acao);
  const pendenteLocal = acao.local?.status === 'PENDENTE' ? acao.local : null;

  async function comLoja(abrir: (loja: NonNullable<Awaited<ReturnType<typeof lojaParaFicha>>>) => void) {
    if (!pv?.id || abrindo) return;
    setAbrindo(true);
    try {
      const loja = await lojaParaFicha(pv.id);
      if (loja) abrir(loja);
      else Alert.alert('Loja fora do celular', 'Esta loja ainda não está na carteira baixada neste celular. Sincronize com internet e tente de novo.');
    } finally {
      setAbrindo(false);
    }
  }

  async function ligar() {
    if (!discar) return;
    await Linking.openURL(`tel:${discar}`).catch(() => Alert.alert('Não deu para ligar', 'Este celular não abriu o discador.'));
  }

  async function avisarTravou() {
    if (!motivo.trim() || salvando || !acao) return;
    setSalvando(true);
    try {
      await m.movimentar({ etapaId: acao.id, acao: 'TRAVAR', motivo });
      setTravando(false);
      setMotivo('');
    } finally {
      setSalvando(false);
    }
  }

  const podeAbrirCliente = rotaExiste(navigation as never, 'Cliente');

  return (
    <View style={s.tela}>
      {topo(`Etapa ${acao.ordem} de ${acao.total_etapas}`)}
      <ScrollView contentContainerStyle={[s.corpo, { paddingBottom: insets.bottom + espaco.xl }]} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 6 }}>
          {finalizada ? (
            <Selo fundo={acao.status === 'FEITA' ? cores.sucessoFundo : cores.divisor} texto={acao.status === 'FEITA' ? cores.sucessoTexto : cores.texto} rotulo={`${acao.status === 'FEITA' ? 'Feita' : 'Não se aplica'} ${ddmm(acao.feita_em ?? acao.atualizada_em)}`} />
          ) : travada ? (
            <Selo fundo={cores.erroFundo} texto={cores.erroTexto} rotulo={peloGestor ? 'Travada pelo gestor' : 'Travada'} />
          ) : atraso ? (
            <Selo fundo={cores.erroFundo} texto={cores.erroTexto} rotulo={atraso} />
          ) : (
            <Selo fundo={cores.acentoMedio} texto={cores.acentoTexto} rotulo={rotuloPrazo(acao, m.hoje)} />
          )}
          <Text style={s.titulo}>{acao.titulo}</Text>
          {!!pv?.fantasia && (
            <Text style={s.loja}>
              {pv.fantasia}
              {pv.bairro ? ` · ${pv.bairro}` : ''}
            </Text>
          )}
        </View>

        <View style={s.cartao}>
          <Linha rotulo="Prazo" valor={acao.prazo ? `${ddmm(acao.prazo)}${atraso ? ` (${atraso.toLowerCase()})` : ''}` : 'Sem prazo'} />
          <Linha rotulo="Responsável" valor="Você" />
          <Linha rotulo="Para concluir" valor={paraConcluir(acao)} />
          {!!acao.descricao && <Linha rotulo="Recado do gestor" valor={acao.descricao} />}
          {!!acao.plano?.criado_por && <Linha rotulo="Quem criou" valor={acao.plano.criado_por} />}
        </View>

        {/* docs/175: etapa sugerida pela IA e aprovada pelo gestor. */}
        <PorQueIa acao={acao} />

        {travada && peloGestor && (
          <View style={s.aviso}>
            <Text style={s.avisoTitulo}>O gestor travou esta etapa</Text>
            <Text style={s.avisoTexto}>{acao.motivo ?? 'Sem motivo.'}</Text>
            <Text style={s.legenda}>Só o gestor destrava, no plano de ação. Fale com ele antes de seguir.</Text>
          </View>
        )}
        {travada && !peloGestor && (
          <View style={s.aviso}>
            <Text style={s.avisoTitulo}>Você avisou que travou</Text>
            <Text style={s.avisoTexto}>{acao.motivo ?? 'Sem motivo.'}</Text>
            <Text style={s.legenda}>{pendenteLocal ? 'Salvo no celular · envia quando conectar.' : 'O gestor vê a etapa travada, com o motivo, no plano de ação.'}</Text>
          </View>
        )}

        {!!acao.origem?.tipo_registro && (
          <View style={s.origem}>
            <Text style={s.origemRotulo}>De onde veio o plano</Text>
            <Text style={s.origemTitulo}>
              {acao.origem.tipo_registro}
              {acao.origem.produto ? `: ${acao.origem.produto}` : ''}
            </Text>
            <Text style={s.legenda}>
              {[acao.origem.promotor ? `por ${acao.origem.promotor}` : null, acao.origem.registrado_em ? `em ${ddmm(acao.origem.registrado_em)}` : null].filter(Boolean).join(' ')}
              {acao.origem.observacao ? `. "${acao.origem.observacao}"` : ''}
            </Text>
          </View>
        )}

        {acao.etapas.length > 0 && (
          <View style={s.cartao}>
            <Text style={s.secao}>Plano: {acao.plano?.titulo ?? ''}</Text>
            {acao.etapas.map((e) => (
              <EtapaLinha key={e.id} etapa={e} atual={e.id === acao.id} />
            ))}
          </View>
        )}

        {finalizada ? (
          <View style={s.cartao}>
            <Text style={s.secao}>{resumoConclusao(acao)}</Text>
            {!!acao.evidencia_texto && <Text style={s.texto}>{acao.evidencia_texto}</Text>}
            {pendenteLocal && (
              <ConcluirEtapa acao={acao} naVisita={false} movimentar={m.movimentar} descartar={m.descartar} />
            )}
          </View>
        ) : (
          <View style={{ gap: espaco.sm }}>
            {naVisita && !peloGestor && !!pv?.id && (
              <Botao primario icone="map-marker-outline" rotulo="Iniciar visita para concluir" carregando={abrindo} onPress={() => void comLoja((loja) => navigation.navigate('PontoVendaCheckin', { pontoVenda: loja }))} />
            )}
            {naVisita && !peloGestor && <Text style={s.legenda}>{acao.prova === 'FOTO' ? 'A foto é tirada na loja: a etapa se conclui dentro da visita, em "Ações nesta loja".' : 'O pedido emitido na visita se liga à etapa em "Ações nesta loja".'}</Text>}
            {!naVisita && !peloGestor && !travando && (
              <View style={s.cartao}>
                <Text style={s.secao}>Concluir etapa</Text>
                <ConcluirEtapa acao={acao} naVisita={false} movimentar={m.movimentar} descartar={m.descartar} />
              </View>
            )}
            {!!discar && <Botao icone="phone-outline" rotulo="Ligar para a loja" onPress={() => void ligar()} />}
            {podeAbrirCliente && !!pv?.id && <Botao icone="storefront-outline" rotulo="Abrir cliente" carregando={abrindo} onPress={() => void comLoja((loja) => (navigation as never as NavigationProp<Record<string, object>>).navigate('Cliente', { cliente: loja }))} />}

            {!travada && !peloGestor && !travando && (
              <Pressable onPress={() => setTravando(true)} accessibilityRole="button" style={s.link}>
                <Text style={s.linkTexto}>Não consigo fazer: avisar o gestor</Text>
              </Pressable>
            )}
            {travando && (
              <View style={s.cartao}>
                <Text style={s.secao}>O que impede?</Text>
                <TextInput
                  value={motivo}
                  onChangeText={setMotivo}
                  placeholder="Ex.: o comprador está de férias até dia 20"
                  placeholderTextColor={cores.textoTerciario}
                  multiline
                  style={s.campo}
                  accessibilityLabel="O que impede"
                />
                <Text style={s.legenda}>A etapa fica travada e o gestor vê o motivo no plano. Ela continua nas suas ações.</Text>
                <Botao primario rotulo="Avisar que travou" desligado={!motivo.trim()} carregando={salvando} onPress={() => void avisarTravou()} />
                <Pressable onPress={() => setTravando(false)} accessibilityRole="button" style={s.link}>
                  <Text style={s.linkTexto}>Voltar</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function Selo({ fundo, texto, rotulo }: { fundo: string; texto: string; rotulo: string }) {
  return (
    <View style={[s.selo, { backgroundColor: fundo }]}>
      <Text style={[s.seloTexto, { color: texto }]}>{rotulo}</Text>
    </View>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={s.linha}>
      <Text style={s.linhaRotulo}>{rotulo}</Text>
      <Text style={s.linhaValor}>{valor}</Text>
    </View>
  );
}

function EtapaLinha({ etapa, atual }: { etapa: EtapaDoPlano; atual: boolean }) {
  const feita = etapa.status === 'FEITA';
  const cancelada = etapa.status === 'CANCELADA';
  const icone = feita ? 'check-circle' : cancelada ? 'close-circle-outline' : atual ? 'record-circle-outline' : 'circle-outline';
  const cor = feita ? cores.sucesso : atual ? cores.primaria : cores.textoTerciario;
  const quem = etapa.minha ? 'Você' : etapa.responsavel ?? 'Sem responsável';
  const quando = feita ? `feita ${ddmm(etapa.feita_em)}` : etapa.prazo ? `até ${ddmm(etapa.prazo)}` : '';
  return (
    <View style={s.etapa}>
      <MaterialCommunityIcons name={icone} size={20} color={cor} />
      <View style={{ flex: 1 }}>
        <Text style={[s.etapaTitulo, atual && { fontWeight: '700' }, cancelada && { textDecorationLine: 'line-through', color: cores.textoSecundario }]}>
          {etapa.ordem}. {etapa.titulo}
        </Text>
        <Text style={s.legenda}>{[quem, quando].filter(Boolean).join(' · ')}</Text>
      </View>
    </View>
  );
}

function Botao({ rotulo, onPress, primario, icone, carregando, desligado }: { rotulo: string; onPress: () => void; primario?: boolean; icone?: keyof typeof MaterialCommunityIcons.glyphMap; carregando?: boolean; desligado?: boolean }) {
  const off = !!carregando || !!desligado;
  return (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button" style={({ pressed }) => [s.botao, primario ? s.primario : s.contorno, off && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}>
      {carregando ? (
        <ActivityIndicator color={primario ? cores.onPrimaria : cores.primaria} />
      ) : (
        <>
          {!!icone && <MaterialCommunityIcons name={icone} size={20} color={primario ? cores.onPrimaria : cores.primariaEscura} />}
          <Text style={[s.botaoTexto, { color: primario ? cores.onPrimaria : cores.primariaEscura }]}>{rotulo}</Text>
        </>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  topo: { backgroundColor: cores.ticket, paddingHorizontal: espaco.lg, paddingBottom: espaco.md },
  topoLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  voltar: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -espaco.sm },
  topoTitulo: { fontSize: 17, fontWeight: '700', color: cores.ticketTexto },
  corpo: { padding: espaco.lg, gap: 14 },
  selo: { alignSelf: 'flex-start', paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill },
  seloTexto: { fontSize: 12, fontWeight: '700' },
  titulo: { ...tipografia.subtitulo, color: cores.texto },
  loja: { fontSize: 14, color: cores.textoSecundario },
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: 14, gap: 10 },
  secao: { ...tipografia.destaque, color: cores.texto },
  texto: { fontSize: 14, lineHeight: 20, color: cores.texto },
  linha: { gap: 2 },
  linhaRotulo: { fontSize: 12, color: cores.textoSecundario },
  linhaValor: { fontSize: 14, lineHeight: 20, color: cores.texto },
  aviso: { backgroundColor: cores.erroFundo, borderWidth: 1, borderColor: cores.erroBorda, borderRadius: raio.md, padding: espaco.md, gap: 4 },
  avisoTitulo: { ...tipografia.destaque, color: cores.erroForte },
  avisoTexto: { fontSize: 14, lineHeight: 20, color: cores.erroForte },
  origem: { backgroundColor: cores.acentoClaro, borderWidth: 1, borderColor: cores.acentoBorda, borderRadius: raio.md, padding: espaco.md, gap: 4 },
  origemRotulo: { ...tipografia.rotulo, color: cores.acentoTexto },
  origemTitulo: { ...tipografia.destaque, color: cores.texto },
  etapa: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  etapaTitulo: { fontSize: 14, color: cores.texto },
  legenda: { fontSize: 12, lineHeight: 17, color: cores.textoSecundario },
  campo: { minHeight: 80, borderWidth: 1, borderColor: cores.bordaForte, borderRadius: raio.sm + 2, paddingHorizontal: 10, paddingVertical: espaco.sm, fontSize: 14, color: cores.texto, textAlignVertical: 'top' },
  botao: { minHeight: 48, borderRadius: raio.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, paddingHorizontal: espaco.md },
  primario: { backgroundColor: cores.primaria },
  contorno: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.primariaMedia },
  botaoTexto: { ...tipografia.botao },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  linkTexto: { fontSize: 14, fontWeight: '700', color: cores.primariaEscura },
});
