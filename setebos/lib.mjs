// Conexion SSH a Setebos (sin dependencias: usa el cliente OpenSSH).
// El host sale del alias SETEBOS de ~/.ssh/config.
import { spawn } from 'node:child_process';

export const HOST = process.env.SETEBOS_SSH_HOST || 'SETEBOS';

/** Ejecuta un comando remoto. Devuelve { code, stdout, stderr }. */
export function run(command, { input, timeout = 600000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', HOST, command], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), timeout);
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
    child.stdin.end(input || undefined);
  });
}

/** Igual que run() pero tira error si el comando remoto falla. */
export async function mustRun(command, options) {
  const result = await run(command, options);
  if (result.code !== 0) {
    throw new Error('Fallo remoto (' + result.code + '): ' + command.split('\n')[0] + '\n' + (result.stderr || result.stdout).slice(-2000));
  }
  return result;
}

/** Escapa un valor para usarlo como argumento del shell remoto. */
export function quote(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'";
}

/** Sube un directorio local a uno remoto usando tar por el stdin de ssh. */
export async function uploadDir(localDir, remoteDir, { excludes = [], extraArgs = [] } = {}) {
  const args = ['-czf', '-', '-C', localDir];
  for (const pattern of excludes) args.push('--exclude', pattern);
  args.push(...extraArgs, '.');

  const tar = spawn('tar', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const ssh = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', HOST,
    'mkdir -p ' + quote(remoteDir) + ' && tar -xzf - -C ' + quote(remoteDir)], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  tar.stdout.pipe(ssh.stdin);

  let stderr = '';
  tar.stderr.on('data', (chunk) => { stderr += chunk; });
  ssh.stderr.on('data', (chunk) => { stderr += chunk; });

  const tarCode = await new Promise((resolve) => tar.on('close', resolve));
  const sshCode = await new Promise((resolve) => ssh.on('close', resolve));

  if (tarCode !== 0 || sshCode !== 0) {
    throw new Error('Fallo al subir ' + localDir + ' -> ' + remoteDir + '\n' + stderr.slice(-2000));
  }
}
