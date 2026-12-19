import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { listarMeusClientesNovos, type ClienteNovo } from '../../lib/api/clientesNovos';
import { useAuth } from '../../lib/auth/AuthContext';
import { seloDoStatus, tomDoStatus } from '../../lib/clienteNovo';
import { listarClientesNovosLocais, type ClienteNovoLocal } from '../../lib/db/filaClientesNovos';
import { processarFilaEnvio } from '../../lib/filaEnvio';
import { descartarClienteNovoLocal } from '../../lib/filaClientesNovos';
import { useEstaOnline } from '../../lib/network';
import { useAoAtualizarFilaEnvio } from '../../lib/useFilaEnvioAtualizada';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { NavegacaoClienteNovo } from '../../navigation/rotasClienteNovo';
import { cores, espaco, raio, tipografia } from '../../theme';
import { Aviso, Botao, dataHora, Selo, TopoTicket, ui } from '../posVenda/ui';

type Props = NativeStackScreenProps<NavegacaoClienteNovo, 'ClientesNovos'>;

// Clientes novos (docs/147): o atalho do Início abre aqui. Em cima, o botão de cadastrar; depois o
// que ainda está no aparelho (sem internet ou recusado pelo servidor) e os cadastros enviados, com
// a situação de cada um. Tocar num enviado abre o acompanhamento.
export function ClientesNovosScreen({ navigation }: Props) {
  const { usuario } = useAuth();
  const online = useEstaOnline();
  const [locais, setLocais] = useState<ClienteNovoLocal[]>([]);
  const query = useQuery({ queryKey: ['clientes-novos', 'meus'], queryFn: listarMeusClientesNovos, retry: false });

  const lerLocais = useCallback(() => {
    if (!usuario) return;
    void listarClientesNovosLocais(usuario.id).then(setLocais).catch(() => setLocais([]));
  }, [usuario]);
  useEffect(lerLocais, [lerLocais]);
  useAoAtualizarFilaEnvio(
    useCallback(() => {
      lerLocais();
      void query.refetch();
    }, [lerLocais, query]),
  );
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch, async () => lerLocais());

  async function enviarAgora() {
    if (!usuario) return;
    if (!online) return Alert.alert('Sem internet', 'O cadastro fica guardado no aparelho e é enviado quando a conexão voltar.');
    await processarFilaEnvio(usuario.id);
  }

  function descartar(c: ClienteNovoLocal) {
    Alert.alert('Descartar este cadastro?', `${c.nome} sai do aparelho. Para cadastrar de novo, comece pelo CNPJ.`, [
      { text: 'Manter', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => void descartarClienteNovoLocal(c).then(lerLocais) },
    ]);
  }

  const enviados = query.data ?? [];

  return (
    <View style={ui.tela}>
      <TopoTicket titulo="Clientes novos" sub="Seus cadastros" onVoltar={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={ui.corpo} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        <Botao titulo="Cadastrar cliente novo" icone="account-plus-outline" onPress={() => navigation.navigate('ClienteNovoCadastro')} />

        {locais.length > 0 && (
          <View style={s.secao}>
            <Text style={s.secaoTitulo}>No aparelho</Text>
            {locais.map((c) => (
              <View key={c.id} style={s.cartao}>
                <View style={s.linha}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.nome} numberOfLines={1}>{c.nome}</Text>
                    <Text style={s.sub}>{c.cnpjFormatado} · {dataHora(c.criadoEm)}</Text>
                  </View>
                  <Selo texto={c.status === 'ERRO' ? 'Recusado pelo servidor' : 'Na fila do aparelho'} tom={tomDoStatus(c.status === 'ERRO' ? 'ERRO_ENVIO' : 'NA_FILA')} />
                </View>
                {c.status === 'ERRO' ? (
                  <>
                    <Aviso tom="erro" icone="alert-circle-outline" texto={c.erro ?? 'O servidor recusou o cadastro.'} />
                    <Botao titulo="Descartar cadastro" icone="delete-outline" tipo="perigo" onPress={() => descartar(c)} />
                  </>
                ) : (
                  <>
                    <Text style={s.sub}>{c.status === 'FOTO' ? 'Cadastro enviado; falta subir a foto da fachada.' : 'Vai sozinho quando o celular tiver internet.'}</Text>
                    <Botao titulo="Enviar agora" icone="cloud-upload-outline" tipo="secundario" onPress={() => void enviarAgora()} />
                  </>
                )}
              </View>
            ))}
          </View>
        )}

        <View style={s.secao}>
          <Text style={s.secaoTitulo}>Enviados</Text>
          {query.isError && !query.data && <Aviso tom="neutro" icone="cloud-off-outline" texto="Sem conexão: a lista aparece quando a internet voltar." />}
          {query.isSuccess && enviados.length === 0 && <Text style={s.vazio}>Nenhum cadastro enviado ainda.</Text>}
          {enviados.map((c) => (
            <ItemEnviado key={c.id} cadastro={c} onPress={() => navigation.navigate('ClienteNovoAcompanhar', { id: c.id })} />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function ItemEnviado({ cadastro: c, onPress }: { cadastro: ClienteNovo; onPress: () => void }) {
  return (
    <Pressable
      style={({ pressed }) => [s.cartao, pressed && { backgroundColor: cores.primariaClara }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${c.fantasia || c.razao_social}, ${seloDoStatus(c.status)}. Abrir acompanhamento`}
    >
      <View style={s.linha}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.nome} numberOfLines={1}>{c.fantasia || c.razao_social}</Text>
          <Text style={s.sub}>{c.cnpj_formatado} · {dataHora(c.solicitado_em ?? c.created_at)}</Text>
        </View>
        <Selo texto={seloDoStatus(c.status)} tom={tomDoStatus(c.status)} />
        <MaterialCommunityIcons name="chevron-right" size={22} color={cores.textoTerciario} />
      </View>
      {c.status === 'CORRECAO_PEDIDA' && <Text style={s.acao}>Toque para ver o que corrigir.</Text>}
    </Pressable>
  );
}

const s = StyleSheet.create({
  secao: { gap: espaco.sm },
  secaoTitulo: { ...tipografia.rotulo, color: cores.textoSecundario, marginTop: espaco.sm },
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.md, gap: espaco.sm },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  nome: { ...tipografia.destaque, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  acao: { ...tipografia.legenda, color: cores.acentoTexto },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
});
