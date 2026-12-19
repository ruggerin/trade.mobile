import axios from 'axios';
import { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { trocarSenha } from '../lib/api/auth';
import { useAuth } from '../lib/auth/AuthContext';
import { cores, espaco, raio, tipografia } from '../theme';

// Troca obrigatória da senha (docs/130 D4): a senha foi definida por outra pessoa (gestor, admin,
// ERP). Fica no lugar das abas até a pessoa escolher a dela. Quem não troca não entra: "Sair".
export function TrocarSenhaScreen() {
  const { atualizarUsuario, logout } = useAuth();
  const insets = useSafeAreaInsets();
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    setErro(null);
    if (!atual) return setErro('Digite a senha que você recebeu.');
    if (nova.length < 8) return setErro('A senha nova precisa ter pelo menos 8 caracteres.');
    if (nova !== confirmacao) return setErro('As senhas novas não conferem.');

    setEnviando(true);
    try {
      const { usuario } = await trocarSenha({ senha_atual: atual, senha_nova: nova });
      atualizarUsuario(usuario);
    } catch (err) {
      if (axios.isAxiosError<{ errors?: Record<string, string[]> }>(err) && err.response?.status === 422) {
        const erros = err.response.data.errors ?? {};
        setErro(erros.senha_atual?.[0] ?? erros.senha_nova?.[0] ?? 'Confira as senhas e tente de novo.');
      } else if (axios.isAxiosError(err) && !err.response) {
        setErro('Sem conexão. Conecte-se à internet para trocar a senha.');
      } else {
        setErro('Não foi possível trocar a senha. Tente de novo.');
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.conteudo, { paddingTop: insets.top + espaco.xl, paddingBottom: insets.bottom + espaco.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <Image source={require('../../assets/horus-logo.png')} style={styles.logo} resizeMode="contain" accessibilityLabel="Horus" />
        <Text style={styles.titulo}>Crie a sua senha</Text>
        <Text style={styles.texto}>A senha atual foi definida por outra pessoa. Para continuar, escolha uma senha só sua.</Text>

        {erro && (
          <View style={styles.erroBox}>
            <Text style={styles.erroTexto}>{erro}</Text>
          </View>
        )}

        <Text style={styles.label}>Senha que você recebeu</Text>
        <TextInput style={styles.input} value={atual} onChangeText={setAtual} secureTextEntry editable={!enviando} autoCapitalize="none" />
        <Text style={styles.label}>Nova senha</Text>
        <TextInput
          style={styles.input}
          value={nova}
          onChangeText={setNova}
          secureTextEntry
          editable={!enviando}
          autoCapitalize="none"
          placeholder="Mínimo 8 caracteres"
          placeholderTextColor={cores.textoTerciario}
        />
        <Text style={styles.label}>Repita a nova senha</Text>
        <TextInput style={styles.input} value={confirmacao} onChangeText={setConfirmacao} secureTextEntry editable={!enviando} autoCapitalize="none" />

        <Pressable
          style={({ pressed }) => [styles.botao, enviando && styles.botaoDesativado, pressed && styles.pressionado]}
          onPress={() => void salvar()}
          disabled={enviando}
        >
          {enviando ? <ActivityIndicator color={cores.onPrimaria} /> : <Text style={styles.botaoTexto}>Salvar e continuar</Text>}
        </Pressable>

        <Pressable style={styles.link} onPress={() => void logout()} disabled={enviando} hitSlop={8}>
          <Text style={styles.linkTexto}>Sair</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: cores.fundoCard },
  conteudo: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: espaco.xl },
  logo: { width: 200, height: 54, alignSelf: 'center', marginBottom: espaco.xl },
  titulo: { fontSize: 20, fontWeight: '700', color: cores.texto, marginBottom: espaco.sm },
  texto: { fontSize: 15, color: cores.textoSecundario, marginBottom: espaco.lg, lineHeight: 21 },
  erroBox: {
    backgroundColor: cores.acentoClaro,
    borderWidth: 1,
    borderColor: cores.acentoBorda,
    borderRadius: raio.md,
    padding: espaco.md,
    marginBottom: espaco.md,
  },
  erroTexto: { color: cores.acentoTexto, fontSize: 14 },
  label: { fontSize: 14, fontWeight: '600', color: cores.texto, marginBottom: espaco.xs },
  input: {
    borderWidth: 1,
    borderColor: cores.borda,
    borderRadius: raio.md,
    paddingHorizontal: espaco.md,
    minHeight: 48,
    fontSize: 16,
    color: cores.texto,
    marginBottom: espaco.md,
  },
  botao: {
    backgroundColor: cores.primaria,
    borderRadius: raio.md,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: espaco.sm,
  },
  botaoDesativado: { opacity: 0.5 },
  botaoTexto: { ...tipografia.botao, color: cores.onPrimaria, fontSize: 17 },
  pressionado: { opacity: 0.85 },
  link: { alignSelf: 'center', marginTop: espaco.lg, padding: espaco.sm },
  linkTexto: { color: cores.primaria, fontWeight: '600', fontSize: 15 },
});
