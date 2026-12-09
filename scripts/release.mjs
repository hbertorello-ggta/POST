#!/usr/bin/env node
// Sube la version semver, crea el commit de release y el tag vX.Y.Z.
//   pnpm release patch      # 1.0.0 -> 1.0.1
//   pnpm release minor      # 1.0.1 -> 1.1.0
//   pnpm release major      # 1.1.0 -> 2.0.0
//   pnpm release patch --no-push --dry-run
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PKG = resolve(ROOT, 'package.json');
const args = process.argv.slice(2);
const bump = args.find((a) => ['patch', 'minor', 'major'].includes(a));
const dryRun = args.includes('--dry-run');
const noPush = args.includes('--no-push');

if (!bump) {
  console.error('Uso: pnpm release <patch|minor|major> [--no-push] [--dry-run]');
  process.exit(1);
}

const git = (...gitArgs) => spawnSync('git', gitArgs, { cwd: ROOT, encoding: 'utf8' });
const pkg = JSON.parse(readFileSync(PKG, 'utf8'));
const [major, minor, patch] = String(pkg.version || '0.0.0').split('.').map(Number);
const next =
  bump === 'major' ? major + 1 + '.0.0' : bump === 'minor' ? major + '.' + (minor + 1) + '.0' : major + '.' + minor + '.' + (patch + 1);
const tag = 'v' + next;

if (dryRun) {
  console.log('DRY RUN: ' + pkg.version + ' -> ' + next + ' (tag ' + tag + ')');
  process.exit(0);
}

pkg.version = next;
writeFileSync(PKG, JSON.stringify(pkg, null, 2) + '\n');

const info = spawnSync(process.execPath, [resolve(ROOT, 'scripts/build-info.mjs')], {
  cwd: ROOT,
  encoding: 'utf8',
  env: { ...process.env, POST_VERSION: next },
});
if (info.status !== 0) {
  console.error((info.stdout + info.stderr).trim());
  process.exit(1);
}

const steps = [
  ['add', 'package.json'],
  ['commit', '-m', 'chore(release): ' + tag, '--no-verify'],
  ['tag', '-a', tag, '-m', 'POST ' + tag],
];
for (const step of steps) {
  const result = git(...step);
  if (result.status !== 0) {
    console.error(('git ' + step[0] + ': ' + (result.stdout + result.stderr)).trim());
    process.exit(1);
  }
}

if (!noPush) {
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD').stdout.trim() || 'main';
  for (const pushArgs of [['push', 'origin', branch], ['push', 'origin', tag]]) {
    const result = git(...pushArgs);
    if (result.status !== 0) {
      console.error(('git ' + pushArgs.join(' ') + ': ' + (result.stdout + result.stderr)).trim());
      process.exit(1);
    }
  }
}

console.log('release ' + tag + ' listo' + (noPush ? ' (sin push)' : ' y pusheado'));
