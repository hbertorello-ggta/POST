#!/usr/bin/env node
// Diagnostico rapido de POST en Setebos.
import { run, HOST } from './lib.mjs';

const REMOTE = process.env.SETEBOS_REMOTE_DIR || '/var/www/post';
const SERVICE = process.env.SETEBOS_SERVICE || 'post-api';

const checks = [
  ['conexion', 'hostname'],
  ['disco', 'df -h --output=target,pcent,avail / | tail -1'],
  ['postgres', 'systemctl is-active postgresql'],
  ['servicio', 'systemctl is-active ' + SERVICE],
  ['puerto api', 'ss -tlnp | grep -c 127.0.0.1:4000'],
  ['nginx', 'nginx -t 2>&1 | tail -1'],
  ['health', 'curl -sk -m 10 -w " (\%{http_code})" https://localhost/post/api/health'],
  ['sitio', 'curl -sk -o /dev/null -w "\%{http_code}" https://localhost/post/'],
  ['dist', 'ls ' + REMOTE + '/dist/index.html >/dev/null 2>&1 && echo presente || echo faltante'],
  ['errores 1h', 'journalctl -u ' + SERVICE + ' --since "-1h" -p err --no-pager -q | wc -l'],
];

console.log('POST en ' + HOST + '\n');
for (const [label, command] of checks) {
  const { code, stdout, stderr } = await run(command);
  const value = (stdout || stderr).trim().replace(/\n+/g, ' | ');
  console.log((code === 0 ? 'ok   ' : 'FALLA') + '  ' + label.padEnd(13) + value);
}
