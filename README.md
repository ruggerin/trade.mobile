# Horus — App Mobile

App do promotor (Expo SDK 57 / React Native). Pacote Android e bundle iOS: `com.prossigatec.horus`.

## Pré-requisitos

- Node 22 e `npm ci` na raiz deste projeto
- Para compilar Android no PC: JDK 17 e Android SDK (`ANDROID_HOME` definido, ou `android/local.properties` com `sdk.dir=...`)
- Para builds na nuvem: conta Expo com acesso ao projeto (`npx eas-cli login`)

## Endereço da API

O app lê `EXPO_PUBLIC_API_URL`. A URL entra no código **na hora de compilar**: trocou a URL, precisa compilar de novo.

- Desenvolvimento e build local: vem do `.env`
- Builds no EAS: vem do `env` do perfil no `eas.json` (`production` aponta pra `https://api.horuspdv.com.br/api`, `homolog` pra homologação) ou, no `preview`, das variáveis do ambiente `preview` no expo.dev (OTA: `--environment preview`)

O `app.config.js` recusa misturar: o app de produção não compila com a URL de homologação, e o Horus HML não compila com outra URL.

## Desenvolvimento

```bash
npx expo start          # abre o QR code pro Expo Go
npm test                # testes (Jest)
npx tsc --noEmit        # checagem de tipos
```

No Expo Go algumas partes nativas ficam desligadas (atestação do aparelho, pinning). Para testar o app completo, gere um APK.

## Gerar APK no PC (build local)

1. Recrie a pasta `android` (necessário sempre que mudar `app.json`, plugins em `plugins/` ou dependências nativas):

   ```bash
   npx expo prebuild -p android --clean
   ```

   O `--clean` apaga e recria `android/`. Alterações feitas à mão lá dentro se perdem.

2. Compile:

   ```bash
   cd android
   ./gradlew assembleRelease      # PowerShell: .\gradlew assembleRelease
   ```

3. O APK sai em `android/app/build/outputs/apk/release/app-release.apk`. Para instalar no celular conectado por USB:

   ```bash
   adb install -r android/app/build/outputs/apk/release/app-release.apk
   ```

O build local é assinado com a chave de **debug**, diferente da chave do EAS. Se o celular tiver um APK vindo do EAS, desinstale antes, senão a instalação falha por conflito de assinatura.

A primeira compilação demora; as seguintes usam cache.

## Gerar no Expo (EAS Build, na nuvem)

| Perfil | Saída | Uso |
|---|---|---|
| `preview` | APK | Instalar direto no celular para testar |
| `production` | AAB | Enviar para o Google Play |
| `homolog` | APK | App **Horus HML**, só para a homologação (abaixo) |
| `development` | APK com dev client | Desenvolvimento com módulos nativos |

```bash
# APK para teste
npx eas-cli build -p android --profile preview

# Release para a loja (versionCode sobe sozinho)
npx eas-cli build -p android --profile production
```

Ao terminar, o link do APK/AAB aparece no terminal e em expo.dev → projeto `pdv-app-mobile` → Builds. O APK do `preview` pode ser instalado abrindo o link no próprio celular.

O EAS assina com a chave guardada nos servidores do Expo, a mesma para todos os perfis.

### Enviar para o Google Play

```bash
npx eas-cli submit -p android --profile production --latest
```

Vai para a trilha de **teste interno** (configurado em `eas.json`). Requisitos:

- O primeiro envio de um app novo tem que ser feito à mão no Play Console (Testes → Teste interno → Criar nova versão, subindo o `.aab`).
- Para o `submit` funcionar, cadastre uma vez a chave JSON de uma conta de serviço do Google com acesso ao app no Play Console: expo.dev → Credentials → Android, ou `npx eas-cli credentials`.

## App de homologação (Horus HML)

Um segundo app, para a equipe e os clientes validarem entregas sem tocar na produção (chamado #43):

- Pacote `com.prossigatec.horus.homolog`, nome "Horus HML", ícone escuro com "HML".
- Instala **ao lado** do Horus. Cada app tem a sua sessão, a sua fila de envio, o seu cache e o seu token de push: um registro feito na homologação nunca vai para a produção, e a homologação não manda notificação para quem usa a produção.
- Fala só com `https://homolog-api.horuspdv.com.br/api`.
- Distribuição **só interna**: link do APK do EAS. Nunca vai para a loja (o perfil `homolog` não tem `submit`).

A variante sai de `APP_VARIANT=homolog`, lido pelo `app.config.js` em cima do `app.json`.

O `.env` versionado fixa a `EXPO_PUBLIC_API_URL` da `trade-teste-api`, e no servidor do EAS ele passa por cima do `env` do perfil (o `app.config.js` recusava o build do HML; sem a trava, o APK falaria com o teste). Por isso o `.easignore` tira o `.env` do upload e cada perfil traz a sua URL no `eas.json` (o `preview` com a mesma URL do `.env`). O `.env` continua valendo para o Expo local e para o `eas update`, que rodam nesta máquina. **OTA:** o `.easignore` entra no fingerprint; para publicar na 1.4.x, além do `eas.json` de 00dbb10, tire o `.easignore` do lugar durante o `ota:preview` (com ele o android dá e9215020; sem ele, 2dc0cd03).

### Gerar e distribuir

```bash
npx eas-cli build -p android --profile homolog
```

Mande o link do APK que aparece no fim (ou em expo.dev → Builds) para quem vai testar; a pessoa abre no celular e instala. Não precisa desinstalar o Horus.

### OTA para o Horus HML

O OTA vai pelo canal `homolog` e precisa das mesmas variáveis do build (sem elas o `app.config.js` recusa, ou o update não casa com o app):

```bash
# PowerShell
$env:APP_VARIANT="homolog"; $env:EXPO_PUBLIC_API_URL="https://homolog-api.horuspdv.com.br/api"; $env:EXPO_PUBLIC_SENTRY_ENV="homologacao"
npx eas-cli update --channel homolog --message "..."
```

### Configuração única (antes do primeiro build)

1. **Firebase (push no Android):** no projeto do Firebase, adicione um app Android com o pacote `com.prossigatec.horus.homolog`, baixe o `google-services.json` novo (ele traz os dois pacotes) e substitua o deste repositório. Sem isso o build do Android falha com "No matching client found for package name".
2. **Credenciais no EAS:** no primeiro `build --profile homolog` o EAS cria a chave de assinatura do pacote novo. Depois, em expo.dev → Credentials → Android → `com.prossigatec.horus.homolog`, suba a mesma chave FCM V1 (conta de serviço) que o pacote de produção usa, para o push funcionar.
3. **API de homologação (`.env`):**
   - `PLAY_INTEGRITY_PACOTE=com.prossigatec.horus.homolog` e `APP_ATTEST_BUNDLE_ID=com.prossigatec.horus.homolog`
   - `ATESTACAO_OBRIGATORIA=false`: o APK interno não vem da Play Store e não passa na Play Integrity.

## Problemas conhecidos

- **Erro de `sourcesJar` / `generatePackagesList` no Gradle 9:** resolvido pelo plugin `plugins/withExpoSourcesJarFix.js`, que já está no `app.json`. Se aparecer de novo, rode o `prebuild --clean`.
