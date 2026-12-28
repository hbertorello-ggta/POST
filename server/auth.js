import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { PERMISSION_CODES } from './permissions.js';

export const SESSION_COOKIE = 'post_session';
export const CSRF_HEADER = 'x-csrf-token';

const hashToken = (value) => createHash('sha256').update(String(value)).digest('hex');

export function parseCookies(header = '') {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const name = part.slice(0, idx).trim();
    if (!name) continue;
    try {
      out[name] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      out[name] = part.slice(idx + 1).trim();
    }
  }
  return out;
}

export function serializeCookie(name, value, options = {}) {
  const parts = [name + '=' + encodeURIComponent(value)];
  if (options.maxAge !== undefined) parts.push('Max-Age=' + Math.floor(options.maxAge));
  parts.push('Path=' + (options.path ?? '/'));
  parts.push('HttpOnly');
  if (options.secure) parts.push('Secure');
  parts.push('SameSite=' + (options.sameSite ?? 'Lax'));
  return parts.join('; ');
}

export function clearCookie(name, options = {}) {
  const parts = [name + '=; Max-Age=0', 'Path=' + (options.path ?? '/'), 'HttpOnly'];
  if (options.secure) parts.push('Secure');
  parts.push('SameSite=' + (options.sameSite ?? 'Lax'));
  return parts.join('; ');
}

export async function pruneExpiredSessions(pool) {
  const res = await pool.query('DELETE FROM sessions WHERE expires_at <= now()');
  return res.rowCount ?? 0;
}

export function cookieOptions(config) {
  return {
    maxAge: Math.max(1, Math.round(config.sessionTtlHours * 3600)),
    secure: Boolean(config.cookieSecure),
    sameSite: config.cookieSameSite ?? 'Lax',
    path: '/',
  };
}

export async function createSession(pool, userId, { ip, userAgent, ttlHours = 12 } = {}) {
  const token = randomBytes(32).toString('base64url');
  const csrfToken = randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000);
  await pool.query(
    'INSERT INTO sessions (token_hash, user_id, csrf_token, expires_at, ip, user_agent) VALUES ($1, $2, $3, $4, $5, $6)',
    [hashToken(token), userId, csrfToken, expiresAt, ip ?? null, userAgent ?? null]
  );
  return { token, csrfToken, expiresAt };
}

export async function destroySession(pool, token) {
  if (!token) return;
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
}

export async function destroyUserSessions(pool, userId, keepToken = null) {
  if (keepToken) {
    await pool.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [userId, hashToken(keepToken)]);
  } else {
    await pool.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  }
}

const SESSION_SQL =
  'SELECT s.token_hash, s.csrf_token, s.expires_at, s.last_seen_at, ' +
  'u.id, u.username, u.display_name, u.email, u.auth_provider, u.external_id, u.is_active, ' +
  'u.must_change_password, u.created_at, ' +
  'r.code AS role_code, r.label AS role_label, r.is_superadmin ' +
  'FROM sessions s ' +
  'JOIN users u ON u.id = s.user_id ' +
  'JOIN roles r ON r.code = u.role_code ' +
  'WHERE s.token_hash = $1';

const USER_PERMISSIONS_SQL =
  'SELECT permission_code FROM ( ' +
  '  SELECT up.permission_code FROM user_permissions up ' +
  '  JOIN permissions p ON p.code = up.permission_code AND p.is_active WHERE up.user_id = $1 ' +
  '  UNION ' +
  '  SELECT rp.permission_code FROM role_permissions rp ' +
  '  JOIN permissions p ON p.code = rp.permission_code AND p.is_active WHERE rp.role_code = $2 ' +
  ') q ORDER BY permission_code';

/** Resuelve la sesion y devuelve la identidad + permisos efectivos. */
export async function loadSessionAuth(pool, token) {
  if (!token) return null;
  const { rows } = await pool.query(SESSION_SQL, [hashToken(token)]);
  const row = rows[0];
  if (!row) return null;

  if (!row.is_active) {
    await pool.query('DELETE FROM sessions WHERE token_hash = $1', [row.token_hash]);
    return null;
  }
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await pool.query('DELETE FROM sessions WHERE token_hash = $1', [row.token_hash]);
    return null;
  }
  // Actualiza "last seen" como maximo cada 5 minutos para no escribir en cada request.
  if (Date.now() - new Date(row.last_seen_at).getTime() > 5 * 60 * 1000) {
    await pool.query('UPDATE sessions SET last_seen_at = now() WHERE token_hash = $1', [row.token_hash]);
  }

  let permissionCodes;
  let siteCodes = null;
  if (row.is_superadmin) {
    permissionCodes = [...PERMISSION_CODES];
  } else {
    const perms = await pool.query(USER_PERMISSIONS_SQL, [row.id, row.role_code]);
    permissionCodes = perms.rows.map((r) => r.permission_code);
    const sites = await pool.query(
      'SELECT site_code FROM user_sites WHERE user_id = $1 ORDER BY position, site_code',
      [row.id]
    );
    siteCodes = sites.rows.map((r) => r.site_code);
  }

  return {
    token,
    session: {
      csrfToken: row.csrf_token,
      expiresAt: row.expires_at,
    },
    user: {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      email: row.email,
      authProvider: row.auth_provider,
      externalId: row.external_id,
      isActive: row.is_active,
      mustChangePassword: row.must_change_password,
      role: {
        code: row.role_code,
        label: row.role_label,
        isSuperadmin: row.is_superadmin,
      },
    },
    permissions: permissionCodes,
    siteCodes,
  };
}

export function hasPermission(auth, code) {
  if (!auth) return false;
  if (auth.user.role.isSuperadmin) return true;
  return auth.permissions.includes(code);
}

export function canAccessSite(auth, code) {
  if (!auth) return false;
  if (auth.user.role.isSuperadmin) return true;
  return Array.isArray(auth.siteCodes) && auth.siteCodes.includes(String(code).toUpperCase());
}

/** Payload publico de sesion para el frontend (sin hashes ni datos sensibles). */
export function sessionPayload(auth) {
  return {
    authenticated: true,
    user: {
      id: auth.user.id,
      username: auth.user.username,
      displayName: auth.user.displayName,
      email: auth.user.email,
      authProvider: auth.user.authProvider,
      mustChangePassword: auth.user.mustChangePassword,
      role: auth.user.role,
    },
    permissions: auth.permissions,
    sites: auth.siteCodes,
    canSelectSites: hasPermission(auth, 'monitoring.sites.select'),
    csrfToken: auth.session.csrfToken,
    expiresAt: auth.session.expiresAt,
  };
}

// ---- Throttling de login en memoria (por proceso) ----
const attempts = new Map();

function attemptKey(ip, username) {
  return String(ip ?? '') + '|' + String(username ?? '').toLowerCase();
}

export function isLoginLocked(ip, username) {
  const entry = attempts.get(attemptKey(ip, username));
  if (!entry) return false;
  if (entry.lockedUntil && entry.lockedUntil > Date.now()) return true;
  if (entry.lockedUntil && entry.lockedUntil <= Date.now()) attempts.delete(attemptKey(ip, username));
  return false;
}

export function registerLoginFailure(ip, username, cfg = {}) {
  const max = cfg.loginMaxAttempts ?? 5;
  const windowMs = (cfg.loginWindowMinutes ?? 15) * 60 * 1000;
  const lockMs = (cfg.loginLockMinutes ?? 15) * 60 * 1000;
  const key = attemptKey(ip, username);
  const now = Date.now();
  const entry = attempts.get(key) ?? { count: 0, firstAt: now, lockedUntil: 0 };
  if (now - entry.firstAt > windowMs) {
    entry.count = 0;
    entry.firstAt = now;
    entry.lockedUntil = 0;
  }
  entry.count += 1;
  if (entry.count >= max) entry.lockedUntil = now + lockMs;
  attempts.set(key, entry);
  // Limpieza simple para no crecer sin limite.
  if (attempts.size > 5000) {
    for (const [k, v] of attempts) {
      if (!v.lockedUntil || v.lockedUntil <= now) attempts.delete(k);
    }
  }
  return Boolean(entry.lockedUntil && entry.lockedUntil > now);
}

export function clearLoginFailures(ip, username) {
  attempts.delete(attemptKey(ip, username));
}

// ---- Auditoria ----
/**
 * Registra una operacion sensible. Nunca guarda claves, hashes ni tokens:
 * details debe contener solo metadatos (codigos, nombres, diferencias).
 */
export async function audit(pool, req, entry) {
  try {
    await pool.query(
      'INSERT INTO audit_log (actor_user_id, actor_username, action, target_type, target_id, site_code, ip, user_agent, success, details) ' +
        'VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)',
      [
        entry.actorUserId ?? req?.auth?.user?.id ?? null,
        entry.actorUsername ?? req?.auth?.user?.username ?? null,
        entry.action,
        entry.targetType ?? null,
        entry.targetId === undefined || entry.targetId === null ? null : String(entry.targetId),
        entry.siteCode ?? null,
        req?.ip ?? null,
        entry.userAgent ?? req?.headers?.['user-agent'] ?? null,
        entry.success !== false,
        JSON.stringify(entry.details ?? {}),
      ]
    );
  } catch (e) {
    // La auditoria no debe tumbar la operacion principal, pero si deja rastro.
    req?.log?.error?.({ err: e }, 'no se pudo escribir en audit_log');
  }
}

function originHostname(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  try {
    return new URL(raw.includes('://') ? raw : 'http://' + raw).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function isSafeEqual(a, b) {
  const bufA = Buffer.from(String(a ?? ''), 'utf8');
  const bufB = Buffer.from(String(b ?? ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Normaliza el header Origin contra el Host para bloquear CSRF de origen cruzado.
 *
 * Se compara el hostname (sin puerto) porque el frontend y la API pueden correr
 * en puertos distintos y porque un proxy (Vite en desarrollo, nginx en
 * produccion) puede reescribir Host. Un origen de otro dominio sigue bloqueado.
 * Solo confia en X-Forwarded-Host cuando la peticion paso por un proxy de confianza.
 */
export function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const proxied = Array.isArray(req.ips) && req.ips.length > 1;
  const rawCandidates = [req.headers.host];
  if (proxied && req.headers['x-forwarded-host']) {
    rawCandidates.push(...String(req.headers['x-forwarded-host']).split(','));
  }
  const candidates = rawCandidates.map(originHostname).filter(Boolean);
  return candidates.includes(parsed.hostname.toLowerCase());
}

/**
 * Hook de autenticacion deny-by-default.
 * - Rutas publicas explicitas pasan sin sesion.
 * - Todo lo demas exige sesion valida.
 * - Peticiones mutantes exigen token CSRF de la sesion.
 */
export function registerAuthHook(app, { pool, config }) {
  app.decorateRequest('auth', null);
  app.decorateRequest('sessionToken', null);

  app.addHook('onRequest', async (req, reply) => {
    const path = String(req.url ?? '').split('?')[0];
    const token = parseCookies(req.headers.cookie ?? '')[SESSION_COOKIE] ?? null;
    req.sessionToken = token;
    req.auth = token ? await loadSessionAuth(pool, token) : null;

    const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (mutating && !isSameOrigin(req)) {
      return reply.code(403).send({ error: 'Origen de la peticion no permitido' });
    }
    if (mutating && req.auth && !isSafeEqual(req.headers[CSRF_HEADER], req.auth.session.csrfToken)) {
      return reply.code(403).send({ error: 'Token CSRF invalido o ausente' });
    }

    if (path === '/api/health') return;
    if (path === '/api/auth/login') return;
    if (path === '/api/auth/session') return;
    if (path === '/api/auth/logout') return;

    if (!req.auth) return reply.code(401).send({ error: 'Sesion no valida o expirada' });
  });
}

export function requirePermission(code) {
  return async (req, reply) => {
    if (hasPermission(req.auth, code)) return;
    return reply.code(403).send({ error: 'Permiso insuficiente: ' + code });
  };
}
