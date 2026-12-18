import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../base/Texto';
import { comprimirFoto } from '../../lib/compressaoFoto';
import { apagarImagemPersistente, copiarImagemParaArmazenamentoPersistente } from '../../lib/db/filaRegistros';
import { concluiForaDaVisita, faltaParaConcluir, resumoConclusao, type AcaoNaTela, type MovimentoLocal } from '../../lib/minhasAcoes';
import { hora } from '../../lib/prioridades';
import { formatarMoeda } from '../../lib/pedidoVenda';
import type { NovoMovimento } from '../../lib/useMinhasAcoes';
import { cores, espaco, raio, tipografia } from '../../theme';

export const MAX_FOTOS_ETAPA = 5;

export interface PedidoParaLigar {
  uuid: string | null;
  uuidAparelho: string | null;
  numero: number | null;
  total: number;
}

// Concluir uma etapa (docs/172 §3.4, protótipo telas 6 e 7). Dentro da visita: foto (tirada na
// loja), observação, "Ligar a um pedido" (o desta visita) e "Não se aplica mais". Fora da visita só
// a etapa que não pede foto nem pedido, com observação. Tudo vai para a fila offline; até sair,
// "Desfazer (antes de enviar)".
export function ConcluirEtapa({
  acao,
  naVisita,
  visitaLocalId,
  pedidoDaVisita,
  movimentar,
  descartar,
}: {
  acao: AcaoNaTela;
  naVisita: boolean;
  visitaLocalId?: string | null;
  pedidoDaVisita?: PedidoParaLigar | null;
  movimentar: (m: NovoMovimento) => Promise<MovimentoLocal | null>;
  descartar: (m: MovimentoLocal) => Promise<void>;
}) {
  const [observacao, setObservacao] = useState('');
  const [fotos, setFotos] = useState<string[]>([]);
  const [ligarPedido, setLigarPedido] = useState(true);
  const [naoSeAplica, setNaoSeAplica] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [fotografando, setFotografando] = useState(false);

  const local = acao.local;
  if (local && local.status === 'PENDENTE' && local.acao !== 'TRAVAR') {
    const proxima = acao.etapas.find((e) => e.ordem > acao.ordem && e.status !== 'FEITA' && e.status !== 'CANCELADA');
    return (
      <View style={{ gap: espaco.sm }}>
        <View style={s.feitaLinha}>
          <MaterialCommunityIcons name={local.acao === 'CONCLUIR' ? 'check' : 'close'} size={20} color={local.acao === 'CONCLUIR' ? cores.sucesso : cores.textoSecundario} />
          <Text style={[s.feita, local.acao !== 'CONCLUIR' && { color: cores.texto }]}>
            {local.acao === 'CONCLUIR' ? `Etapa concluída às ${hora(local.em)}` : `Marcada "não se aplica" às ${hora(local.em)}`}
          </Text>
        </View>
        <Text style={s.texto}>
          {resumoConclusao(acao)}.{proxima ? ` Próxima etapa: ${proxima.titulo}${proxima.responsavel ? ` (${proxima.responsavel})` : ''}${proxima.prazo ? ` até ${proxima.prazo.slice(8, 10)}/${proxima.prazo.slice(5, 7)}` : ''}.` : ''}
        </Text>
        <Text style={s.legenda}>Salva no celular · envia quando conectar</Text>
        <Pressable onPress={() => void descartar(local)} accessibilityRole="button" style={({ pressed }) => [s.botao, s.contorno, pressed && { opacity: 0.85 }]}>
          <Text style={[s.botaoTexto, { color: cores.primariaEscura }]}>Desfazer (antes de enviar)</Text>
        </Pressable>
      </View>
    );
  }

  const podeFotografar = naVisita;
  const pedeFoto = acao.prova === 'FOTO';
  const pedido = naVisita && ligarPedido && pedidoDaVisita ? { uuid: pedidoDaVisita.uuid, uuidAparelho: pedidoDaVisita.uuidAparelho, numero: pedidoDaVisita.numero } : null;
  const falta = faltaParaConcluir(acao, { observacao, fotos, pedido });
  const bloqueadaFora = !naVisita && !concluiForaDaVisita(acao);

  async function fotografar() {
    if (fotos.length >= MAX_FOTOS_ETAPA || fotografando) return;
    setFotografando(true);
    try {
      const permissao = await ImagePicker.requestCameraPermissionsAsync();
      if (!permissao.granted) return Alert.alert('Sem permissão da câmera', 'Ative nas configurações do aparelho.');
      const foto = await ImagePicker.launchCameraAsync({ quality: 0.7 });
      if (foto.canceled || !foto.assets[0]) return;
      // Copiada para a pasta do app: a fila pode ficar horas sem rede e o cache do sistema é limpo.
      const persistente = await copiarImagemParaArmazenamentoPersistente(await comprimirFoto(foto.assets[0]));
      setFotos((f) => [...f, persistente]);
    } finally {
      setFotografando(false);
    }
  }

  function removerFoto(uri: string) {
    setFotos((f) => f.filter((x) => x !== uri));
    void apagarImagemPersistente(uri, 'promotor_removeu', visitaLocalId).catch(() => undefined);
  }

  async function enviar(tipo: 'CONCLUIR' | 'NAO_SE_APLICA') {
    if (salvando) return;
    setSalvando(true);
    try {
      await movimentar(
        tipo === 'CONCLUIR'
          ? { etapaId: acao.id, acao: 'CONCLUIR', observacao, fotos, pedido, visitaLocalId: naVisita ? (visitaLocalId ?? null) : null }
          : { etapaId: acao.id, acao: 'NAO_SE_APLICA', motivo, visitaLocalId: naVisita ? (visitaLocalId ?? null) : null },
      );
      if (tipo === 'NAO_SE_APLICA') for (const f of fotos) void apagarImagemPersistente(f, 'formulario_fechado_sem_salvar', visitaLocalId).catch(() => undefined);
    } catch {
      Alert.alert('Não deu para salvar', 'Tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  if (bloqueadaFora) {
    return <Text style={s.legenda}>Etapa que pede {acao.prova === 'FOTO' ? 'foto' : 'o pedido'} só se conclui dentro da visita, na loja.</Text>;
  }

  if (naoSeAplica) {
    return (
      <View style={{ gap: espaco.sm }}>
        <Text style={s.rotulo}>Por que não se aplica mais?</Text>
        <TextInput
          value={motivo}
          onChangeText={setMotivo}
          placeholder="Ex.: a loja fechou para reforma"
          placeholderTextColor={cores.textoTerciario}
          multiline
          style={s.campo}
          accessibilityLabel="Motivo"
        />
        <Text style={s.legenda}>A etapa sai das suas ações e o gestor vê o motivo no plano.</Text>
        <Pressable disabled={!motivo.trim() || salvando} onPress={() => void enviar('NAO_SE_APLICA')} accessibilityRole="button" style={[s.botao, s.primario, (!motivo.trim() || salvando) && s.desligado]}>
          <Text style={[s.botaoTexto, { color: cores.onPrimaria }]}>Marcar "não se aplica"</Text>
        </Pressable>
        <Pressable onPress={() => setNaoSeAplica(false)} accessibilityRole="button" style={s.link}>
          <Text style={s.linkTexto}>Voltar</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ gap: espaco.md }}>
      {podeFotografar && (
        <View style={{ gap: 6 }}>
          <Text style={s.rotulo}>
            Foto{pedeFoto ? <Text style={{ color: cores.erroTexto }}> *</Text> : ' (opcional)'}
          </Text>
          <View style={s.fotos}>
            {fotos.map((uri) => (
              <Pressable key={uri} onLongPress={() => removerFoto(uri)} accessibilityLabel="Foto tirada. Toque e segure para remover" style={s.foto}>
                <Image source={{ uri }} style={StyleSheet.absoluteFill} />
                <Pressable onPress={() => removerFoto(uri)} hitSlop={6} accessibilityRole="button" accessibilityLabel="Remover foto" style={s.removerFoto}>
                  <MaterialCommunityIcons name="close" size={14} color={cores.branco} />
                </Pressable>
              </Pressable>
            ))}
            {fotos.length < MAX_FOTOS_ETAPA && (
              <Pressable onPress={() => void fotografar()} accessibilityRole="button" style={s.novaFoto}>
                {fotografando ? <ActivityIndicator color={cores.primaria} /> : <MaterialCommunityIcons name="camera-outline" size={22} color={cores.primariaEscura} />}
                <Text style={s.novaFotoTexto}>{fotos.length ? 'Outra foto' : 'Tirar foto'}</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}
      <View style={{ gap: 6 }}>
        <Text style={s.rotulo}>
          Observação{acao.prova === 'OBSERVACAO' ? <Text style={{ color: cores.erroTexto }}> *</Text> : acao.evidencia_obrigatoria ? '' : ' (opcional)'}
        </Text>
        <TextInput
          value={observacao}
          onChangeText={setObservacao}
          placeholder="O que foi combinado"
          placeholderTextColor={cores.textoTerciario}
          multiline
          style={s.campo}
          accessibilityLabel="Observação"
        />
      </View>
      {naVisita && pedidoDaVisita && (
        <View style={{ gap: 6 }} accessibilityRole="radiogroup">
          <Text style={s.rotulo}>Ligar a um pedido{acao.prova === 'PEDIDO' ? <Text style={{ color: cores.erroTexto }}> *</Text> : ''}</Text>
          <Opcao marcada={ligarPedido} onPress={() => setLigarPedido(true)} rotulo={`${pedidoDaVisita.numero ? `Pedido ${pedidoDaVisita.numero}` : 'Pedido'} desta visita · ${formatarMoeda(pedidoDaVisita.total)}`} />
          <Opcao marcada={!ligarPedido} onPress={() => setLigarPedido(false)} rotulo="Sem pedido" />
        </View>
      )}
      {naVisita && acao.prova === 'PEDIDO' && !pedidoDaVisita && <Text style={s.legenda}>Emita o pedido nesta visita para ligar à etapa.</Text>}
      <Pressable disabled={!!falta || salvando} onPress={() => void enviar('CONCLUIR')} accessibilityRole="button" accessibilityHint={falta ?? undefined} style={[s.botao, s.primario, (!!falta || salvando) && s.desligado]}>
        {salvando ? <ActivityIndicator color={cores.onPrimaria} /> : <Text style={[s.botaoTexto, { color: cores.onPrimaria }]}>Concluir etapa</Text>}
      </Pressable>
      {!!falta && <Text style={s.legenda}>{falta}</Text>}
      {naVisita && (
        <Pressable onPress={() => setNaoSeAplica(true)} accessibilityRole="button" style={s.link}>
          <Text style={s.linkTexto}>Não se aplica mais</Text>
        </Pressable>
      )}
    </View>
  );
}

function Opcao({ marcada, onPress, rotulo }: { marcada: boolean; onPress: () => void; rotulo: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: marcada }} style={[s.opcao, marcada && s.opcaoMarcada]}>
      <MaterialCommunityIcons name={marcada ? 'radiobox-marked' : 'radiobox-blank'} size={20} color={marcada ? cores.primaria : cores.textoSecundario} />
      <Text style={s.opcaoTexto}>{rotulo}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  rotulo: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  texto: { ...tipografia.corpoSecundario, lineHeight: 19, color: cores.texto },
  legenda: { fontSize: 12, lineHeight: 17, color: cores.textoSecundario },
  feitaLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  feita: { ...tipografia.destaque, color: cores.sucessoTexto },
  fotos: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm },
  foto: { width: 96, height: 96, borderRadius: raio.sm + 2, overflow: 'hidden', backgroundColor: cores.primariaMedia },
  removerFoto: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: cores.sobreFoto, alignItems: 'center', justifyContent: 'center' },
  novaFoto: { width: 96, height: 96, borderRadius: raio.sm + 2, borderWidth: 1, borderStyle: 'dashed', borderColor: cores.primariaBorda, alignItems: 'center', justifyContent: 'center', gap: espaco.xs },
  novaFotoTexto: { fontSize: 12, fontWeight: '600', color: cores.primariaEscura },
  campo: { minHeight: 80, borderWidth: 1, borderColor: cores.bordaForte, borderRadius: raio.sm + 2, paddingHorizontal: 10, paddingVertical: espaco.sm, fontSize: 14, color: cores.texto, textAlignVertical: 'top' },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 10, paddingVertical: espaco.sm, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.sm + 2 },
  opcaoMarcada: { borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara },
  opcaoTexto: { flex: 1, fontSize: 14, color: cores.texto },
  botao: { minHeight: 48, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: espaco.md },
  primario: { backgroundColor: cores.primaria },
  contorno: { borderWidth: 1, borderColor: cores.primariaMedia },
  desligado: { opacity: 0.5 },
  botaoTexto: { ...tipografia.botao },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  linkTexto: { fontSize: 14, fontWeight: '700', color: cores.primariaEscura },
});
