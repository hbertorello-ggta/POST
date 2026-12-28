import test from 'node:test';
import assert from 'node:assert/strict';
import { createQueryCache } from './db.js';
import {
  extractSiteCode,
  mapHostClassification,
  buildSummaryTelemetry,
  computeHostStatus,
  buildCorrelatedIncidents,
  fetchHostDetailTelemetry,
  fetchLiveDashboard,
  fetchHostHistory,
} from './zabbixData.js';

const cats = [
  { code: 'firewall', priority: 90, rules: [[{ tag: 'network' }, { tag: 'firewall' }]] },
  { code: 'ups', priority: 85, rules: [[{ tag: 'ups' }]] },
  { code: 'switch', priority: 80, rules: [[{ tag: 'network' }, { tag: 'switch' }]] },
  { code: 'ap', priority: 70, rules: [[{ tag: 'network' }, { tag: 'access point' }]] },
  { code: 'esxi', priority: 55, rules: [[{ tag: 'esxi' }]] },
  { code: 'server', priority: 50, rules: [[{ tag: 'servidor' }], [{ tag: 'server' }]] },
  { code: 'printer', priority: 40, rules: [[{ tag: 'impresoras' }]] },
];

test('extractSiteCode ignora macros y normaliza a mayusculas', () => {
  assert.equal(extractSiteCode([{ tag: 'sitio', value: 'plr' }]), 'PLR');
  assert.equal(extractSiteCode([{ tag: 'sitio', value: '{HOST.TAGS.SITIO}' }]), null);
  assert.equal(extractSiteCode([{ tag: 'network', value: '' }]), null);
});

test('mapHostClassification asigna area y categoria segun tags reales', () => {
  const sw = mapHostClassification([{ tag: 'network' }, { tag: 'switch' }], cats);
  assert.equal(sw.type, 'switch');
  assert.equal(sw.categoryId, 'infra_switches');
  assert.equal(sw.areaId, 'infraestructura');

  const cctv = mapHostClassification([{ tag: 'servidor', value: 'windows' }, { tag: 'aplicacion', value: 'digifort' }], cats);
  assert.equal(cctv.areaId, 'cctv');
  assert.equal(cctv.categoryId, 'cctv_servers');

  const pharaoh = mapHostClassification([{ tag: 'servidor', value: 'windows' }, { tag: 'aplicacion', value: 'pharaoh' }], cats);
  assert.equal(pharaoh.areaId, 'rrhh');

  // Produccion: aplicacion=prod | aplicacion=produccion | tag prod | tag produccion
  const prodApp = mapHostClassification([{ tag: 'servidor', value: 'windows' }, { tag: 'aplicacion', value: 'prod' }], cats);
  assert.equal(prodApp.areaId, 'produccion');
  assert.equal(prodApp.categoryId, 'prod_servers');
  assert.equal(prodApp.type, 'server');

  const prodAppEs = mapHostClassification([{ tag: 'aplicacion', value: 'produccion' }], cats);
  assert.equal(prodAppEs.areaId, 'produccion');
  assert.equal(prodAppEs.categoryId, 'prod_devices');
  assert.equal(prodAppEs.type, 'prod_device');

  const prodTag = mapHostClassification([{ tag: 'network' }, { tag: 'switch' }, { tag: 'prod' }], cats);
  assert.equal(prodTag.areaId, 'produccion');
  assert.equal(prodTag.categoryId, 'prod_switches');
  assert.equal(prodTag.type, 'switch');

  const prodTagEs = mapHostClassification([{ tag: 'produccion', value: 'linea 3' }], cats);
  assert.equal(prodTagEs.areaId, 'produccion');
  assert.equal(prodTagEs.categoryId, 'prod_devices');

  const vmware = mapHostClassification([{ tag: 'servidor', value: 'vmware' }], cats);
  assert.equal(vmware.type, 'esxi');
  assert.equal(vmware.categoryId, 'infra_esxi');
});

test('buildSummaryTelemetry convierte unidades de Zabbix correctamente', () => {
  const res = buildSummaryTelemetry([
    { key_: 'icmpping', lastvalue: '1', lastclock: '1796298700' },
    { key_: 'icmppingsec', lastvalue: '0.0025', lastclock: '1796298700' },
    { key_: 'icmppingloss', lastvalue: '0', lastclock: '1796298700' },
    { key_: 'system.cpu.util', lastvalue: '23.46', lastclock: '1796298700' },
    { key_: 'vm.memory.size[pavailable]', lastvalue: '40', lastclock: '1796298700' },
    { key_: 'system.uptime', lastvalue: String(86400 * 12 + 500), lastclock: '1796298700' },
  ]);
  assert.equal(res.icmpPing, 1);
  assert.equal(res.telemetry.pingLatencyMs, 2.5);
  assert.equal(res.telemetry.cpuUsagePercent, 23.5);
  assert.equal(res.telemetry.ramUsagePercent, 60);
  assert.equal(res.telemetry.uptimeDays, 12);
});

test('computeHostStatus detecta ping caido, alertas criticas y equipos ICMP normales', () => {
  assert.equal(computeHostStatus({ icmpPing: 0, interfaces: [{ available: '0' }] }).status, 'critical');
  assert.equal(computeHostStatus({ icmpPing: 1, interfaces: [{ available: '0' }], activeProblems: [] }).status, 'normal');
  assert.equal(computeHostStatus({ icmpPing: 1, activeProblems: [{ severity: '2' }] }).status, 'warning');
  assert.equal(computeHostStatus({ icmpPing: 1, activeProblems: [{ severity: '4' }] }).status, 'critical');
});

test('buildCorrelatedIncidents correlaciona fallas con estado real de UPS del sitio', () => {
  const sitesMap = new Map([['PLR', { code: 'PLR', name: 'Pilar' }]]);
  const devices = [
    {
      id: '100',
      name: 'SW-CORE-PLR',
      siteId: 'PLR',
      type: 'switch',
      ip: '172.16.20.13',
      status: 'critical',
      telemetry: {},
      events: [{ id: 'e1', status: 'active', severity: 'critical', message: 'Unavailable by ICMP ping', timestamp: '2026-12-03 08:00:00', duration: '5m' }],
    },
    {
      id: '101',
      name: 'UPS-PLR',
      siteId: 'PLR',
      type: 'ups',
      ip: '172.16.20.101',
      status: 'normal',
      telemetry: { inputVoltage: 220, batteryCapacityPercent: 100, powerSource: 'utility' },
      events: [],
    },
  ];
  const incidents = buildCorrelatedIncidents(devices, sitesMap);
  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].rootCauseDeviceId, '100');
  assert.equal(incidents[0].powerCorrelation.isElectricalIssue, false);
  assert.equal(incidents[0].powerCorrelation.upsBatteryPercent, 100);
});

test('fetchHostDetailTelemetry devuelve todos los servicios con itemid/key y mas de 60 items', async () => {
  const mockItems = [];
  for (let i = 1; i <= 20; i++) {
    mockItems.push({
      itemid: String(1000 + i),
      name: `State of service [Svc${i}] Servicio ${i}`,
      key_: `service.info["Svc${i}",state]`,
      lastvalue: i === 18 ? '6' : '0',
      units: '',
      value_type: '3',
      lastclock: '1796298700',
    });
  }
  for (let i = 1; i <= 65; i++) {
    mockItems.push({
      itemid: String(2000 + i),
      name: `Perf counter ${i}`,
      key_: `perf_counter[\\PhysicalDisk(0 C:)\\Counter${i}]`,
      lastvalue: String(i),
      units: '',
      value_type: '0',
      lastclock: '1796298700',
    });
  }
  const fakeZabbix = {
    cached: async (_k, _ttl, fn) => fn(),
    rpc: async (method) => (method === 'item.get' ? mockItems : []),
  };
  const detail = await fetchHostDetailTelemetry(fakeZabbix, '12345');
  assert.equal(detail.telemetry.services.length, 20);
  assert.equal(detail.telemetry.services[17].itemid, '1018');
  assert.equal(detail.telemetry.services[17].key, 'service.info["Svc18",state]');
  assert.equal(detail.telemetry.services[17].status, 'stopped');
  assert.equal(detail.items.length, 85);
});

test('fetchLiveDashboard no marca sitios como critical si los hosts core estan normales', async () => {
  const fakeZabbix = {
    cached: async (_k, _ttl, fn) => fn(),
    rpc: async (method) => {
      if (method === 'host.get') {
        return [
          {
            hostid: '200',
            host: 'fw-plr',
            name: 'FW-PLR',
            status: '0',
            tags: [{ tag: 'sitio', value: 'PLR' }, { tag: 'network' }, { tag: 'firewall' }],
            interfaces: [{ ip: '10.0.0.1', type: '1', main: '1', available: '1', error: '' }],
          },
          {
            hostid: '201',
            host: 'srv-plr',
            name: 'SRV-PLR',
            status: '0',
            tags: [{ tag: 'sitio', value: 'PLR' }, { tag: 'servidor', value: 'windows' }],
            interfaces: [{ ip: '10.0.0.2', type: '1', main: '1', available: '1', error: '' }],
          },
        ];
      }
      if (method === 'item.get') {
        return [
          { hostid: '200', itemid: '1', key_: 'icmpping', lastvalue: '1', units: '', lastclock: '1796298700' },
          { hostid: '201', itemid: '2', key_: 'icmpping', lastvalue: '1', units: '', lastclock: '1796298700' },
        ];
      }
      return [];
    },
  };
  const snap = await fetchLiveDashboard(fakeZabbix, {
    dbSites: [{ code: 'PLR', name: 'Pilar', location: 'Pilar', active: true, sort_order: 1 }],
    categories: cats,
    userSiteCodes: ['PLR'],
  });
  assert.equal(snap.sites.length, 1);
  assert.equal(snap.sites[0].status, 'normal');
  assert.equal(snap.sites[0].availability, 100);
});

test('fetchHostHistory alinea la serie secundaria por timestamp y no por indice', async () => {
  const fakeZabbix = {
    cached: async (_k, _ttl, fn) => fn(),
    rpc: async (method, params) => {
      if (method === 'item.get') {
        return [
          { itemid: '10', name: 'CPU', key_: 'system.cpu.util', units: '%', value_type: '0', lastvalue: '25' },
          { itemid: '11', name: 'RAM', key_: 'vm.memory.size[pused]', units: '%', value_type: '0', lastvalue: '55' },
        ];
      }
      if (method === 'history.get') {
        if (params.itemids[0] === '10') {
          return [
            { clock: '1000', value: '10' },
            { clock: '2000', value: '20' },
            { clock: '3000', value: '30' },
          ];
        }
        return [
          { clock: '995', value: '40' },
          { clock: '3005', value: '80' },
        ];
      }
      return [];
    },
  };
  const res = await fetchHostHistory(fakeZabbix, '123', '24h');
  assert.equal(res.points.length, 3);
  assert.equal(res.points[0].secondary, 40);
  assert.equal(res.points[2].secondary, 80);
});

test('createQueryCache no cachea promesas rechazadas', async () => {
  let calls = 0;
  const fakePool = {
    query: async () => {
      calls += 1;
      if (calls === 1) throw new Error('DB transitorio');
      return { rows: [{ ok: true }] };
    },
  };
  const cache = createQueryCache(fakePool);
  await assert.rejects(() => cache.cachedQuery('SELECT 1', []), /DB transitorio/);
  const second = await cache.cachedQuery('SELECT 1', []);
  assert.deepEqual(second.rows, [{ ok: true }]);
  assert.equal(calls, 2);
});
