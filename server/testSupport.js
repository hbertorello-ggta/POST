import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { migrate } from './migrate.js';
import { buildApp } from './app.js';
import { syncPermissions } from './permissions.js';
import { hashPassword } from './passwords.js';

export const TEST_PASSWORD = 'ClaveSegura2026';
export const TEST_NEW_PASSWORD = 'NuevaClaveSegura2026';

/** URL de base de datos para tests: TEST_DATABASE_URL tiene prioridad. */
export function databaseUrl() {
  return process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || null;
}

/**
 * Cliente Zabbix simulado. Solo implementa los metodos que usan los endpoints
 * cubiertos por los tests (host.get, item.get y apiinfo.version).
 */
export function createStubZabbix({ hosts = {}, items = {}, configured = true } = {}) {
  const calls = [];
  const rpc = async (method, params = {}) => {
    calls.push({ method, params });
    if (method === 'apiinfo.version') return '7.0.0';
    if (method === 'host.get') {
      const ids = Array.isArray(params.hostids) ? params.hostids.map(String) : null;
      const all = Object.entries(hosts).map(([hostid, h]) => ({
        hostid,
        host: 'host-' + hostid,
        name: 'Host ' + hostid,
        status: '0',
        interfaces: [],
        tags: [],
        ...h,
      }));
      let result = ids ? all.filter((h) => ids.includes(h.hostid)) : all;
      if (Array.isArray(params.tags) && params.tags.length) {
        result = result.filter((h) =>
          params.tags.every((wanted) =>
            (h.tags ?? []).some(
              (t) =>
                String(t.tag).toLowerCase() === String(wanted.tag).toLowerCase() &&
                (wanted.value === undefined || String(t.value).toLowerCase() === String(wanted.value).toLowerCase())
            )
          )
        );
      }
      return result;
    }
    if (method === 'item.get') {
      const ids = Array.isArray(params.itemids) ? params.itemids.map(String) : null;
      const base = (ids ?? []).filter((id) => items[id]).map((id) => ({
        itemid: id,
        hostid: items[id].hostid,
        key_: items[id].key_ ?? 'system.cpu.load',
        name: items[id].name ?? 'Item ' + id,
        lastvalue: items[id].lastvalue ?? '1',
        units: items[id].units ?? '',
        value_type: 0,
        lastclock: 0,
        state: 0,
      }));
      if (params.selectHosts) return base.map((i) => ({ ...i, hosts: [{ hostid: i.hostid }] }));
      return base;
    }
    return [];
  };
  return { configured, rpc, calls, cached: async (_key, _ttl, loader) => loader() };
}

function sqlIdent(name) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error('Identificador SQL invalido: ' + name);
  return '"' + name + '"';
}

/**
 * Crea un schema PostgreSQL aislado, aplica todas las migraciones, sincroniza
 * el registro de permisos y devuelve la app Fastify lista para usar con inject.
 * El schema se elimina en close().
 */
export async function createTestContext({ zabbix = createStubZabbix(), ad, appConfig = {} } = {}) {
  const url = databaseUrl();
  if (!url) {
    throw new Error(
      'Los tests de integracion requieren DATABASE_URL (o TEST_DATABASE_URL). Copie .env.example y configure PostgreSQL.'
    );
  }

  const schema = 'post_test_' + randomBytes(6).toString('hex');
  const adminPool = new pg.Pool({ connectionString: url, max: 2 });
  await adminPool.query('CREATE SCHEMA ' + sqlIdent(schema));
  const pool = new pg.Pool({ connectionString: url, max: 8, options: '-c search_path=' + schema });
  const current = (await pool.query('SELECT current_schema() AS s')).rows[0].s;
  if (current !== schema) throw new Error('No se pudo aislar el search_path del schema de test');

  try {
    await migrate(pool, () => {});
    await syncPermissions(pool, () => {});
  } catch (e) {
    await pool.end();
    await adminPool.query('DROP SCHEMA ' + sqlIdent(schema) + ' CASCADE');
    await adminPool.end();
    throw e;
  }

  const config = {
    sessionTtlHours: 12,
    cookieSecure: false,
    cookieSameSite: 'Lax',
    loginMaxAttempts: 5,
    loginWindowMinutes: 15,
    loginLockMinutes: 15,
    ...appConfig,
  };
  const app = buildApp({ pool, zabbix, ad, config, logger: false });
  await app.ready();

  /** Crea un usuario directamente en la base (sin pasar por la API). */
  async function createUser({
    username,
    password = TEST_PASSWORD,
    displayName = username,
    email = username + '@example.test',
    role = 'user',
    permissions = [],
    sites = [],
    isActive = true,
    authProvider = 'local',
    mustChangePassword = false,
    isSystem = false,
  }) {
    const hash = authProvider === 'local' ? await hashPassword(password) : null;
    const { rows } = await pool.query(
      'INSERT INTO users (username, display_name, email, password_hash, auth_provider, role_code, is_active, is_system, must_change_password) ' +
        'VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
      [username, displayName, email, hash, authProvider, role, isActive, isSystem, mustChangePassword]
    );
    const user = rows[0];
    if (permissions.length) {
      await pool.query(
        'INSERT INTO user_permissions (user_id, permission_code) ' +
          'SELECT $1, code FROM permissions WHERE code = ANY($2::text[]) AND is_active ON CONFLICT DO NOTHING',
        [user.id, permissions]
      );
    }
    for (const [index, code] of sites.map((s) => String(s).toUpperCase()).entries()) {
      await pool.query('INSERT INTO user_sites (user_id, site_code, position) VALUES ($1,$2,$3)', [user.id, code, index]);
    }
    return { ...user, username, password, permissions, sites };
  }

  async function close() {
    await app.close();
    await pool.end();
    await adminPool.query('DROP SCHEMA ' + sqlIdent(schema) + ' CASCADE');
    await adminPool.end();
  }

  return { schema, pool, app, zabbix, config, createUser, close };
}

/** Inicia sesion y devuelve cookie + token CSRF listos para inject. */
export async function login(app, username, password = TEST_PASSWORD, { ip, headers = {} } = {}) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username, password },
    remoteAddress: ip,
    headers: { 'user-agent': 'post-tests', ...headers },
  });
  const raw = res.headers['set-cookie'];
  const first = Array.isArray(raw) ? raw[0] : raw;
  const cookie = first ? first.split(';')[0] : null;
  const body = res.statusCode === 200 ? res.json() : null;
  return { res, body, cookie, csrfToken: body?.csrfToken ?? null };
}

/** Cliente inject que agrega cookie, CSRF y permite omitirlos a proposito. */
export function asClient(app, session) {
  return async function inject({
    method = 'GET',
    url,
    payload,
    csrf = true,
    cookie = true,
    headers = {},
  }) {
    const finalHeaders = { ...headers };
    if (cookie && session?.cookie) finalHeaders.cookie = session.cookie;
    const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(String(method).toUpperCase());
    if (mutating && csrf && session?.csrfToken) finalHeaders['x-csrf-token'] = session.csrfToken;
    return app.inject({ method, url, payload, headers: finalHeaders });
  };
}

export function json(res) {
  return res.body ? JSON.parse(res.body) : null;
}
