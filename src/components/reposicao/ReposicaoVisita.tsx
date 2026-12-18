import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import type { MotivoReposicao } from '../../lib/api/reposicoes';
import { comprimirFoto } from '../../lib/compressaoFoto';
import { apagarImagemPersistente, copiarImagemParaArmazenamentoPersistente } from '../../lib/db/filaRegistros';
import {
  alternarMarca,
  faltaParaConcluir,
  formatarQuantidade,
  resumoConcluida,
  rotuloMotivo,
  textoPedido,
  type MarcaItem,
  type ReposicaoNaTela,
} from '../../lib/reposicao';
import { amber, cores, espaco, neutro, raio, tipografia, verde, vermelho } from '../../theme';

// "Repor o que chegou" dentro da visita (docs/173 §2, protótipo telas 10 e 11): os produtos do pedido
// entregue, cada um "Reposto" ou "Não deu" (com o motivo), a foto da gôndola e "Concluir reposição".
// Fica no topo da visita, antes das ações de sempre, e conta nas obrigatórias. A conclusão vai pela
// fila do celular, como os registros.

interface Props {
  reposicao: ReposicaoNaTela;
  motivos: MotivoReposicao[];
  onConcluir: (marcas: Record<string, MarcaItem | undefined>, fotoUri: string | null) => Promise<void>;
}

export function ReposicaoVisita({ reposicao: r, motivos, onConcluir }: Props) {
  const [marcas, setMarcas] = useState<Record<string, MarcaItem | undefined>>({});
  const [foto, setFoto] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  if (r.status === 'CONCLUIDA') return <ReposicaoFeita reposicao={r} motivos={motivos} />;

  const falta = faltaParaConcluir(r, marcas, foto !== null);

  async function fotografar() {
    const permissao = await ImagePicker.requestCameraPermissionsAsync();
    if (permissao.status !== 'granted') {
      Alert.alert('Permissão necessária', 'Ative a permissão de câmera nas configurações do sistema pra tirar fotos.', [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Abrir configurações', onPress: () => void Linking.openSettings() },
      ]);
      return;
    }
    // Só câmera, na hora: a foto é a prova de que o produto está na gôndola agora.
    const resultado = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    const asset = resultado.canceled ? null : resultado.assets[0];
    if (!asset) return;
    const comprimida = await comprimirFoto(asset);
    const persistente = await copiarImagemParaArmazenamentoPersistente(comprimida);
    if (foto) void apagarImagemPersistente(foto, 'promotor_removeu');
    setFoto(persistente);
  }

  async function concluir() {
    if (!falta.pronto || salvando) return;
    setSalvando(true);
    try {
      await onConcluir(marcas, foto);
    } catch {
      Alert.alert('Não foi possível salvar', 'Tente de novo. Os produtos marcados continuam aqui.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <View style={[s.cartao, r.atrasada && s.cartaoAtrasado]} accessibilityLabel="Repor o que chegou">
      <View style={s.topo}>
        <Text style={s.titulo}>{r.continuacao ? 'Repor o que ficou da última visita' : 'Repor o que chegou'}</Text>
        <Text style={[s.selo, r.atrasada ? s.seloAtrasado : s.seloObrigatoria]}>{r.atrasada ? 'Atrasada' : 'Obrigatória'}</Text>
      </View>
      <Text style={s.pedido}>{textoPedido(r)}</Text>
      <Text style={s.instrucao}>
        Leve à gôndola e marque cada produto.{r.exige_foto ? ' No fim, uma foto da gôndola.' : ''}
      </Text>

      {r.itens.map((item) => {
        const marca = marcas[item.id];
        return (
          <View key={item.id} style={s.item}>
            <View style={s.itemTopo}>
              <Text style={s.itemNome}>{item.descricao}</Text>
              <Text style={s.itemQtd}>{formatarQuantidade(item.quantidade)}</Text>
            </View>
            <View style={s.botoes}>
              <Pressable
                style={[s.botao, marca?.situacao === 'REPOSTO' && s.botaoReposto]}
                onPress={() => setMarcas({ ...marcas, [item.id]: alternarMarca(marca, 'REPOSTO', motivos) })}
                accessibilityRole="button"
                accessibilityState={{ selected: marca?.situacao === 'REPOSTO' }}
              >
                <Text style={[s.botaoTexto, marca?.situacao === 'REPOSTO' && { color: cores.sucesso }]}>Reposto</Text>
              </Pressable>
              <Pressable
                style={[s.botao, marca?.situacao === 'NAO_DEU' && s.botaoNaoDeu]}
                onPress={() => setMarcas({ ...marcas, [item.id]: alternarMarca(marca, 'NAO_DEU', motivos) })}
                accessibilityRole="button"
                accessibilityState={{ selected: marca?.situacao === 'NAO_DEU' }}
              >
                <Text style={[s.botaoTexto, marca?.situacao === 'NAO_DEU' && { color: cores.erro }]}>Não deu</Text>
              </Pressable>
            </View>
            {marca?.situacao === 'NAO_DEU' && (
              <View style={s.motivos} accessibilityRole="radiogroup" accessibilityLabel="Por quê?">
                <Text style={s.motivosTitulo}>Por quê?</Text>
                {motivos.map((m) => {
                  const escolhido = marca.motivo === m.codigo;
                  return (
                    <Pressable
                      key={m.codigo}
                      style={[s.motivo, escolhido && s.motivoEscolhido]}
                      onPress={() => setMarcas({ ...marcas, [item.id]: { situacao: 'NAO_DEU', motivo: m.codigo } })}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: escolhido }}
                    >
                      <MaterialCommunityIcons name={escolhido ? 'radiobox-marked' : 'radiobox-blank'} size={20} color={escolhido ? cores.primaria : cores.textoTerciario} />
                      <Text style={s.motivoTexto}>{m.rotulo}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        );
      })}

      <View style={s.item}>
        <Text style={s.fotoTitulo}>
          Foto da gôndola depois de repor{r.exige_foto ? <Text style={{ color: cores.erro }}> *</Text> : ' (opcional)'}
        </Text>
        <View style={s.fotos}>
          {foto && <Image source={{ uri: foto }} style={s.foto} accessibilityLabel="Foto da gôndola" />}
          <Pressable style={s.tirarFoto} onPress={() => void fotografar()} accessibilityRole="button">
            <MaterialCommunityIcons name="camera-outline" size={22} color={cores.primariaEscura} />
            <Text style={s.tirarFotoTexto}>{foto ? 'Tirar outra' : 'Tirar foto'}</Text>
          </Pressable>
        </View>
      </View>

      <Pressable
        style={[s.concluir, !falta.pronto && s.concluirDesligado]}
        onPress={() => void concluir()}
        disabled={!falta.pronto || salvando}
        accessibilityRole="button"
        accessibilityState={{ disabled: !falta.pronto }}
      >
        {salvando ? <ActivityIndicator color={cores.onPrimaria} /> : <Text style={[s.concluirTexto, !falta.pronto && { color: neutro[600] }]}>{falta.texto}</Text>}
      </Pressable>
    </View>
  );
}

function ReposicaoFeita({ reposicao: r, motivos }: { reposicao: ReposicaoNaTela; motivos: MotivoReposicao[] }) {
  const hora = r.concluida_em ? new Date(r.concluida_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  const naoDeu = r.itens.filter((i) => i.situacao === 'NAO_DEU');
  return (
    <View style={s.cartao}>
      <View style={s.feitaTopo}>
        <MaterialCommunityIcons name="check" size={20} color={cores.sucesso} />
        <Text style={s.feitaTitulo}>Reposição feita{hora ? ` às ${hora}` : ''}</Text>
      </View>
      <Text style={s.pedido}>{resumoConcluida(r, r.tem_foto || Boolean(r.naFila))}</Text>
      {naoDeu.map((i) => (
        <Text key={i.id} style={s.naoDeu}>
          {i.descricao}: não deu, {rotuloMotivo(i.motivo, motivos).toLowerCase()}
        </Text>
      ))}
      {r.naFila && <Text style={r.erroEnvio ? s.naoDeu : s.instrucao}>{r.erroEnvio ?? 'Salva no celular · envia quando conectar'}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  cartao: {
    backgroundColor: cores.fundoCard,
    borderWidth: 1,
    borderColor: cores.acentoBorda,
    borderRadius: raio.lg,
    padding: espaco.md,
    gap: espaco.sm,
  },
  cartaoAtrasado: { borderColor: cores.erro, borderWidth: 2 },
  topo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  titulo: { ...tipografia.subtitulo, color: cores.texto, flex: 1 },
  selo: { ...tipografia.legenda, fontSize: 11, paddingHorizontal: espaco.sm, paddingVertical: 2, borderRadius: raio.pill, overflow: 'hidden' },
  seloObrigatoria: { backgroundColor: amber[100], color: amber[800] },
  seloAtrasado: { backgroundColor: vermelho[50], color: vermelho[700] },
  pedido: { ...tipografia.corpoSecundario, color: neutro[700] },
  instrucao: { ...tipografia.corpoSecundario, fontSize: 12, color: neutro[600] },
  item: { borderTopWidth: 1, borderTopColor: cores.divisor, paddingTop: espaco.sm, gap: espaco.sm },
  itemTopo: { flexDirection: 'row', alignItems: 'baseline', gap: espaco.sm },
  itemNome: { ...tipografia.destaque, fontSize: 14, color: cores.texto, flex: 1 },
  itemQtd: { ...tipografia.corpoSecundario, color: neutro[700] },
  botoes: { flexDirection: 'row', gap: espaco.sm },
  botao: {
    flex: 1,
    minHeight: 44,
    borderRadius: raio.sm + 2,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.fundoCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoReposto: { backgroundColor: verde[50], borderColor: verde[600] },
  botaoNaoDeu: { backgroundColor: vermelho[50], borderColor: vermelho[700] },
  botaoTexto: { ...tipografia.botao, fontSize: 14, color: neutro[700] },
  motivos: { gap: 2 },
  motivosTitulo: { ...tipografia.legenda, color: cores.texto },
  motivo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, minHeight: 44, paddingHorizontal: espaco.xs, borderRadius: raio.sm },
  motivoEscolhido: { backgroundColor: cores.primariaClara },
  motivoTexto: { ...tipografia.corpo, fontSize: 14, color: cores.texto },
  fotoTitulo: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  fotos: { flexDirection: 'row', gap: espaco.sm },
  foto: { width: 88, height: 88, borderRadius: raio.sm + 2, backgroundColor: cores.primariaMedia },
  tirarFoto: {
    width: 88,
    height: 88,
    borderRadius: raio.sm + 2,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: cores.primariaBorda,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tirarFotoTexto: { ...tipografia.legenda, color: cores.primariaEscura },
  concluir: { minHeight: 48, borderRadius: raio.md, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center', paddingHorizontal: espaco.md },
  concluirDesligado: { backgroundColor: neutro[200] },
  concluirTexto: { ...tipografia.botao, color: cores.onPrimaria },
  feitaTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  feitaTitulo: { ...tipografia.destaque, color: cores.sucesso },
  naoDeu: { ...tipografia.corpoSecundario, color: cores.erro },
});
