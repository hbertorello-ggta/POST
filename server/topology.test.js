import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext, login, asClient, databaseUrl } from './testSupport.js';

const d = databaseUrl() ? describe : describe.skip;
const NOMBRE = 'topologia compartida por sitio';

d(NOMBRE, () => {
  let ctx;
  let rootClient;
  let viewer;
  let viewerClient;
  let editorClient;
  let outsiderClient;

  const NODOS = [
    { id: 'n1', type: 'switch', label: 'Switch principal', x: 10, y: 20 },
    { id: 'n2', type: 'server', label: 'Servidor', x: 40, y: 60 },
  ];
  const ENLACES = [{ id: 'l1', source: 'n1', target: 'n2' }];

  before(async () => {
    ctx = await createTestContext();
    const root = await ctx.createUser({ username: 'root', role: 'admin' });
    rootClient = asClient(ctx.app, await login(ctx.app, root.username));

    viewer = await ctx.createUser({
      username: 'viewer',
      sites: ['CAP'],
      permissions: ['topology.view'],
    });
    viewerClient = asClient(ctx.app, await login(ctx.app, viewer.username));

    const editor = await ctx.createUser({
      username: 'editor',
      sites: ['CAP'],
      permissions: ['topology.view', 'topology.edit'],
    });
    editorClient = asClient(ctx.app, await login(ctx.app, editor.username));

    const outsider = await ctx.createUser({
      username: 'outsider',
      sites: ['MER'],
      permissions: ['topology.view', 'topology.edit'],
    });
    outsiderClient = asClient(ctx.app, await login(ctx.app, outsider.username));
  });

  after(async () => {
    if (ctx) await ctx.close();
  });

  test('sin topologia guardada responde persisted=false', async () => {
    const res = await viewerClient({ url: '/api/sites/CAP/topology' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().persisted, false);
    assert.equal(res.json().nodes, null);
  });

  test('topology.view no permite editar ni borrar', async () => {
    assert.equal(
      (await viewerClient({ method: 'PUT', url: '/api/sites/CAP/topology', payload: { nodes: NODOS, links: ENLACES } })).statusCode,
      403
    );
    assert.equal((await viewerClient({ method: 'DELETE', url: '/api/sites/CAP/topology' })).statusCode, 403);
  });

  test('topology.edit guarda una unica topologia compartida por sitio', async () => {
    const guardado = await editorClient({
      method: 'PUT',
      url: '/api/sites/CAP/topology',
      payload: { nodes: NODOS, links: ENLACES },
    });
    assert.equal(guardado.statusCode, 200);
    assert.equal(guardado.json().persisted, true);

    // Otros usuarios autorizados ven exactamente la misma topologia.
    for (const client of [viewerClient, rootClient]) {
      const leido = await client({ url: '/api/sites/CAP/topology' });
      assert.equal(leido.statusCode, 200);
      assert.equal(leido.json().persisted, true);
      assert.deepEqual(leido.json().nodes, NODOS);
      assert.deepEqual(leido.json().links, ENLACES);
      assert.ok(leido.json().updatedAt);
    }
  });

  test('un editor de otro sitio no puede leer ni escribir la topologia de CAP', async () => {
    assert.equal((await outsiderClient({ url: '/api/sites/CAP/topology' })).statusCode, 403);
    assert.equal(
      (await outsiderClient({ method: 'PUT', url: '/api/sites/CAP/topology', payload: { nodes: [], links: [] } })).statusCode,
      403
    );
    assert.equal((await outsiderClient({ method: 'DELETE', url: '/api/sites/CAP/topology' })).statusCode, 403);
  });

  test('valida payload y codigo de sitio', async () => {
    assert.equal(
      (await editorClient({ method: 'PUT', url: '/api/sites/CAP/topology', payload: { nodes: 'no', links: [] } })).statusCode,
      400
    );
    assert.equal(
      (await editorClient({ method: 'PUT', url: '/api/sites/X/topology', payload: { nodes: [], links: [] } })).statusCode,
      400
    );
    assert.equal((await editorClient({ url: '/api/sites/X/topology' })).statusCode, 400);
  });

  test('la actualizacion es cooperativa: el ultimo cambio gana', async () => {
    const otroEditor = await ctx.createUser({
      username: 'editor2',
      sites: ['CAP'],
      permissions: ['topology.view', 'topology.edit'],
    });
    const otro = asClient(ctx.app, await login(ctx.app, otroEditor.username));
    const nuevo = [{ id: 'n3', type: 'firewall', label: 'Firewall', x: 0, y: 0 }];
    assert.equal(
      (await otro({ method: 'PUT', url: '/api/sites/CAP/topology', payload: { nodes: nuevo, links: [] } })).statusCode,
      200
    );
    assert.deepEqual((await viewerClient({ url: '/api/sites/CAP/topology' })).json().nodes, nuevo);
  });

  test('borrar la topologia la deja sin persistencia y se audita', async () => {
    const borrado = await editorClient({ method: 'DELETE', url: '/api/sites/CAP/topology' });
    assert.equal(borrado.statusCode, 204);
    assert.equal((await viewerClient({ url: '/api/sites/CAP/topology' })).json().persisted, false);

    const audit = await rootClient({ url: '/api/admin/audit?action=topology.update&limit=50' });
    assert.equal(audit.statusCode, 200);
    assert.ok(audit.json().entries.length >= 2);
    assert.ok(audit.json().entries.every((e) => e.site_code === 'CAP'));
    const detalle = audit.json().entries[0].details;
    assert.equal(typeof detalle.nodes, 'number');
    assert.equal(typeof detalle.links, 'number');

    const borrados = await rootClient({ url: '/api/admin/audit?action=topology.delete&limit=50' });
    assert.ok(borrados.json().entries.length >= 1);
  });
});
