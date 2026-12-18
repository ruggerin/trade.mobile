import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/base/Texto';
import { buscarEmailPedido, enviarEmailPedido, type EnvioEmailPedido, type TelaEmailPedido } from '../../lib/api/pedidosVenda';
import { emailParece, mensagemErroEmail, ROTULO_SITUACAO_EMAIL, SEM_INTERNET_EMAIL } from '../../lib/emailPedido';
import { useEstaOnline } from '../../lib/network';
import { gerarUuidLocal } from '../../lib/uuid';
import { cores, espaco, raio, tipografia } from '../../theme';
import type { PedidoVenda } from '../../types/api';
import { Aviso } from './ui';

// "Enviar por e-mail" (docs/176), dentro da folha "Enviar cópia ao cliente": o e-mail do cadastro do
// cliente já vem preenchido (dá para corrigir), mostra a cópia para o vendedor e os últimos envios.
// Só com internet: o servidor confere o e-mail e põe na fila dele.
export function EnviarEmailPedido({ pedido, onVoltar, onFechar }: { pedido: PedidoVenda; onVoltar: () => void; onFechar: () => void }) {
  const online = useEstaOnline();
  const [tela, setTela] = useState<TelaEmailPedido | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [para, setPara] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviado, setEnviado] = useState<EnvioEmailPedido | null>(null);
  // Um uuid por abertura: toque duplo em "Enviar" devolve o mesmo envio no servidor.
  const uuidEnvio = useRef(gerarUuidLocal());

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    buscarEmailPedido(pedido.id)
      .then((t) => {
        if (!vivo) return;
        setTela(t);
        setPara(t.para_sugerido ?? '');
      })
      .catch((e) => vivo && setErro(mensagemErroEmail(e)))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, [pedido.id]);

  async function enviar() {
    if (enviando) return;
    if (!online) {
      setErro(SEM_INTERNET_EMAIL);
      return;
    }
    setErro(null);
    setEnviando(true);
    try {
      setEnviado(await enviarEmailPedido(pedido.id, para.trim(), uuidEnvio.current));
    } catch (e) {
      setErro(mensagemErroEmail(e));
    } finally {
      setEnviando(false);
    }
  }

  const oque = pedido.orcamento ? 'o PDF do orçamento' : 'o PDF do pedido';

  if (enviado) {
    return (
      <View style={{ gap: espaco.sm }}>
        <Text style={s.titulo}>Enviar por e-mail</Text>
        <Aviso nivel={enviado.situacao === 'FALHOU' ? 'impede' : 'ok'}>
          {enviado.situacao === 'FALHOU'
            ? `Não foi possível enviar para ${enviado.para}.${enviado.erro ? ` ${enviado.erro}` : ''}`
            : `Pronto: o e-mail para ${enviado.para} sai em instantes. A situação aparece no histórico do pedido.`}
        </Aviso>
        <Pressable style={s.primario} onPress={onFechar} accessibilityRole="button">
          <Text style={s.primarioTexto}>Fechar</Text>
        </Pressable>
      </View>
    );
  }

  const valido = emailParece(para);
  const esgotado = tela?.restantes_hoje === 0;
  const podeEnviar = !!tela?.habilitado && valido && !esgotado && !enviando;

  return (
    <View style={{ gap: espaco.sm }}>
      <Text style={s.titulo}>Enviar por e-mail</Text>
      <Text style={s.ajuda}>
        O servidor manda {oque} anexo para o e-mail do cliente.
        {tela && !tela.para_sugerido ? ' O cliente não tem e-mail no cadastro: digite o e-mail.' : ''}
      </Text>
      {!online && <Aviso nivel="avisa">{SEM_INTERNET_EMAIL}</Aviso>}
      {carregando ? (
        <ActivityIndicator color={cores.primaria} style={{ marginVertical: espaco.lg }} />
      ) : (
        tela && (
          <>
            {!tela.habilitado && !!tela.motivo && <Aviso nivel="impede">{tela.motivo}</Aviso>}
            <Text style={s.rotulo}>E-mail do cliente</Text>
            <TextInput
              style={[s.input, para.trim() !== '' && !valido && { borderColor: cores.erro }]}
              value={para}
              onChangeText={setPara}
              placeholder="email@cliente.com.br"
              placeholderTextColor={cores.textoTerciario}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={191}
              accessibilityLabel="E-mail do cliente"
            />
            {para.trim() !== '' && !valido && <Text style={s.erroCampo}>Confira o e-mail (um só, sem vírgula ou espaço).</Text>}
            <Text style={s.sub}>
              {tela.copia_para ? `Cópia para você: ${tela.copia_para}.` : 'Você não tem e-mail cadastrado: vai sem cópia.'}
              {tela.restantes_hoje !== null ? ` Ainda pode enviar ${tela.restantes_hoje} hoje.` : ''}
            </Text>
            {esgotado && <Aviso nivel="avisa">Você chegou ao limite de e-mails de hoje. Amanhã libera de novo.</Aviso>}
            {tela.envios.slice(0, 3).map((e) => (
              <View key={e.id} style={s.envio}>
                <MaterialCommunityIcons
                  name={e.situacao === 'ENVIADO' ? 'check-circle-outline' : e.situacao === 'FALHOU' ? 'alert-circle-outline' : 'clock-outline'}
                  size={16}
                  color={e.situacao === 'FALHOU' ? cores.erro : e.situacao === 'ENVIADO' ? cores.sucesso : cores.textoSecundario}
                />
                <Text style={s.envioTexto} numberOfLines={2}>
                  {ROTULO_SITUACAO_EMAIL[e.situacao]} · {e.para}
                  {e.situacao === 'FALHOU' && e.erro ? ` · ${e.erro}` : ''}
                </Text>
              </View>
            ))}
          </>
        )
      )}
      {!!erro && <Aviso nivel="impede">{erro}</Aviso>}
      <Pressable
        style={[s.primario, !podeEnviar && { opacity: 0.45 }]}
        onPress={() => void enviar()}
        disabled={!podeEnviar}
        accessibilityRole="button"
        accessibilityState={{ disabled: !podeEnviar, busy: enviando }}
      >
        {enviando ? <ActivityIndicator color={cores.onPrimaria} /> : <Text style={s.primarioTexto}>Enviar</Text>}
      </Pressable>
      <Pressable style={s.voltar} onPress={onVoltar} accessibilityRole="button">
        <Text style={s.voltarTexto}>Voltar</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  titulo: { ...tipografia.titulo, color: cores.texto },
  ajuda: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  rotulo: { ...tipografia.destaque, color: cores.texto, marginTop: espaco.xs },
  input: {
    ...tipografia.corpo,
    color: cores.texto,
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.md,
    paddingHorizontal: espaco.md,
    height: 48,
    backgroundColor: cores.fundoCard,
  },
  erroCampo: { ...tipografia.corpoSecundario, color: cores.erroTexto },
  sub: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  envio: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs },
  envioTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario, flex: 1 },
  primario: { height: 48, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.primaria, marginTop: espaco.xs },
  primarioTexto: { ...tipografia.botao, color: cores.onPrimaria },
  voltar: { height: 48, borderRadius: raio.md, alignItems: 'center', justifyContent: 'center' },
  voltarTexto: { ...tipografia.botao, color: cores.primaria },
});
