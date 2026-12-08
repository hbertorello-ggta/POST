import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { ensureInitialAdmin, adoptLegacyData, LEGACY_USER_ID } from './bootstrap.js';
import { verifyPassword } from './passwords.js';
import { createTestContext, login, databaseUrl, TEST_PASSWORD } from './testSupport.js';

const d = databaseUrl() ? describe : describe.skip;
const NOMBRE = 'aprovisionamiento del administrador inicial';

d(NOMBRE, () => {
  let ctx;
  const silencioso = () => {};

  before(async () => {
    ctx = await createTestContext();
  });

  after(async () => {
    if (ctx) await ctx.close();
  });

  test('sin administrador ni variables no crea nada y avisa', async () => {
    const avisos = [];
    const admin = await ensureInitialAdmin(ctx.pool, {}, (msg) => avisos.push(msg));
    assert.equal(admin, null);
    assert.ok(avisos.some((m) => /INITIAL_ADMIN/.test(m)));
    const { rows } = await ctx.pool.query('SELECT count(*)::int AS n FROM users');
    assert.equal(rows[0].n, 0);
  });

  test('valida usuario y clave antes de crear', async () => {
    await assert.rejects(
      ensureInitialAdmin(ctx.pool, { username: 'x', password: TEST_PASSWORD }, silencioso),
      /INITIAL_ADMIN_USERNAME invalido/
    );
    await assert.rejects(
      ensureInitialAdmin(ctx.pool, { username: 'admin', password: 'corta' }, silencioso),
      /INITIAL_ADMIN_PASSWORD invalida/
    );
  });

  test('crea el administrador inicial con clave hasheada y cambio obligatorio', async () => {
    const admin = await ensureInitialAdmin(
      ctx.pool,
      { username: 'admin', password: TEST_PASSWORD, displayName: 'Administrador Inicial', email: 'admin@example.test' },
      silencioso
    );
    assert.ok(admin?.id);
    assert.equal(admin.username, 'admin');

    const fila = (await ctx.pool.query('SELECT * FROM users WHERE id = $1', [admin.id])).rows[0];
    assert.equal(fila.role_code, 'admin');
    assert.equal(fila.is_active, true);
    assert.equal(fila.must_change_password, true);
    assert.match(fila.password_hash, /^scrypt\$/);
    assert.equal(await verifyPassword(TEST_PASSWORD, fila.password_hash), true);

    const sesion = await login(ctx.app, 'admin', TEST_PASSWORD);
    assert.equal(sesion.res.statusCode, 200);
    assert.equal(sesion.body.user.role.isSuperadmin, true);
    assert.equal(sesion.body.user.mustChangePassword, true);

    const otraVez = await ensureInitialAdmin(ctx.pool, { username: 'otro', password: TEST_PASSWORD }, silencioso);
    assert.equal(otraVez.id, admin.id, 'no debe crear un segundo administrador');
  });

  test('reasigna los datos heredados del usuario tecnico', async () => {
    const admin = (await ctx.pool.query("SELECT id FROM users WHERE username = 'admin'")).rows[0];
    await ctx.pool.query(
      'INSERT INTO users (id, username, display_name, role_code, is_active, is_system) ' +
        "VALUES ($1, 'legacy.default', 'Heredado', 'user', false, true) ON CONFLICT (id) DO NOTHING",
      [LEGACY_USER_ID]
    );
    await ctx.pool.query("INSERT INTO user_sites (user_id, site_code, position) VALUES ($1, 'CAP', 0) ON CONFLICT DO NOTHING", [
      LEGACY_USER_ID,
    ]);
    await ctx.pool.query(
      "INSERT INTO host_config (user_id, hostid, display_name, criticality) VALUES ($1, 'h9', 'Host heredado', 'support')",
      [LEGACY_USER_ID]
    );
    await ctx.pool.query(
      "INSERT INTO user_settings (user_id, key, value) VALUES ($1, 'tema', '\"oscuro\"'::jsonb)",
      [LEGACY_USER_ID]
    );

    await adoptLegacyData(ctx.pool, admin.id, silencioso);

    const sitios = await ctx.pool.query('SELECT site_code FROM user_sites WHERE user_id = $1', [admin.id]);
    assert.deepEqual(sitios.rows.map((r) => r.site_code), ['CAP']);
    const hosts = await ctx.pool.query('SELECT hostid FROM host_config WHERE user_id = $1', [admin.id]);
    assert.deepEqual(hosts.rows.map((r) => r.hostid), ['h9']);
    const ajustes = await ctx.pool.query('SELECT key FROM user_settings WHERE user_id = $1', [admin.id]);
    assert.deepEqual(ajustes.rows.map((r) => r.key), ['tema']);

    const restos = await Promise.all([
      ctx.pool.query('SELECT count(*)::int AS n FROM user_sites WHERE user_id = $1', [LEGACY_USER_ID]),
      ctx.pool.query('SELECT count(*)::int AS n FROM host_config WHERE user_id = $1', [LEGACY_USER_ID]),
      ctx.pool.query('SELECT count(*)::int AS n FROM user_settings WHERE user_id = $1', [LEGACY_USER_ID]),
    ]);
    assert.deepEqual(restos.map((r) => r.rows[0].n), [0, 0, 0]);

    // Idempotente: una segunda ejecucion no duplica ni falla.
    await adoptLegacyData(ctx.pool, admin.id, silencioso);
    const repetido = await ctx.pool.query('SELECT count(*)::int AS n FROM user_sites WHERE user_id = $1', [admin.id]);
    assert.equal(repetido.rows[0].n, 1);
  });
});
