import { classifyDevice } from './hostClassification';
import {
  Device,
  ItemBlockCategory,
  MonitoringConfig,
  ZabbixItemReading,
} from '../types/monitoring';

export interface ItemClassificationResult {
  block: ItemBlockCategory;
  isNativeWindowsService: boolean;
  subBadge?: string;
}

export interface ClassifiedZabbixItem {
  item: ZabbixItemReading;
  stableId: string;
  classification: ItemClassificationResult;
  defaultEnabled: boolean;
  isEnabled: boolean;
}

/**
 * Normaliza texto para comparaciones insensibles a acentos y mayúsculas.
 */
function norm(value: string | undefined): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function slugifyItemPart(value: string): string {
  return norm(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getStableItemId(item: Pick<ZabbixItemReading, 'itemid' | 'key'>): string {
  return item.itemid && String(item.itemid).trim() !== ''
    ? String(item.itemid)
    : String(item.key);
}

export function isServerOrHypervisor(device: Device): boolean {
  const cat = classifyDevice(device).categoryId;
  return cat === 'servers' || cat === 'esxi' || device.type === 'server' || device.type === 'esxi';
}

/**
 * Palabras clave de servicios críticos de negocio, infraestructura o seguridad
 * que NUNCA deben ocultarse como ruido nativo de Windows.
 */
const BUSINESS_CRITICAL_SERVICE_KEYWORDS: readonly string[] = [
  'sql',
  'mssql',
  'mysql',
  'mariadb',
  'postgres',
  'oracle',
  'mongodb',
  'redis',
  'eset',
  'ekrn',
  'eraa',
  'esets',
  'veeam',
  'backup',
  'gta',
  'zabbix',
  'active directory',
  'adws',
  'ntds',
  'kdc',
  'netlogon',
  'dfsr',
  'dfs ',
  'dns server',
  'servidor dns',
  'dhcp server',
  'servidor dhcp',
  'w3svc',
  'iis',
  'apache',
  'nginx',
  'tomcat',
  'node',
  'python',
  'java',
  'digifort',
  'pharaoh',
  'scada',
  'wms',
  'sap',
  'exchange',
  'hyper-v',
  'vmms',
  'vmware',
  'docker',
  'rabbit',
  'kafka',
  'w32time',
  'windows time',
  'hora de windows',
  'ntp',
  'printer',
  'citrix',
  'forti',
  'sophos',
  'kaspersky',
  'trend',
];

/**
 * Servicios nativos estándar de Windows (español, inglés y service_name interno)
 * que suelen generar ruido frente a los servicios de negocio.
 */
const NATIVE_WINDOWS_SERVICE_PATTERNS: readonly string[] = [
  'cliente dhcp',
  'dhcp client',
  'cliente dns',
  'dns client',
  'dnscache',
  'motor de filtrado de base',
  'base filtering engine',
  'diagnostics tracking service',
  'connected user experiences and telemetry',
  'experiencias del usuario conectado y telemetria',
  'diagtrack',
  'servicios de cifrado',
  'cryptographic services',
  'cryptsvc',
  'servicio de infraestructura de tareas',
  'background tasks infrastructure service',
  'brokerinfrastructure',
  'informacion de la aplicacion',
  'application information',
  'appinfo',
  'audio de windows',
  'windows audio',
  'audiosrv',
  'audioendpointbuilder',
  'servicio de transferencia inteligente en segundo plano',
  'background intelligent transfer service',
  'connected devices platform',
  'cdpsvc',
  'propagacion de certificados',
  'certificate propagation',
  'certpropsvc',
  'aplicacion del sistema com+',
  'com+ system application',
  'comsysapp',
  'com+ event system',
  'sistema de eventos com+',
  'eventsystem',
  'coremessagingregistrar',
  'iniciador de procesos de servidor dcom',
  'dcom server process launcher',
  'dcomlaunch',
  'device association service',
  'device setup manager',
  'dsmsvc',
  'delivery optimization',
  'optimizacion de distribucion',
  'dosvc',
  'diagnostic policy service',
  'servicio de directiva de diagnostico',
  'uso de datos',
  'dusmsvc',
  'protocolo de autenticacion extensible',
  'extensible authentication protocol',
  'eaphost',
  'registro de eventos de windows',
  'windows event log',
  'function discovery',
  'fdphost',
  'fdrespub',
  'cache de fuentes de windows',
  'windows font cache',
  'fontcache',
  'cliente de directiva de grupo',
  'group policy client',
  'gpsvc',
  'acceso a dispositivo de interfaz humana',
  'human interface device',
  'hidserv',
  'modulos de creacion de claves',
  'ikeext',
  'aplicacion auxiliar ip',
  'ip helper',
  'iphlpsvc',
  'aislamiento de claves cng',
  'cng key isolation',
  'keyiso',
  'lanmanserver',
  'lanmanworkstation',
  'estacion de trabajo',
  'servicio de geolocalizacion',
  'geolocation service',
  'lfsvc',
  'administrador de licencias de windows',
  'windows license manager',
  'licensemanager',
  'aplicacion auxiliar de netbios',
  'lmhosts',
  'administrador de sesiones locales',
  'local session manager',
  'firewall de windows defender',
  'windows defender firewall',
  'mpssvc',
  'coordinador de transacciones distribuidas',
  'distributed transaction coordinator',
  'msdtc',
  'windows installer',
  'msiserver',
  'conexiones de red',
  'network connections',
  'netman',
  'ncasvc',
  'ncbservice',
  'servicio de lista de redes',
  'network list service',
  'netprofm',
  'reconocimiento de ubicacion de red',
  'network location awareness',
  'nlasvc',
  'servicio de interfaz de almacenamiento de red',
  'network store interface',
  'onesyncsvc',
  'asistente para la compatibilidad de programas',
  'program compatibility assistant',
  'pcasvc',
  'plug and play',
  'plugplay',
  'agente de directiva ipsec',
  'ipsec policy agent',
  'policyagent',
  'servicio de perfil de usuario',
  'user profile service',
  'profsvc',
  'administrador de conexiones de acceso remoto',
  'remote access connection manager',
  'rasman',
  'registro remoto',
  'remote registry',
  'remoteregistry',
  'llamada a procedimiento remoto',
  'remote procedure call',
  'rpcss',
  'rpceptmapper',
  'administrador de cuentas de seguridad',
  'security accounts manager',
  'samss',
  'tarjeta inteligente',
  'smart card',
  'scardsvr',
  'programador de tareas',
  'task scheduler',
  'inicio de sesion secundario',
  'secondary logon',
  'seclogon',
  'servicio de notificacion de eventos de sistema',
  'system event notification',
  'sessionenv',
  'umrdpservice',
  'deteccion de hardware shell',
  'shell hardware detection',
  'shellhwdetection',
  'cola de impresion',
  'print spooler',
  'spooler',
  'deteccion ssdp',
  'ssdp discovery',
  'ssdpsrv',
  'state repository',
  'adquisicion de imagenes de windows',
  'windows image acquisition',
  'stisvc',
  'servicio de almacenamiento',
  'storage service',
  'storsvc',
  'superfetch',
  'sysmain',
  'agente de eventos del sistema',
  'system events broker',
  'systemeventsbroker',
  'temas',
  'themes',
  'agente de tiempo',
  'time broker',
  'timebrokersvc',
  'administrador de cuentas web',
  'web account manager',
  'tokenbroker',
  'cliente de seguimiento de vinculos distribuidos',
  'distributed link tracking client',
  'trkwks',
  'instalador de modulos de windows',
  'windows modules installer',
  'trustedinstaller',
  'user access logging service',
  'ualsvc',
  'administrador de usuarios',
  'user manager',
  'usermanager',
  'update orchestrator service',
  'usosvc',
  'administrador de credenciales',
  'credential manager',
  'vaultsvc',
  'disco virtual',
  'virtual disk',
  'instantaneas de volumen',
  'volume shadow copy',
  'servicio biometrico de windows',
  'windows biometric',
  'wbiosrvc',
  'administrador de conexiones de windows',
  'windows connection manager',
  'wcmsvc',
  'host del servicio de diagnostico',
  'diagnostic service host',
  'wdiservicehost',
  'wdisystemhost',
  'cliente web',
  'webclient',
  'servicio de deteccion automatica de proxy web winhttp',
  'winhttp web proxy auto-discovery',
  'winhttpautoproxysvc',
  'microsoft defender antivirus',
  'windefend',
  'instrumental de administracion de windows',
  'windows management instrumentation',
  'winmgmt',
  'administracion remota de windows',
  'windows remote management',
  'winrm',
  'configuracion automatica de wlan',
  'wlan autoconfig',
  'wlansvc',
  'notificaciones push de windows',
  'windows push notifications',
  'wpnservice',
  'wlidsvc',
  'windows search',
  'wsearch',
  'windows update',
  'wuauserv',
  'centro de seguridad',
  'security center',
  'wscsvc',
  'waasmedicsvc',
];

const NATIVE_EXACT_KEYS = new Set([
  'dhcp',
  'bfe',
  'dps',
  'lsm',
  'nsi',
  'vds',
  'vss',
  'sens',
  'power',
  'energia',
  'servidor',
  'schedule',
  'bits',
  'eventlog',
  'wecsvc',
]);

export function extractServiceKeyFromZabbixKey(key: string): string | null {
  const m =
    key.match(/^service\.info\["?([^",\]]+)"?(?:,[^\]]+)?\]$/i) ||
    key.match(/^systemd\.unit\.info\["?([^",\]]+)"?(?:,[^\]]+)?\]$/i) ||
    key.match(/^win_service\["?([^",\]]+)"?\]$/i);
  return m ? m[1].trim() : null;
}

export function isNativeWindowsServiceItem(item: Pick<ZabbixItemReading, 'name' | 'key'>): boolean {
  const cleanName = norm(
    item.name.replace(/^state of service \[[^\]]+\]\s*/i, '').replace(/^unit \[[^\]]+\]\s*/i, '')
  );
  const serviceKey = norm(extractServiceKeyFromZabbixKey(item.key) ?? '');
  const combined = `${cleanName} ${serviceKey}`.trim();

  if (!combined) return false;

  // Primero protegemos aplicaciones de negocio, DBs, AV, AD, etc.
  if (BUSINESS_CRITICAL_SERVICE_KEYWORDS.some((kw) => combined.includes(kw))) {
    return false;
  }

  if (NATIVE_EXACT_KEYS.has(serviceKey) || NATIVE_EXACT_KEYS.has(cleanName)) {
    return true;
  }

  return NATIVE_WINDOWS_SERVICE_PATTERNS.some(
    (pat) => cleanName.includes(pat) || serviceKey === pat || serviceKey.includes(pat)
  );
}

/**
 * Clasifica un item de Zabbix en uno de los 4 bloques de Fase 3.
 */
export function classifyZabbixItem(
  item: Pick<ZabbixItemReading, 'name' | 'key'>,
  device: Device
): ItemClassificationResult {
  const key = String(item.key ?? '').trim();
  const keyLower = key.toLowerCase();
  const nameLower = norm(item.name);

  // 1. Bloque Servicios Críticos y Aplicaciones
  if (
    keyLower.startsWith('service.info[') ||
    keyLower.startsWith('systemd.unit.info[') ||
    keyLower.startsWith('win_service[')
  ) {
    const isNative = isNativeWindowsServiceItem(item);
    return {
      block: 'services',
      isNativeWindowsService: isNative,
      subBadge: isNative ? 'Nativo Windows' : 'Servicio / App',
    };
  }

  // 2. Bloque Items Personalizados y Reglas Específicas (Alta Prioridad)
  if (keyLower.startsWith('vfs.file.') || keyLower.startsWith('vfs.dir.')) {
    return {
      block: 'custom',
      isNativeWindowsService: false,
      subBadge: 'Archivo / Carpeta',
    };
  }
  if (
    keyLower.startsWith('proc.num') ||
    keyLower.startsWith('proc.mem') ||
    keyLower.startsWith('proc.cpu') ||
    keyLower.startsWith('proc.get')
  ) {
    return {
      block: 'custom',
      isNativeWindowsService: false,
      subBadge: 'Proceso en Memoria',
    };
  }
  if (
    keyLower.startsWith('net.tcp.port') ||
    keyLower.startsWith('net.udp.port') ||
    keyLower.startsWith('net.tcp.service') ||
    keyLower.startsWith('net.udp.service') ||
    keyLower.startsWith('web.test.')
  ) {
    return {
      block: 'custom',
      isNativeWindowsService: false,
      subBadge: 'Puerto / URL',
    };
  }
  if (
    keyLower.startsWith('system.run') ||
    keyLower.startsWith('custom.') ||
    keyLower.startsWith('script.') ||
    keyLower.startsWith('external.check')
  ) {
    return {
      block: 'custom',
      isNativeWindowsService: false,
      subBadge: 'Script / Custom',
    };
  }

  // 4 (pre-chequeo explícito): Contadores técnicos de bajo nivel (`perf_counter`, colas, errores SNMP)
  if (
    keyLower.startsWith('perf_counter') ||
    keyLower.startsWith('wmi.get') ||
    keyLower.startsWith('vfs.dev.') ||
    keyLower.startsWith('kernel.') ||
    keyLower.startsWith('zabbix[') ||
    keyLower === 'system.boottime' ||
    keyLower === 'system.localtime' ||
    keyLower === 'system.users.num' ||
    keyLower === 'system.cpu.switches' ||
    keyLower === 'system.cpu.intr' ||
    keyLower === 'system.cpu.num' ||
    keyLower.startsWith('system.swap.') ||
    keyLower === 'agent.hostname' ||
    keyLower === 'net.tcp.listen' ||
    keyLower.includes(',errors]') ||
    keyLower.includes(',dropped]') ||
    keyLower.includes(',packets]') ||
    keyLower.startsWith('net.if.status') ||
    keyLower.startsWith('net.if.type') ||
    keyLower.startsWith('net.if.duplex') ||
    keyLower.startsWith('ifadminstatus') ||
    keyLower.startsWith('ifoperstatus') ||
    keyLower.startsWith('ifmtu') ||
    keyLower.startsWith('ifalias') ||
    keyLower.startsWith('hrsystem') ||
    keyLower.startsWith('prtinput') ||
    keyLower.startsWith('prtoutput') ||
    keyLower.startsWith('prtcover') ||
    keyLower.includes('cartridge') ||
    keyLower.includes('battery.pack') ||
    keyLower.includes('replaceindicator') ||
    keyLower.includes('upsadvtest') ||
    keyLower.includes('lastreplacedate') ||
    keyLower.startsWith('vmware.hv.sensor') ||
    nameLower.includes('cartucho') ||
    nameLower.includes('cartridge') ||
    nameLower.includes('queue length') ||
    nameLower.includes('cola de disco')
  ) {
    return {
      block: 'technical',
      isNativeWindowsService: false,
      subBadge: keyLower.startsWith('perf_counter') ? 'Perf Counter' : 'Sensor / Técnico',
    };
  }

  // 3. Bloque Telemetría Core (CPU, RAM, Discos, Red y Métricas Esenciales por Tipo)
  if (
    keyLower.startsWith('icmpping') ||
    keyLower === 'agent.ping' ||
    keyLower === 'agent.version' ||
    keyLower.startsWith('system.uptime') ||
    keyLower.startsWith('system.net.uptime') ||
    keyLower.startsWith('system.hw.uptime') ||
    keyLower === 'system.hostname' ||
    keyLower === 'system.uname' ||
    keyLower === 'system.sw.os' ||
    keyLower === 'system.sw.arch' ||
    keyLower.startsWith('system.cpu.util') ||
    keyLower.startsWith('system.cpu.load') ||
    keyLower.startsWith('cpu.util') ||
    keyLower.startsWith('vm.memory.') ||
    keyLower.startsWith('vfs.fs.') ||
    keyLower.startsWith('net.if.in[') ||
    keyLower.startsWith('net.if.out[') ||
    keyLower.startsWith('net.if.speed[') ||
    keyLower.startsWith('vmware.vm.cpu') ||
    keyLower.startsWith('vmware.hv.cpu') ||
    keyLower.startsWith('vmware.hv.memory') ||
    keyLower.startsWith('vmware.hv.datastore') ||
    keyLower.includes('upshighprec') ||
    keyLower.includes('upsbasicidentmodel') ||
    keyLower.includes('upsbasicoutputstatus') ||
    keyLower.includes('upsbasicbatterystatus') ||
    keyLower.includes('input.voltage') ||
    keyLower.includes('output.voltage') ||
    keyLower.includes('battery.capacity') ||
    keyLower.includes('battery.temperature') ||
    keyLower.includes('battery.runtime') ||
    keyLower.includes('output.status') ||
    keyLower.includes('battery.status') ||
    keyLower.includes('load.percent') ||
    keyLower.includes('power.load') ||
    keyLower.startsWith('prtmarkersupplies') ||
    keyLower.startsWith('hrprinter') ||
    keyLower === 'hrdevicedescr.1' ||
    keyLower.includes('toner') ||
    keyLower.includes('wireless.') ||
    keyLower.includes('wlan.') ||
    keyLower.startsWith('external.sensor.temperature') ||
    nameLower.includes('toner') ||
    nameLower.includes('bateria') ||
    nameLower.includes('tension') ||
    nameLower.includes('icmp')
  ) {
    return {
      block: 'core',
      isNativeWindowsService: false,
      subBadge: 'Telemetría Core',
    };
  }

  // Para Servidores/ESXi, cualquier otro item que no pertenezca a plantillas estándar se destaca como Custom / Específico
  if (isServerOrHypervisor(device)) {
    return {
      block: 'custom',
      isNativeWindowsService: false,
      subBadge: 'Item Manual',
    };
  }

  // En Switches, APs, Impresoras y UPS, métricas desconocidas/adicionales van a sensores secundarios
  return {
    block: 'technical',
    isNativeWindowsService: false,
    subBadge: 'Sensor SNMP',
  };
}

/**
 * Regla de activación por defecto según bloque y categoría de equipo.
 */
export function getDefaultItemEnabled(
  item: Pick<ZabbixItemReading, 'name' | 'key'>,
  device: Device
): boolean {
  const cls = classifyZabbixItem(item, device);
  switch (cls.block) {
    case 'services':
      return !cls.isNativeWindowsService;
    case 'custom':
    case 'core':
      return true;
    case 'technical':
      // En servidores/ESXi los contadores técnicos vienen desmarcados por defecto;
      // en UPS/Switches/APs/Impresoras los sensores secundarios vienen activos para poder silenciarlos si se desea.
      return !isServerOrHypervisor(device);
  }
}

/**
 * Determina si un item está activo para un host dado, combinando la config guardada
 * con las reglas inteligentes por defecto.
 */
export function isItemEnabledForHost(
  config: MonitoringConfig,
  device: Device,
  item: Pick<ZabbixItemReading, 'itemid' | 'name' | 'key'>
): boolean {
  const hostCfg = config.itemsConfig?.[device.id];
  if (!hostCfg) {
    return getDefaultItemEnabled(item, device);
  }

  const stableId = getStableItemId(item);
  const enabledSet = new Set(Array.isArray(hostCfg.enabledItemIds) ? hostCfg.enabledItemIds : []);
  const disabledSet = new Set(
    Array.isArray(hostCfg.disabledItemIds) ? hostCfg.disabledItemIds : []
  );

  if (enabledSet.has(stableId) || (item.key && enabledSet.has(item.key))) {
    return true;
  }
  if (disabledSet.has(stableId) || (item.key && disabledSet.has(item.key))) {
    return false;
  }

  const cls = classifyZabbixItem(item, device);
  if (cls.block === 'technical' && typeof hostCfg.technicalCountersEnabled === 'boolean') {
    return hostCfg.technicalCountersEnabled;
  }
  if (
    cls.block === 'services' &&
    cls.isNativeWindowsService &&
    hostCfg.hideNativeWindowsServices === true
  ) {
    return false;
  }

  return getDefaultItemEnabled(item, device);
}

/**
 * Determina si un servicio listado en `device.telemetry.services` debe mostrarse
 * en la tarjeta "SERVICIOS CRÍTICOS SUPERVISADOS" del modal operativo.
 */
export function isServiceEnabledForHost(
  config: MonitoringConfig,
  device: Device,
  service: { itemid?: string; key?: string; serviceKey?: string; name: string },
  allHostItems?: ZabbixItemReading[]
): boolean {
  // 1. Buscar item real correspondiente si está cargado
  if (allHostItems && allHostItems.length > 0) {
    const matched = allHostItems.find(
      (it) =>
        (service.itemid && it.itemid === service.itemid) ||
        (service.key && it.key === service.key) ||
        norm(it.name.replace(/^state of service \[[^\]]+\]\s*/i, '')) === norm(service.name)
    );
    if (matched) {
      return isItemEnabledForHost(config, device, matched);
    }
  }

  // 2. Fallback determinístico (útil antes de cargar items o para mockData)
  const fallbackItem: ZabbixItemReading = {
    itemid: service.itemid || `mock:${device.id}:srv:${slugifyItemPart(service.name)}`,
    name: service.name,
    key: service.key || `service.info["${service.serviceKey || service.name}",state]`,
    value: '0',
    units: '',
    valueType: 3,
    lastClock: 0,
  };

  return isItemEnabledForHost(config, device, fallbackItem);
}

/**
 * Genera items representativos para hosts del dataset local (mockData) cuando
 * Zabbix API no está conectado o el hostid no es numérico.
 */
export function buildSyntheticItemsForDevice(device: Device): ZabbixItemReading[] {
  const nowSec = Math.floor(Date.now() / 1000) - 12;
  const items: ZabbixItemReading[] = [];
  const push = (
    suffix: string,
    name: string,
    key: string,
    value: string,
    units = '',
    valueType = 0
  ) => {
    items.push({
      itemid: `mock:${device.id}:${suffix}`,
      name,
      key,
      value,
      units,
      valueType,
      lastClock: nowSec,
    });
  };

  // Telemetría base común
  push('icmp-ping', 'ICMP ping', 'icmpping', device.status === 'critical' ? '0' : '1', '', 3);
  if (device.telemetry.pingLatencyMs !== undefined) {
    push(
      'icmp-sec',
      'ICMP response time',
      'icmppingsec',
      (device.telemetry.pingLatencyMs / 1000).toFixed(4),
      's',
      0
    );
  }
  push(
    'icmp-loss',
    'ICMP loss',
    'icmppingloss',
    String(device.telemetry.packetLossPercent ?? 0),
    '%',
    0
  );
  if (device.telemetry.uptimeDays !== undefined) {
    push(
      'uptime',
      'System uptime',
      'system.uptime',
      String(device.telemetry.uptimeDays * 86400),
      'uptime',
      3
    );
  }

  const cat = classifyDevice(device).categoryId;

  if (cat === 'servers' || cat === 'esxi') {
    if (device.telemetry.cpuUsagePercent !== undefined) {
      push('cpu', 'CPU utilization', 'system.cpu.util', String(device.telemetry.cpuUsagePercent), '%', 0);
    }
    if (device.telemetry.ramUsagePercent !== undefined) {
      push(
        'mem',
        'Memory utilization',
        'vm.memory.size[pused]',
        String(device.telemetry.ramUsagePercent),
        '%',
        0
      );
    }
    for (const part of device.telemetry.storagePartitions ?? []) {
      const pct = part.totalGb > 0 ? ((part.usedGb / part.totalGb) * 100).toFixed(1) : '0';
      const mount = part.name.split(' ')[0];
      push(
        `fs-${slugifyItemPart(mount)}`,
        `FS [${part.name}]: Space utilization`,
        `vfs.fs.size[${mount},pused]`,
        pct,
        '%',
        0
      );
    }

    // Servicios propios / declarados en el dispositivo
    const existingServices = new Set<string>();
    for (const srv of device.telemetry.services ?? []) {
      existingServices.add(norm(srv.name));
      push(
        `srv:${slugifyItemPart(srv.name)}`,
        `State of service [${srv.name}]`,
        `service.info["${srv.name}",state]`,
        srv.status === 'running' ? '0' : '6',
        '',
        3
      );
    }

    // Si es servidor Windows, agregamos servicios nativos de SO + app corporativa de ejemplo
    const isLinux =
      norm(device.model).includes('linux') || norm(device.model).includes('red hat');
    if (!isLinux && cat === 'servers') {
      if (!existingServices.has('eset endpoint security')) {
        push(
          'srv:eset-endpoint',
          'State of service [ekrn] ESET Security Service',
          'service.info["ekrn",state]',
          '0',
          '',
          3
        );
      }
      if (!existingServices.has('agente gta')) {
        push(
          'srv:agente-gta',
          'State of service [AgenteGTA] Agente GTA Corporativo',
          'service.info["AgenteGTA",state]',
          '0',
          '',
          3
        );
      }

      const nativeWinServices = [
        ['Dhcp', 'Cliente DHCP'],
        ['Dnscache', 'Cliente DNS'],
        ['BFE', 'Motor de filtrado de base'],
        ['DiagTrack', 'Diagnostics Tracking Service'],
        ['CryptSvc', 'Servicios de cifrado'],
        ['BrokerInfrastructure', 'Servicio de infraestructura de tareas'],
        ['VaultSvc', 'Administrador de credenciales'],
        ['WSearch', 'Windows Search'],
      ];
      for (const [svcKey, svcName] of nativeWinServices) {
        push(
          `srv:${slugifyItemPart(svcName)}`,
          `State of service [${svcKey}] ${svcName}`,
          `service.info["${svcKey}",state]`,
          '0',
          '',
          3
        );
      }
    }

    // Items personalizados de ejemplo (Bloque 2)
    push(
      'custom-proc',
      'Procesos activos de aplicación crítica',
      isLinux ? 'proc.num[postgres]' : 'proc.num[sqlservr.exe]',
      '4',
      '',
      3
    );
    push(
      'custom-file',
      'Control de archivo de sincronización / log',
      isLinux ? 'vfs.file.exists[/var/log/post/sync.ok]' : 'vfs.file.exists[C:\\GTA\\sync.ok]',
      '1',
      '',
      3
    );
    push('custom-port', 'Chequeo de puerto de servicio', 'net.tcp.port[,1433]', '1', '', 3);

    // Contadores técnicos de bajo nivel (Bloque 4 - desmarcados por defecto)
    push(
      'perf-disk-queue',
      'Disco físico C: Longitud promedio de cola (Disk Queue)',
      'perf_counter[\\PhysicalDisk(0 C:)\\Avg. Disk Queue Length]',
      '0.04',
      '',
      0
    );
    push(
      'perf-disk-read',
      'Disco físico C: Lectura Bytes/seg',
      'perf_counter[\\PhysicalDisk(0 C:)\\Disk Read Bytes/sec]',
      '148200',
      'B/s',
      0
    );
    push(
      'perf-disk-write',
      'Disco físico C: Escritura Bytes/seg',
      'perf_counter[\\PhysicalDisk(0 C:)\\Disk Write Bytes/sec]',
      '392100',
      'B/s',
      0
    );
    push(
      'perf-cpu-intr',
      'Procesador: Interrupciones por segundo',
      'perf_counter_en[\\Processor(_Total)\\Interrupts/sec]',
      '1240',
      '/s',
      0
    );
  } else if (cat === 'ups') {
    push(
      'ups-vin',
      'Tensión de Entrada AC',
      'input.voltage[upsHighPrecInputLineVoltage]',
      String(device.telemetry.inputVoltage ?? 221.4),
      'V',
      0
    );
    push(
      'ups-vout',
      'Tensión de Salida AC',
      'output.voltage[upsHighPrecOutputVoltage]',
      String(device.telemetry.outputVoltage ?? 220.0),
      'V',
      0
    );
    push(
      'ups-bat',
      'Capacidad de Batería',
      'battery.capacity[upsHighPrecBatteryCapacity]',
      String(device.telemetry.batteryCapacityPercent ?? 100),
      '%',
      0
    );
    push(
      'ups-temp',
      'Temperatura Interna Batería',
      'battery.temperature[upsHighPrecBatteryTemperature]',
      String(device.telemetry.batteryTemperatureC ?? 24.5),
      '°C',
      0
    );
    // Sensores secundarios (silenciables por el admin)
    push(
      'ups-cartridge-1',
      'Cartucho de batería #1 (Indicador de reemplazo)',
      'upsAdvBatteryReplaceIndicator[1]',
      '1',
      '',
      3
    );
    push(
      'ups-cartridge-2',
      'Cartucho de batería #2 (Tensión de celda auxiliar)',
      'battery.pack.voltage[2]',
      '27.2',
      'V',
      0
    );
  } else if (cat === 'network') {
    const ports = (device.telemetry.ports ?? []).slice(0, 4);
    if (ports.length > 0) {
      for (const p of ports) {
        push(
          `if-in-${p.id}`,
          `Interface ${p.name}: Bits received`,
          `net.if.in[${p.name}]`,
          String(Math.round(p.trafficInMbps * 1_000_000)),
          'bps',
          3
        );
        push(
          `if-out-${p.id}`,
          `Interface ${p.name}: Bits sent`,
          `net.if.out[${p.name}]`,
          String(Math.round(p.trafficOutMbps * 1_000_000)),
          'bps',
          3
        );
      }
    } else {
      push('if-in-1', 'Interface Gi1/0/1: Bits received', 'net.if.in[Gi1/0/1]', '45200000', 'bps', 3);
    }
    push(
      'if-err-1',
      'Interface Gi1/0/1: Inbound packets with errors',
      'net.if.in[Gi1/0/1,errors]',
      '0',
      'pps',
      3
    );
  } else if (cat === 'printers') {
    push('prt-toner', 'Nivel de Tóner Negro (%)', 'prtMarkerSuppliesLevel[Black]', '68', '%', 3);
    push('prt-status', 'Estado general de impresora', 'hrPrinterStatus', 'idle (3)', '', 4);
    push(
      'prt-tray2',
      'Sensor secundario Bandeja 2 (Nivel papel)',
      'prtInputCurrentLevel[Tray2]',
      '80',
      '%',
      3
    );
  } else if (cat === 'access_point') {
    push(
      'ap-clients',
      'Clientes Wi-Fi conectados',
      'wireless.clients.connected',
      String(device.telemetry.clientsConnected ?? 14),
      '',
      3
    );
    push('ap-noise', 'Ruido de radio 5GHz (Sensor secundario)', 'radio.noise.floor[5GHz]', '-92', 'dBm', 0);
  }

  return items;
}
