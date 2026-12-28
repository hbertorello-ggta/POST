/**
 * Ejecucion de comandos del asistente.
 *
 * El proceso de la API corre como www-data; los comandos heredan ese usuario.
 * Hay sudo sin contrasena para operaciones de deploy (ver README).
 */
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';

const DEFAULT_CWD = '/var/www/post';

function resolveDefaultCwd() {
  return existsSync(DEFAULT_CWD) ? DEFAULT_CWD : process.cwd();
}

function clip(text, maxChars) {
  if (text.length <= maxChars) return text;
  const half = Math.floor(maxChars / 2);
  return text.slice(0, half) + '\n[... ' + (text.length - maxChars) + ' caracteres omitidos ...]\n' + text.slice(-half);
}

/** Ejecuta un comando en bash y devuelve salida, error y codigo. Nunca tira excepcion. */
export function runShell(command, { timeoutMs = 120000, cwd = resolveDefaultCwd(), maxChars = 8000 } = {}) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (code, extra = '') => {
      if (settled) return;
      settled = true;
      resolve({
        command,
        code: code === null ? 124 : code,
        stdout: clip(stdout, maxChars),
        stderr: clip(stderr + extra, maxChars),
        durationMs: Date.now() - startedAt,
      });
    };

    let child;
    try {
      child = spawn('/bin/bash', ['-lc', command], {
        cwd,
        env: { ...process.env, TERM: 'dumb', LANG: 'C.UTF-8', DEBIAN_FRONTEND: 'noninteractive' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      stderr = String(error && error.message ? error.message : error);
      finish(127);
      return;
    }

    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ya termino
      }
      finish(124, '\n[timeout: el comando supero ' + Math.round(timeoutMs / 1000) + 's y fue terminado]');
    }, timeoutMs);

    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => { clearTimeout(timer); stderr += '\n' + String(error.message || error); finish(127); });
    child.on('close', (code) => { clearTimeout(timer); finish(code); });
  });
}
