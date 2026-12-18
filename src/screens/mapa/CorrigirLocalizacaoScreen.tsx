import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import MapView, { Circle, Marker } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import axios from 'axios';
import { buscarCorrecoesDaLoja, enviarCorrecaoLocalizacao, pedirCorrecaoLocalizacao, type ModoCorrecao, type MotivoCorrecao } from '../../lib/api/correcoesLocalizacao';
import { buscarParametros } from '../../lib/api/parametros';
import { useAuth } from '../../lib/auth/AuthContext';
import { avaliarLeitura, caminhoDaCorrecao, correcaoHabilitada, motivosDaLoja, precisaoMaximaMetros, ROTULO_MOTIVO, textoCoordenada, textoDistancia } from '../../lib/correcaoLocalizacao';
import { ehErroTransitorio } from '../../lib/db/database';
import { criarCorrecaoLocal } from '../../lib/db/filaCorrecoesLocalizacao';
import { calcularDistanciaMetros } from '../../lib/location/distancia';
import { useGpsNaPorta } from '../../lib/location/useGpsNaPorta';
import { temCoordenada } from '../../lib/mapaClientes';
import { mensagemErroPedido } from '../../lib/pedidoVenda';
import { gerarUuidLocal } from '../../lib/uuid';
import type { PontoVenda } from '../../types/api';
import { cores, espaco, raio, tipografia } from '../../theme';

/**
 * `retorno: 'checkin'`: aberta pelo check-in recusado pela distância (docs/185) — ao terminar, volta
 * ao check-in com `correcao` nos params (RetornoCorrecao) e ele segue sozinho.
 */
export type CorrigirLocalizacaoParams = { cliente: PontoVenda; retorno?: 'checkin' };

/** O que a correção devolve ao check-in (params da tela PontoVendaCheckin). */
export interface RetornoCorrecao {
  /** Muda a cada volta, para o check-in agir uma vez só. */
  id: string;
  /** A loja já está no ponto novo (na hora ou com o código). */
  aplicada: boolean;
  latitude: number;
  longitude: number;
  /** Fazer o check-in agora (aplicada, ou na fila com LOJA_CORRECAO_PENDENTE_CHECKIN = LIBERA). */
  iniciar: boolean;
}

// Tipo mínimo, não o de uma stack: a tela é registrada na do vendedor e nas do promotor.
type Props = NativeStackScreenProps<{ CorrigirLocalizacao: CorrigirLocalizacaoParams }, 'CorrigirLocalizacao'>;

type Envio = { comoFoi: 'aplicada' | 'enviada' | 'no_celular'; motivo: MotivoCorrecao; liberaCheckin: boolean } | null;

function mensagemDaApi(err: unknown): string | undefined {
  return axios.isAxiosError<{ message?: string }>(err) ? err.response?.data?.message : undefined;
}

// Corrigir localização do cliente (docs/151, #449; decisão 3 do protótipo V2). A posição nova é o
// GPS de quem está na porta, nunca um pino arrastado; precisão mínima da empresa; motivo em chips e
// observação. Vai para o gestor aprovar e, até lá, check-in e mapa seguem com o ponto antigo. Sem
// internet, a correção fica no celular e a fila de envio manda depois (mesmo uuid_aparelho).
//
// docs/185: com LOJA_CORRECAO_PROMOTOR_SEM_APROVACAO, a correção vale na hora enquanto a loja tiver a
// vez (e o ponto novo estiver dentro da distância máxima); depois, só com o código de 6 dígitos de
// quem edita lojas ou pela fila. Na hora e com o código precisam de internet.
export function CorrigirLocalizacaoScreen({ navigation, route }: Props) {
  const { cliente, retorno } = route.params;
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
  const [codigo, setCodigo] = useState('');

  const parametros = parametrosQuery.data ?? [];
  const limite = estadoQuery.data?.precisao_maxima_metros ?? precisaoMaximaMetros(parametros);
  const habilitado = estadoQuery.data?.habilitado ?? correcaoHabilitada(parametros);
  const leitura = gps.leitura;
  const avaliacao = avaliarLeitura(leitura, limite);
  const distancia = leitura && comCoordenada ? calcularDistanciaMetros(cliente.latitude as number, cliente.longitude as number, leitura.latitude, leitura.longitude) : null;
  const faltaObservacao = motivo === 'OUTRO' && !observacao.trim();
  const podeEnviar = avaliacao.ok && !faltaObservacao && !enviando;
  const caminho = caminhoDaCorrecao(estadoQuery.data, distancia);
  const liberaCheckin = estadoQuery.data?.pendente_checkin === 'LIBERA';
  const endereco = [[cliente.endereco, cliente.numero].filter(Boolean).join(', '), cliente.bairro].filter(Boolean).join(' · ');

  function montarPayload() {
    if (!leitura) return null;
    return {
      uuid_aparelho: gerarUuidLocal(),
      latitude: leitura.latitude,
      longitude: leitura.longitude,
      precisao_metros: Math.round((leitura.precisaoMetros ?? 0) * 10) / 10,
      capturada_em: leitura.capturadaEm,
      motivo,
      observacao: observacao.trim() || null,
      ...(leitura.simulada ? { posicao_simulada: true } : {}),
    };
  }

  function voltarAoCheckin(aplicada: boolean, iniciar: boolean) {
    if (aplicada && !leitura) return;
    const correcao: RetornoCorrecao = { id: gerarUuidLocal(), aplicada, latitude: leitura?.latitude ?? 0, longitude: leitura?.longitude ?? 0, iniciar };
    // merge: o check-in que abriu esta tela recebe a correção nos params dele e segue sozinho.
    navigation.navigate({ name: 'PontoVendaCheckin', params: { correcao }, merge: true } as never);
  }

  /** Envio para a fila do admin (como sempre; sem internet, fica no celular). */
  async function enviar() {
    const payload = montarPayload();
    if (!payload || !avaliacao.ok || !usuario) return;
    setEnviando(true);
    try {
      await pedirCorrecaoLocalizacao(cliente.id, payload);
      setEnvio({ comoFoi: 'enviada', motivo, liberaCheckin });
      void queryClient.invalidateQueries({ queryKey: ['correcoes-localizacao', cliente.id] });
    } catch (err) {
      if (ehErroTransitorio(err)) {
        await criarCorrecaoLocal({ usuarioId: usuario.id, pontoVendaId: cliente.id, fantasia: cliente.fantasia, payload });
        setEnvio({ comoFoi: 'no_celular', motivo, liberaCheckin: false });
        void queryClient.invalidateQueries({ queryKey: ['correcoes-localizacao-locais', cliente.id] });
      } else {
        Alert.alert('Correção não enviada', mensagemErroPedido(err, 'O servidor recusou a correção.'));
      }
    } finally {
      setEnviando(false);
    }
  }

  /** Na hora (vez da loja) ou com o código do admin (docs/185): só com internet, nunca fica no celular. */
  async function aplicar(modo: Exclude<ModoCorrecao, 'FILA'>) {
    const payload = montarPayload();
    if (!payload || !avaliacao.ok) return;
    setEnviando(true);
    try {
      await enviarCorrecaoLocalizacao(cliente.id, { ...payload, modo, ...(modo === 'CODIGO' ? { codigo: codigo.trim() } : {}) });
      void queryClient.invalidateQueries({ queryKey: ['correcoes-localizacao', cliente.id] });
      void queryClient.invalidateQueries({ queryKey: ['pontos-venda'] });
      if (retorno === 'checkin') {
        voltarAoCheckin(true, true);
        return;
      }
      setEnvio({ comoFoi: 'aplicada', motivo, liberaCheckin: false });
    } catch (err) {
      if (ehErroTransitorio(err)) {
        Alert.alert('Sem internet', 'A correção na hora e o código precisam de internet. Tente de novo ou envie para o admin aprovar: aí ela fica no celular até a conexão voltar.');
      } else {
        // A vez pode ter acabado agora (outro promotor): relê o estado da loja.
        void estadoQuery.refetch();
        if (modo === 'CODIGO') setCodigo('');
        Alert.alert('Correção não feita', mensagemDaApi(err) || mensagemErroPedido(err, 'O servidor recusou a correção.'));
      }
    } finally {
      setEnviando(false);
    }
  }

  if (envio) {
    if (envio.comoFoi === 'aplicada') {
      return (
        <View style={[s.tela, s.centro, { paddingBottom: insets.bottom + espaco.lg }]}>
          <View style={s.aplicada} accessibilityLabel="Localização corrigida">
            <Text style={s.aplicadaSelo}>COORDENADA CONFIRMADA</Text>
            <Text style={s.enviadoTitulo}>Localização corrigida</Text>
            <Text style={s.enviadoTexto}>O ponto da loja agora é onde você está. Check-in e mapa já usam o ponto novo.</Text>
          </View>
          <Pressable style={({ pressed }) => [s.botaoPrimario, pressed && { opacity: 0.85 }]} onPress={() => navigation.goBack()} accessibilityRole="button">
            <Text style={s.botaoPrimarioTexto}>Voltar ao cliente</Text>
          </Pressable>
        </View>
      );
    }
    const doCheckin = retorno === 'checkin' && envio.comoFoi === 'enviada';
    return (
      <View style={[s.tela, s.centro, { paddingBottom: insets.bottom + espaco.lg }]}>
        <View style={s.enviado} accessibilityLabel="Correção enviada">
          <Text style={s.enviadoSelo}>{envio.comoFoi === 'enviada' ? (doCheckin && envio.liberaCheckin ? 'CORREÇÃO PENDENTE' : 'COM O GESTOR') : 'SALVA NO CELULAR'}</Text>
          <Text style={s.enviadoTitulo}>
            {doCheckin ? (envio.liberaCheckin ? 'Check-in liberado com a correção pendente' : 'Check-in só depois da aprovação') : `Correção enviada: ${ROTULO_MOTIVO[envio.motivo].toLowerCase()}`}
          </Text>
          <Text style={s.enviadoTexto}>
            {envio.comoFoi === 'no_celular'
              ? 'Sem internet agora: a correção vai ao gestor assim que a conexão voltar. Até aprovar, check-in e mapa seguem usando o ponto antigo.'
              : doCheckin && envio.liberaCheckin
                ? 'O admin ainda vai conferir o ponto. A visita fica marcada com "correção pendente"; se ele recusar, ela conta como feita fora do raio.'
                : 'Até aprovar, check-in e mapa seguem usando o ponto antigo. Você recebe aviso no celular.'}
          </Text>
        </View>
        {doCheckin && envio.liberaCheckin ? (
          <Pressable style={({ pressed }) => [s.botaoPrimario, pressed && { opacity: 0.85 }]} onPress={() => voltarAoCheckin(false, true)} accessibilityRole="button">
            <Text style={s.botaoPrimarioTexto}>Fazer check-in</Text>
          </Pressable>
        ) : (
          <Pressable style={({ pressed }) => [s.botaoPrimario, pressed && { opacity: 0.85 }]} onPress={() => navigation.goBack()} accessibilityRole="button">
            <Text style={s.botaoPrimarioTexto}>{retorno === 'checkin' ? 'Voltar à loja' : 'Voltar ao cliente'}</Text>
          </Pressable>
        )}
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
        {retorno === 'checkin' && liberaCheckin && (
          <Pressable style={s.botaoPrimario} onPress={() => voltarAoCheckin(false, true)} accessibilityRole="button">
            <Text style={s.botaoPrimarioTexto}>Fazer check-in com a correção pendente</Text>
          </Pressable>
        )}
        <Pressable style={s.botaoSecundario} onPress={() => navigation.goBack()} accessibilityRole="button">
          <Text style={s.botaoSecundarioTexto}>{retorno === 'checkin' ? 'Voltar à loja' : 'Voltar ao cliente'}</Text>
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

        {caminho.tipo === 'na_hora' && (
          <View style={s.naHora} accessibilityLabel="Esta correção vale na hora">
            <View style={s.precisaoOk}>
              <MaterialCommunityIcons name="lightning-bolt" size={18} color={cores.sucesso} />
              <Text style={s.naHoraTitulo}>Esta correção vale na hora</Text>
            </View>
            <Text style={s.enviadoTexto}>O ponto da loja passa a ser onde você está, e a localização fica confirmada. Precisa de internet.</Text>
          </View>
        )}

        {caminho.tipo === 'admin' && (
          <View style={s.cartao}>
            <View style={s.avisoAdmin}>
              <MaterialCommunityIcons name="shield-lock-outline" size={18} color={cores.acentoEscuro} />
              <Text style={[s.aviso, { flex: 1 }]}>{caminho.texto}</Text>
            </View>
            <Text style={s.secao}>Código do admin</Text>
            <Text style={s.sub}>Peça a quem edita lojas o código de 6 dígitos de "Localização da loja" (gerado no admin, ícone da chave). Precisa de internet.</Text>
            <TextInput
              style={s.campoCodigo}
              value={codigo}
              onChangeText={(t) => setCodigo(t.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              placeholderTextColor={cores.textoTerciario}
              keyboardType="number-pad"
              maxLength={6}
              accessibilityLabel="Código do admin"
            />
            <Pressable
              style={({ pressed }) => [s.botaoSecundario, (!avaliacao.ok || faltaObservacao || codigo.length !== 6 || enviando) && s.botaoSecundarioDesligado, pressed && { opacity: 0.85 }]}
              onPress={() => void aplicar('CODIGO')}
              disabled={!avaliacao.ok || faltaObservacao || codigo.length !== 6 || enviando}
              accessibilityRole="button"
              accessibilityState={{ disabled: !avaliacao.ok || faltaObservacao || codigo.length !== 6 || enviando }}
            >
              <Text style={s.botaoSecundarioTexto}>Corrigir com o código</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>

      <View style={[s.rodape, { paddingBottom: insets.bottom + espaco.md }]}>
        {caminho.tipo === 'na_hora' ? (
          <Pressable style={({ pressed }) => [s.botaoPrimario, !podeEnviar && s.botaoDesligado, pressed && podeEnviar && { opacity: 0.85 }]} onPress={() => void aplicar('NA_HORA')} disabled={!podeEnviar} accessibilityRole="button" accessibilityState={{ disabled: !podeEnviar }}>
            {enviando ? <ActivityIndicator color={cores.onPrimaria} /> : <Text style={s.botaoPrimarioTexto}>{retorno === 'checkin' ? 'Corrigir e fazer check-in' : 'Corrigir agora'}</Text>}
          </Pressable>
        ) : (
          <Pressable style={({ pressed }) => [s.botaoPrimario, !podeEnviar && s.botaoDesligado, pressed && podeEnviar && { opacity: 0.85 }]} onPress={() => void enviar()} disabled={!podeEnviar} accessibilityRole="button" accessibilityState={{ disabled: !podeEnviar }}>
            {enviando ? <ActivityIndicator color={cores.onPrimaria} /> : <Text style={s.botaoPrimarioTexto}>{caminho.tipo === 'admin' ? 'Enviar para o admin aprovar' : 'Enviar para aprovação'}</Text>}
          </Pressable>
        )}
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
  botaoSecundarioDesligado: { opacity: 0.5 },
  naHora: { backgroundColor: cores.sucessoFundo, borderColor: cores.sucesso, borderWidth: 1, borderRadius: raio.lg, padding: espaco.lg, gap: espaco.sm },
  naHoraTitulo: { ...tipografia.corpo, fontWeight: '700', color: cores.sucessoTexto },
  avisoAdmin: { flexDirection: 'row', alignItems: 'flex-start', gap: espaco.sm },
  campoCodigo: { borderWidth: 1, borderColor: cores.bordaForte, borderRadius: raio.md, backgroundColor: cores.fundoCard, padding: espaco.md, ...tipografia.subtitulo, letterSpacing: 6, textAlign: 'center', color: cores.texto },
  aplicada: { alignSelf: 'stretch', backgroundColor: cores.sucessoFundo, borderColor: cores.sucesso, borderWidth: 1, borderRadius: raio.lg, padding: espaco.lg, gap: espaco.sm },
  aplicadaSelo: { ...tipografia.legenda, color: cores.sucessoTexto },
  textoSecundario: { ...tipografia.corpo, color: cores.textoSecundario, textAlign: 'center' },
  enviado: { alignSelf: 'stretch', backgroundColor: cores.acentoClaro, borderColor: cores.acentoBorda, borderWidth: 1, borderRadius: raio.lg, padding: espaco.lg, gap: espaco.sm },
  enviadoSelo: { ...tipografia.legenda, color: cores.acentoTexto },
  enviadoTitulo: { ...tipografia.subtitulo, color: cores.texto },
  enviadoTexto: { ...tipografia.corpoSecundario, color: cores.texto },
});
