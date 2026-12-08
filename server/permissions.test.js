import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PERMISSIONS, PERMISSION_CODES, syncPermissions } from './permissions.js';
import {
  createStubZabbix,
  createTestContext,
  login,
  asClient,
  databaseUrl,
} from './testSupport.js';

const d = databaseUrl() ? describe : describe.skip;
const NOMBRE = 'permisos, sitios autorizados y proteccion de datos';

d(NOMBRE, () => {
  let ctx;
  let root;
  let rootClient;
  let nobodyClient;
  let viewer;
  let viewerClient;
  let selector;
  let selectorClient;

  before(async () => {
    ctx = await createTestContext({
      zabbix: createStubZabbix({
        hosts: {
          '101': { tags: [{ tag: 'sitio', value: 'CAP' }] },
          '202': { tags: [{ tag: 'sitio', value: 'MER' }] },
        },
        items: { '9001': { hostid: '101' }, '9002': { hostid: '202' } },
      }),
    });
    root = await ctx.createUser({ username: 'root', role: 'admin' });
    rootClient = asClient(ctx.app, await login(ctx.app, root.username));

    const nobody = await ctx.createUser({ username: 'nadie' });
    nobodyClient = asClient(ctx.app, await login(ctx.app, nobody.username));

    viewer = await ctx.createUser({
      username: 'viewer',
      sites: ['CAP'],
      permissions: [
        'monitoring.sites.view',
        'monitoring.hosts.view',
        'monitoring.hosts.configure',
        'monitoring.telemetry.view',
        'monitoring.scope.configure',
      ],
    });
    viewerClient = asClient(ctx.app, await login(ctx.app, viewer.username));

    selector = await ctx.createUser({
      username: 'selector',
      sites: ['CAP'],
      permissions: ['monitoring.sites.view', 'monitoring.sites.select', 'monitoring.scope.configure'],
    });
    selectorClient = asClient(ctx.app, await login(ctx.app, selector.username));
  });

  after(async () => {
    if (ctx) await ctx.close();
  });

  test('deny-by-default: sin permisos solo se accede a la propia sesion', async () => {
    for (const url of ['/api/sites', '/api/categories', '/api/zabbix/dashboard', '/api/admin/users', '/api/admin/audit']) {
      assert.equal((await nobodyClient({ url })).statusCode, 403, url + ' debe estar denegado');
    }
    assert.equal((await nobodyClient({ url: '/api/sites/CAP/topology' })).statusCode, 403);

    const propias = await nobodyClient({ url: '/api/me/sites' });
    assert.equal(propias.statusCode, 200);
    assert.deepEqual(propias.json(), []);

    const config = await nobodyClient({ url: '/api/me/config' });
    assert.equal(config.statusCode, 200);
    assert.equal(config.json().config, null);
  });

  test('el administrador accede a todo sin permisos individuales', async () => {
    const sitios = await rootClient({ url: '/api/sites' });
    assert.equal(sitios.statusCode, 200);
    assert.ok(sitios.json().length >= 20);

    assert.equal((await rootClient({ url: '/api/categories' })).statusCode, 200);
    assert.equal((await rootClient({ url: '/api/admin/permissions' })).statusCode, 200);
    assert.equal((await rootClient({ url: '/api/admin/audit' })).statusCode, 200);

    const mios = await rootClient({ url: '/api/me/sites' });
    assert.equal(mios.statusCode, 200);
    assert.equal(mios.json().length, sitios.json().length);

    // topology.view tambien se concede por rol, no por asignacion individual.
    assert.equal((await rootClient({ url: '/api/sites/CAP/topology' })).statusCode, 200);
  });

  test('un permiso concedido habilita solo lo permitido y solo en sitios autorizados', async () => {
    const sitios = await viewerClient({ url: '/api/sites' });
    assert.equal(sitios.statusCode, 200);
    assert.deepEqual(sitios.json().map((s) => s.code), ['CAP']);

    const mios = await viewerClient({ url: '/api/me/sites' });
    assert.deepEqual(mios.json().map((s) => s.code), ['CAP']);

    const hosts = await viewerClient({ url: '/api/sites/CAP/hosts' });
    assert.equal(hosts.statusCode, 200);
    assert.equal(hosts.json().count, 1);
    assert.equal(hosts.json().hosts[0].hostid, '101');

    // Sin topology.view no puede abrir la topologia.
    assert.equal((await viewerClient({ url: '/api/sites/CAP/topology' })).statusCode, 403);
  });

  test('no hay IDOR: hosts, items y endpoints de otro sitio quedan bloqueados', async () => {
    assert.equal((await viewerClient({ url: '/api/sites/MER/hosts' })).statusCode, 403);
    assert.equal((await viewerClient({ url: '/api/sites/MER/topology' })).statusCode, 403);
    assert.equal((await viewerClient({ url: '/api/hosts/202/telemetry' })).statusCode, 403);
    assert.equal((await viewerClient({ url: '/api/hosts/202/history' })).statusCode, 403);

    const propio = await viewerClient({ method: 'PUT', url: '/api/hosts/101/config', payload: { criticality: 'productive' } });
    assert.equal(propio.statusCode, 200);
    const ajeno = await viewerClient({ method: 'PUT', url: '/api/hosts/202/config', payload: { criticality: 'productive' } });
    assert.equal(ajeno.statusCode, 403);
    assert.equal((await viewerClient({ method: 'DELETE', url: '/api/hosts/202/config' })).statusCode, 403);

    const itemsPropios = await viewerClient({
      method: 'POST',
      url: '/api/zabbix/items/values',
      payload: { itemIds: ['9001'] },
    });
    assert.equal(itemsPropios.statusCode, 200);
    assert.deepEqual(itemsPropios.json().items.map((i) => i.itemid), ['9001']);

    const itemsAjenos = await viewerClient({
      method: 'POST',
      url: '/api/zabbix/items/values',
      payload: { itemIds: ['9002'] },
    });
    assert.equal(itemsAjenos.statusCode, 403);
  });

  test('la seleccion visual exige permiso y no amplia la autorizacion', async () => {
    assert.equal(
      (await viewerClient({ method: 'PUT', url: '/api/me/sites', payload: { codes: ['CAP'] } })).statusCode,
      403
    );

    const valida = await selectorClient({ method: 'PUT', url: '/api/me/sites', payload: { codes: ['CAP'] } });
    assert.equal(valida.statusCode, 200);
    assert.deepEqual(valida.json().codes, ['CAP']);

    const amplia = await selectorClient({ method: 'PUT', url: '/api/me/sites', payload: { codes: ['MER'] } });
    assert.equal(amplia.statusCode, 403);
    assert.match(amplia.json().error, /fuera de su acceso autorizado/);

    const mezcla = await selectorClient({ method: 'PUT', url: '/api/me/sites', payload: { codes: ['CAP', 'MER'] } });
    assert.equal(mezcla.statusCode, 403);

    assert.equal((await selectorClient({ url: '/api/me/sites' })).json().length, 1);
  });

  test('la configuracion de monitoreo no permite elegir sitios no autorizados', async () => {
    // Sin monitoring.sites.select la seleccion entrante se ignora y se conserva
    // el conjunto de sitios autorizados.
    const guardado = await viewerClient({
      method: 'PUT',
      url: '/api/me/config',
      payload: { enabledSites: ['MER'], tema: 'oscuro' },
    });
    assert.equal(guardado.statusCode, 200);
    const config = (await viewerClient({ url: '/api/me/config' })).json().config;
    assert.deepEqual(config.enabledSites, ['CAP']);
    assert.equal(config.tema, 'oscuro');

    const selectAjeno = await selectorClient({
      method: 'PUT',
      url: '/api/me/config',
      payload: { enabledSites: ['MER'] },
    });
    assert.equal(selectAjeno.statusCode, 403);

    const selectPropio = await selectorClient({
      method: 'PUT',
      url: '/api/me/config',
      payload: { enabledSites: ['CAP'] },
    });
    assert.equal(selectPropio.statusCode, 200);

    const adminAjeno = await rootClient({
      method: 'PUT',
      url: '/api/me/config',
      payload: { enabledSites: ['MER'] },
    });
    assert.equal(adminAjeno.statusCode, 200);
    assert.deepEqual((await rootClient({ url: '/api/me/config' })).json().config.enabledSites, ['MER']);
  });

  test('los permisos retirados del registro se desactivan sin borrar asignaciones', async () => {
    await ctx.pool.query(
      "INSERT INTO permissions (code, label, description, module, section, action) VALUES ('future.report.view','Reporte futuro','', 'Futuro','Reportes','view')"
    );
    await ctx.pool.query(
      "INSERT INTO user_permissions (user_id, permission_code) VALUES ($1, 'future.report.view')",
      [viewer.id]
    );

    await syncPermissions(ctx.pool, () => {});
    const fila = (await ctx.pool.query("SELECT is_active FROM permissions WHERE code = 'future.report.view'")).rows[0];
    assert.equal(fila.is_active, false);
    const asignacion = await ctx.pool.query(
      "SELECT 1 FROM user_permissions WHERE user_id = $1 AND permission_code = 'future.report.view'",
      [viewer.id]
    );
    assert.equal(asignacion.rowCount, 1, 'la asignacion historica debe conservarse');

    const sesion = await viewerClient({ url: '/api/auth/session' });
    assert.ok(!sesion.json().permissions.includes('future.report.view'));

    // Un permiso que vuelve al registro se reactiva (no se duplica).
    const extra = {
      code: 'future.report.view',
      label: 'Reporte futuro',
      description: '',
      module: 'Futuro',
      section: 'Reportes',
      action: 'view',
    };
    PERMISSIONS.push(extra);
    PERMISSION_CODES.push(extra.code);
    try {
      await syncPermissions(ctx.pool, () => {});
      const reactivado = (await ctx.pool.query("SELECT is_active FROM permissions WHERE code = 'future.report.view'")).rows[0];
      assert.equal(reactivado.is_active, true);
    } finally {
      PERMISSIONS.pop();
      PERMISSION_CODES.pop();
      await syncPermissions(ctx.pool, () => {});
      await ctx.pool.query("DELETE FROM user_permissions WHERE permission_code = 'future.report.view'");
      await ctx.pool.query("DELETE FROM permissions WHERE code = 'future.report.view'");
    }
  });

  test('el catalogo de permisos es explicito y esta sincronizado', async () => {
    const { rows } = await ctx.pool.query('SELECT code, module, section, action, is_active FROM permissions');
    assert.equal(rows.length, PERMISSIONS.length);
    assert.equal(rows.filter((r) => r.is_active).length, PERMISSIONS.length);
    for (const r of rows) {
      assert.ok(r.module && r.section && r.action, 'metadatos completos para ' + r.code);
    }
  });
});
