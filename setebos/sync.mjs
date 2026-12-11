#!/usr/bin/env node
// Sincroniza POST con Setebos: sube el codigo y recompila alla.
//   node setebos/sync.mjs                # install + build + migraciones + restart + health
//   node setebos/sync.mjs --skip-install # no corre pnpm install
//   node setebos/sync.mjs --skip-build   # solo sube archivos y reinicia
//   node setebos/sync.mjs --dry-run      # muestra el plan sin tocar nada
// Sella POST_ENV=prod + version/commit y verifica que /api/health reporte lo mismo.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { run, mustRun, uploadDir, quote, HOST } from './lib.mjs';
import { computeBuildInfo } from '../scripts/build-info.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REMOTE = process.env.SETEBOS_REMOTE_DIR || '/var/www/post';
const SERVICE = process.env.SETEBOS_SERVICE || 'post-api';
const HEALTH = process.env.SETEBOS_HEALTH_URL || 'https://localhost/post/api/health';
const NODE_PATH = 'export PATH=/opt/node20/bin:$PATH';

const argv = process.argv.slice(2);
const has = (name) => argv.includes('--' + name);
const dryRun = has('dry-run');
const skipInstall = has('skip-install');
const skipBuild = has('skip-build');
const noRestart = has('no-restart');
const noGit = has('no-git');
const requireGit = has('require-git');
const messageFlag = argv.indexOf('--message');
const message = messageFlag !== -1 ? argv[messageFlag + 1] : null;

const EXCLUDES = [
  'node_modules', '.git', 'dist', '.tmp', '%TMP%', '.vite',
  '.env', '.env.local', '.env.production', '*.log',
];

const step = (message) => console.log('\n> ' + message);

step('Servidor ' + HOST + ' -> ' + REMOTE);
const probe = await run('hostname; df -h --output=pcent / | tail -1; test -d ' + quote(REMOTE) + ' && echo dir-ok || echo dir-missing');
console.log('  ' + probe.stdout.trim().split('\n').join(' | '));
if (probe.code !== 0) {
  console.error(probe.stderr || 'No pude conectar por SSH. Revisa ~/.ssh/config (alias SETEBOS).');
  process.exit(1);
}

// 1) Git: commit + push (el servidor despliega desde origin)
if (!noGit) {
  step('Git: commit + push');
  const git = (args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  const inside = git(['rev-parse', '--is-inside-work-tree']);
  if (inside.status !== 0) {
    console.log('  (no es un repo git: salto este paso)');
  } else {
    const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).stdout.trim();
    const status = git(['status', '--porcelain']).stdout.trim();
    if (status) {
      if (dryRun) {
        console.log('  DRY RUN: commitearia ' + status.split('\n').length + ' archivo(s) en ' + branch);
      } else {
        git(['add', '-A']);
        const msg = message || 'deploy: ' + new Date().toISOString().slice(0, 16).replace('T', ' ');
        const commit = git(['commit', '-m', msg, '--no-verify']);
        if (commit.status !== 0) {
          console.error((commit.stdout + commit.stderr).trim());
          if (requireGit) process.exit(1);
        } else {
          console.log('  commit: ' + msg);
        }
      }
    } else {
      console.log('  sin cambios locales');
    }
    if (dryRun) {
      console.log('  DRY RUN: push a origin/' + branch);
    } else {
      const push = git(['push', 'origin', branch]);
      if (push.status !== 0) {
        console.error('  push fallo: ' + (push.stderr || push.stdout).trim().split('\n').slice(-3).join(' '));
        if (requireGit) {
          console.error('  --require-git: abordo el deploy.');
          process.exit(1);
        }
        console.log('  sigo igual: el servidor puede quedar con codigo viejo si despliega por git pull.');
      } else {
        console.log('  push ok -> origin/' + branch);
      }
    }
  }
}

// Version que queda sellada en el build de produccion.
const build = computeBuildInfo({ env: 'prod' });
const stamp = 'POST_ENV=prod POST_VERSION=' + quote(build.version) + ' POST_COMMIT=' + quote(build.commit);
step('Version a publicar: v' + build.version + ' (' + build.commit + ')');

step('Subiendo codigo (sin node_modules, dist ni .env)');
if (dryRun) {
  console.log('  DRY RUN: subiria ' + ROOT + ' -> ' + REMOTE);
} else {
  await uploadDir(ROOT, REMOTE, { excludes: EXCLUDES });
  console.log('  codigo actualizado');
}

const commands = [];
if (!skipInstall) commands.push('pnpm install --frozen-lockfile');
if (!skipBuild) commands.push('pnpm run build', 'pnpm run db:migrate');
commands.push('chown -R www-data:www-data ' + REMOTE);
if (!noRestart) commands.push('systemctl restart ' + SERVICE + ' && sleep 2 && systemctl is-active ' + SERVICE);

if (dryRun) {
  step('DRY RUN: comandos remotos');
  for (const command of commands) console.log('  ' + command);
  process.exit(0);
}

step('Recompilando en el servidor');
const remote = ['set -e', NODE_PATH, 'export ' + stamp, 'cd ' + REMOTE, ...commands].join('\n');
const remoteRun = await run('bash -s', { input: remote });
const tail = (remoteRun.stdout + remoteRun.stderr).trim().split('\n').slice(-25).join('\n');
console.log(tail.split('\n').map((line) => '  ' + line).join('\n'));
if (remoteRun.code !== 0) {
  console.error('\nFallo el deploy (codigo ' + remoteRun.code + '). Revisa el log de arriba.');
  process.exit(remoteRun.code || 1);
}

step('Verificando version en produccion');
const health = await run('curl -sk -m 10 -w "\\n%{http_code}" ' + HEALTH);
const healthRaw = health.stdout.trim();
console.log('  ' + healthRaw);
const cut = healthRaw.lastIndexOf('\n');
const body = cut === -1 ? healthRaw : healthRaw.slice(0, cut);
const code = cut === -1 ? '' : healthRaw.slice(cut + 1).trim();
if (code !== '200') {
  console.error('  La API no responde 200. Revisa: journalctl -u ' + SERVICE + ' -n 40 --no-pager');
  process.exit(1);
}

let reported = null;
try { reported = JSON.parse(body).build ?? null; } catch { /* respuesta no JSON */ }
if (!reported) {
  console.warn('  Sin datos de build en /api/health: puede ser una version vieja del servidor.');
} else if (reported.version !== build.version || (reported.commit !== 'unknown' && reported.commit !== build.commit)) {
  console.error('  Version publicada ' + reported.version + ' (' + reported.commit + ') no coincide con la local ' +
    build.version + ' (' + build.commit + ').');
  process.exit(1);
} else {
  console.log('  Confirmado: v' + reported.version + ' (' + reported.commit + ') en ' + reported.env);
}

const logs = await run('journalctl -u ' + SERVICE + ' -n 5 --no-pager -o cat');
console.log(logs.stdout.trim().split('\n').map((line) => '  ' + line).join('\n'));
step('Listo: https://setebos/post/');
