import NetInfo from '@react-native-community/netinfo';
import { focusManager, onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ComSeloAmbiente } from './src/components/SeloAmbiente';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { TelaErro } from './src/components/TelaErro';
import { useBaixarAtualizacao } from './src/lib/atualizacao';
import { consultarVersaoMinima } from './src/lib/api/versaoMinima';
import { useConferirVersaoMinima } from './src/lib/versaoMinima';
import { useFonteTexto } from './src/lib/useFonteTexto';
import { cores } from './src/theme';
import { instalarTratadorGlobalDeErros } from './src/lib/crashHandler';
import { registrarEvento } from './src/lib/diario';
import { redeEstaRuim } from './src/lib/qualidadeRede';
import { reportarErro } from './src/lib/sentry';
// Efeito colateral proposital: registra a tarefa de rastreamento em segundo plano (defineTask) já
// na inicialização do módulo, antes de qualquer tela — o SO pode acordar o app só pra rodá-la.
import './src/lib/rastreamento';
import { iniciarPinning } from './src/lib/seguranca/pinning';

// Certificate pinning (docs/67 Fase 3) — no carregamento do módulo, antes da primeira requisição,
// inclusive quando o SO acorda o app só pra tarefa de rastreamento. Desligado sem hashes no build.
void iniciarPinning().catch((err) => {
  if (__DEV__) console.log('[pinning] não iniciou', err);
});
import { AuthProvider } from './src/lib/auth/AuthContext';
import { RootNavigator } from './src/navigation/RootNavigator';

// No React Native o React Query não sabe sozinho quando o app volta pro primeiro plano nem quando
// a rede volta (na web ele usa o foco da janela/eventos do navegador) — sem isso, uma lista (ex.:
// Lojas) era buscada uma vez e ficava velha até fechar e abrir o app. Com isso, voltar do
// background ou reconectar refaz as consultas ativas que estão "velhas" (staleTime padrão 0).
// Padrão da própria documentação do TanStack Query pra React Native.
focusManager.setEventListener((definirFoco) => {
  const subscription = AppState.addEventListener('change', (estado) => {
    if (Platform.OS !== 'web') definirFoco(estado === 'active');
  });
  return () => subscription.remove();
});
onlineManager.setEventListener((definirOnline) =>
  NetInfo.addEventListener((estado) => {
    definirOnline(Boolean(estado.isConnected && estado.isInternetReachable !== false));
  }),
);

// Sem internet nada pode ficar girando (docs/122 §1.1). No modo padrão ('online') a consulta sem
// dado na memória ficava PAUSADA enquanto o aparelho estivesse offline: nem erro, nem cache — a
// função de lib/api, que sabe responder pelo SQLite, nem era chamada. 'offlineFirst' sempre roda a
// função uma vez (ela lê o cache ou dá erro de rede); só a nova tentativa espera a rede voltar.
// Nova tentativa só com rede boa: com a rede ruim ou ausente, mais 8 s de espera não ajudam.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: 'offlineFirst',
      retry: (falhas) => falhas < 1 && onlineManager.isOnline() && !redeEstaRuim(),
    },
    mutations: {
      networkMode: 'offlineFirst',
    },
  },
});

export default function App() {
  // Erro fora do ciclo de render (useEffect, callback, módulo nativo) — o ErrorBoundary abaixo
  // não enxerga isso, só cobre erro de render. Ver lib/crashHandler.ts pro porquê disso importar
  // de verdade em build de produção/preview (sem isso, o app fecha sem nenhuma mensagem).
  const [erroFatal, setErroFatal] = useState<unknown>(null);

  // Fonte do texto (theme/fonte.ts, R9): segura a 1ª tela até a fonte carregar (no máx. 1,5 s;
  // falhou ou demorou, segue na fonte do sistema).
  const fontePronta = useFonteTexto();

  // OTA (docs/107): baixa o update ao voltar pro primeiro plano; aplica só no próximo cold start.
  useBaixarAtualizacao();

  // Versão mínima (docs/201): pergunta ao abrir e ao voltar; abaixo dela o app mostra "Atualize o
  // Horus" (via apiClient → AuthContext). Sem internet não trava.
  useConferirVersaoMinima(consultarVersaoMinima);

  // Diário (docs/112): minimizou / voltou.
  useEffect(() => {
    const assinatura = AppState.addEventListener('change', (estado) => {
      if (estado === 'background') registrarEvento('app_segundo_plano');
      else if (estado === 'active') registrarEvento('app_primeiro_plano');
    });
    return () => assinatura.remove();
  }, []);

  useEffect(() => {
    instalarTratadorGlobalDeErros((erro) => {
      // O tratador do app substitui o do React Native (e o do Sentry): reporta aqui, explicitamente.
      reportarErro(erro, 'erro_global', true);
      setErroFatal(erro);
    });
  }, []);

  if (erroFatal) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <TelaErro erro={erroFatal} onTentarNovamente={() => setErroFatal(null)} />
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }

  // Mesmo fundo da SplashScreen enquanto a fonte carrega (fração de segundo, sem texto na tela).
  if (!fontePronta) return <View style={{ flex: 1, backgroundColor: cores.fundoCard }} />;

  return (
    // Exigido pelo react-native-gesture-handler pra qualquer gesto (pinch-to-zoom do
    // PlanogramaDetalheScreen) funcionar — precisa envolver a árvore inteira, não só a tela que
    // usa o gesto.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ErrorBoundary>
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              {/* Faixa de HOMOLOGAÇÃO fora de produção (chamado #42). */}
              <ComSeloAmbiente>
                <RootNavigator />
              </ComSeloAmbiente>
              {/* App é sempre claro: "auto" seguia o modo escuro do sistema e deixava ícones brancos no fundo claro (docs/75 item 1). */}
              <StatusBar style="dark" />
            </AuthProvider>
          </QueryClientProvider>
        </SafeAreaProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}
