import { createHash } from 'node:crypto';
import { classify } from './classify.js';

export const SUMMARY_ITEM_KEYS = [
  'icmpping',
  'icmppingsec',
  'icmppingloss',
  'agent.ping',
  'system.cpu.util',
  'cpu.util.1m',
  'vm.memory.size[pused]',
  'vm.memory.size[pavailable]',
  'vm.memory.size.pfree',
  'system.uptime',
  'system.net.uptime',
  'system.hw.uptime',
  'battery.capacity[upsHighPrecBatteryCapacity]',
  'battery.temperature[upsHighPrecBatteryTemperature]',
  'input.voltage[upsHighPrecInputLineVoltage]',
  'output.voltage[upsHighPrecOutputVoltage]',
  'output.status[upsBasicOutputStatus]',
  'battery.status[upsBasicBatteryStatus]',
  'system.model[upsBasicIdentModel]',
  'hrDeviceDescr.1',
  'system.sw.os',
];

const SITE_TAG_RE = /^[A-Z0-9]{2,5}$/;

export function extractSiteCode(tags = []) {
  for (const t of tags) {
    if (String(t.tag ?? '').trim().toLowerCase() === 'sitio') {
      const val = String(t.value ?? '').trim().toUpperCase();
      if (SITE_TAG_RE.test(val)) return val;
    }
  }
  return null;
}

export function hasTag(tags = [], tagName, value) {
  const wantedTag = String(tagName).toLowerCase();
  const wantedVal = value === undefined ? null : String(value).toLowerCase();
  return tags.some((t) => {
    const tn = String(t.tag ?? '').trim().toLowerCase();
    if (tn !== wantedTag) return false;
    if (wantedVal === null) return true;
    return String(t.value ?? '').trim().toLowerCase() === wantedVal;
  });
}

/**
 * Mapea categoria + tags de Zabbix al modelo de Areas/Categorias/Tipo de la UI de POST.
 */
export function mapHostClassification(tags = [], categories = [], manualCategoryCode = null) {
  const auto = classify(tags, categories);
  let categoryCode = manualCategoryCode ?? auto ?? 'unclassified';

  // Si un host tiene servidor:vmware pero no el tag esxi, lo tratamos como esxi si es automatico.
  if (!manualCategoryCode && categoryCode === 'server' && hasTag(tags, 'servidor', 'vmware')) {
    categoryCode = 'esxi';
  }

  let areaId = 'infraestructura';
  let categoryId = 'infra_other';
  let type = 'prod_device';

  if (hasTag(tags, 'aplicacion', 'afip')) {
    areaId = 'cctv';
    categoryId = 'cctv_afip';
    type = 'afip_camera';
  } else if (hasTag(tags, 'aplicacion', 'digifort') || hasTag(tags, 'cctv')) {
    areaId = 'cctv';
    categoryId = 'cctv_servers';
    type = 'server';
  } else if (hasTag(tags, 'aplicacion', 'pharaoh')) {
    areaId = 'rrhh';
    categoryId = 'rrhh_clocks';
    type = 'server';
  } else if (
    hasTag(tags, 'aplicacion', 'prod') ||
    hasTag(tags, 'aplicacion', 'produccion') ||
    hasTag(tags, 'prod') ||
    hasTag(tags, 'produccion')
  ) {
    areaId = 'produccion';
    if (categoryCode === 'switch') {
      categoryId = 'prod_switches';
      type = 'switch';
    } else if (categoryCode === 'server' || categoryCode === 'esxi') {
      categoryId = 'prod_servers';
      type = 'server';
    } else {
      categoryId = 'prod_devices';
      type = 'prod_device';
    }
  } else {
    switch (categoryCode) {
      case 'firewall':
        categoryId = 'infra_firewalls';
        type = 'firewall';
        break;
      case 'switch':
        categoryId = 'infra_switches';
        type = 'switch';
        break;
      case 'ap':
        categoryId = 'infra_ap';
        type = 'ap';
        break;
      case 'ups':
        categoryId = 'infra_ups';
        type = 'ups';
        break;
      case 'esxi':
        categoryId = 'infra_esxi';
        type = 'esxi';
        break;
      case 'server':
        categoryId = 'infra_servers';
        type = 'server';
        break;
      case 'printer':
        categoryId = 'infra_printers';
        type = 'printer';
        break;
      default:
        categoryId = 'infra_other';
        type = 'prod_device';
        break;
    }
  }

  return {
    category: categoryCode,
    categorySource: manualCategoryCode ? 'manual' : auto ? 'rules' : 'none',
    areaId,
    categoryId,
    type,
  };
}

export function formatRelativeTime(unixSec, nowSec = Math.floor(Date.now() / 1000)) {
  if (!unixSec || Number.isNaN(Number(unixSec))) return 'Sin sondeo';
  const diff = Math.max(0, Math.floor(nowSec - Number(unixSec)));
  if (diff < 60) return `Hace ${diff}s`;
  if (diff < 3600) return `Hace ${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `Hace ${Math.floor(diff / 3600)}h`;
  return `Hace ${Math.floor(diff / 86400)}d`;
}

export function formatDuration(startUnixSec, nowSec = Math.floor(Date.now() / 1000)) {
  const diff = Math.max(0, Math.floor(nowSec - Number(startUnixSec)));
  const d = Math.floor(diff / 86400);
  const h = Math.floor((diff % 86400) / 3600);
  const m = Math.floor((diff % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

export function mapZabbixSeverity(sev) {
  const n = Number(sev ?? 0);
  if (n >= 4) return 'critical';
  if (n >= 2) return 'warning';
  return 'info';
}

function numOrUndef(v) {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export function buildSummaryTelemetry(items = []) {
  const byKey = new Map();
  let latestClock = 0;
  for (const it of items) {
    byKey.set(it.key_, it);
    const clk = Number(it.lastclock ?? 0);
    if (clk > latestClock) latestClock = clk;
  }

  const getNum = (k) => numOrUndef(byKey.get(k)?.lastvalue);
  const getStr = (k) => {
    const v = byKey.get(k)?.lastvalue;
    return v !== undefined && v !== null && String(v).trim() !== '' ? String(v).trim() : undefined;
  };

  const icmpPing = getNum('icmpping');
  const icmpSec = getNum('icmppingsec');
  const icmpLoss = getNum('icmppingloss');
  const agentPing = getNum('agent.ping');

  const cpuRaw = getNum('system.cpu.util') ?? getNum('cpu.util.1m');
  const memUsedPct =
    getNum('vm.memory.size[pused]') ??
    (getNum('vm.memory.size[pavailable]') !== undefined
      ? 100 - getNum('vm.memory.size[pavailable]')
      : getNum('vm.memory.size.pfree') !== undefined
      ? 100 - getNum('vm.memory.size.pfree')
      : undefined);

  const uptimeSec =
    getNum('system.uptime') ??
    getNum('system.net.uptime') ??
    getNum('system.hw.uptime');

  const batteryCap = getNum('battery.capacity[upsHighPrecBatteryCapacity]');
  const batteryTemp = getNum('battery.temperature[upsHighPrecBatteryTemperature]');
  const inputV = getNum('input.voltage[upsHighPrecInputLineVoltage]');
  const outputV = getNum('output.voltage[upsHighPrecOutputVoltage]');
  const outputStatus = getNum('output.status[upsBasicOutputStatus]');

  let powerSource;
  if (outputStatus === 3) powerSource = 'battery';
  else if (outputStatus === 4 || outputStatus === 6) powerSource = 'bypass';
  else if (outputStatus === 2) powerSource = 'utility';

  const model =
    getStr('system.model[upsBasicIdentModel]') ??
    getStr('hrDeviceDescr.1') ??
    getStr('system.sw.os');

  const telemetry = {};
  if (icmpSec !== undefined) telemetry.pingLatencyMs = Number((icmpSec * 1000).toFixed(2));
  if (icmpLoss !== undefined) telemetry.packetLossPercent = Number(icmpLoss.toFixed(1));
  if (uptimeSec !== undefined && uptimeSec > 0) telemetry.uptimeDays = Math.floor(uptimeSec / 86400);
  if (cpuRaw !== undefined) telemetry.cpuUsagePercent = Number(cpuRaw.toFixed(1));
  if (memUsedPct !== undefined) telemetry.ramUsagePercent = Number(memUsedPct.toFixed(1));
  if (batteryCap !== undefined) telemetry.batteryCapacityPercent = Number(batteryCap.toFixed(0));
  if (batteryTemp !== undefined) telemetry.batteryTemperatureC = Number(batteryTemp.toFixed(1));
  if (inputV !== undefined) telemetry.inputVoltage = Number(inputV.toFixed(1));
  if (outputV !== undefined) telemetry.outputVoltage = Number(outputV.toFixed(1));
  if (powerSource !== undefined) telemetry.powerSource = powerSource;

  return { telemetry, icmpPing, agentPing, model, latestClock };
}

export function computeHostStatus({ icmpPing, agentPing, interfaces = [], activeProblems = [], telemetry = {} }) {
  const hasCriticalProblem = activeProblems.some((p) => Number(p.severity) >= 4);
  const hasWarningProblem = activeProblems.some((p) => Number(p.severity) >= 2 && Number(p.severity) < 4);
  const ifaceDown = interfaces.some((i) => String(i.available) === '2');
  const ifaceUp = interfaces.some((i) => String(i.available) === '1');

  let status = 'normal';
  if (icmpPing === 0 || hasCriticalProblem) {
    status = 'critical';
  } else if (
    hasWarningProblem ||
    (telemetry.packetLossPercent !== undefined && telemetry.packetLossPercent >= 20) ||
    (ifaceDown && icmpPing !== 1)
  ) {
    status = 'warning';
  } else if (icmpPing === 1 || agentPing === 1 || ifaceUp || activeProblems.length === 0) {
    status = 'normal';
  } else {
    status = 'unknown';
  }

  let availability = 100;
  if (icmpPing === 0) {
    availability = 0;
  } else if (telemetry.packetLossPercent !== undefined) {
    availability = Number(Math.max(0, Math.min(100, 100 - telemetry.packetLossPercent)).toFixed(2));
  } else if (status === 'critical') {
    availability = 90;
  } else if (status === 'warning') {
    availability = 98.5;
  }

  return { status, availability };
}

function buildDeviceModelFallback(host, classification, detectedModel) {
  if (detectedModel) return detectedModel;
  const tags = host.tags ?? [];
  const apps = tags
    .filter((t) => String(t.tag).toLowerCase() === 'aplicacion' && t.value)
    .map((t) => String(t.value).toUpperCase());
  const srv = tags.find((t) => String(t.tag).toLowerCase() === 'servidor' && t.value)?.value;
  const brand = tags.find((t) => String(t.tag).toLowerCase() === 'impresoras' && t.value)?.value;

  const parts = [];
  if (classification.type === 'firewall') parts.push('Firewall Perimetral');
  else if (classification.type === 'switch') parts.push('Switch de Red');
  else if (classification.type === 'ap') parts.push('Access Point Wi-Fi');
  else if (classification.type === 'ups') parts.push('UPS APC');
  else if (classification.type === 'esxi') parts.push('VMware ESXi');
  else if (classification.type === 'printer') parts.push(brand ? `Impresora ${brand.toUpperCase()}` : 'Impresora');
  else if (classification.type === 'server') parts.push(srv ? `Servidor ${srv.toUpperCase()}` : 'Servidor');
  else parts.push('Dispositivo Monitoreado');

  if (apps.length > 0) parts.push(apps.join(', '));
  return parts.join(' · ');
}

function formatClockIso(unixSec) {
  const d = unixSec ? new Date(Number(unixSec) * 1000) : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * Construye incidentes correlacionados por sitio a partir de problemas reales de Zabbix
 * y la telemetría real de la UPS del sitio (si existe).
 */
export function buildCorrelatedIncidents(devices, sitesMap) {
  const bySite = new Map();
  for (const dev of devices) {
    const activeEvents = dev.events.filter((e) => e.status === 'active');
    if (activeEvents.length === 0 && dev.status !== 'critical') continue;
    const list = bySite.get(dev.siteId) ?? [];
    list.push(dev);
    bySite.set(dev.siteId, list);
  }

  const incidents = [];
  const rootPriority = { firewall: 1, ups: 2, switch: 3, esxi: 4, server: 5, ap: 6 };

  for (const [siteId, affectedDevs] of bySite) {
    const criticalDevs = affectedDevs.filter((d) => d.status === 'critical');
    const pool = criticalDevs.length > 0 ? criticalDevs : affectedDevs;
    if (pool.length === 0) continue;

    // Selecciona dispositivo origen probable por jerarquía de red/energía
    const sorted = [...pool].sort((a, b) => (rootPriority[a.type] ?? 99) - (rootPriority[b.type] ?? 99));
    const root = sorted[0];
    const primaryEvent = root.events.find((e) => e.status === 'active') ?? root.events[0];

    const siteUps = devices.find((d) => d.siteId === siteId && d.type === 'ups');
    const upsBattery = siteUps?.telemetry.batteryCapacityPercent ?? 100;
    const upsVoltage = siteUps?.telemetry.inputVoltage;
    const isElectricalIssue =
      siteUps?.telemetry.powerSource === 'battery' ||
      (upsVoltage !== undefined && upsVoltage < 180) ||
      siteUps?.status === 'critical';

    const siteInfo = sitesMap.get(siteId);
    const siteName = siteInfo?.name ?? siteId;

    let diagnosisNote;
    if (!siteUps) {
      diagnosisNote = `No se detectó UPS con telemetría SNMP en ${siteName} para corroborar el suministro eléctrico.`;
    } else if (isElectricalIssue) {
      diagnosisNote = `ALERTA ELÉCTRICA: La UPS ${siteUps.name} reporta anomalía (${upsVoltage ?? 0}V / batería ${upsBattery}%). Posible corte de energía en ${siteName}.`;
    } else {
      diagnosisNote = `La UPS ${siteUps.name} opera normalmente (${upsVoltage !== undefined ? `${upsVoltage}V AC, ` : ''}batería ${upsBattery}%). Se descarta corte eléctrico general en ${siteName}.`;
    }

    const otherAffectedIds = affectedDevs.filter((d) => d.id !== root.id).map((d) => d.id);

    incidents.push({
      id: `inc-zbx-${siteId}-${root.id}`,
      siteId,
      title: primaryEvent?.message || `Incidencia en ${root.name} (${siteName})`,
      severity: criticalDevs.length > 0 ? 'critical' : 'warning',
      confidence: affectedDevs.length > 1 ? 'probable' : 'confirmed',
      rootCauseDeviceId: root.id,
      rootCauseDeviceName: root.name,
      rootCauseDescription:
        primaryEvent?.message ??
        `El equipo ${root.name} (${root.ip}) presenta indisponibilidad o alertas activas en Zabbix.`,
      detectedAt: primaryEvent?.timestamp ?? formatClockIso(Math.floor(Date.now() / 1000)),
      duration: primaryEvent?.duration ?? 'En curso',
      affectedDevicesCount: affectedDevs.length,
      affectedDeviceIds: otherAffectedIds.length > 0 ? otherAffectedIds : [root.id],
      powerCorrelation: {
        isElectricalIssue,
        upsDeviceId: siteUps?.id ?? '',
        upsName: siteUps?.name ?? 'Sin UPS SNMP',
        upsStatus: siteUps ? (isElectricalIssue ? 'Batería / Alerta' : 'Online en Red') : 'No disponible',
        upsBatteryPercent: upsBattery,
        upsEstimatedRuntimeMin: siteUps?.telemetry.batteryRuntimeMinutes ?? (isElectricalIssue ? 15 : 45),
        diagnosisNote,
      },
    });
  }

  return incidents.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'critical' ? -1 : 1));
}

/**
 * Consulta Zabbix en tiempo real y arma el snapshot completo de sitios, dispositivos e incidentes.
 * Optimizado: filtra por sitios autorizados y usa paginación para limitar payload.
 */
export async function fetchLiveDashboard(zabbix, { dbSites = [], categories = [], hostConfigs = [], userSiteCodes = [], force = false, limit = 2000 } = {}) {
  const ttl = force ? 0 : 15_000;
  const nowSec = Math.floor(Date.now() / 1000);

  // Construir filtro de tags para host.get: solo sitios que el usuario puede ver
  const siteTags = userSiteCodes.length > 0
    ? userSiteCodes.map((code) => ({ tag: 'sitio', value: code, operator: 1 }))
    : [];

  const [rawHosts, rawProblems, rawItems] = await Promise.all([
    zabbix.cached(
      `live:hosts:${userSiteCodes.join(',') || 'all'}`,
      ttl,
      () =>
        zabbix.rpc('host.get', {
          output: ['hostid', 'host', 'name', 'status', 'active_available', 'description'],
          selectTags: ['tag', 'value'],
          selectInterfaces: ['ip', 'type', 'main', 'available', 'error'],
          filter: { status: 0 },
          ...(siteTags.length > 0 ? { tags: siteTags, evaltype: 0 } : {}),
          sortfield: 'name',
          limit,
        }),
      { force }
    ),
    zabbix.cached(
      `live:problems:${userSiteCodes.join(',') || 'all'}`,
      ttl,
      () =>
        zabbix.rpc('problem.get', {
          output: ['eventid', 'objectid', 'clock', 'name', 'severity', 'acknowledged'],
          selectTags: ['tag', 'value'],
          recent: false,
          sortfield: ['eventid'],
          sortorder: 'DESC',
          limit: 500,
          ...(siteTags.length > 0 ? { tags: siteTags, evaltype: 0 } : {}),
        }),
      { force }
    ),
    zabbix.cached(
      `live:summary_items:${userSiteCodes.join(',') || 'all'}`,
      ttl,
      () =>
        zabbix.rpc('item.get', {
          output: ['hostid', 'itemid', 'key_', 'lastvalue', 'units', 'lastclock'],
          filter: { status: 0, key_: SUMMARY_ITEM_KEYS },
          ...(siteTags.length > 0 ? { tags: siteTags, evaltype: 0 } : {}),
        }),
      { force }
    ),
  ]);

  // Resolver hostid para cada problema activo via trigger.get
  const triggerIds = [...new Set(rawProblems.map((p) => p.objectid).filter(Boolean))];
  const triggerKey =
    triggerIds.length > 0
      ? createHash('sha1').update(triggerIds.slice().sort().join(',')).digest('hex').slice(0, 16)
      : '';
  const triggers =
    triggerIds.length > 0
      ? await zabbix.cached(
          `live:triggers:${triggerKey}`,
          ttl,
          () =>
            zabbix.rpc('trigger.get', {
              output: ['triggerid', 'description', 'priority'],
              triggerids: triggerIds,
              selectHosts: ['hostid'],
            }),
          { force }
        )
      : [];

  const triggerHostsMap = new Map();
  for (const tr of triggers) {
    triggerHostsMap.set(
      tr.triggerid,
      (tr.hosts ?? []).map((h) => h.hostid)
    );
  }

  const problemsByHost = new Map();
  for (const p of rawProblems) {
    const hostids = triggerHostsMap.get(p.objectid) ?? [];
    for (const hid of hostids) {
      const list = problemsByHost.get(hid) ?? [];
      list.push(p);
      problemsByHost.set(hid, list);
    }
  }

  const itemsByHost = new Map();
  for (const it of rawItems) {
    const list = itemsByHost.get(it.hostid) ?? [];
    list.push(it);
    itemsByHost.set(it.hostid, list);
  }

  const cfgByHost = new Map(hostConfigs.map((r) => [r.hostid, r]));

  const devices = [];
  const discoveredSiteCodes = new Set();

  for (const h of rawHosts) {
    const siteCode = extractSiteCode(h.tags);
    if (!siteCode) continue;
    discoveredSiteCodes.add(siteCode);

    const cfg = cfgByHost.get(h.hostid);
    if (cfg?.hidden) continue;

    const classification = mapHostClassification(h.tags, categories, cfg?.category_code ?? null);
    const hostItems = itemsByHost.get(h.hostid) ?? [];
    const { telemetry, icmpPing, agentPing, model, latestClock } = buildSummaryTelemetry(hostItems);
    const activeProblems = problemsByHost.get(h.hostid) ?? [];

    const { status, availability } = computeHostStatus({
      icmpPing,
      agentPing,
      interfaces: h.interfaces,
      activeProblems,
      telemetry,
    });

    const events = activeProblems.map((p) => ({
      id: `evt-${p.eventid}`,
      timestamp: formatClockIso(p.clock),
      severity: mapZabbixSeverity(p.severity),
      message: p.name,
      duration: formatDuration(p.clock, nowSec),
      status: 'active',
      isProductive: cfg?.criticality ? cfg.criticality === 'productive' : Number(p.severity) >= 4,
    }));

    const mainIface = h.interfaces?.find((i) => i.main === '1') ?? h.interfaces?.[0];
    const ip = mainIface?.ip || (SITE_TAG_RE.test(h.host) ? h.host : h.host);

    const criticality = cfg?.criticality ?? (['firewall', 'switch', 'ups', 'esxi'].includes(classification.type) ? 'productive' : 'support');

    devices.push({
      id: h.hostid,
      name: cfg?.display_name || h.name || h.host,
      siteId: siteCode,
      areaId: classification.areaId,
      categoryId: classification.categoryId,
      type: classification.type,
      ip,
      model: buildDeviceModelFallback(h, classification, model),
      status,
      availability,
      lastSeen: latestClock ? formatRelativeTime(latestClock, nowSec) : 'En línea',
      telemetry,
      events,
      tags: h.tags ?? [],
      criticality,
      isProductive: criticality === 'productive',
    });
  }

  // Construir catálogo de sitios combinando PostgreSQL + códigos descubiertos en Zabbix
  const sitesMap = new Map();
  for (const s of dbSites) {
    sitesMap.set(s.code.toUpperCase(), s);
  }
  for (const code of discoveredSiteCodes) {
    if (!sitesMap.has(code)) {
      sitesMap.set(code, {
        code,
        name: code,
        location: `Tag Zabbix · sitio=${code}`,
        active: true,
        sort_order: 999,
      });
    }
  }

  const devicesBySite = new Map();
  for (const d of devices) {
    const list = devicesBySite.get(d.siteId) ?? [];
    list.push(d);
    devicesBySite.set(d.siteId, list);
  }

  const sites = [];
  for (const [code, s] of sitesMap) {
    if (s.active === false) continue;
    const siteDevs = devicesBySite.get(code) ?? [];
    const areasSet = new Set(['infraestructura']);
    for (const d of siteDevs) areasSet.add(d.areaId);

    // A-08: Regla crítica si disponibilidad < 80% o host core caído
    // Un "host core" es un dispositivo crítico (productive) o servidor/switch en estado critical
    const hasCoreDown = siteDevs.some(
      (d) =>
        d.status === 'critical' &&
        (d.criticality === 'productive' || d.type === 'server' || d.type === 'switch')
    );
    const hasCrit = siteDevs.some((d) => d.status === 'critical');
    const hasWarn = siteDevs.some((d) => d.status === 'warning');
    const totalHosts = siteDevs.filter((d) => d.enabled !== false).length;
    const operationalHosts = siteDevs.filter((d) => d.enabled !== false && d.availability > 0.01).length;
    
    const avgAvail =
      totalHosts > 0
        ? Number((operationalHosts / totalHosts * 100).toFixed(2))
        : 100;
    const isCriticalAvail = avgAvail < 80;

    const activeAlerts = siteDevs.reduce((acc, d) => acc + d.events.length, 0);

    sites.push({
      id: code,
      name: s.name,
      fullName: s.name,
      location: s.location || `Sitio ${code}`,
      status:
        siteDevs.length === 0
          ? 'unknown'
          : hasCrit || hasCoreDown || isCriticalAvail
          ? 'critical'
          : hasWarn
          ? 'warning'
          : 'normal',
      availability: avgAvail,
      deviceCount: totalHosts, // A-06: total devices for weighted calculation
      operationalCount: operationalHosts, // A-06: operational devices count
      lastUpdate: formatClockIso(nowSec),
      activeIncidentsCount: activeAlerts,
      implementedAreas: Array.from(areasSet),
      description:
        siteDevs.length > 0
          ? `${siteDevs.length} hosts activos monitoreados en Zabbix.`
          : 'Sin hosts habilitados actualmente en Zabbix.',
    });
  }

  sites.sort((a, b) => {
    const sa = sitesMap.get(a.id)?.sort_order ?? 999;
    const sb = sitesMap.get(b.id)?.sort_order ?? 999;
    return sa !== sb ? sa - sb : a.id.localeCompare(b.id);
  });

  const incidents = buildCorrelatedIncidents(devices, sitesMap);

  return {
    source: 'zabbix',
    fetchedAt: new Date().toISOString(),
    zabbixClock: nowSec,
    userSites: userSiteCodes,
    sites,
    devices,
    incidents,
    stats: {
      totalSites: sites.length,
      totalDevices: devices.length,
      activeProblems: rawProblems.length,
    },
  };
}

function parseBytesToGb(bytesStr) {
  const n = Number(bytesStr);
  return Number.isFinite(n) ? Number((n / 1024 ** 3).toFixed(1)) : 0;
}

/**
 * Trae todos los items activos y problemas de un host específico para DeviceDetailModal.
 */
export async function fetchHostDetailTelemetry(zabbix, hostid) {
  const nowSec = Math.floor(Date.now() / 1000);
  const [items, triggers] = await Promise.all([
    zabbix.cached(`host:items:${hostid}`, 10_000, () =>
      zabbix.rpc('item.get', {
        output: ['itemid', 'name', 'key_', 'lastvalue', 'units', 'value_type', 'lastclock'],
        hostids: [hostid],
        filter: { status: 0 },
        sortfield: 'name',
      })
    ),
    zabbix.cached(`host:triggers:${hostid}`, 10_000, () =>
      zabbix.rpc('trigger.get', {
        output: ['triggerid', 'description', 'priority', 'value', 'lastchange'],
        hostids: [hostid],
        filter: { value: 1 },
        only_true: true,
      })
    ),
  ]);

  const { telemetry } = buildSummaryTelemetry(items);

  // Particiones de disco (Windows/Linux vfs.fs.dependent[*,data] o VMware datastores)
  const partitions = [];
  for (const it of items) {
    if (it.key_.startsWith('vfs.fs.dependent[') && it.key_.endsWith(',data]') && it.lastvalue) {
      try {
        const parsed = JSON.parse(it.lastvalue);
        if (parsed?.fsname && parsed?.bytes?.total > 0) {
          partitions.push({
            name: parsed.fsname,
            totalGb: parseBytesToGb(parsed.bytes.total),
            usedGb: parseBytesToGb(parsed.bytes.used),
          });
        }
      } catch {
        // ignorar JSON invalido
      }
    }
  }

  // Fallback si usa vfs.fs.dependent.size[X:,total|used] sin ,data
  if (partitions.length === 0) {
    const fsMap = new Map();
    for (const it of items) {
      const m = it.key_.match(/^vfs\.fs\.(?:dependent\.)?size\[([^,]+),(total|used)\]$/);
      if (!m) continue;
      const entry = fsMap.get(m[1]) ?? { name: m[1], totalGb: 0, usedGb: 0 };
      if (m[2] === 'total') entry.totalGb = parseBytesToGb(it.lastvalue);
      if (m[2] === 'used') entry.usedGb = parseBytesToGb(it.lastvalue);
      fsMap.set(m[1], entry);
    }
    for (const p of fsMap.values()) {
      if (p.totalGb > 0) partitions.push(p);
    }
  }

  // Datastores ESXi
  if (partitions.length === 0) {
    const dsTotal = new Map();
    const dsPfree = new Map();
    for (const it of items) {
      const m = it.name.match(/^(?:Total size|Free space) on datastore \[([^\]]+)\]/i);
      if (!m) continue;
      if (it.key_.endsWith(',pfree]')) dsPfree.set(m[1], Number(it.lastvalue));
      else dsTotal.set(m[1], parseBytesToGb(it.lastvalue));
    }
    for (const [name, totalGb] of dsTotal) {
      const pfree = dsPfree.get(name) ?? 50;
      const usedGb = Number(((totalGb * (100 - pfree)) / 100).toFixed(1));
      if (totalGb > 0) partitions.push({ name, totalGb, usedGb });
    }
  }

  if (partitions.length > 0) telemetry.storagePartitions = partitions;

  // Servicios de Windows / Linux (service.info["Name",state]: 0 = running, systemd.unit.info)
  const services = [];
  for (const it of items) {
    const winMatch = it.key_.match(/^service\.info\["?([^",\]]+)"?(?:,state)?\]$/);
    if (winMatch) {
      const state = Number(it.lastvalue);
      services.push({
        itemid: it.itemid,
        key: it.key_,
        serviceKey: winMatch[1],
        name: it.name.replace(/^State of service \[[^\]]+\]\s*/i, '') || winMatch[1],
        status: state === 0 ? 'running' : state === 6 ? 'stopped' : 'degraded',
        critical: true,
      });
      continue;
    }

    const linuxMatch = it.key_.match(/^systemd\.unit\.info\["?([^",\]]+)"?(?:,ActiveState)?\]$/);
    if (linuxMatch) {
      const raw = String(it.lastvalue ?? '').trim().toLowerCase();
      const isUp = raw === 'active' || raw === '1' || raw === '0';
      const isDown = raw === 'inactive' || raw === 'failed' || raw === '6';
      services.push({
        itemid: it.itemid,
        key: it.key_,
        serviceKey: linuxMatch[1],
        name: it.name.replace(/^Unit\s+\[[^\]]+\]\s*/i, '') || linuxMatch[1],
        status: isUp ? 'running' : isDown ? 'stopped' : 'degraded',
        critical: true,
      });
    }
  }
  if (services.length > 0) telemetry.services = services;

  // Interfaces / Puertos (net.if.in/out/speed)
  const ifMap = new Map();
  for (const it of items) {
    const m = it.key_.match(/^net\.if\.(in|out|speed)\[([^\],]+)(?:,([^\]]+))?\]$/);
    if (!m || m[3]) continue;
    const [, kind, ifaceKey] = m;
    const labelMatch = it.name.match(/^Interface\s+([^:]+):/i);
    // El nombre puede venir como "eth0 ()" cuando la interfaz no tiene alias: limpiar parentesis vacios.
    const rawLabel = labelMatch ? labelMatch[1].trim() : ifaceKey;
    const portName = rawLabel.replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim() || ifaceKey;
    // Descripcion = contenido de parentesis con texto (alias de interfaz), solo si existe.
    const descMatch = rawLabel.match(/\(([^)]+)\)/);
    const entry = ifMap.get(ifaceKey) ?? {
      id: ifMap.size + 1,
      name: portName,
      description: descMatch && descMatch[1].trim() ? descMatch[1].trim() : undefined,
      status: 'up',
      speed: '1 Gbps',
      vlan: 1,
      vlanName: 'LAN',
      trafficInMbps: 0,
      trafficOutMbps: 0,
      errors: 0,
    };
    const val = Number(it.lastvalue ?? 0);
    if (kind === 'in') entry.trafficInMbps = Number((val / 1_000_000).toFixed(2));
    if (kind === 'out') entry.trafficOutMbps = Number((val / 1_000_000).toFixed(2));
    if (kind === 'speed' && val > 0) {
      entry.speed = val >= 1_000_000_000 ? `${Math.round(val / 1_000_000_000)} Gbps` : `${Math.round(val / 1_000_000)} Mbps`;
    }
    ifMap.set(ifaceKey, entry);
  }
  if (ifMap.size > 0) {
    const ports = Array.from(ifMap.values());
    telemetry.ports = ports;
    telemetry.totalPorts = ports.length;
    telemetry.activePortsCount = ports.filter((p) => p.status === 'up').length;
  }

  // Items externos / sensores UPS
  const extTemp = items.find((i) => i.key_.startsWith('external.sensor.temperature'));
  if (extTemp && Number.isFinite(Number(extTemp.lastvalue))) {
    telemetry.temperature = Number(extTemp.lastvalue);
  }

  const events = triggers.map((tr) => ({
    id: `trg-${tr.triggerid}`,
    timestamp: formatClockIso(tr.lastchange),
    severity: mapZabbixSeverity(tr.priority),
    message: tr.description,
    duration: formatDuration(tr.lastchange, nowSec),
    status: 'active',
  }));

  const curatedItems = items
    .filter((it) => !it.key_.startsWith('eventlog[') && !it.key_.endsWith(',data]') && it.lastvalue !== '')
    .filter(
      (it) =>
        it.value_type === '0' ||
        it.value_type === '3' ||
        it.key_.startsWith('service.info[') ||
        it.key_.startsWith('systemd.unit.info[') ||
        String(it.lastvalue ?? '').length < 240
    )
    .slice(0, 600)
    .map((it) => ({
      itemid: it.itemid,
      name: it.name,
      key: it.key_,
      value: it.lastvalue,
      units: it.units,
      valueType: Number(it.value_type),
      lastClock: Number(it.lastclock ?? 0),
    }));

  return { hostid, telemetry, events, items: curatedItems, fetchedAt: new Date().toISOString() };
}

const PERIOD_SECONDS = {
  '1h': 3600,
  '6h': 6 * 3600,
  '24h': 24 * 3600,
  '7d': 7 * 86400,
  '30d': 30 * 86400,
};

function pickChartItems(items, requestedItemId) {
  if (requestedItemId) {
    const found = items.find((i) => i.itemid === requestedItemId);
    if (found) return { primary: found, secondary: null };
  }

  const numeric = items.filter((i) => i.value_type === '0' || i.value_type === '3');
  const findKey = (...keys) => keys.map((k) => numeric.find((i) => i.key_ === k)).find(Boolean);

  const cpu = findKey('system.cpu.util', 'cpu.util.1m') ?? numeric.find((i) => i.key_.includes('cpu.util'));
  const mem =
    findKey('vm.memory.size[pused]') ??
    findKey('vm.memory.size[pavailable]', 'vm.memory.size.pfree');
  const inputV = findKey('input.voltage[upsHighPrecInputLineVoltage]');
  const batTemp = findKey('battery.temperature[upsHighPrecBatteryTemperature]');
  const pingMs = findKey('icmppingsec');
  const pingLoss = findKey('icmppingloss');

  if (cpu) return { primary: cpu, secondary: mem ?? pingMs ?? null };
  if (inputV) return { primary: inputV, secondary: batTemp ?? pingMs ?? null };
  if (pingMs) return { primary: pingMs, secondary: pingLoss ?? null };
  return { primary: numeric[0] ?? null, secondary: numeric[1] ?? null };
}

function formatBucketLabel(unixSec, period) {
  const d = new Date(unixSec * 1000);
  if (period === '1h' || period === '6h' || period === '24h') {
    return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
}

function normalizeSeriesValue(item, rawVal) {
  const n = Number(rawVal);
  if (!Number.isFinite(n)) return 0;
  if (item.key_ === 'icmppingsec') return Number((n * 1000).toFixed(2));
  if (item.key_ === 'vm.memory.size[pavailable]' || item.key_ === 'vm.memory.size.pfree') {
    return Number((100 - n).toFixed(1));
  }
  return Number(n.toFixed(2));
}

function getSeriesUnit(item) {
  if (!item) return '';
  if (item.key_ === 'icmppingsec') return 'ms';
  return item.units || '';
}

function downsampleRows(rows, maxPoints = 40) {
  if (rows.length <= maxPoints) return rows;
  const step = rows.length / maxPoints;
  const out = [];
  for (let i = 0; i < maxPoints; i++) {
    out.push(rows[Math.min(rows.length - 1, Math.floor(i * step))]);
  }
  return out;
}

/**
 * Obtiene serie histórica real desde Zabbix (history.get o trend.get para 7d/30d).
 */
export async function fetchHostHistory(zabbix, hostid, period = '24h', requestedItemId = null) {
  const span = PERIOD_SECONDS[period] ?? PERIOD_SECONDS['24h'];
  const nowSec = Math.floor(Date.now() / 1000);
  const timeFrom = nowSec - span;

  const items = await zabbix.cached(`host:items:${hostid}`, 15_000, () =>
    zabbix.rpc('item.get', {
      output: ['itemid', 'name', 'key_', 'units', 'value_type', 'lastvalue'],
      hostids: [hostid],
      filter: { status: 0 },
    })
  );

  const { primary, secondary } = pickChartItems(items, requestedItemId);
  if (!primary) {
    return {
      hostid,
      period,
      primaryLabel: 'Sin datos numéricos',
      primaryUnit: '',
      secondaryLabel: null,
      secondaryUnit: '',
      points: [],
    };
  }

  const useTrends = period === '7d' || period === '30d';

  const loadItemSeries = async (item) => {
    if (!item) return [];
    if (useTrends) {
      const tr = await zabbix.cached(`trend:${item.itemid}:${period}`, 60_000, () =>
        zabbix.rpc('trend.get', {
          output: ['clock', 'value_avg'],
          itemids: [item.itemid],
          time_from: timeFrom,
          time_till: nowSec,
        })
      );
      if (tr.length > 0) {
        return downsampleRows(
          tr.map((r) => ({ clock: Number(r.clock), val: normalizeSeriesValue(item, r.value_avg) }))
        );
      }
    }
    const hist = await zabbix.cached(`hist:${item.itemid}:${period}`, 20_000, () =>
      zabbix.rpc('history.get', {
        output: ['clock', 'value'],
        history: Number(item.value_type),
        itemids: [item.itemid],
        time_from: timeFrom,
        time_till: nowSec,
        sortfield: 'clock',
        sortorder: 'ASC',
        limit: 500,
      })
    );
    return downsampleRows(
      hist.map((r) => ({ clock: Number(r.clock), val: normalizeSeriesValue(item, r.value) }))
    );
  };

  const [pSeries, sSeries] = await Promise.all([loadItemSeries(primary), loadItemSeries(secondary)]);

  // Alinea la serie secundaria por timestamp (clock) mas cercano en lugar de indice crudo.
  let sIdx = 0;
  const findNearestSecondary = (targetClock) => {
    if (sSeries.length === 0) return undefined;
    while (
      sIdx + 1 < sSeries.length &&
      Math.abs(sSeries[sIdx + 1].clock - targetClock) <= Math.abs(sSeries[sIdx].clock - targetClock)
    ) {
      sIdx += 1;
    }
    return sSeries[sIdx]?.val;
  };

  const points = pSeries.map((pt) => ({
    time: formatBucketLabel(pt.clock, period),
    clock: pt.clock,
    value: pt.val,
    secondary: findNearestSecondary(pt.clock),
  }));

  return {
    hostid,
    period,
    primaryItemId: primary.itemid,
    primaryLabel: primary.key_ === 'icmppingsec' ? 'Latencia ICMP (ms)' : primary.name,
    primaryUnit: getSeriesUnit(primary),
    secondaryLabel: secondary
      ? secondary.key_.includes('memory')
        ? 'Memoria RAM Usada (%)'
        : secondary.name
      : null,
    secondaryUnit: getSeriesUnit(secondary),
    points,
  };
}

/**
 * Lee en lote los valores actuales (incluyendo estado/error) de una lista de itemids de Zabbix
 * para alimentar la topologia 3D (tooltips de nodos y animacion/estado de enlaces).
 */
export async function fetchZabbixItemValues(zabbix, itemIds = [], force = false) {
  const uniqueIds = Array.from(
    new Set(
      itemIds
        .map((id) => String(id ?? '').trim())
        .filter((id) => /^\d+$/.test(id))
    )
  );
  if (uniqueIds.length === 0) return { items: [], fetchedAt: new Date().toISOString() };

  const cacheKey = `items:batch:${uniqueIds.slice().sort().join(',')}`;
  const runRpc = () =>
    zabbix.rpc('item.get', {
      output: ['itemid', 'hostid', 'name', 'key_', 'lastvalue', 'units', 'value_type', 'lastclock', 'state', 'error'],
      itemids: uniqueIds,
      filter: { status: 0 },
    });

  const rows = force ? await runRpc() : await zabbix.cached(cacheKey, 8_000, runRpc);

  return {
    fetchedAt: new Date().toISOString(),
    items: rows.map((it) => ({
      itemid: String(it.itemid),
      hostid: String(it.hostid),
      name: it.name,
      key: it.key_,
      value: it.lastvalue ?? '',
      units: it.units ?? '',
      valueType: Number(it.value_type ?? 0),
      lastClock: Number(it.lastclock ?? 0),
      state: Number(it.state ?? 0),
      error: it.error ? String(it.error) : '',
    })),
  };
}
