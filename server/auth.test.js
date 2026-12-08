import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext, login, asClient, databaseUrl, TEST_PASSWORD, TEST_NEW_PASSWORD } from './testSupport.js';

const d = databaseUrl() ? describe : describe.skip;
const NOMBRE = 'autenticacion y sesiones';

d(NOMBRE, () => {
  let ctx;
  let root;
  let member;
  let memberSession;
  let memberClient;

  before(async () => {
    ctx = await createTestContext({ zabbix: undefined });
    root = await ctx.createUser({ username: 'root', role: 'admin' });
    member = await ctx.createUser({
      username: 'miembro',
      sites: ['CAP'],
      permissions: ['monitoring.sites.view'],
    });
    memberSession = await login(ctx.app, member.username);
    memberClient = asClient(ctx.app, memberSession);
  });

  after(async () => {
    if (ctx) await ctx.close();
  });

  test('GET /api/health es publico e informa base y Zabbix', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.db, true);
    assert.equal(body.zabbix.configured, true);
    assert.equal(body.zabbix.authOk, true);
  });

  test('las rutas protegidas rechazan peticiones sin sesion', async () => {
    for (const url of ['/api/sites', '/api/me/config', '/api/admin/users', '/api/sites/CAP/topology', '/api/categories']) {
      const res = await ctx.app.inject({ method: 'GET', url });
      assert.equal(res.statusCode, 401, url + ' debe exigir sesion');
    }
  });

  test('login con credenciales invalidas devuelve un error generico', async () => {
    const wrong = await login(ctx.app, member.username, 'ClaveIncorrecta123');
    assert.equal(wrong.res.statusCode, 401);
    assert.equal(wrong.res.json().error, 'Usuario o clave incorrectos');
    assert.equal(wrong.cookie, null);

    const unknown = await login(ctx.app, 'no.existe', 'ClaveIncorrecta123');
    assert.equal(unknown.res.statusCode, 401);
    assert.equal(unknown.res.json().error, 'Usuario o clave incorrectos');
    assert.equal(unknown.cookie, null);
  });

  test('un usuario desactivado no puede iniciar sesion', async () => {
    const disabled = await ctx.createUser({ username: 'desactivado', isActive: false });
    const attempt = await login(ctx.app, disabled.username, TEST_PASSWORD);
    assert.equal(attempt.res.statusCode, 401);
    assert.equal(attempt.res.json().error, 'Usuario o clave incorrectos');
    assert.equal(attempt.cookie, null);
  });

  test('login valido crea cookie HttpOnly y entrega el token CSRF', async () => {
    const sesion = await login(ctx.app, member.username);
    assert.equal(sesion.res.statusCode, 200);
    const raw = sesion.res.headers['set-cookie'];
    const header = Array.isArray(raw) ? raw[0] : raw;
    assert.match(header, /^post_session=/);
    assert.match(header, /HttpOnly/);
    assert.match(header, /SameSite=Lax/);
    assert.doesNotMatch(header, /Secure/);

    const body = sesion.body;
    assert.equal(body.authenticated, true);
    assert.equal(body.user.username, member.username);
    assert.equal(body.user.role.code, 'user');
    assert.deepEqual(body.permissions, ['monitoring.sites.view']);
    assert.deepEqual(body.sites, ['CAP']);
    assert.equal(body.canSelectSites, false);
    assert.ok(body.csrfToken && body.csrfToken.length >= 20);
    assert.ok(body.expiresAt);
    assert.equal(body.user.password_hash, undefined);
  });

  test('la sesion valida devuelve identidad y permisos; la expirada se rechaza', async () => {
    const expira = await ctx.createUser({ username: 'expira', sites: ['CAP'] });
    const sesion = await login(ctx.app, expira.username);
    assert.equal(sesion.res.statusCode, 200);

    const valida = await asClient(ctx.app, sesion)({ url: '/api/auth/session' });
    assert.equal(valida.statusCode, 200);
    assert.equal(valida.json().authenticated, true);
    assert.equal(valida.json().user.username, expira.username);

    await ctx.pool.query("UPDATE sessions SET expires_at = now() - interval '1 hour' WHERE user_id = $1", [expira.id]);
    const expirada = await asClient(ctx.app, sesion)({ url: '/api/auth/session' });
    assert.equal(expirada.statusCode, 200);
    assert.deepEqual(expirada.json(), { authenticated: false });

    const protegida = await asClient(ctx.app, sesion)({ url: '/api/sites' });
    assert.equal(protegida.statusCode, 401);
  });

  test('logout invalida la sesion y borra la cookie', async () => {
    const salir = await ctx.createUser({ username: 'salir' });
    const sesion = await login(ctx.app, salir.username);
    const client = asClient(ctx.app, sesion);

    const sinCsrf = await client({ method: 'POST', url: '/api/auth/logout', csrf: false });
    assert.equal(sinCsrf.statusCode, 403);

    const res = await client({ method: 'POST', url: '/api/auth/logout' });
    assert.equal(res.statusCode, 200);
    const raw = res.headers['set-cookie'];
    const header = Array.isArray(raw) ? raw[0] : raw;
    assert.match(header, /Max-Age=0/);

    const despues = await client({ url: '/api/auth/session' });
    assert.deepEqual(despues.json(), { authenticated: false });
    assert.equal((await client({ url: '/api/sites' })).statusCode, 401);
  });

  test('las mutaciones exigen CSRF y mismo origen', async () => {
    const usuario = await ctx.createUser({ username: 'csrf' });
    const sesion = await login(ctx.app, usuario.username);
    const client = asClient(ctx.app, sesion);

    const sinToken = await client({ method: 'POST', url: '/api/auth/logout', csrf: false });
    assert.equal(sinToken.statusCode, 403);
    assert.match(sinToken.json().error, /CSRF/);

    const otroOrigen = await client({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { origin: 'https://evil.example' },
    });
    assert.equal(otroOrigen.statusCode, 403);
    assert.match(otroOrigen.json().error, /Origen/);

    const sigueValida = await client({ url: '/api/auth/session' });
    assert.equal(sigueValida.json().authenticated, true);

    // Frontend y API en puertos distintos (Vite proxy): mismo hostname es valido.
    const mismoHostOtroPuerto = await client({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { origin: 'http://localhost:3000', host: 'localhost:4000' },
    });
    assert.equal(mismoHostOtroPuerto.statusCode, 200);
    assert.equal((await client({ url: '/api/auth/session' })).json().authenticated, false);
  });

  test('cambio de clave: valida clave actual, cierra otras sesiones y actualiza el flag', async () => {
    const usuario = await ctx.createUser({ username: 'clave', mustChangePassword: true });
    const primera = await login(ctx.app, usuario.username);
    const segunda = await login(ctx.app, usuario.username);
    const client = asClient(ctx.app, primera);

    const incorrecta = await client({
      method: 'POST',
      url: '/api/auth/password',
      payload: { currentPassword: 'NoEsLaClave123', newPassword: TEST_NEW_PASSWORD },
    });
    assert.equal(incorrecta.statusCode, 403);

    const debil = await client({
      method: 'POST',
      url: '/api/auth/password',
      payload: { currentPassword: TEST_PASSWORD, newPassword: 'corta' },
    });
    assert.equal(debil.statusCode, 400);

    const ok = await client({
      method: 'POST',
      url: '/api/auth/password',
      payload: { currentPassword: TEST_PASSWORD, newPassword: TEST_NEW_PASSWORD },
    });
    assert.equal(ok.statusCode, 200);

    assert.equal((await asClient(ctx.app, segunda)({ url: '/api/sites' })).statusCode, 401);
    assert.equal((await client({ url: '/api/auth/session' })).json().authenticated, true);

    assert.equal((await login(ctx.app, usuario.username, TEST_PASSWORD)).res.statusCode, 401);
    const nueva = await login(ctx.app, usuario.username, TEST_NEW_PASSWORD);
    assert.equal(nueva.res.statusCode, 200);
    assert.equal(nueva.body.user.mustChangePassword, false);
  });

  test('el throttling bloquea tras varios intentos fallidos', async () => {
    const usuario = await ctx.createUser({ username: 'bloqueado' });
    let ultimo;
    for (let i = 0; i < 5; i += 1) {
      ultimo = await login(ctx.app, usuario.username, 'ClaveIncorrecta123', { ip: '10.10.10.10' });
      assert.equal(ultimo.res.statusCode, 401);
    }
    const bloqueado = await login(ctx.app, usuario.username, TEST_PASSWORD, { ip: '10.10.10.10' });
    assert.equal(bloqueado.res.statusCode, 429);
    assert.match(bloqueado.res.json().error, /Demasiados intentos/);

    // Otro origen no queda bloqueado.
    const otro = await login(ctx.app, usuario.username, TEST_PASSWORD, { ip: '10.10.10.11' });
    assert.equal(otro.res.statusCode, 200);
  });

  test('la auditoria registra login fallido/exitoso y logout sin secretos', async () => {
    await login(ctx.app, member.username, 'ClaveIncorrecta123', { ip: '10.20.30.40' });
    const salir = await ctx.createUser({ username: 'auditar' });
    const sesion = await login(ctx.app, salir.username);
    await asClient(ctx.app, sesion)({ method: 'POST', url: '/api/auth/logout' });

    const { rows } = await ctx.pool.query(
      "SELECT action, success, actor_username, details FROM audit_log WHERE action LIKE 'auth.%' ORDER BY id"
    );
    assert.ok(rows.some((r) => r.action === 'auth.login' && r.success === false));
    assert.ok(rows.some((r) => r.action === 'auth.login' && r.success === true));
    assert.ok(rows.some((r) => r.action === 'auth.logout'));
    const serialized = JSON.stringify(rows);
    assert.ok(!serialized.includes(TEST_PASSWORD), 'la auditoria no debe guardar claves');
    assert.ok(!serialized.includes('ClaveIncorrecta123'));
    for (const row of rows) {
      const details = row.details ?? {};
      for (const key of Object.keys(details)) {
        assert.ok(!/password|hash|csrf|token|secret/i.test(key), 'campo sensible en auditoria: ' + key);
      }
    }
  });

  test('el administrador puede iniciar sesion y ve su rol', async () => {
    const sesion = await login(ctx.app, root.username);
    assert.equal(sesion.res.statusCode, 200);
    assert.equal(sesion.body.user.role.isSuperadmin, true);
    assert.equal(sesion.body.canSelectSites, true);
    assert.ok(Array.isArray(sesion.body.permissions) && sesion.body.permissions.length > 0);
  });
});
