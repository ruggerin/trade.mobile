// Variantes do app (chamado #43). O app.json é o app de produção. Com APP_VARIANT=homolog, sai o
// "Horus HML": outro pacote (instala ao lado do Horus), outro ícone, só para a API de homologação.
// Cada app guarda a sua sessão, a sua fila de envio e o seu token de push, então os ambientes
// nunca se misturam. O build de homologação é distribuído só internamente, nunca na loja.

const HOMOLOG = process.env.APP_VARIANT === 'homolog';
const PACOTE_HOMOLOG = 'com.prossigatec.horus.homolog';

// A URL da API entra no código na hora de compilar (e de publicar OTA). Trava os dois sentidos:
// o app de produção nunca aponta para a homologação, e o HML nunca aponta para outra API.
function conferirApi() {
  const url = process.env.EXPO_PUBLIC_API_URL ?? '';
  const urlHomolog = url.includes('homolog');
  if (!HOMOLOG && urlHomolog) {
    throw new Error(`EXPO_PUBLIC_API_URL (${url}) é de homologação, mas APP_VARIANT não é "homolog". Use o perfil homolog.`);
  }
  if (HOMOLOG && !urlHomolog) {
    throw new Error(`APP_VARIANT=homolog exige a API de homologação em EXPO_PUBLIC_API_URL (veio "${url}").`);
  }
}

module.exports = ({ config }) => {
  conferirApi();
  if (!HOMOLOG) return config;

  const { backgroundImage: _fundoProducao, ...adaptiveIcon } = config.android.adaptiveIcon;
  return {
    ...config,
    name: 'Horus HML',
    icon: './assets/homolog/icon.png',
    ios: { ...config.ios, bundleIdentifier: PACOTE_HOMOLOG },
    android: {
      ...config.android,
      package: PACOTE_HOMOLOG,
      // Firebase do HML: o arquivo da raiz só conhece o pacote de produção. Fica separado para não
      // mudar o fingerprint do app de produção (o runtime dos OTAs do preview).
      googleServicesFile: './assets/homolog/google-services.json',
      adaptiveIcon: {
        ...adaptiveIcon,
        backgroundColor: '#111827',
        foregroundImage: './assets/homolog/android-icon-foreground.png',
      },
    },
  };
};
