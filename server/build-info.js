// Datos del build que se esta ejecutando. Lee build-info.json (lo genera
// scripts/build-info.mjs antes de cada build) y cae a variables de entorno.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let cached = null;

export function loadBuildInfo() {
  if (cached) return cached;
  let file = {};
  try {
    file = JSON.parse(readFileSync(resolve(ROOT, 'build-info.json'), 'utf8'));
  } catch {
    // sin archivo: build viejo o arranque desde otro directorio
  }
  cached = {
    version: process.env.POST_VERSION || file.version || '0.0.0',
    commit: process.env.POST_COMMIT || file.commit || 'unknown',
    env: process.env.POST_ENV || file.env || 'qas',
    dirty: file.dirty ?? false,
    builtAt: file.builtAt ?? null,
  };
  return cached;
}
