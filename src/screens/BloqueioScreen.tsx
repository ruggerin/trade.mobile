import * as Updates from 'expo-updates';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/base/Texto';
import { atualizacaoDisponivelNoBuild, baixarAtualizacaoSeHouver } from '../lib/atualizacao';
import { useAuth } from '../lib/auth/AuthContext';
import { contarPendenciasEnvio } from '../lib/filaEnvio';
import { VERSAO_APP } from '../lib/versao';
import { consultarVersaoMinima } from '../lib/api/versaoMinima';
import { tentarAtualizarPorOta, useVersaoMinima, versaoLiberadaPeloServidor } from '../lib/versaoMinima';
import { cores, espaco, raio, tipografia } from '../theme';

// Telas que seguram o app antes das abas (docs/67): versão abaixo da mínima (426) e sessão
// esperando a biometria do aparelho.

/**
 * "Atualize o Horus" (docs/67 Fase 2, docs/201). A API disse que esta versão está abaixo da mínima.
 * Primeiro tenta o OTA sozinho (baixa e recarrega: a tela já parou tudo, não há visita nem formulário
 * para perder). Sem OTA para este APK (instalação antiga, de outro runtime), sobra a instrução de
 * reinstalar. Nada local é apagado: a fila de envio continua guardada e vai depois de atualizar.
 */
export function AtualizarAppScreen() {
  const { usuario, liberarAppDesatualizado } = useAuth();
  const { minima, motivo } = useVersaoMinima();
  const [etapa, setEtapa] = useState<'PROCURANDO' | 'RECARREGANDO' | 'INSTRUCAO'>('PROCURANDO');
  const [pendentes, setPendentes] = useState<number | null>(null);

  async function tentar() {
    setEtapa('PROCURANDO');
    // A mínima pode ter baixado depois que travou (gestor corrigiu): pergunta antes de exigir o OTA.
    if (await versaoLiberadaPeloServidor(consultarVersaoMinima, VERSAO_APP)) {
      liberarAppDesatualizado();
      return;
    }
    const resultado = await tentarAtualizarPorOta({
      otaNoBuild: atualizacaoDisponivelNoBuild,
      baixarOta: baixarAtualizacaoSeHouver,
      recarregar: () => Updates.reloadAsync(),
    });
    setEtapa(resultado === 'RECARREGANDO' ? 'RECARREGANDO' : 'INSTRUCAO');
  }

  useEffect(() => {
    void tentar();
  }, []);

  useEffect(() => {
    if (!usuario) return;
    void contarPendenciasEnvio(usuario.id).then(setPendentes).catch(() => setPendentes(null));
  }, [usuario?.id]);

  return (
    <View style={styles.container}>
      <Image source={require('../../assets/horus-logo.png')} style={styles.logo} resizeMode="contain" />
      <Text style={styles.titulo}>Atualize o Horus</Text>
      {etapa === 'INSTRUCAO' ? (
        <>
          <Text style={styles.texto}>
            {motivo ?? 'Esta versão do app não é mais aceita.'}
            {minima ? ` Versão mínima: ${minima}. Este celular está com a ${VERSAO_APP}.` : ''}
          </Text>
          <Text style={styles.texto}>
            Instale a versão nova pelo link que o seu gestor enviou (ou pela loja de aplicativos) e entre de novo. Não
            precisa desinstalar antes.
          </Text>
          <View style={styles.caixaGuardado}>
            <Text style={styles.textoGuardado}>{textoGuardadoNoCelular(pendentes)}</Text>
          </View>
          <Pressable style={({ pressed }) => [styles.botao, pressed && styles.pressionado]} onPress={() => void tentar()}>
            <Text style={styles.botaoTexto}>Procurar atualização de novo</Text>
          </Pressable>
        </>
      ) : (
        <>
          <ActivityIndicator size="large" color={cores.primaria} style={styles.carregando} />
          <Text style={styles.texto}>
            {etapa === 'RECARREGANDO' ? 'Atualização baixada. Abrindo a versão nova...' : 'Procurando a atualização...'}
          </Text>
        </>
      )}
    </View>
  );
}

/**
 * Quanto está guardado para enviar. contarPendenciasEnvio soma tudo da fila (visitas, pedidos, não
 * vendas, clientes novos, correções de localização, comunicados, notificações, material, movimentos e
 * reposições): o texto fala em "itens para enviar", não em visitas.
 */
export function textoGuardadoNoCelular(pendentes: number | null): string {
  if (!pendentes) return 'Nada do que está guardado neste celular foi apagado: o que faltar enviar vai depois de atualizar.';
  const quanto = pendentes === 1 ? '1 item para enviar está guardado' : `${pendentes} itens para enviar estão guardados`;
  return `${quanto} neste celular (visitas, pedidos e outros registros). Nada foi apagado: o envio continua depois de atualizar.`;
}

export function DesbloqueioScreen() {
  const { desbloquearComBiometria, logout } = useAuth();

  useEffect(() => {
    void desbloquearComBiometria();
    // Só pede uma vez ao abrir; depois o botão tenta de novo.
  }, []);

  return (
    <View style={styles.container}>
      <Image source={require('../../assets/horus-logo.png')} style={styles.logo} resizeMode="contain" />
      <Text style={styles.titulo}>App bloqueado</Text>
      <Text style={styles.texto}>Use sua biometria para continuar.</Text>
      <Pressable style={({ pressed }) => [styles.botao, pressed && styles.pressionado]} onPress={() => void desbloquearComBiometria()}>
        <Text style={styles.botaoTexto}>Usar biometria</Text>
      </Pressable>
      <Pressable style={styles.link} onPress={() => void logout()} hitSlop={8}>
        <Text style={styles.linkTexto}>Entrar com e-mail e senha</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: cores.fundoCard,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaco.xl,
  },
  // Logo horizontal da marca (assets/horus-logo.png): canvas 1600 x 428, desenho 4,89:1 com margem
  // (ocupa ~94% da largura e ~70% da altura). Caixa maior que a do logo antigo para manter a altura.
  logo: {
    width: 224,
    height: 60,
    marginBottom: espaco.xl,
  },
  titulo: {
    fontSize: 20,
    fontWeight: '700',
    color: cores.texto,
    marginBottom: espaco.sm,
    textAlign: 'center',
  },
  texto: {
    fontSize: 15,
    color: cores.textoSecundario,
    textAlign: 'center',
    marginBottom: espaco.xl,
  },
  botao: {
    backgroundColor: cores.primaria,
    borderRadius: raio.md,
    minHeight: 52,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressionado: {
    opacity: 0.85,
  },
  botaoTexto: {
    ...tipografia.botao,
    color: cores.onPrimaria,
    fontSize: 17,
  },
  link: {
    marginTop: espaco.lg,
  },
  carregando: {
    marginBottom: espaco.lg,
  },
  caixaGuardado: {
    alignSelf: 'stretch',
    backgroundColor: cores.fundo,
    borderColor: cores.borda,
    borderWidth: 1,
    borderRadius: raio.md,
    padding: espaco.md,
    marginBottom: espaco.xl,
  },
  textoGuardado: {
    fontSize: 14,
    color: cores.texto,
    textAlign: 'center',
  },
  linkTexto: {
    color: cores.primaria,
    fontWeight: '600',
    fontSize: 14,
  },
});
