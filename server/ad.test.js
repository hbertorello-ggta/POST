import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { AdUnavailableError, formatBindPrincipal, isInvalidCredentialsError } from './ad.js';
import { createTestContext, login, asClient, databaseUrl, TEST_PASSWORD, TEST_NEW_PASSWORD } from './testSupport.js';

describe('helper de Active Directory', () => {
  test('formatBindPrincipal agrega dominio cuando no viene incluido', () => {
    assert.equal(formatBindPrincipal('jperez', 'intranet.granjatresarroyos.com.ar'), 'jperez@intranet.granjatresarroyos.com.ar');
    assert.equal(formatBindPrincipal('jperez@otro.local', 'intranet.granjatresarroyos.com.ar'), 'jperez@otro.local');
    assert.equal(formatBindPrincipal('GRANJA\\jperez', 'intranet.granjatresarroyos.com.ar'), 'GRANJA\\jperez');
    assert.equal(formatBindPrincipal('  ', 'intranet.granjatresarroyos.com.ar'), '');
  });

  test('isInvalidCredentialsError detecta codigo LDAP 49', () => {
    assert.equal(isInvalidCredentialsError({ code: 49 }), true);
    assert.equal(isInvalidCredentialsError({ name: 'InvalidCredentialsError' }), true);
    assert.equal(isInvalidCredentialsError(new Error('ECONNREFUSED')), false);
  });
});

const d = databaseUrl() ? describe : describe.skip;

d('autenticacion y administracion de usuarios AD', () => {
  let ctx;
  let root;
  let rootClient;
  let adBehavior = async () => false;

  const stubAd = {
    configured: true,
    domain: 'intranet.granjatresarroyos.com.ar',
    urls: ['ldap://daniel.intranet.granjatresarroyos.com.ar:389'],
    authenticate: (username, password) => adBehavior(username, password),
  };

  before(async () => {
    ctx = await createTestContext({ ad: stubAd });
    root = await ctx.createUser({ username: 'root', role: 'admin' });
    rootClient = asClient(ctx.app, await login(ctx.app, root.username));
  });

  after(async () => {
    if (ctx) await ctx.close();
  });

  test('alta de usuario AD sin clave y login contra proveedor AD', async () => {
    const creado = await rootClient({
      method: 'POST',
      url: '/api/admin/users',
      payload: {
        username: 'ad.user',
        displayName: 'Usuario AD',
        authProvider: 'ad',
      },
    });
    assert.equal(creado.statusCode, 201);
    assert.equal(creado.json().authProvider, 'ad');

    adBehavior = async (u, p) => u === 'ad.user' && p === 'ClaveAD2026';
    const ok = await login(ctx.app, 'ad.user', 'ClaveAD2026');
    assert.equal(ok.res.statusCode, 200);
    assert.equal(ok.body.user.authProvider, 'ad');

    const badPass = await login(ctx.app, 'ad.user', 'Incorrecta');
    assert.equal(badPass.res.statusCode, 401);

    adBehavior = async () => {
      throw new AdUnavailableError('DC caido');
    };
    const unavailable = await login(ctx.app, 'ad.user', 'ClaveAD2026');
    assert.equal(unavailable.res.statusCode, 503);
  });

  test('edicion de usuario entre local y AD, cerrando sesiones activas', async () => {
    const localUser = await ctx.createUser({ username: 'migrar.ad' });
    const sesionLocal = await login(ctx.app, localUser.username, TEST_PASSWORD);
    assert.equal(sesionLocal.res.statusCode, 200);
    const cliente = asClient(ctx.app, sesionLocal);

    // Pasar de local a AD cierra la sesion existente.
    const toAd = await rootClient({
      method: 'PUT',
      url: '/api/admin/users/' + localUser.id,
      payload: { authProvider: 'ad' },
    });
    assert.equal(toAd.statusCode, 200);
    assert.equal(toAd.json().authProvider, 'ad');
    assert.equal((await cliente({ url: '/api/auth/session' })).json().authenticated, false);

    adBehavior = async (u, p) => u === 'migrar.ad' && p === 'SoloAD2026';
    assert.equal((await login(ctx.app, 'migrar.ad', 'SoloAD2026')).res.statusCode, 200);

    // Pasar de AD a local exige una nueva clave valida.
    const sinClave = await rootClient({
      method: 'PUT',
      url: '/api/admin/users/' + localUser.id,
      payload: { authProvider: 'local' },
    });
    assert.equal(sinClave.statusCode, 400);

    const toLocal = await rootClient({
      method: 'PUT',
      url: '/api/admin/users/' + localUser.id,
      payload: { authProvider: 'local', password: TEST_NEW_PASSWORD },
    });
    assert.equal(toLocal.statusCode, 200);
    assert.equal(toLocal.json().authProvider, 'local');
    assert.equal((await login(ctx.app, 'migrar.ad', TEST_NEW_PASSWORD)).res.statusCode, 200);

    // Nadie puede cambiar su propio proveedor de autenticacion.
    const selfChange = await rootClient({
      method: 'PUT',
      url: '/api/admin/users/' + root.id,
      payload: { authProvider: 'ad' },
    });
    assert.equal(selfChange.statusCode, 409);
  });
});
