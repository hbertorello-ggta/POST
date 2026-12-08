import { extractSiteCode } from './zabbixData.js';

export class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
  }
}

const normalize = (code) => String(code ?? '').toUpperCase();

/**
 * Utilidades de autorizacion por sitio/host/item.
 * Toda identidad viene de la sesion: nunca se confia en IDs enviados por el cliente.
 */
export function createAccess({ zabbix }) {
  const siteCodesFor = (auth) => (auth.user.role.isSuperadmin ? null : auth.siteCodes ?? []);

  function assertSite(auth, code) {
    if (!auth) throw new HttpError(401, 'Sesion no valida');
    if (auth.user.role.isSuperadmin) return;
    if (!auth.siteCodes.includes(normalize(code))) {
      throw new HttpError(403, 'Sin acceso autorizado al sitio ' + normalize(code));
    }
  }

  async function hostSiteCode(hostid) {
    if (!zabbix.configured) throw new HttpError(503, 'Zabbix no configurado: no se puede validar el sitio del host');
    const hosts = await zabbix.cached('access:host:' + hostid, 60_000, () =>
      zabbix.rpc('host.get', {
        hostids: [String(hostid)],
        output: ['hostid', 'host'],
        selectTags: ['tag', 'value'],
      })
    );
    const host = hosts?.[0];
    return host ? extractSiteCode(host.tags ?? []) : null;
  }

  async function assertHost(auth, hostid) {
    if (!auth) throw new HttpError(401, 'Sesion no valida');
    if (auth.user.role.isSuperadmin) return;
    const code = await hostSiteCode(hostid);
    if (!code || !auth.siteCodes.includes(code)) {
      throw new HttpError(403, 'Sin acceso autorizado al sitio del host ' + hostid);
    }
  }

  /**
   * Valida que todos los items pedidos pertenezcan a hosts de sitios autorizados.
   * Evita IDOR sobre itemids arbitrarios.
   */
  async function assertItems(auth, itemIds) {
    if (!auth) throw new HttpError(401, 'Sesion no valida');
    if (auth.user.role.isSuperadmin) return;
    const ids = [...new Set((itemIds ?? []).map((v) => String(v)).filter(Boolean))];
    if (ids.length === 0) return;
    if (!zabbix.configured) throw new HttpError(503, 'Zabbix no configurado: no se puede validar el sitio de los items');

    const items = await zabbix.cached('access:items:' + ids.slice().sort().join(','), 60_000, () =>
      zabbix.rpc('item.get', { itemids: ids, output: ['itemid'], selectHosts: ['hostid'] })
    );
    const hostids = [...new Set(items.flatMap((i) => (i.hosts ?? []).map((h) => h.hostid)).filter(Boolean))];
    if (hostids.length === 0) throw new HttpError(403, 'Items no autorizados');

    const hosts = await zabbix.cached('access:items-hosts:' + hostids.slice().sort().join(','), 60_000, () =>
      zabbix.rpc('host.get', { hostids, output: ['hostid'], selectTags: ['tag', 'value'] })
    );
    const siteByHost = new Map(hosts.map((h) => [h.hostid, extractSiteCode(h.tags ?? [])]));
    for (const item of items) {
      const sites = (item.hosts ?? []).map((h) => siteByHost.get(h.hostid));
      if (sites.length === 0 || sites.some((s) => !s || !auth.siteCodes.includes(s))) {
        throw new HttpError(403, 'Item fuera de los sitios autorizados');
      }
    }
  }

  /** Recorta el snapshot de dashboard a los sitios autorizados de un usuario comun. */
  function filterDashboard(data, auth) {
    if (!data || auth.user.role.isSuperadmin) return data;
    const allowed = new Set(auth.siteCodes ?? []);
    const sites = (data.sites ?? []).filter((s) => allowed.has(normalize(s.id)));
    const devices = (data.devices ?? []).filter((d) => allowed.has(normalize(d.siteId)));
    const incidents = (data.incidents ?? []).filter((i) => allowed.has(normalize(i.siteId)));
    return {
      ...data,
      userSites: [...allowed],
      sites,
      devices,
      incidents,
      stats: {
        ...(data.stats ?? {}),
        totalSites: sites.length,
        totalDevices: devices.length,
      },
    };
  }

  return { siteCodesFor, assertSite, hostSiteCode, assertHost, assertItems, filterDashboard };
}
