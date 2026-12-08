import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createTestContext, login, asClient, databaseUrl, TEST_PASSWORD, TEST_NEW_PASSWORD } from './testSupport.js';

const d = databaseUrl() ? describe : describe.skip;
const NOMBRE = 'administracion de usuarios y permisos';

d(NOMBRE, () => {
  let ctx;
  let root;
  let rootClient;

  before(async () => {
    ctx = await createTestContext();
    root = await ctx.createUser({ username: 'root', role: 'admin' });
    const sesion = await login(ctx.app, root.username);
    rootClient = asClient(ctx.app, sesion);
  });

  after(async () => {
    if (ctx) await ctx.close();
  });

  test('el administrador ve usuarios, permisos, sitios y auditoria', async () => {
    const usuarios = await rootClient({ url: '/api/admin/users' });
    assert.equal(usuarios.statusCode, 200);
    assert.ok(usuarios.json().users.some((u) => u.username === 'root' && u.role.isSuperadmin));

    const permisos = await rootClient({ url: '/api/admin/permissions' });
    assert.equal(permisos.statusCode, 200);
    assert.ok(permisos.json().permissions.length >= 17);
    assert.ok(permisos.json().permissions.every((p) => p.code && p.module && p.section && p.action));
    assert.deepEqual(permisos.json().roles.map((r) => r.code).sort(), ['admin', 'user']);

    const sitios = await rootClient({ url: '/api/admin/sites' });
    assert.equal(sitios.statusCode, 200);
    const codes = sitios.json().sites.map((s) => s.code);
    assert.ok(codes.includes('CAP') && codes.includes('MER'));

    const audit = await rootClient({ url: '/api/admin/audit?limit=5' });
    assert.equal(audit.statusCode, 200);
    assert.ok(Array.isArray(audit.json().entries));
  });

  test('un usuario sin permisos no accede al panel; users.view solo permite leer', async () => {
    const nadie = await ctx.createUser({ username: 'nadie' });
    const clienteNadie = asClient(ctx.app, await login(ctx.app, nadie.username));
    for (const url of ['/api/admin/users', '/api/admin/permissions', '/api/admin/sites', '/api/admin/audit']) {
      assert.equal((await clienteNadie({ url })).statusCode, 403, url);
    }

    const lector = await ctx.createUser({ username: 'lector', permissions: ['users.view'] });
    const clienteLector = asClient(ctx.app, await login(ctx.app, lector.username));
    assert.equal((await clienteLector({ url: '/api/admin/users' })).statusCode, 200);
    assert.equal((await clienteLector({ url: '/api/admin/permissions' })).statusCode, 200);
    assert.equal(
      (await clienteLector({ method: 'POST', url: '/api/admin/users', payload: { username: 'x.y', displayName: 'X', password: TEST_PASSWORD } }))
        .statusCode,
      403
    );
    assert.equal((await clienteLector({ url: '/api/admin/audit' })).statusCode, 403);
  });

  test('crear usuario valida datos, unicidad y devuelve permisos y sitios', async () => {
    const base = { username: 'nuevo.usuario', displayName: 'Nuevo Usuario', password: TEST_PASSWORD };

    assert.equal((await rootClient({ method: 'POST', url: '/api/admin/users', payload: { ...base, username: 'ab' } })).statusCode, 400);
    assert.equal((await rootClient({ method: 'POST', url: '/api/admin/users', payload: { ...base, password: 'corta' } })).statusCode, 400);
    assert.equal((await rootClient({ method: 'POST', url: '/api/admin/users', payload: { ...base, email: 'no-es-email' } })).statusCode, 400);
    assert.equal((await rootClient({ method: 'POST', url: '/api/admin/users', payload: { ...base, roleCode: 'super' } })).statusCode, 400);
    assert.equal((await rootClient({ method: 'POST', url: '/api/admin/users', payload: { ...base, username: 'root' } })).statusCode, 409);

    const creado = await rootClient({
      method: 'POST',
      url: '/api/admin/users',
      payload: { ...base, permissions: ['monitoring.sites.view'], sites: ['CAP'] },
    });
    assert.equal(creado.statusCode, 201);
    const body = creado.json();
    assert.equal(body.username, base.username);
    assert.equal(body.role.code, 'user');
    assert.equal(body.isActive, true);
    assert.deepEqual(body.permissions, ['monitoring.sites.view']);
    assert.deepEqual(body.sites, ['CAP']);

    const sesion = await login(ctx.app, base.username);
    assert.equal(sesion.res.statusCode, 200);
    assert.deepEqual(sesion.body.sites, ['CAP']);
  });

  test('solo un administrador crea administradores y asigna accesos', async () => {
    const gestor = await ctx.createUser({ username: 'gestor', permissions: ['users.manage'] });
    const cliente = asClient(ctx.app, await login(ctx.app, gestor.username));

    const comoAdmin = await cliente({
      method: 'POST',
      url: '/api/admin/users',
      payload: { username: 'admin2', displayName: 'Admin 2', password: TEST_PASSWORD, roleCode: 'admin' },
    });
    assert.equal(comoAdmin.statusCode, 403);

    const conAccesos = await cliente({
      method: 'POST',
      url: '/api/admin/users',
      payload: { username: 'con.acceso', displayName: 'Con Acceso', password: TEST_PASSWORD, permissions: ['monitoring.sites.view'] },
    });
    assert.equal(conAccesos.statusCode, 403);

    const simple = await cliente({
      method: 'POST',
      url: '/api/admin/users',
      payload: { username: 'sin.acceso', displayName: 'Sin Acceso', password: TEST_PASSWORD },
    });
    assert.equal(simple.statusCode, 201);
  });

  test('editar y desactivar usuarios: cierra sesiones y permite reactivar', async () => {
    const temporal = await ctx.createUser({ username: 'temporal' });
    const sesion = await login(ctx.app, temporal.username);
    const cliente = asClient(ctx.app, sesion);

    const editado = await rootClient({
      method: 'PUT',
      url: '/api/admin/users/' + temporal.id,
      payload: { displayName: 'Temporal Editado', email: 'temporal@example.test' },
    });
    assert.equal(editado.statusCode, 200);
    assert.equal(editado.json().displayName, 'Temporal Editado');

    const baja = await rootClient({
      method: 'PUT',
      url: '/api/admin/users/' + temporal.id,
      payload: { isActive: false },
    });
    assert.equal(baja.statusCode, 200);
    assert.equal(baja.json().isActive, false);
    assert.equal((await cliente({ url: '/api/sites' })).statusCode, 401);
    assert.equal((await login(ctx.app, temporal.username)).res.statusCode, 401);

    const alta = await rootClient({
      method: 'PUT',
      url: '/api/admin/users/' + temporal.id,
      payload: { isActive: true },
    });
    assert.equal(alta.statusCode, 200);
    assert.equal((await login(ctx.app, temporal.username)).res.statusCode, 200);

    assert.equal((await rootClient({ method: 'PUT', url: '/api/admin/users/no-es-uuid', payload: {} })).statusCode, 400);
    assert.equal((await rootClient({ method: 'PUT', url: '/api/admin/users/' + randomUUID(), payload: {} })).statusCode, 404);

    const sistema = await ctx.createUser({ username: 'legacy.test', isSystem: true, isActive: false });
    assert.equal(
      (await rootClient({ method: 'PUT', url: '/api/admin/users/' + sistema.id, payload: { isActive: true } })).statusCode,
      409
    );
    assert.equal(
      (await rootClient({ method: 'POST', url: '/api/admin/users/' + sistema.id + '/password', payload: { password: TEST_NEW_PASSWORD } }))
        .statusCode,
      409
    );
  });

  test('un administrador no puede desactivarse, cambiarse el rol ni autoasignarse accesos', async () => {
    assert.equal(
      (await rootClient({ method: 'PUT', url: '/api/admin/users/' + root.id, payload: { isActive: false } })).statusCode,
      409
    );
    assert.equal(
      (await rootClient({ method: 'PUT', url: '/api/admin/users/' + root.id, payload: { roleCode: 'user' } })).statusCode,
      409
    );
    assert.equal(
      (await rootClient({ method: 'PUT', url: '/api/admin/users/' + root.id + '/permissions', payload: { codes: [] } })).statusCode,
      409
    );
    assert.equal(
      (await rootClient({ method: 'PUT', url: '/api/admin/users/' + root.id + '/sites', payload: { codes: ['CAP'] } })).statusCode,
      409
    );
  });

  test('asignar permisos y sitios reemplaza los anteriores y valida entradas', async () => {
    const operador = await ctx.createUser({ username: 'operador' });
    const sesion = await login(ctx.app, operador.username);
    const cliente = asClient(ctx.app, sesion);

    assert.equal((await cliente({ url: '/api/sites' })).statusCode, 403);

    assert.equal(
      (await rootClient({
        method: 'PUT',
        url: '/api/admin/users/' + operador.id + '/permissions',
        payload: { codes: ['permiso.inexistente'] },
      })).statusCode,
      400
    );
    assert.equal(
      (await rootClient({
        method: 'PUT',
        url: '/api/admin/users/' + operador.id + '/sites',
        payload: { codes: ['NOPE'] },
      })).statusCode,
      400
    );

    const permisos = await rootClient({
      method: 'PUT',
      url: '/api/admin/users/' + operador.id + '/permissions',
      payload: { codes: ['monitoring.sites.view', 'monitoring.hosts.view'] },
    });
    assert.equal(permisos.statusCode, 200);
    assert.deepEqual(permisos.json().permissions, ['monitoring.hosts.view', 'monitoring.sites.view']);

    const sitios = await rootClient({
      method: 'PUT',
      url: '/api/admin/users/' + operador.id + '/sites',
      payload: { codes: ['CAP'] },
    });
    assert.equal(sitios.statusCode, 200);
    assert.deepEqual(sitios.json().sites, ['CAP']);

    const lista = await cliente({ url: '/api/sites' });
    assert.equal(lista.statusCode, 200);
    assert.deepEqual(lista.json().map((s) => s.code), ['CAP']);

    const sesionActual = await cliente({ url: '/api/auth/session' });
    assert.deepEqual(sesionActual.json().permissions.sort(), ['monitoring.hosts.view', 'monitoring.sites.view']);
    assert.deepEqual(sesionActual.json().sites, ['CAP']);

    // Reemplazo completo: quitar todo deja al usuario sin permisos.
    await rootClient({ method: 'PUT', url: '/api/admin/users/' + operador.id + '/permissions', payload: { codes: [] } });
    assert.equal((await cliente({ url: '/api/sites' })).statusCode, 403);
  });

  test('reset de clave: valida, cierra sesiones y marca cambio obligatorio', async () => {
    const reseteable = await ctx.createUser({ username: 'reseteable' });
    const sesion = await login(ctx.app, reseteable.username);
    const cliente = asClient(ctx.app, sesion);

    assert.equal(
      (await rootClient({ method: 'POST', url: '/api/admin/users/' + reseteable.id + '/password', payload: { password: 'corta' } }))
        .statusCode,
      400
    );
    const reset = await rootClient({
      method: 'POST',
      url: '/api/admin/users/' + reseteable.id + '/password',
      payload: { password: TEST_NEW_PASSWORD },
    });
    assert.equal(reset.statusCode, 200);
    assert.equal((await cliente({ url: '/api/sites' })).statusCode, 401);
    assert.equal((await login(ctx.app, reseteable.username)).res.statusCode, 401);
    const nueva = await login(ctx.app, reseteable.username, TEST_NEW_PASSWORD);
    assert.equal(nueva.res.statusCode, 200);
    assert.equal(nueva.body.user.mustChangePassword, true);
  });

  test('el nombre de usuario no se puede modificar en una cuenta existente', async () => {
    const fijo = await ctx.createUser({ username: 'fijo' });
    const cambio = await rootClient({
      method: 'PUT',
      url: '/api/admin/users/' + fijo.id,
      payload: { username: 'otro.nombre' },
    });
    assert.equal(cambio.statusCode, 409);

    const mismo = await rootClient({
      method: 'PUT',
      url: '/api/admin/users/' + fijo.id,
      payload: { username: 'fijo', displayName: 'Fijo Editado' },
    });
    assert.equal(mismo.statusCode, 200);
    assert.equal(mismo.json().username, 'fijo');
    assert.equal(mismo.json().displayName, 'Fijo Editado');
  });

  test('eliminar usuario borra la cuenta y sus sesiones con protecciones', async () => {
    const borrable = await ctx.createUser({ username: 'borrable', permissions: ['users.view'] });
    const cliente = asClient(ctx.app, await login(ctx.app, borrable.username));
    assert.equal((await cliente({ url: '/api/admin/users' })).statusCode, 200);

    assert.equal((await rootClient({ method: 'DELETE', url: '/api/admin/users/no-es-uuid' })).statusCode, 400);
    assert.equal((await rootClient({ method: 'DELETE', url: '/api/admin/users/' + randomUUID() })).statusCode, 404);
    assert.equal((await rootClient({ method: 'DELETE', url: '/api/admin/users/' + root.id })).statusCode, 409);

    const sistema = await ctx.createUser({ username: 'legacy.baja', isSystem: true, isActive: false });
    assert.equal((await rootClient({ method: 'DELETE', url: '/api/admin/users/' + sistema.id })).statusCode, 409);

    const baja = await rootClient({ method: 'DELETE', url: '/api/admin/users/' + borrable.id });
    assert.equal(baja.statusCode, 204);
    assert.equal((await cliente({ url: '/api/sites' })).statusCode, 401);
    assert.equal((await login(ctx.app, 'borrable')).res.statusCode, 401);

    const lista = await rootClient({ url: '/api/admin/users' });
    assert.ok(!lista.json().users.some((u) => u.username === 'borrable'));
  });

  test('un gestor no puede modificar ni resetear a un administrador', async () => {
    const gestor = await ctx.createUser({
      username: 'gestor2',
      permissions: ['users.manage', 'permissions.manage'],
    });
    const cliente = asClient(ctx.app, await login(ctx.app, gestor.username));
    assert.equal(
      (await cliente({ method: 'PUT', url: '/api/admin/users/' + root.id, payload: { displayName: 'Hackeado' } })).statusCode,
      403
    );
    assert.equal(
      (await cliente({
        method: 'POST',
        url: '/api/admin/users/' + root.id + '/password',
        payload: { password: TEST_NEW_PASSWORD },
      })).statusCode,
      403
    );
    assert.equal(
      (await cliente({
        method: 'PUT',
        url: '/api/admin/users/' + root.id + '/permissions',
        payload: { codes: ['users.view'] },
      })).statusCode,
      403
    );
    assert.equal(
      (await cliente({ method: 'DELETE', url: '/api/admin/users/' + root.id })).statusCode,
      403
    );
  });

  test('la auditoria administrativa no contiene claves ni hashes', async () => {
    const res = await rootClient({ url: '/api/admin/audit?limit=300' });
    assert.equal(res.statusCode, 200);
    const entries = res.json().entries;
    const actions = new Set(entries.map((e) => e.action));
    for (const esperada of [
      'user.create',
      'user.update',
      'user.deactivate',
      'user.permissions_update',
      'user.site_access_update',
      'user.password_reset',
      'user.delete',
    ]) {
      assert.ok(actions.has(esperada), 'falta auditoria de ' + esperada);
    }
    const serialized = JSON.stringify(entries);
    assert.ok(!serialized.includes(TEST_PASSWORD));
    assert.ok(!serialized.includes(TEST_NEW_PASSWORD));
    for (const entry of entries) {
      assert.equal(entry.details.password, undefined);
      assert.equal(entry.details.password_hash, undefined);
    }
  });

  test('el ultimo administrador activo no puede quedar sin reemplazo (defensa en base)', async () => {
    const creado = await rootClient({
      method: 'POST',
      url: '/api/admin/users',
      payload: { username: 'root2', displayName: 'Root 2', password: TEST_PASSWORD, roleCode: 'admin' },
    });
    assert.equal(creado.statusCode, 201);
    const root2 = creado.json();
    const root2Client = asClient(ctx.app, await login(ctx.app, 'root2'));

    assert.equal(
      (await root2Client({ method: 'PUT', url: '/api/admin/users/' + root2.id, payload: { isActive: false } })).statusCode,
      409
    );

    // Desactivar al primer administrador es valido mientras quede otro activo.
    const baja = await root2Client({ method: 'PUT', url: '/api/admin/users/' + root.id, payload: { isActive: false } });
    assert.equal(baja.statusCode, 200);

    // La base impide desactivar al unico administrador activo restante.
    await assert.rejects(
      ctx.pool.query('UPDATE users SET is_active = false WHERE id = $1', [root2.id]),
      /al menos un administrador activo/i
    );

    await ctx.pool.query('UPDATE users SET is_active = true WHERE id = $1', [root.id]);
  });
});
