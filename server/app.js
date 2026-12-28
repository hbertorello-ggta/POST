import Fastify from 'fastify';
import { pool as defaultPool, createQueryCache } from './db.js';
import { ZabbixError } from './zabbix.js';
import { classify, matchesCondition, validateRules } from './classify.js';
import { fetchHostDetailTelemetry, fetchHostHistory, fetchLiveDashboard, fetchZabbixItemValues } from './zabbixData.js';
import { PERMISSIONS, syncPermissions } from './permissions.js';
import { hashPassword, validatePassword, verifyPassword, dummyVerify } from './passwords.js';
import {
  SESSION_COOKIE,
  audit,
  clearCookie,
  clearLoginFailures,
  cookieOptions,
  createSession,
  destroySession,
  destroyUserSessions,
  hasPermission,
  isLoginLocked,
  loadSessionAuth,
  registerAuthHook,
  registerLoginFailure,
  requirePermission,
  serializeCookie,
  sessionPayload,
} from './auth.js';
import { HttpError, createAccess } from './access.js';
import { USERNAME_RE } from './bootstrap.js';
import { createAssistant } from './assistant.js';
import { AdUnavailableError, createAdClient } from './ad.js';
import { loadBuildInfo } from './build-info.js';

const CODE_RE = /^[A-Z0-9]{2,5}$/;
const CAT_RE = /^[a-z0-9_]{2,30}$/;
const HOSTID_RE = /^\d+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const CRITICALITY = new Set(['productive', 'support']);
const flag = (v) => ['1', 'true', 'yes'].includes(String(v).toLowerCase());
const ROLE_CODES = new Set(['admin', 'user']);
const AUTH_PROVIDERS = new Set(['local', 'ad']);

const SITE_COLS = 'code, name, location, active, sort_order';
const CAT_COLS = 'code, label, icon, priority, rules, active, sort_order';
const USER_SELECT =
  'SELECT u.id, u.username, u.display_name, u.email, u.auth_provider, u.external_id, ' +
  'u.role_code, u.is_active, u.is_system, u.must_change_password, u.last_login_at, ' +
  'u.created_at, u.updated_at, r.label AS role_label, r.is_superadmin ' +
  'FROM users u JOIN roles r ON r.code = u.role_code';

export function buildApp({ pool = defaultPool, zabbix, ad, config, logger } = {}) {
  if (!zabbix) throw new Error('buildApp requiere un cliente Zabbix');
  if (!config) throw new Error('buildApp requiere configuracion');

  const app = Fastify({
    logger: logger ?? { level: process.env.LOG_LEVEL ?? 'info' },
    trustProxy: config.trustProxy ?? 'loopback',
  });
  const access = createAccess({ zabbix });
  const adClient = ad ?? createAdClient(config.ad);
  const query = (text, params) => pool.query(text, params);
  const { cachedQuery, invalidateQueryCache } = createQueryCache(pool);
  const dashboardCache = new Map();
  const DASHBOARD_CACHE_TTL = 10_000; // 10s cache para usuarios con mismos sitios
  const invalidateDashboardCache = (userId = null) => {
    if (!userId) {
      dashboardCache.clear();
      return;
    }
    const prefix = userId + ':';
    for (const key of dashboardCache.keys()) {
      if (key.startsWith(prefix)) dashboardCache.delete(key);
    }
  };
  const bad = (reply, msg, code = 400) => reply.code(code).send({ error: msg });
  const superadmin = (req) => Boolean(req.auth?.user.role.isSuperadmin);

  // Acepta cuerpo vacio con Content-Type JSON (DELETE/PUT desde fetch).
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    if (!body) return done(null, undefined);
    try { done(null, JSON.parse(body)); } catch (e) { e.statusCode = 400; done(e); }
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZabbixError) return reply.code(502).send({ error: 'Zabbix: ' + err.message });
    if (err instanceof HttpError) return reply.code(err.statusCode).send({ error: err.message });
    app.log.error(err);
    reply.code(err.statusCode ?? 500).send({ error: err.statusCode ? err.message : 'Error interno' });
  });

  // Deny-by-default: todo exige sesion salvo las rutas publicas declaradas.
  registerAuthHook(app, { pool, config });

  // ---- Autenticacion ----
  app.post('/api/auth/login', async (req, reply) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return bad(reply, 'Usuario y clave son obligatorios');
    }
    const ip = req.ip;
    if (isLoginLocked(ip, username)) {
      await audit(pool, req, {
        action: 'auth.login',
        actorUsername: username,
        success: false,
        details: { reason: 'throttled' },
      });
      return reply.code(429).send({ error: 'Demasiados intentos fallidos. Intente nuevamente en unos minutos.' });
    }

    const { rows } = await query(
      'SELECT u.id, u.username, u.display_name, u.email, u.password_hash, u.auth_provider, u.is_active ' +
        'FROM users u WHERE lower(u.username) = lower($1)',
      [username.trim()]
    );
    const user = rows[0];
    let valid = false;
    if (user && user.is_active && user.auth_provider === 'local' && user.password_hash) {
      valid = await verifyPassword(password, user.password_hash);
    } else if (user && user.is_active && user.auth_provider === 'ad') {
      try {
        valid = await adClient.authenticate(user.username, password);
      } catch (err) {
        const isUnavailable = err instanceof AdUnavailableError || err?.name === 'AdUnavailableError';
        req.log?.error?.({ err }, 'Error al autenticar contra Active Directory');
        await audit(pool, req, {
          action: 'auth.login',
          actorUsername: username,
          targetType: 'user',
          targetId: user.id,
          success: false,
          details: { reason: isUnavailable ? 'ad_unavailable' : 'ad_error', provider: 'ad' },
        });
        return reply.code(503).send({
          error: 'No se pudo validar la cuenta con Active Directory. Intente nuevamente en unos momentos.',
        });
      }
    } else {
      await dummyVerify(password);
    }

    if (!valid) {
      registerLoginFailure(ip, username, config);
      await audit(pool, req, {
        action: 'auth.login',
        actorUsername: username,
        targetType: 'user',
        targetId: user?.id ?? null,
        success: false,
        details: { reason: user ? 'invalid_credentials' : 'unknown_user' },
      });
      return reply.code(401).send({ error: 'Usuario o clave incorrectos' });
    }

    clearLoginFailures(ip, username);
    const session = await createSession(pool, user.id, {
      ip,
      userAgent: req.headers['user-agent'],
      ttlHours: config.sessionTtlHours,
    });
    await query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
    reply.header('set-cookie', serializeCookie(SESSION_COOKIE, session.token, cookieOptions(config)));

    const auth = await loadSessionAuth(pool, session.token);
    await audit(pool, req, {
      action: 'auth.login',
      actorUserId: user.id,
      actorUsername: user.username,
      targetType: 'user',
      targetId: user.id,
      details: { result: 'ok' },
    });
    return sessionPayload(auth);
  });

  app.get('/api/auth/session', async (req) => {
    if (!req.auth) return { authenticated: false };
    return sessionPayload(req.auth);
  });

  app.post('/api/auth/logout', async (req, reply) => {
    if (req.auth) {
      await audit(pool, req, {
        action: 'auth.logout',
        targetType: 'user',
        targetId: req.auth.user.id,
      });
    }
    await destroySession(pool, req.sessionToken);
    reply.header('set-cookie', clearCookie(SESSION_COOKIE, cookieOptions(config)));
    return { ok: true };
  });

  app.post('/api/auth/password', async (req, reply) => {
    if (!req.auth) return reply.code(401).send({ error: 'Sesion no valida' });
    const { currentPassword, newPassword } = req.body ?? {};
    if (req.auth.user.authProvider !== 'local') {
      return bad(reply, 'La clave se administra en el proveedor de identidad externo');
    }
    const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.auth.user.id]);
    const ok = rows[0]?.password_hash ? await verifyPassword(String(currentPassword ?? ''), rows[0].password_hash) : false;
    if (!ok) return bad(reply, 'La clave actual no es correcta', 403);
    const pwdError = validatePassword(newPassword);
    if (pwdError) return bad(reply, pwdError);
    const hash = await hashPassword(newPassword);
    await query('UPDATE users SET password_hash = $2, must_change_password = false, updated_at = now() WHERE id = $1', [
      req.auth.user.id,
      hash,
    ]);
    await destroyUserSessions(pool, req.auth.user.id, req.sessionToken);
    await audit(pool, req, {
      action: 'auth.password_change',
      targetType: 'user',
      targetId: req.auth.user.id,
    });
    return { ok: true };
  });

  // ---- Salud (publica) ----
  app.get('/api/health', async () => {
    const out = { ok: true, build: loadBuildInfo(), db: false, zabbix: { configured: zabbix.configured } };
    try { await query('SELECT 1'); out.db = true; } catch (e) { out.ok = false; out.dbError = e.message; }
    if (zabbix.configured) {
      try {
        out.zabbix.version = await zabbix.cached('version', 60_000, () => zabbix.rpc('apiinfo.version'));
        await zabbix.cached('auth-check', 60_000, () => zabbix.rpc('host.get', { output: ['hostid'], limit: 1 }));
        out.zabbix.authOk = true;
      } catch (e) { out.ok = false; out.zabbix.authOk = false; out.zabbix.error = e.message; }
    }
    return out;
  });

  // ---- Sitios (catalogo) ----
  app.get('/api/sites', { preHandler: requirePermission('monitoring.sites.view') }, async (req) => {
    const { rows } = await cachedQuery('SELECT ' + SITE_COLS + ' FROM sites ORDER BY sort_order, code');
    if (superadmin(req)) return rows;
    const allowed = new Set(req.auth.siteCodes ?? []);
    return rows.filter((s) => allowed.has(s.code));
  });

  app.post('/api/sites', { preHandler: requirePermission('catalog.sites.manage') }, async (req, reply) => {
    const { code, name, location = null, active = true, sort_order = 0 } = req.body ?? {};
    const c = String(code ?? '').toUpperCase();
    if (!CODE_RE.test(c)) return bad(reply, 'Codigo invalido (2 a 5 letras/numeros)');
    if (!name?.trim()) return bad(reply, 'El nombre es obligatorio');
    try {
      const { rows } = await query(
        'INSERT INTO sites(code,name,location,active,sort_order) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [c, name.trim(), location, active, sort_order]
      );
      invalidateQueryCache('sites');
      invalidateDashboardCache();
      await audit(pool, req, {
        action: 'site.create',
        targetType: 'site',
        targetId: c,
        siteCode: c,
        details: { name: name.trim() },
      });
      return reply.code(201).send(rows[0]);
    } catch (e) {
      if (e.code === '23505') return reply.code(409).send({ error: 'El codigo ' + c + ' ya existe' });
      throw e;
    }
  });

  app.put('/api/sites/:code', { preHandler: requirePermission('catalog.sites.manage') }, async (req, reply) => {
    const code = String(req.params.code ?? '').toUpperCase();
    const { name, location, active, sort_order } = req.body ?? {};
    const { rows } = await query(
      'UPDATE sites SET name = COALESCE($2,name), location = COALESCE($3,location), ' +
        'active = COALESCE($4,active), sort_order = COALESCE($5,sort_order), updated_at = now() ' +
        'WHERE code = $1 RETURNING *',
      [code, name, location, active, sort_order]
    );
    if (!rows[0]) return reply.code(404).send({ error: 'Sitio no encontrado' });
    invalidateQueryCache('sites');
    invalidateDashboardCache();
    await audit(pool, req, {
      action: 'site.update',
      targetType: 'site',
      targetId: code,
      siteCode: code,
      details: { active: rows[0].active, name: rows[0].name },
    });
    return rows[0];
  });

  app.delete('/api/sites/:code', { preHandler: requirePermission('catalog.sites.manage') }, async (req, reply) => {
    const code = String(req.params.code ?? '').toUpperCase();
    const { rowCount } = await query('DELETE FROM sites WHERE code = $1', [code]);
    if (!rowCount) return reply.code(404).send({ error: 'Sitio no encontrado' });
    invalidateQueryCache('sites');
    invalidateDashboardCache();
    await audit(pool, req, {
      action: 'site.delete',
      targetType: 'site',
      targetId: code,
      siteCode: code,
    });
    return reply.code(204).send();
  });

  // ---- Sitios autorizados del usuario y seleccion visual ----
  app.get('/api/me/sites', async (req) => {
    if (superadmin(req)) {
      return (await query('SELECT ' + SITE_COLS + ' FROM sites WHERE active ORDER BY sort_order, code')).rows;
    }
    return (await query(
      'SELECT s.code, s.name, s.location FROM user_sites u JOIN sites s ON s.code = u.site_code ' +
        'WHERE u.user_id = $1 AND s.active ORDER BY u.position, s.code',
      [req.auth.user.id]
    )).rows;
  });

  app.put('/api/me/sites', { preHandler: requirePermission('monitoring.sites.select') }, async (req, reply) => {
    const codes = req.body?.codes;
    if (!Array.isArray(codes)) return bad(reply, 'Se esperaba { codes: [...] }');
    const wanted = [...new Set(codes.map((c) => String(c).toUpperCase()))];
    const existing = new Set((await query('SELECT code FROM sites WHERE active')).rows.map((r) => r.code));
    if (wanted.some((c) => !existing.has(c))) return bad(reply, 'Algun codigo de sitio no existe o esta inactivo');
    if (!superadmin(req)) {
      const allowed = new Set(req.auth.siteCodes ?? []);
      if (wanted.some((c) => !allowed.has(c))) {
        return reply.code(403).send({ error: 'No puede seleccionar sitios fuera de su acceso autorizado' });
      }
    }
    await query(
      "INSERT INTO user_settings(user_id, key, value) VALUES ($1, 'selected_sites', $2::jsonb) " +
        "ON CONFLICT (user_id, key) DO UPDATE SET value = $2::jsonb, updated_at = now()",
      [req.auth.user.id, JSON.stringify(wanted)]
    );
    return { codes: wanted };
  });

  // ---- Categorias de dispositivo (reglas de tags editables) ----
  const loadCategories = async () => (await cachedQuery('SELECT ' + CAT_COLS + ' FROM device_categories ORDER BY sort_order, code')).rows;

  app.get('/api/categories', { preHandler: requirePermission('monitoring.hosts.view') }, async () => loadCategories());

  app.post('/api/categories', { preHandler: requirePermission('catalog.categories.manage') }, async (req, reply) => {
    const { code, label, icon = 'server', priority = 0, rules = [], active = true, sort_order = 0 } = req.body ?? {};
    if (!CAT_RE.test(code ?? '')) return bad(reply, 'Codigo invalido (a-z, 0-9, _; 2 a 30 caracteres)');
    if (!label?.trim()) return bad(reply, 'La etiqueta es obligatoria');
    const err = validateRules(rules);
    if (err) return bad(reply, err);
    try {
      const { rows } = await query(
        'INSERT INTO device_categories(code,label,icon,priority,rules,active,sort_order) ' +
          'VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ' + CAT_COLS,
        [code, label.trim(), icon, priority, JSON.stringify(rules), active, sort_order]
      );
      invalidateQueryCache('device_categories');
      invalidateDashboardCache();
      await audit(pool, req, {
        action: 'category.create',
        targetType: 'category',
        targetId: code,
        details: { label: label.trim() },
      });
      return reply.code(201).send(rows[0]);
    } catch (e) {
      if (e.code === '23505') return reply.code(409).send({ error: 'La categoria ' + code + ' ya existe' });
      throw e;
    }
  });

  app.put('/api/categories/:code', { preHandler: requirePermission('catalog.categories.manage') }, async (req, reply) => {
    const { label, icon, priority, rules, active, sort_order } = req.body ?? {};
    if (rules !== undefined) { const err = validateRules(rules); if (err) return bad(reply, err); }
    const { rows } = await query(
      'UPDATE device_categories SET label = COALESCE($2,label), icon = COALESCE($3,icon), ' +
        'priority = COALESCE($4,priority), rules = COALESCE($5::jsonb,rules), ' +
        'active = COALESCE($6,active), sort_order = COALESCE($7,sort_order) ' +
        'WHERE code = $1 RETURNING ' + CAT_COLS,
      [req.params.code, label, icon, priority, rules === undefined ? null : JSON.stringify(rules), active, sort_order]
    );
    if (!rows[0]) return reply.code(404).send({ error: 'Categoria no encontrada' });
    invalidateQueryCache('device_categories');
    invalidateDashboardCache();
    await audit(pool, req, {
      action: 'category.update',
      targetType: 'category',
      targetId: req.params.code,
    });
    return rows[0];
  });

  app.delete('/api/categories/:code', { preHandler: requirePermission('catalog.categories.manage') }, async (req, reply) => {
    const { rowCount } = await query('DELETE FROM device_categories WHERE code = $1', [req.params.code]);
    if (!rowCount) return reply.code(404).send({ error: 'Categoria no encontrada' });
    invalidateQueryCache('device_categories');
    invalidateDashboardCache();
    await audit(pool, req, {
      action: 'category.delete',
      targetType: 'category',
      targetId: req.params.code,
    });
    return reply.code(204).send();
  });

  // ---- Ajustes por host (categoria manual, criticidad, nombre, ocultar) ----
  app.put('/api/hosts/:hostid/config', { preHandler: requirePermission('monitoring.hosts.configure') }, async (req, reply) => {
    const { hostid } = req.params;
    if (!HOSTID_RE.test(hostid)) return bad(reply, 'hostid invalido');
    await access.assertHost(req.auth, hostid);
    const user = req.auth.user.id;
    const body = req.body ?? {};
    const prev = (await query(
      'SELECT display_name, category_code, criticality, hidden FROM host_config WHERE user_id=$1 AND hostid=$2',
      [user, hostid]
    )).rows[0] ?? { display_name: null, category_code: null, criticality: null, hidden: false };
    const next = {
      display_name: 'display_name' in body ? (body.display_name?.trim() || null) : prev.display_name,
      category_code: 'category_code' in body ? body.category_code : prev.category_code,
      criticality: 'criticality' in body ? body.criticality : prev.criticality,
      hidden: 'hidden' in body ? Boolean(body.hidden) : prev.hidden,
    };
    if (next.criticality !== null && !CRITICALITY.has(next.criticality)) {
      return bad(reply, 'criticality debe ser productive, support o null');
    }
    if (!next.display_name && !next.category_code && !next.criticality && !next.hidden) {
      await query('DELETE FROM host_config WHERE user_id=$1 AND hostid=$2', [user, hostid]);
      invalidateQueryCache('host_config');
      invalidateDashboardCache(user);
      return { hostid, ...next };
    }
    try {
      await query(
        'INSERT INTO host_config(user_id,hostid,display_name,category_code,criticality,hidden) VALUES ($1,$2,$3,$4,$5,$6) ' +
          'ON CONFLICT (user_id,hostid) DO UPDATE SET display_name=$3, category_code=$4, criticality=$5, hidden=$6, updated_at=now()',
        [user, hostid, next.display_name, next.category_code, next.criticality, next.hidden]
      );
      invalidateQueryCache('host_config');
      invalidateDashboardCache(user);
    } catch (e) {
      if (e.code === '23503') return bad(reply, 'La categoria no existe');
      throw e;
    }
    await audit(pool, req, {
      action: 'host.config_update',
      targetType: 'host',
      targetId: hostid,
      details: { category: next.category_code, criticality: next.criticality, hidden: next.hidden },
    });
    return { hostid, ...next };
  });

  app.delete('/api/hosts/:hostid/config', { preHandler: requirePermission('monitoring.hosts.configure') }, async (req, reply) => {
    await access.assertHost(req.auth, req.params.hostid);
    await query('DELETE FROM host_config WHERE user_id=$1 AND hostid=$2', [req.auth.user.id, req.params.hostid]);
    invalidateQueryCache('host_config');
    invalidateDashboardCache(req.auth.user.id);
    return reply.code(204).send();
  });

  // ---- Hosts de un sitio: Zabbix (tag sitio) + categorias + ajustes del usuario ----
  const parseTagFilter = (raw) => {
    const i = raw.indexOf(':');
    return i === -1 ? { tag: raw.trim(), value: '' } : { tag: raw.slice(0, i).trim(), value: raw.slice(i + 1).trim() };
  };

  app.get('/api/sites/:code/hosts', { preHandler: requirePermission('monitoring.hosts.view') }, async (req, reply) => {
    const code = req.params.code.toUpperCase();
    await access.assertSite(req.auth, code);
    const { rowCount } = await query('SELECT 1 FROM sites WHERE code = $1', [code]);
    if (!rowCount) return reply.code(404).send({ error: 'Sitio no encontrado' });

    const q = req.query;
    const raw = await zabbix.cached('hosts:' + code, 30_000, () => zabbix.rpc('host.get', {
      output: ['hostid', 'host', 'name', 'status'],
      selectTags: ['tag', 'value'],
      selectInterfaces: ['ip', 'type', 'main'],
      tags: [{ tag: 'sitio', value: code, operator: 1 }], evaltype: 0, sortfield: 'name',
    }));
    const [categories, cfgRows] = await Promise.all([
      loadCategories(),
      cachedQuery('SELECT hostid, display_name, category_code, criticality, hidden FROM host_config WHERE user_id = $1', [req.auth.user.id]),
    ]);
    const cfg = new Map(cfgRows.rows.map((r) => [r.hostid, r]));

    let hosts = raw.map((h) => {
      const c = cfg.get(h.hostid);
      const auto = classify(h.tags, categories);
      return {
        hostid: h.hostid,
        host: h.host,
        name: h.name,
        displayName: c?.display_name || h.name,
        ips: [...new Set(h.interfaces.map((i) => i.ip))],
        enabled: h.status === '0',
        tags: h.tags,
        category: c?.category_code ?? auto ?? 'unclassified',
        categorySource: c?.category_code ? 'manual' : auto ? 'rules' : 'none',
        criticality: c?.criticality ?? null,
        hidden: c?.hidden ?? false,
      };
    });

    const conds = [].concat(q.tag ?? []).filter(Boolean).map(parseTagFilter);
    const text = String(q.q ?? '').trim().toLowerCase();
    hosts = hosts.filter((h) =>
      (flag(q.include_disabled) || h.enabled) &&
      (flag(q.include_hidden) || !h.hidden) &&
      conds.every((c) => matchesCondition(h.tags, c)) &&
      (!text || [h.displayName, h.host, ...h.ips].some((v) => v.toLowerCase().includes(text))));

    const summary = {};
    for (const h of hosts) summary[h.category] = (summary[h.category] ?? 0) + 1;
    if (q.category) hosts = hosts.filter((h) => h.category === q.category);

    return { site: code, count: hosts.length, summary, hosts };
  });

  // ---- Configuracion de monitoreo persistida por usuario ----
  app.get('/api/me/config', async (req) => {
    const { rows } = await query(
      "SELECT value FROM user_settings WHERE user_id = $1 AND key = 'monitoring_config'",
      [req.auth.user.id]
    );
    return { config: rows[0]?.value ?? null };
  });

  app.put('/api/me/config', { preHandler: requirePermission('monitoring.scope.configure') }, async (req, reply) => {
    const payload = req.body;
    if (!payload || typeof payload !== 'object') return bad(reply, 'Configuracion invalida');
    const stored = { ...payload };

    // enabledSites es seleccion visual: nunca modifica la autorizacion (user_sites).
    if (Array.isArray(payload.enabledSites)) {
      const existing = new Set((await query('SELECT code FROM sites WHERE active')).rows.map((r) => r.code));
      const selected = [...new Set(payload.enabledSites.map((c) => String(c).toUpperCase()).filter((c) => existing.has(c)))];
      if (hasPermission(req.auth, 'monitoring.sites.select')) {
        if (superadmin(req)) {
          stored.enabledSites = selected;
        } else {
          const allowed = new Set(req.auth.siteCodes ?? []);
          if (selected.some((c) => !allowed.has(c))) {
            return reply.code(403).send({ error: 'La seleccion incluye sitios fuera de su acceso autorizado' });
          }
          stored.enabledSites = selected;
        }
      } else {
        // Sin permiso de seleccion se conserva la seleccion previa (o los sitios autorizados).
        const prev = (await query(
          "SELECT value FROM user_settings WHERE user_id = $1 AND key = 'monitoring_config'",
          [req.auth.user.id]
        )).rows[0]?.value;
        stored.enabledSites = Array.isArray(prev?.enabledSites) ? prev.enabledSites : (req.auth.siteCodes ?? []);
      }
    }

    await query(
      "INSERT INTO user_settings(user_id, key, value) VALUES ($1, 'monitoring_config', $2::jsonb) " +
        "ON CONFLICT (user_id, key) DO UPDATE SET value = $2::jsonb, updated_at = now()",
      [req.auth.user.id, JSON.stringify(stored)]
    );
    return { ok: true, persisted: true };
  });

  // ---- Datos en tiempo real de Zabbix (dashboard, telemetria e historico) ----
  app.get('/api/zabbix/dashboard', { preHandler: requirePermission('monitoring.dashboard.view') }, async (req) => {
    const force = flag(req.query?.force);
    const limit = Math.min(5000, Math.max(100, Number(req.query?.limit ?? 2000))); // paginación opcional
    const [sitesRes, categories, cfgRes] = await Promise.all([
      cachedQuery('SELECT ' + SITE_COLS + ' FROM sites ORDER BY sort_order, code'),
      loadCategories(),
      cachedQuery('SELECT hostid, display_name, category_code, criticality, hidden FROM host_config WHERE user_id = $1', [req.auth.user.id]),
    ]);
    const dbSites = superadmin(req) ? sitesRes.rows : sitesRes.rows.filter((s) => (req.auth.siteCodes ?? []).includes(s.code));
    const userSiteCodes = req.auth.siteCodes ?? [];
    const cacheKey = `${req.auth.user.id}:${[...userSiteCodes].sort().join(',')}:${limit}`;

    if (!force) {
      const cached = dashboardCache.get(cacheKey);
      if (cached && cached.expires > Date.now()) {
        return access.filterDashboard(cached.data, req.auth);
      }
    }

    const data = await fetchLiveDashboard(zabbix, {
      dbSites,
      categories,
      hostConfigs: cfgRes.rows,
      userSiteCodes,
      force,
      limit,
    });

    dashboardCache.set(cacheKey, { data, expires: Date.now() + DASHBOARD_CACHE_TTL });

    // Limpieza periódica simple
    if (dashboardCache.size > 100) {
      const now = Date.now();
      for (const [k, v] of dashboardCache.entries()) {
        if (v.expires <= now) dashboardCache.delete(k);
      }
    }

    return access.filterDashboard(data, req.auth);
  });

  app.get('/api/hosts/:hostid/telemetry', { preHandler: requirePermission('monitoring.telemetry.view') }, async (req, reply) => {
    const { hostid } = req.params;
    if (!HOSTID_RE.test(hostid)) return bad(reply, 'hostid invalido');
    await access.assertHost(req.auth, hostid);
    return fetchHostDetailTelemetry(zabbix, hostid);
  });

  app.get('/api/hosts/:hostid/history', { preHandler: requirePermission('monitoring.telemetry.view') }, async (req, reply) => {
    const { hostid } = req.params;
    if (!HOSTID_RE.test(hostid)) return bad(reply, 'hostid invalido');
    await access.assertHost(req.auth, hostid);
    const period = String(req.query?.period ?? '24h');
    const itemid = req.query?.itemid ? String(req.query.itemid) : null;
    return fetchHostHistory(zabbix, hostid, period, itemid);
  });

  // ---- Topologia 3D compartida por sitio (una sola version por sitio) ----
  app.get('/api/sites/:code/topology', { preHandler: requirePermission('topology.view') }, async (req, reply) => {
    const code = String(req.params.code ?? '').toUpperCase();
    if (!CODE_RE.test(code)) return bad(reply, 'Codigo de sitio invalido');
    await access.assertSite(req.auth, code);
    const { rows } = await query(
      'SELECT nodes, links, updated_at, updated_by FROM site_topologies WHERE site_code = $1',
      [code]
    );
    if (rows.length === 0) return { site: code, nodes: null, links: null, persisted: false };
    return {
      site: code,
      nodes: Array.isArray(rows[0].nodes) ? rows[0].nodes : [],
      links: Array.isArray(rows[0].links) ? rows[0].links : [],
      updatedAt: rows[0].updated_at,
      updatedBy: rows[0].updated_by,
      persisted: true,
    };
  });

  app.put('/api/sites/:code/topology', { preHandler: requirePermission('topology.edit') }, async (req, reply) => {
    const code = String(req.params.code ?? '').toUpperCase();
    if (!CODE_RE.test(code)) return bad(reply, 'Codigo de sitio invalido');
    await access.assertSite(req.auth, code);
    const { nodes, links } = req.body ?? {};
    if (!Array.isArray(nodes) || !Array.isArray(links)) {
      return bad(reply, 'Se esperaba { nodes: [...], links: [...] }');
    }
    if (nodes.length > 5000 || links.length > 10000) return bad(reply, 'La topologia excede el tamano permitido');
    const { rows } = await query(
      'INSERT INTO site_topologies(site_code, nodes, links, updated_by) VALUES ($1, $2::jsonb, $3::jsonb, $4) ' +
        'ON CONFLICT (site_code) DO UPDATE SET nodes = $2::jsonb, links = $3::jsonb, updated_at = now(), updated_by = $4 ' +
        'RETURNING updated_at',
      [code, JSON.stringify(nodes), JSON.stringify(links), req.auth.user.id]
    );
    await audit(pool, req, {
      action: 'topology.update',
      targetType: 'site_topology',
      targetId: code,
      siteCode: code,
      details: { nodes: nodes.length, links: links.length },
    });
    return { ok: true, site: code, persisted: true, updatedAt: rows[0]?.updated_at };
  });

  app.delete('/api/sites/:code/topology', { preHandler: requirePermission('topology.edit') }, async (req, reply) => {
    const code = String(req.params.code ?? '').toUpperCase();
    if (!CODE_RE.test(code)) return bad(reply, 'Codigo de sitio invalido');
    await access.assertSite(req.auth, code);
    await query('DELETE FROM site_topologies WHERE site_code = $1', [code]);
    await audit(pool, req, {
      action: 'topology.delete',
      targetType: 'site_topology',
      targetId: code,
      siteCode: code,
    });
    return reply.code(204).send();
  });

  // ---- Lectura en lote de items Zabbix (nodos y lineas de topologia) ----
  app.post('/api/zabbix/items/values', { preHandler: requirePermission('monitoring.telemetry.view') }, async (req, reply) => {
    const itemIds = req.body?.itemIds;
    const force = Boolean(req.body?.force);
    if (!Array.isArray(itemIds)) return bad(reply, 'Se esperaba { itemIds: [...] }');
    if (itemIds.length > 500) return bad(reply, 'Se excede el limite de 500 items por consulta');
    if (!zabbix.configured) return { items: [], fetchedAt: new Date().toISOString(), unconfigured: true };
    await access.assertItems(req.auth, itemIds);
    return fetchZabbixItemValues(zabbix, itemIds, force);
  });

  // ---- Administracion: usuarios, permisos, accesos y auditoria ----
  const toPublicUser = (u, permissions = [], sites = []) => ({
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    email: u.email,
    authProvider: u.auth_provider,
    externalId: u.external_id,
    role: { code: u.role_code, label: u.role_label, isSuperadmin: u.is_superadmin },
    isActive: u.is_active,
    isSystem: u.is_system,
    mustChangePassword: u.must_change_password,
    lastLoginAt: u.last_login_at,
    createdAt: u.created_at,
    updatedAt: u.updated_at,
    permissions,
    sites,
  });

  const loadUser = async (id) => {
    const { rows } = await query(USER_SELECT + ' WHERE u.id = $1', [id]);
    return rows[0] ?? null;
  };

  app.get('/api/admin/permissions', { preHandler: requirePermission('users.view') }, async () => {
    const [permissions, roles] = await Promise.all([
      query('SELECT code, label, description, module, section, action, is_active FROM permissions ORDER BY module, section, action, code'),
      query('SELECT code, label, description, is_superadmin FROM roles ORDER BY sort_order, code'),
    ]);
    return { permissions: permissions.rows, roles: roles.rows };
  });

  // Listado de sitios para autorizacion por usuario (no requiere permisos de monitoreo).
  app.get('/api/admin/sites', { preHandler: requirePermission('users.view') }, async () => {
    const { rows } = await query('SELECT code, name, location, active FROM sites ORDER BY sort_order, code');
    return { sites: rows };
  });

  app.get('/api/admin/users', { preHandler: requirePermission('users.view') }, async (req) => {
    const q = String(req.query?.q ?? '').trim();
    const users = (await query(
      USER_SELECT +
        " WHERE u.is_system = false AND ($1 = '' OR lower(u.username) LIKE $2 OR lower(u.display_name) LIKE $2 OR lower(coalesce(u.email, '')) LIKE $2)" +
        ' ORDER BY u.is_active DESC, u.username',
      [q, '%' + q.toLowerCase() + '%']
    )).rows;
    const ids = users.map((u) => u.id);
    const [perms, sites] = await Promise.all([
      ids.length
        ? query('SELECT user_id, permission_code FROM user_permissions WHERE user_id = ANY($1::uuid[]) ORDER BY permission_code', [ids])
        : { rows: [] },
      ids.length
        ? query('SELECT user_id, site_code FROM user_sites WHERE user_id = ANY($1::uuid[]) ORDER BY position, site_code', [ids])
        : { rows: [] },
    ]);
    const permsBy = new Map();
    for (const r of perms.rows) {
      const list = permsBy.get(r.user_id) ?? [];
      list.push(r.permission_code);
      permsBy.set(r.user_id, list);
    }
    const sitesBy = new Map();
    for (const r of sites.rows) {
      const list = sitesBy.get(r.user_id) ?? [];
      list.push(r.site_code);
      sitesBy.set(r.user_id, list);
    }
    return { users: users.map((u) => toPublicUser(u, permsBy.get(u.id) ?? [], sitesBy.get(u.id) ?? [])) };
  });

  app.post('/api/admin/users', { preHandler: requirePermission('users.manage') }, async (req, reply) => {
    const body = req.body ?? {};
    const username = String(body.username ?? '').trim();
    const displayName = String(body.displayName ?? '').trim();
    const email = body.email ? String(body.email).trim() : null;
    const roleCode = String(body.roleCode ?? 'user');
    const authProvider = body.authProvider !== undefined ? String(body.authProvider) : 'local';
    if (!USERNAME_RE.test(username)) return bad(reply, 'Usuario invalido (3-64 caracteres: A-Z a-z 0-9 . _ -)');
    if (!displayName) return bad(reply, 'El nombre visible es obligatorio');
    if (email && !EMAIL_RE.test(email)) return bad(reply, 'Email invalido');
    if (!ROLE_CODES.has(roleCode)) return bad(reply, 'Rol invalido');
    if (!AUTH_PROVIDERS.has(authProvider)) return bad(reply, 'Proveedor de autenticacion invalido');
    if (authProvider === 'local') {
      const pwdError = validatePassword(body.password);
      if (pwdError) return bad(reply, pwdError);
    }
    if (roleCode === 'admin' && !superadmin(req)) {
      return reply.code(403).send({ error: 'Solo un administrador puede crear otro administrador' });
    }
    const grantsAccess =
      (Array.isArray(body.permissions) && body.permissions.length > 0) ||
      (Array.isArray(body.sites) && body.sites.length > 0);
    if (grantsAccess && !hasPermission(req.auth, 'permissions.manage')) {
      return reply.code(403).send({ error: 'Se requiere permiso permissions.manage para asignar permisos o sitios' });
    }

    let created;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const hash = authProvider === 'local' ? await hashPassword(body.password) : null;
      const { rows } = await client.query(
        'INSERT INTO users (username, display_name, email, password_hash, auth_provider, role_code, is_active) ' +
          'VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
        [username, displayName, email || null, hash, authProvider, roleCode, body.isActive !== false]
      );
      created = rows[0];
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      if (e.code === '23505') return reply.code(409).send({ error: 'El nombre de usuario ya existe' });
      throw e;
    } finally {
      client.release();
    }

    if (Array.isArray(body.permissions) && body.permissions.length) {
      await query(
        'INSERT INTO user_permissions (user_id, permission_code, granted_by) ' +
          'SELECT $1, code, $2 FROM permissions WHERE code = ANY($3::text[]) AND is_active ON CONFLICT DO NOTHING',
        [created.id, req.auth.user.id, body.permissions.map(String)]
      );
    }
    if (Array.isArray(body.sites) && body.sites.length) {
      const codes = [...new Set(body.sites.map((c) => String(c).toUpperCase()))];
      await query(
        'INSERT INTO user_sites (user_id, site_code, position, granted_by) ' +
          'SELECT $1, code, (row_number() OVER (ORDER BY code)) - 1, $2 FROM sites WHERE code = ANY($3::text[]) ' +
          'ON CONFLICT DO NOTHING',
        [created.id, req.auth.user.id, codes]
      );
    }

    const user = await loadUser(created.id);
    const perms = (await query('SELECT permission_code FROM user_permissions WHERE user_id = $1 ORDER BY permission_code', [created.id])).rows.map((r) => r.permission_code);
    const sites = (await query('SELECT site_code FROM user_sites WHERE user_id = $1 ORDER BY position, site_code', [created.id])).rows.map((r) => r.site_code);
    await audit(pool, req, {
      action: 'user.create',
      targetType: 'user',
      targetId: created.id,
      details: { username, roleCode, authProvider, permissions: perms.length, sites: sites.length },
    });
    return reply.code(201).send(toPublicUser(user, perms, sites));
  });

  app.put('/api/admin/users/:id', { preHandler: requirePermission('users.manage') }, async (req, reply) => {
    const { id } = req.params;
    if (!UUID_RE.test(id)) return bad(reply, 'Identificador de usuario invalido');
    const target = await loadUser(id);
    if (!target) return reply.code(404).send({ error: 'Usuario no encontrado' });
    if (target.is_system) return reply.code(409).send({ error: 'No se puede modificar el usuario tecnico del sistema' });
    if (target.is_superadmin && !superadmin(req)) {
      return reply.code(403).send({ error: 'Solo un administrador puede modificar a otro administrador' });
    }
    const body = req.body ?? {};
    const self = id === req.auth.user.id;

    if (body.roleCode !== undefined) {
      const roleCode = String(body.roleCode);
      if (!ROLE_CODES.has(roleCode)) return bad(reply, 'Rol invalido');
      if (roleCode !== target.role_code) {
        if (!superadmin(req)) return reply.code(403).send({ error: 'Solo un administrador puede cambiar roles' });
        if (self) return bad(reply, 'No puede cambiar su propio rol', 409);
      }
    }
    if (body.isActive === false && self) return bad(reply, 'No puede desactivar su propia cuenta', 409);
    if (body.username !== undefined && !USERNAME_RE.test(String(body.username).trim())) return bad(reply, 'Usuario invalido');
    if (body.username !== undefined && String(body.username).trim() !== target.username) {
      return bad(reply, 'El nombre de usuario no se puede modificar. Cree un usuario nuevo con el identificador deseado.', 409);
    }
    if (body.email && !EMAIL_RE.test(String(body.email).trim())) return bad(reply, 'Email invalido');

    const next = {
      username: target.username,
      display_name: body.displayName !== undefined ? String(body.displayName).trim() : target.display_name,
      email: body.email !== undefined ? (body.email ? String(body.email).trim() : null) : target.email,
      role_code: body.roleCode !== undefined ? String(body.roleCode) : target.role_code,
      is_active: body.isActive !== undefined ? Boolean(body.isActive) : target.is_active,
    };
    if (!next.display_name) return bad(reply, 'El nombre visible es obligatorio');
    if ('externalId' in body) {
      return bad(reply, 'El identificador externo no se modifica desde esta pantalla');
    }

    let nextProvider = target.auth_provider;
    let providerChanged = false;
    let nextPasswordHash;
    if (body.authProvider !== undefined) {
      nextProvider = String(body.authProvider);
      if (!AUTH_PROVIDERS.has(nextProvider)) return bad(reply, 'Proveedor de autenticacion invalido');
      if (nextProvider !== target.auth_provider) {
        if (self) return bad(reply, 'No puede cambiar su propio proveedor de autenticacion', 409);
        providerChanged = true;
        if (nextProvider === 'local') {
          const pwdError = validatePassword(body.password);
          if (pwdError) return bad(reply, pwdError);
          nextPasswordHash = await hashPassword(body.password);
        } else {
          nextPasswordHash = null;
        }
      }
    }

    try {
      if (providerChanged) {
        await query(
          'UPDATE users SET display_name = $2, email = $3, role_code = $4, is_active = $5, ' +
            'auth_provider = $6, password_hash = $7, must_change_password = false, updated_at = now() WHERE id = $1',
          [id, next.display_name, next.email, next.role_code, next.is_active, nextProvider, nextPasswordHash]
        );
      } else {
        await query(
          'UPDATE users SET display_name = $2, email = $3, role_code = $4, is_active = $5, updated_at = now() WHERE id = $1',
          [id, next.display_name, next.email, next.role_code, next.is_active]
        );
      }
    } catch (e) {
      if (e.code === '23505') return reply.code(409).send({ error: 'El nombre de usuario ya existe' });
      if (e.code === 'P0001') return reply.code(409).send({ error: e.message });
      throw e;
    }

    if (providerChanged || !next.is_active || next.role_code !== target.role_code) await destroyUserSessions(pool, id);
    await audit(pool, req, {
      action: next.is_active === false ? 'user.deactivate' : 'user.update',
      targetType: 'user',
      targetId: id,
      details: {
        username: next.username,
        roleCode: next.role_code,
        authProvider: nextProvider,
        isActive: next.is_active,
        changed: ['displayName', 'email', 'roleCode', 'isActive', 'authProvider'].filter((k) => k in body),
      },
    });
    const user = await loadUser(id);
    const perms = (await query('SELECT permission_code FROM user_permissions WHERE user_id = $1 ORDER BY permission_code', [id])).rows.map((r) => r.permission_code);
    const sites = (await query('SELECT site_code FROM user_sites WHERE user_id = $1 ORDER BY position, site_code', [id])).rows.map((r) => r.site_code);
    return toPublicUser(user, perms, sites);
  });

  app.delete('/api/admin/users/:id', { preHandler: requirePermission('users.manage') }, async (req, reply) => {
    const { id } = req.params;
    if (!UUID_RE.test(id)) return bad(reply, 'Identificador de usuario invalido');
    const target = await loadUser(id);
    if (!target) return reply.code(404).send({ error: 'Usuario no encontrado' });
    if (target.is_system) return reply.code(409).send({ error: 'No se puede eliminar el usuario tecnico del sistema' });
    if (id === req.auth.user.id) return bad(reply, 'No puede eliminar su propia cuenta', 409);
    if (target.is_superadmin && !superadmin(req)) {
      return reply.code(403).send({ error: 'Solo un administrador puede eliminar a otro administrador' });
    }
    try {
      // Sesiones, permisos, sitios, ajustes de host y preferencias se eliminan por cascada.
      await query('DELETE FROM users WHERE id = $1', [id]);
    } catch (e) {
      if (e.code === 'P0001') return reply.code(409).send({ error: e.message });
      throw e;
    }
    await audit(pool, req, {
      action: 'user.delete',
      targetType: 'user',
      targetId: id,
      details: { username: target.username, roleCode: target.role_code },
    });
    return reply.code(204).send();
  });

  app.post('/api/admin/users/:id/password', { preHandler: requirePermission('users.manage') }, async (req, reply) => {
    const { id } = req.params;
    if (!UUID_RE.test(id)) return bad(reply, 'Identificador de usuario invalido');
    const target = await loadUser(id);
    if (!target) return reply.code(404).send({ error: 'Usuario no encontrado' });
    if (target.is_system) return reply.code(409).send({ error: 'No se puede modificar el usuario tecnico del sistema' });
    if (target.is_superadmin && !superadmin(req)) {
      return reply.code(403).send({ error: 'Solo un administrador puede resetear la clave de otro administrador' });
    }
    if (target.auth_provider !== 'local') {
      return bad(reply, 'La clave se administra en el proveedor de identidad externo');
    }
    const pwdError = validatePassword(req.body?.password);
    if (pwdError) return bad(reply, pwdError);
    const hash = await hashPassword(req.body.password);
    await query('UPDATE users SET password_hash = $2, must_change_password = true, updated_at = now() WHERE id = $1', [id, hash]);
    await destroyUserSessions(pool, id);
    await audit(pool, req, {
      action: 'user.password_reset',
      targetType: 'user',
      targetId: id,
      details: { username: target.username },
    });
    return { ok: true };
  });

  app.put('/api/admin/users/:id/permissions', { preHandler: requirePermission('permissions.manage') }, async (req, reply) => {
    const { id } = req.params;
    if (!UUID_RE.test(id)) return bad(reply, 'Identificador de usuario invalido');
    const target = await loadUser(id);
    if (!target) return reply.code(404).send({ error: 'Usuario no encontrado' });
    if (target.is_system) return reply.code(409).send({ error: 'No se puede modificar el usuario tecnico del sistema' });
    if (target.is_superadmin && !superadmin(req)) {
      return reply.code(403).send({ error: 'Solo un administrador puede modificar los permisos de otro administrador' });
    }
    if (id === req.auth.user.id) {
      return reply.code(409).send({ error: 'No puede modificarse sus propios permisos (auto-escalada bloqueada)' });
    }
    if (target.is_superadmin) {
      return reply.code(409).send({ error: 'Un administrador tiene acceso total y no requiere permisos individuales' });
    }
    if (!Array.isArray(req.body?.codes)) return bad(reply, 'Se esperaba { codes: [...] }');
    const codes = [...new Set(req.body.codes.map(String))];

    const known = new Set((await query('SELECT code FROM permissions WHERE is_active AND code = ANY($1::text[])', [codes])).rows.map((r) => r.code));
    const invalid = codes.filter((c) => !known.has(c));
    if (invalid.length) return bad(reply, 'Permisos desconocidos o inactivos: ' + invalid.join(', '));

    const before = (await query('SELECT permission_code FROM user_permissions WHERE user_id = $1', [id])).rows.map((r) => r.permission_code);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM user_permissions WHERE user_id = $1', [id]);
      if (codes.length) {
        await client.query(
          'INSERT INTO user_permissions (user_id, permission_code, granted_by) ' +
            'SELECT $1, code, $2 FROM permissions WHERE code = ANY($3::text[]) AND is_active',
          [id, req.auth.user.id, codes]
        );
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
    const added = codes.filter((c) => !before.includes(c));
    const removed = before.filter((c) => !codes.includes(c));
    await audit(pool, req, {
      action: 'user.permissions_update',
      targetType: 'user',
      targetId: id,
      details: { username: target.username, added, removed },
    });
    return { id, permissions: codes.sort() };
  });

  app.put('/api/admin/users/:id/sites', { preHandler: requirePermission('permissions.manage') }, async (req, reply) => {
    const { id } = req.params;
    if (!UUID_RE.test(id)) return bad(reply, 'Identificador de usuario invalido');
    const target = await loadUser(id);
    if (!target) return reply.code(404).send({ error: 'Usuario no encontrado' });
    if (target.is_system) return reply.code(409).send({ error: 'No se puede modificar el usuario tecnico del sistema' });
    if (target.is_superadmin && !superadmin(req)) {
      return reply.code(403).send({ error: 'Solo un administrador puede modificar los accesos de otro administrador' });
    }
    if (id === req.auth.user.id) {
      return reply.code(409).send({ error: 'No puede modificarse sus propios accesos a sitios' });
    }
    if (!Array.isArray(req.body?.codes)) return bad(reply, 'Se esperaba { codes: [...] }');
    const codes = [...new Set(req.body.codes.map((c) => String(c).toUpperCase()))];
    const existing = new Set((await query('SELECT code FROM sites WHERE code = ANY($1::text[])', [codes])).rows.map((r) => r.code));
    const invalid = codes.filter((c) => !existing.has(c));
    if (invalid.length) return bad(reply, 'Sitios inexistentes: ' + invalid.join(', '));

    const before = (await query('SELECT site_code FROM user_sites WHERE user_id = $1', [id])).rows.map((r) => r.site_code);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM user_sites WHERE user_id = $1', [id]);
      for (const [i, code] of codes.entries()) {
        await client.query(
          'INSERT INTO user_sites (user_id, site_code, position, granted_by) VALUES ($1, $2, $3, $4)',
          [id, code, i, req.auth.user.id]
        );
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
    const added = codes.filter((c) => !before.includes(c));
    const removed = before.filter((c) => !codes.includes(c));
    await audit(pool, req, {
      action: 'user.site_access_update',
      targetType: 'user',
      targetId: id,
      details: { username: target.username, added, removed },
    });
    return { id, sites: codes };
  });

  app.get('/api/admin/audit', { preHandler: requirePermission('audit.view') }, async (req) => {
    const rawLimit = Number(req.query?.limit ?? 100);
    const limit = Number.isFinite(rawLimit) ? Math.min(500, Math.max(1, Math.floor(rawLimit))) : 100;
    const action = req.query?.action ? String(req.query.action) : null;
    const { rows } = await query(
      'SELECT a.id, a.created_at, a.actor_user_id, a.actor_username, a.action, a.target_type, a.target_id, ' +
        'a.site_code, a.ip, a.success, a.details, u.username AS actor_current_username ' +
        'FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id ' +
        'WHERE ($1::text IS NULL OR a.action = $1) ORDER BY a.created_at DESC LIMIT $2',
      [action, limit]
    );
    return { entries: rows };
  });

  // ---------------------------------------------------------------------
  // Asistente: sesiones de chat y ejecucion de comandos en el servidor
  // ---------------------------------------------------------------------
  if (config.assistant && config.assistant.enabled !== false) {
    const assistant = createAssistant({ config, pool });

    const findSession = async (req, reply) => {
      const id = String(req.params.id ?? '');
      if (!UUID_RE.test(id)) {
        bad(reply, 'Identificador de sesion invalido');
        return null;
      }
      const { rows } = await query(
        'SELECT id, title, created_at, updated_at FROM chat_sessions WHERE id = $1 AND user_id = $2',
        [id, req.auth.user.id]
      );
      if (!rows.length) {
        reply.code(404).send({ error: 'Sesion no encontrada' });
        return null;
      }
      return rows[0];
    };

    app.get('/api/chat/status', { preHandler: requirePermission('assistant.use') }, async () => ({
      enabled: true,
      model: assistant.model ?? null,
    }));

    app.get('/api/chat/sessions', { preHandler: requirePermission('assistant.use') }, async (req) => {
      const { rows } = await query(
        'SELECT s.id, s.title, s.created_at, s.updated_at, ' +
          '(SELECT count(*)::int FROM chat_messages m WHERE m.session_id = s.id) AS messages ' +
          'FROM chat_sessions s WHERE s.user_id = $1 ORDER BY s.updated_at DESC LIMIT 100',
        [req.auth.user.id]
      );
      return { sessions: rows };
    });

    app.post('/api/chat/sessions', { preHandler: requirePermission('assistant.use') }, async (req) => {
      const rawTitle = req.body && typeof req.body.title === 'string' ? req.body.title.trim() : '';
      const title = rawTitle ? rawTitle.slice(0, 120) : 'Nueva sesion';
      const { rows } = await query(
        'INSERT INTO chat_sessions (user_id, title) VALUES ($1, $2) RETURNING id, title, created_at, updated_at',
        [req.auth.user.id, title]
      );
      return { session: { ...rows[0], messages: 0 } };
    });

    app.patch('/api/chat/sessions/:id', { preHandler: requirePermission('assistant.use') }, async (req, reply) => {
      const session = await findSession(req, reply);
      if (!session) return reply;
      const title = req.body && typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
      if (!title) return bad(reply, 'El titulo no puede estar vacio');
      const { rows } = await query(
        'UPDATE chat_sessions SET title = $2, updated_at = now() WHERE id = $1 RETURNING id, title, created_at, updated_at',
        [session.id, title]
      );
      return { session: rows[0] };
    });

    app.delete('/api/chat/sessions/:id', { preHandler: requirePermission('assistant.use') }, async (req, reply) => {
      const session = await findSession(req, reply);
      if (!session) return reply;
      await query('DELETE FROM chat_sessions WHERE id = $1', [session.id]);
      await audit(pool, req, {
        action: 'chat.session_delete',
        targetType: 'chat_session',
        targetId: session.id,
        details: { title: session.title },
      });
      return { ok: true };
    });

    app.get('/api/chat/sessions/:id/messages', { preHandler: requirePermission('assistant.use') }, async (req, reply) => {
      const session = await findSession(req, reply);
      if (!session) return reply;
      const { rows } = await query(
        'SELECT id, role, content, parts, status, created_at FROM chat_messages WHERE session_id = $1 ORDER BY created_at ASC LIMIT 400',
        [session.id]
      );
      return { session, messages: rows };
    });

    app.post('/api/chat/sessions/:id/messages', { preHandler: requirePermission('assistant.use') }, async (req, reply) => {
      const session = await findSession(req, reply);
      if (!session) return reply;
      const content = req.body && typeof req.body.content === 'string' ? req.body.content.trim() : '';
      if (!content) return bad(reply, 'El mensaje esta vacio');
      if (content.length > 8000) return bad(reply, 'El mensaje supera los 8000 caracteres');

      const busy = await query(
        "SELECT id FROM chat_messages WHERE session_id = $1 AND status = 'pending' LIMIT 1",
        [session.id]
      );
      if (busy.rows.length) {
        return reply.code(409).send({ error: 'El asistente todavia esta respondiendo en esta sesion' });
      }

      const { rows: userRows } = await query(
        "INSERT INTO chat_messages (session_id, role, content, status) VALUES ($1, 'user', $2, 'done') " +
          'RETURNING id, role, content, parts, status, created_at',
        [session.id, content]
      );
      const { rows: assistantRows } = await query(
        "INSERT INTO chat_messages (session_id, role, content, status) VALUES ($1, 'assistant', '', 'pending') " +
          'RETURNING id, role, content, parts, status, created_at',
        [session.id]
      );
      if (session.title === 'Nueva sesion') {
        await query('UPDATE chat_sessions SET title = $2, updated_at = now() WHERE id = $1', [session.id, content.slice(0, 60)]);
      }

      const userId = req.auth.user.id;
      const assistantMessage = assistantRows[0];
      setImmediate(() => {
        assistant.process({ sessionId: session.id, userId, messageId: assistantMessage.id }).catch((err) => {
          app.log.error({ err, sessionId: session.id, messageId: assistantMessage.id }, 'Error procesando turno de asistente');
        });
      });

      return reply.code(202).send({ userMessage: userRows[0], assistantMessage });
    });
  }

  return app;
}
