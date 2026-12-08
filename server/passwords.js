import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);

// Parametros de scrypt (N=2^14, r=8, p=1). Se guardan en el hash para poder
// migrar de parametros sin invalidar las claves existentes.
const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 64;
const MAXMEM = 64 * 1024 * 1024;

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 200;

/** Devuelve un hash autocontenido con formato scrypt$N$r$p$salt$hash. */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scrypt(String(password), salt, KEYLEN, { N, r: R, p: P, maxmem: MAXMEM });
  return ['scrypt', N, R, P, salt.toString('base64'), Buffer.from(derived).toString('base64')].join('$');
}

/** Compara en tiempo constante. Nunca lanza: un hash corrupto equivale a clave invalida. */
export async function verifyPassword(password, stored) {
  if (typeof stored !== 'string' || !stored.startsWith('scrypt$')) return false;
  const parts = stored.split('$');
  if (parts.length !== 6) return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p)) return false;
  try {
    const salt = Buffer.from(parts[4], 'base64');
    const expected = Buffer.from(parts[5], 'base64');
    if (!salt.length || !expected.length) return false;
    const derived = Buffer.from(await scrypt(String(password), salt, expected.length, { N: n, r, p, maxmem: MAXMEM }));
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** Validacion minima de claves para alta/reset. Mensajes en espanol y sin filtrar datos. */
export function validatePassword(password) {
  if (typeof password !== 'string') return 'La clave es obligatoria';
  if (password.length < MIN_PASSWORD_LENGTH) return 'La clave debe tener al menos ' + MIN_PASSWORD_LENGTH + ' caracteres';
  if (password.length > MAX_PASSWORD_LENGTH) return 'La clave es demasiado larga';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'La clave debe combinar letras y numeros';
  return null;
}

/** Hash aleatorio para igualar tiempos cuando el usuario no existe (anti-enumeracion). */
export async function dummyVerify(password) {
  await verifyPassword(password, 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAA==');
  return false;
}
