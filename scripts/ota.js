#!/usr/bin/env node
/* eslint-disable no-console */
// Publica um update OTA (docs/107 §4.8): `eas update` no canal/ambiente certo e, em seguida, os source
// maps da pasta `dist` pro Sentry. Script Node em vez de `&&` no package.json porque o `--message`
// passado com `npm run ota:production -- --message "..."` iria pro ÚLTIMO comando da cadeia, não pro eas.
//
// Uso:
//   npm run ota:production -- --message "Corrige filtro da agenda"
//
// `ota:preview` faz o mesmo (nome antigo). Os nomes dos scripts no package.json ficam como estão porque
// o package.json entra no fingerprint: mudar lá trocaria o runtime e o OTA não chegaria ao APK 1.4.0.
//
// Produção sai no canal `preview`: é o canal que os APKs instalados escutam (1.4.0 e 1.3.x). Mudar o
// nome do canal deixaria todo mundo sem atualização até reinstalar. Sem rollout: os APKs não vêm da loja.
// Qualquer outro argumento (ex.: --platform android) é repassado ao eas.

const { spawnSync } = require('node:child_process');

const CANAL_DOS_APKS = 'preview';
if (process.argv[2] !== 'production' && process.argv[2] !== 'preview') {
  console.error('Uso: node scripts/ota.js production --message "..." [args do eas]');
  process.exit(1);
}

const argsEas = process.argv.slice(3);

if (!argsEas.includes('--message') && !argsEas.some((a) => a.startsWith('--message='))) {
  console.error('Informe --message "o que mudou" — é o que aparece no eas update:list e no suporte.');
  process.exit(1);
}

const args = ['eas-cli', 'update', '--branch', CANAL_DOS_APKS, '--environment', CANAL_DOS_APKS, ...argsEas];

function rodar(comando, parametros) {
  console.log(`\n> ${comando} ${parametros.join(' ')}\n`);
  // No Windows o npx precisa de shell, e o shell quebra argumento com espaço (a --message) em vários:
  // aspas em volta de quem tem espaço.
  const windows = process.platform === 'win32';
  const args = windows ? parametros.map((a) => (/\s/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)) : parametros;
  const r = spawnSync(comando, args, { stdio: 'inherit', shell: windows });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

rodar('npx', args);

// Sem o token o upload falha e o update já foi: avisa em vez de esconder (os erros do update chegariam
// ilegíveis no Sentry, docs/107 §4.7).
if (!process.env.SENTRY_AUTH_TOKEN) {
  console.warn('\nSENTRY_AUTH_TOKEN não definido: source maps NÃO enviados. Defina e rode `npx sentry-expo-upload-sourcemaps dist`.');
  process.exit(0);
}
rodar('npx', ['sentry-expo-upload-sourcemaps', 'dist']);
