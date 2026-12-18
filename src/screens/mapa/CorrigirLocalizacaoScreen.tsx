import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/base/Texto';
import MapView, { Circle, Marker } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buscarCorrecoesDaLoja, pedirCorrecaoLocalizacao, type MotivoCorrecao } from '../../lib/api/correcoesLocalizacao';
import { buscarParametros } from '../../lib/api/parametros';
import { useAuth } from '../../lib/auth/AuthContext';
import { avaliarLeitura, correcaoHabilitada, motivosDaLoja, precisaoMaximaMetros, ROTULO_MOTIVO, textoCoordenada, textoDistancia } from '../../lib/correcaoLocalizacao';
import { ehErroTransitorio } from '../../lib/db/database';
import { criarCorrecaoLocal } from '../../lib/db/filaCorrecoesLocalizacao';
import { calcularDistanciaMetros } from '../../lib/location/distancia';
import { useGpsNaPorta } from '../../lib/location/useGpsNaPorta';
import { temCoordenada } from '../../lib/mapaClientes';
import { mensagemErroPedido } from '../../lib/pedidoVenda';
import { gerarUuidLocal } from '../../lib/uuid';
import type { VendasStackParamList } from '../../navigation/VendasStack';
import type { PontoVenda } from '../../types/api';
import { cores, espaco, raio, tipografia } from '../../theme';

export type CorrigirLocalizacaoParams = { cliente: PontoVenda };
type Props = NativeStackScreenProps<VendasStackParamList, 'CorrigirLocalizacao'>;

type Envio = { comoFoi: 'enviada' | 'no_celular'; motivo: MotivoCorrecao } | null;

// Corrigir localização do cliente (docs/151, #449; decisão 3 do protótipo V2). A posição nova é o
// GPS de quem está na porta, nunca um pino arrastado; precisão mínima da empresa; motivo em chips e
// observação. Vai para o gestor aprovar e, até lá, check-in e mapa seguem com o ponto antigo. Sem
// internet, a correção fica no celular e a fila de envio manda depois (mesmo uuid_aparelho).
export function CorrigirLocalizacaoScreen({ navigation, route }: Props) {
  const { cliente } = route.params;
  const insets = useSafeAreaInsets();
  const { usuario } = useAuth();
  const queryClient = useQueryClient();
  const gps = useGpsNaPorta();
  const parametrosQuery = useQuery({ queryKey: ['parametros'], queryFn: buscarParametros });
  const estadoQuery = useQuery({ queryKey: ['correcoes-localizacao', cliente.id], queryFn: () => buscarCorrecoesDaLoja(cliente.id), retry: false });
  const comCoordenada = temCoordenada(cliente);
  const motivos = useMemo(() => motivosDaLoja(comCoordenada), [comCoordenada]);
  const [motivo, setMotivo] = useState<MotivoCorrecao>(motivos[0]);
  const [observacao, setObservacao] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [envio, setEnvio] = useState<Envio>(null);

  const parametros = parametrosQuery.data ?? [];
  const limite = estadoQuery.data?.precisao_maxima_metros ?? precisaoMaximaMetros(parametros);
  const habilitado = estadoQuery.data?.habilitado ?? correcaoHabilitada(parametros);
  const leitura = gps.leitura;
  const avaliacao = avaliarLeitura(leitura, limite);
  const distancia = leitura && comCoordenada ? calcularDistanciaMetros(cliente.latitude as number, cliente.longitude as number, leitura.latitude, leitura.longitude) : null;
  const faltaObservacao = motivo === 'OUTRO' && !observacao.trim();
  const podeEnviar = avaliacao.ok && !faltaObservacao && !enviando;
  const endereco = [[cliente.endereco, cliente.numero].filter(Boolean).join(', '), cliente.bairro].filter(Boolean).join(' · ');

  async function enviar() {
    if (!leitura || !avaliacao.ok || !usuario) return;
    const payload = {
      uuid_aparelho: gerarUuidLocal(),
      latitude: leitura.latitude,
      longitude: leitura.longitude,
      precisao_metros: Math.round((leitura.precisaoMetros ?? 0) * 10) / 10,
      capturada_em: leitura.capturadaEm,
      motivo,
      observacao: observacao.trim() || null,
    };
    setEnviando(true);
    try {
      await pedirCorrecaoLocalizacao(cliente.id, payload);
      setEnvio({ comoFoi: 'enviada', motivo });
      void queryClient.invalidateQueries({ queryKey: ['correcoes-localizacao', cliente.id] });
    } catch (err) {
      if (ehErroTransitorio(err)) {
        await criarCorrecaoLocal({ usuarioId: usuario.id, pontoVendaId: cliente.id, fantasia: cliente.fantasia, payload });
        setEnvio({ comoFoi: 'no_celular', motivo });
        void queryClient.invalidateQueries({ queryKey: ['correcoes-localizacao-locais', cliente.id] });
      } else {
        Alert.alert('Correção não enviada', mensagemErroPedido(err, 'O servidor recusou a correção.'));
      }
    } finally {
      setEnviando(false);
    }
  }

  if (envio) {
    return (
      <View style={[s.tela, s.centro, { paddingBottom: insets.bottom + espaco.lg }]}>
        <View style={s.enviado} accessibilityLabel="Correção enviada">
          <Text style={s.enviadoSelo}>{envio.comoFoi === 'enviada' ? 'COM O GESTOR' : 'SALVA NO CELULAR'}</Text>
          <Text style={s.enviadoTitulo}>Correção enviada: {ROTULO_MOTIVO[envio.motivo].toLowerCase()}</Text>
          <Text style={s.enviadoTexto}>
            {envio.comoFoi === 'enviada'
              ? 'Até aprovar, check-in e mapa seguem usando o ponto antigo. Você recebe aviso no celular.'
              : 'Sem internet agora: a correção vai ao gestor assim que a conexão voltar. Até aprovar, check-in e mapa seguem usando o ponto antigo.'}
          </Text>
        </View>
        <Pressable style={({ pressed }) => [s.botaoPrimario, pressed && { opacity: 0.85 }]} onPress={() => navigation.goBack()} accessibilityRole="button">
          <Text style={s.botaoPrimarioTexto}>Voltar ao cliente</Text>
        </Pressable>
      </View>
    );
  }

  if (parametrosQuery.isLoading && estadoQuery.isLoading) return <ActivityIndicator style={{ marginTop: espaco.xl }} size="large" color={cores.primaria} />;

  if (!habilitado) {
    return (
      <View style={[s.tela, s.centro]}>
        <MaterialCommunityIcons name="map-marker-off-outline" size={40} color={cores.textoTerciario} />
        <Text style={s.textoSecundario}>Sua empresa não permite corrigir a localização pelo aplicativo. Fale com o seu gestor.</Text>
      </View>
    );
  }

  if (estadoQuery.data?.pendente) {
    return (
      <View style={[s.tela, s.centro]}>
        <MaterialCommunityIcons name="clock-outline" size={40} color={cores.acentoEscuro} />
        <Text style={s.textoSecundario}>Este cliente já tem uma correção aguardando o gestor ({estadoQuery.data.pendente.motivo_rotulo.toLowerCase()}). Até aprovar, vale o ponto antigo.</Text>
        <Pressable style={s.botaoSecundario} onPress={() => navigation.goBack()} accessibilityRole="button">
          <Text style={s.botaoSecundarioTexto}>Voltar ao cliente</Text>
        </Pressable>
      </View>
    );
  }

  const pontos = [comCoordenada ? { latitude: cliente.latitude as number, longitude: cliente.longitude as number } : null, leitura].filter(Boolean) as { latitude: number; longitude: number }[];
  const centro = pontos.length ? { latitude: pontos.reduce((a, p) => a + p.latitude, 0) / pontos.length, longitude: pontos.reduce((a, p) => a + p.longitude, 0) / pontos.length } : null;
  const delta = pontos.length === 2 ? Math.max(Math.abs(pontos[0].latitude - pontos[1].latitude), Math.abs(pontos[0].longitude - pontos[1].longitude)) * 2.2 : 0;

  return (
    <View style={s.tela}>
      <ScrollView contentContainerStyle={[s.conteudo, { paddingBottom: insets.bottom + 96 }]} keyboardShouldPersistTaps="handled">
        <View>
          <Text style={s.nome}>{cliente.fantasia}</Text>
          {!!endereco && <Text style={s.sub}>{endereco}</Text>}
        </View>

        <View style={s.mapaCaixa}>
          {centro ? (
            <MapView
              style={StyleSheet.absoluteFill}
              region={{ ...centro, latitudeDelta: Math.max(delta, 0.004), longitudeDelta: Math.max(delta, 0.004) }}
              scrollEnabled={false}
              zoomEnabled={false}
              pitchEnabled={false}
              rotateEnabled={false}
              toolbarEnabled={false}
              userInterfaceStyle="light"
            >
              {comCoordenada && (
                <Marker coordinate={{ latitude: cliente.latitude as number, longitude: cliente.longitude as number }} title="No cadastro hoje" pinColor={cores.textoSecundario} draggable={false} />
              )}
              {leitura && (
                <>
                  <Marker coordinate={leitura} title="Você, na porta" pinColor={cores.primaria} draggable={false} />
                  {!!leitura.precisaoMetros && <Circle center={leitura} radius={leitura.precisaoMetros} strokeColor={cores.primaria} fillColor={cores.primariaMedia} />}
                </>
              )}
            </MapView>
          ) : (
            <View style={s.centro}>
              <ActivityIndicator color={cores.primaria} />
              <Text style={s.textoSecundario}>Lendo o GPS…</Text>
            </View>
          )}
        </View>
        <View style={s.legendaMapa}>
          {comCoordenada ? <Legenda cor={cores.textoSecundario} texto="No cadastro hoje" /> : <Text style={s.sub}>Este cliente não tem localização no cadastro.</Text>}
          <Legenda cor={cores.primaria} texto={distancia !== null ? `Você, na porta · ${textoDistancia(distancia)}` : 'Você, na porta'} />
        </View>

        <View style={s.cartao}>
          <Text style={s.cartaoTitulo}>A nova posição é onde você está agora</Text>
          {gps.permissaoNegada ? (
            <View style={{ gap: espaco.sm }}>
              <Text style={s.erro}>O app não tem permissão de localização.</Text>
              <Pressable style={s.botaoSecundario} onPress={() => void Linking.openSettings()} accessibilityRole="button">
                <Text style={s.botaoSecundarioTexto}>Abrir configurações</Text>
              </Pressable>
            </View>
          ) : gps.erro ? (
            <Text style={s.erro}>{gps.erro}</Text>
          ) : avaliacao.ok && leitura ? (
            <View style={s.precisaoOk}>
              <MaterialCommunityIcons name="check-circle" size={18} color={cores.sucesso} />
              <Text style={s.precisaoOkTexto}>Precisão de {Math.ceil(leitura.precisaoMetros ?? 0)} m</Text>
              <Text style={s.coordenada}>{textoCoordenada(leitura.latitude, leitura.longitude)}</Text>
            </View>
          ) : (
            <Text style={s.aviso}>{avaliacao.ok ? '' : avaliacao.mensagem}</Text>
          )}
          <Text style={s.sub}>Fique na porta da loja. Não dá para arrastar o pino: assim ninguém corrige de longe.</Text>
          <Pressable style={s.linkLer} onPress={() => void gps.lerDeNovo()} accessibilityRole="button">
            <MaterialCommunityIcons name="crosshairs-gps" size={16} color={cores.primaria} />
            <Text style={s.linkLerTexto}>Ler o GPS de novo</Text>
          </Pressable>
        </View>

        <View style={{ gap: espaco.sm }}>
          <Text style={s.secao}>Por que corrigir?</Text>
          <View style={s.chips}>
            {motivos.map((m) => {
              const marcado = motivo === m;
              return (
                <Pressable key={m} style={[s.chip, marcado && s.chipMarcado]} onPress={() => setMotivo(m)} accessibilityRole="radio" accessibilityState={{ selected: marcado }}>
                  <Text style={[s.chipTexto, marcado && s.chipTextoMarcado]}>{ROTULO_MOTIVO[m]}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={{ gap: espaco.sm }}>
          <Text style={s.secao}>Observação {motivo === 'OUTRO' ? '(obrigatória)' : '(opcional)'}</Text>
          <TextInput
            style={s.campo}
            value={observacao}
            onChangeText={setObservacao}
            placeholder="Ex.: o pino cai no depósito do fundo; a loja abre para a outra rua."
            placeholderTextColor={cores.textoTerciario}
            multiline
            maxLength={500}
            accessibilityLabel="Observação"
          />
        </View>
      </ScrollView>

      <View style={[s.rodape, { paddingBottom: insets.bottom + espaco.md }]}>
        <Pressable style={({ pressed }) => [s.botaoPrimario, !podeEnviar && s.botaoDesligado, pressed && podeEnviar && { opacity: 0.85 }]} onPress={() => void enviar()} disabled={!podeEnviar} accessibilityRole="button" accessibilityState={{ disabled: !podeEnviar }}>
          {enviando ? <ActivityIndicator color={cores.onPrimaria} /> : <Text style={s.botaoPrimarioTexto}>Enviar para aprovação</Text>}
        </Pressable>
      </View>
    </View>
  );
}

function Legenda({ cor, texto }: { cor: string; texto: string }) {
  return (
    <View style={s.legendaItem}>
      <View style={[s.legendaPonto, { backgroundColor: cor }]} />
      <Text style={s.sub}>{texto}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  conteudo: { padding: espaco.lg, gap: espaco.lg },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: espaco.md, padding: espaco.xl },
  nome: { ...tipografia.subtitulo, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  mapaCaixa: { height: 200, borderRadius: raio.lg, overflow: 'hidden', borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.divisor },
  legendaMapa: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.lg, marginTop: -espaco.sm },
  legendaItem: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs },
  legendaPonto: { width: 10, height: 10, borderRadius: 5 },
  cartao: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, padding: espaco.lg, gap: espaco.sm },
  cartaoTitulo: { ...tipografia.corpo, fontWeight: '700', color: cores.texto },
  precisaoOk: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: espaco.sm },
  precisaoOkTexto: { ...tipografia.corpo, fontWeight: '700', color: cores.sucesso },
  coordenada: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  aviso: { ...tipografia.corpoSecundario, color: cores.acentoTexto },
  erro: { ...tipografia.corpoSecundario, color: cores.erroTexto },
  linkLer: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs, alignSelf: 'flex-start', paddingVertical: espaco.xs },
  linkLerTexto: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
  secao: { ...tipografia.corpo, fontWeight: '700', color: cores.texto },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  chip: { borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard, borderRadius: raio.pill, paddingHorizontal: espaco.md, paddingVertical: espaco.sm },
  chipMarcado: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  chipTexto: { ...tipografia.corpoSecundario, fontWeight: '600', color: cores.texto },
  chipTextoMarcado: { color: cores.onPrimaria },
  campo: { minHeight: 80, borderWidth: 1, borderColor: cores.bordaForte, borderRadius: raio.md, backgroundColor: cores.fundoCard, padding: espaco.md, textAlignVertical: 'top', ...tipografia.corpo, color: cores.texto },
  rodape: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: cores.fundoCard, borderTopWidth: 1, borderTopColor: cores.borda, paddingHorizontal: espaco.lg, paddingTop: espaco.md },
  botaoPrimario: { backgroundColor: cores.primaria, borderRadius: raio.md, paddingVertical: espaco.md, paddingHorizontal: espaco.lg, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  botaoDesligado: { backgroundColor: cores.bordaForte },
  botaoPrimarioTexto: { ...tipografia.corpo, fontWeight: '700', color: cores.onPrimaria },
  botaoSecundario: { borderWidth: 1, borderColor: cores.primariaBorda, borderRadius: raio.md, paddingVertical: espaco.md, paddingHorizontal: espaco.lg, alignItems: 'center' },
  botaoSecundarioTexto: { ...tipografia.corpo, fontWeight: '700', color: cores.primaria },
  textoSecundario: { ...tipografia.corpo, color: cores.textoSecundario, textAlign: 'center' },
  enviado: { alignSelf: 'stretch', backgroundColor: cores.acentoClaro, borderColor: cores.acentoBorda, borderWidth: 1, borderRadius: raio.lg, padding: espaco.lg, gap: espaco.sm },
  enviadoSelo: { ...tipografia.legenda, color: cores.acentoTexto },
  enviadoTitulo: { ...tipografia.subtitulo, color: cores.texto },
  enviadoTexto: { ...tipografia.corpoSecundario, color: cores.texto },
});
