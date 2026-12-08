import { hashPassword, validatePassword } from './passwords.js';

const LEGACY_USER_ID = '00000000-0000-0000-0000-0000000000ff';
const USERNAME_RE = /^[A-Za-z0-9._-]{3,64}$/;

async function firstActiveAdmin(pool) {
  const { rows } = await pool.query(
    'SELECT u.id, u.username FROM users u JOIN roles r ON r.code = u.role_code ' +
      'WHERE r.is_superadmin AND u.is_active ORDER BY u.created_at, u.id LIMIT 1'
  );
  return rows[0] ?? null;
}

/**
 * Crea el administrador inicial a partir de INITIAL_ADMIN_* si (y solo si) no
 * existe ningun administrador activo. No hay claves fijas en el repositorio.
 */
export async function ensureInitialAdmin(pool, cfg, log = console.log) {
  let admin = await firstActiveAdmin(pool);
  if (!admin) {
    const { username, password, displayName, email } = cfg;
    if (!username || !password) {
      log('AVISO: no existe administrador y faltan INITIAL_ADMIN_USERNAME / INITIAL_ADMIN_PASSWORD.');
      log('       Defina ambas variables y reinicie el servidor para crear el primer administrador.');
      return null;
    }
    if (!USERNAME_RE.test(username)) {
      throw new Error('INITIAL_ADMIN_USERNAME invalido: use 3-64 caracteres [A-Za-z0-9._-]');
    }
    const pwdError = validatePassword(password);
    if (pwdError) throw new Error('INITIAL_ADMIN_PASSWORD invalida: ' + pwdError);

    const hash = await hashPassword(password);
    try {
      const { rows } = await pool.query(
        'INSERT INTO users (username, display_name, email, password_hash, role_code, must_change_password) ' +
          "VALUES ($1, $2, $3, $4, 'admin', true) RETURNING id, username",
        [username, displayName || 'Administrador', email || null, hash]
      );
      admin = rows[0];
      log('administrador inicial creado: ' + admin.username + ' (cambie la clave al ingresar)');
    } catch (e) {
      if (e.code === '23505') throw new Error('INITIAL_ADMIN_USERNAME ya existe en users (pero no es administrador activo)');
      throw e;
    }
  }
  return admin;
}

/**
 * Reasigna al primer administrador los datos del usuario unico 'default'
 * (sitios, ajustes por host y preferencias) preservando la informacion.
 * Idempotente: se puede ejecutar en cada arranque.
 */
export async function adoptLegacyData(pool, adminId, log = console.log) {
  if (!adminId) return;
  const legacy = await pool.query('SELECT 1 FROM users WHERE id = $1 AND is_system', [LEGACY_USER_ID]);
  if (legacy.rowCount === 0) return;

  const client = await pool.connect();
  let moved = 0;
  try {
    await client.query('BEGIN');
    const sites = await client.query(
      'INSERT INTO user_sites (user_id, site_code, position) ' +
        'SELECT $1, site_code, position FROM user_sites WHERE user_id = $2 ' +
        'ON CONFLICT (user_id, site_code) DO NOTHING',
      [adminId, LEGACY_USER_ID]
    );
    moved += sites.rowCount ?? 0;
    await client.query('DELETE FROM user_sites WHERE user_id = $1', [LEGACY_USER_ID]);

    const hosts = await client.query(
      'INSERT INTO host_config (user_id, hostid, display_name, category_code, criticality, hidden, updated_at) ' +
        'SELECT $1, hostid, display_name, category_code, criticality, hidden, updated_at ' +
        'FROM host_config WHERE user_id = $2 ' +
        'ON CONFLICT (user_id, hostid) DO NOTHING',
      [adminId, LEGACY_USER_ID]
    );
    moved += hosts.rowCount ?? 0;
    await client.query('DELETE FROM host_config WHERE user_id = $1', [LEGACY_USER_ID]);

    const settings = await client.query(
      'INSERT INTO user_settings (user_id, key, value, updated_at) ' +
        'SELECT $1, key, value, updated_at FROM user_settings WHERE user_id = $2 ' +
        'ON CONFLICT (user_id, key) DO NOTHING',
      [adminId, LEGACY_USER_ID]
    );
    moved += settings.rowCount ?? 0;
    await client.query('DELETE FROM user_settings WHERE user_id = $1', [LEGACY_USER_ID]);

    await client.query('COMMIT');
    if (moved > 0) log('datos heredados reasignados al administrador (' + moved + ' registros)');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export { LEGACY_USER_ID, USERNAME_RE };
