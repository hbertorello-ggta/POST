#!/usr/bin/env node
// Sella el build con version, commit y entorno.
//   node scripts/build-info.mjs               # entorno por defecto (qas)
//   node scripts/build-info.mjs --env prod    # fuerza entorno prod
// Genera build-info.json en la raiz. Lo consumen vite.config.ts y server/app.js.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const BUILD_INFO_FILE = resolve(ROOT, 'build-info.json');

const git = (args) => {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

export function computeBuildInfo({ env } = {}) {
  const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
  return {
    version: process.env.POST_VERSION || pkg.version || '0.0.0',
    commit: process.env.POST_COMMIT || git(['rev-parse', '--short=7', 'HEAD']) || 'unknown',
    branch: process.env.POST_BRANCH || git(['rev-parse', '--abbrev-ref', 'HEAD']) || 'unknown',
    dirty: Boolean(git(['status', '--porcelain'])),
    env: env || process.env.POST_ENV || (process.env.NODE_ENV === 'production' ? 'prod' : 'qas'),
    builtAt: new Date().toISOString(),
  };
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--env');
  const info = computeBuildInfo({ env: at !== -1 ? args[at + 1] : undefined });
  writeFileSync(BUILD_INFO_FILE, JSON.stringify(info, null, 2) + '\n');
  console.log('build-info: v' + info.version + ' (' + info.commit + (info.dirty ? ', dirty' : '') + ') env=' + info.env);
}
