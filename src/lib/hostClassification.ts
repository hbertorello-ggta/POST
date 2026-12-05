import { Device, ZabbixTag } from '../types/monitoring';

export type HostCategoryId =
  | 'servers'
  | 'esxi'
  | 'network'
  | 'access_point'
  | 'printers'
  | 'ups'
  | 'cctv'
  | 'other';

export interface HostCategoryDefinition {
  id: HostCategoryId;
  label: string;
  description: string;
}

export const HOST_CATEGORIES: readonly HostCategoryDefinition[] = [
  {
    id: 'servers',
    label: 'Servidores',
    description: 'Servidores Windows, Linux y Controladores de Dominio',
  },
  {
    id: 'esxi',
    label: 'ESXi / Virtualización',
    description: 'Hipervisores VMware vSphere / ESXi',
  },
  {
    id: 'network',
    label: 'Switches / Firewall',
    description: 'Switches de núcleo, distribución, acceso y firewalls',
  },
  {
    id: 'access_point',
    label: 'Access Point',
    description: 'Puntos de acceso Wi-Fi WMS de producción y red común',
  },
  {
    id: 'printers',
    label: 'Impresoras',
    description: 'Impresoras corporativas, térmicas y de planta',
  },
  {
    id: 'ups',
    label: 'UPS',
    description: 'Sistemas de respaldo energético con monitoreo SNMP',
  },
  {
    id: 'cctv',
    label: 'CCTV',
    description: 'Videovigilancia, NVR/DVx y cámaras IP',
  },
  {
    id: 'other',
    label: 'Otros Dispositivos',
    description: 'Equipos sin coincidencia con reglas de tags conocidas',
  },
];

export type HostSubBadgeTone = 'wms' | 'common' | 'info' | 'neutral';

export interface HostClassificationResult {
  categoryId: HostCategoryId;
  subBadge?: string;
  subBadgeTone?: HostSubBadgeTone;
  priorityOrder: number;
}

function normalizeTagPart(value: string | undefined): string {
  return String(value ?? '').trim().toLowerCase();
}

/**
 * Devuelve los tags de Zabbix del dispositivo. Si el dataset local aún no
 * incluye `device.tags`, infiere etiquetas equivalentes a partir de su tipo/modelo.
 */
export function resolveDeviceTags(device: Device): ZabbixTag[] {
  if (Array.isArray(device.tags) && device.tags.length > 0) {
    return device.tags;
  }

  const nameAndModel = `${device.name} ${device.model}`.toLowerCase();

  switch (device.type) {
    case 'esxi':
      return [
        { tag: 'esxi', value: '' },
        { tag: 'servidor', value: 'vmware' },
      ];
    case 'server': {
      if (
        nameAndModel.includes('dc0') ||
        nameAndModel.includes('(ad/dns)') ||
        nameAndModel.includes('domain controller')
      ) {
        return [{ tag: 'servidor', value: 'dc' }];
      }
      if (
        nameAndModel.includes('linux') ||
        nameAndModel.includes('red hat') ||
        nameAndModel.includes('ubuntu') ||
        nameAndModel.includes('debian') ||
        nameAndModel.includes('postgresql')
      ) {
        return [{ tag: 'servidor', value: 'linux' }];
      }
      return [{ tag: 'servidor', value: 'windows' }];
    }
    case 'switch':
      return [{ tag: 'network', value: 'switch' }];
    case 'firewall':
      return [{ tag: 'network', value: 'firewall' }];
    case 'router':
      return [{ tag: 'network', value: 'router' }];
    case 'ap':
    case 'access_point':
      if (nameAndModel.includes('wms') || nameAndModel.includes('almacen')) {
        return [{ tag: 'access point', value: 'wms' }];
      }
      return [{ tag: 'access point', value: '' }];
    case 'printer':
      return [{ tag: 'impresoras', value: '' }];
    case 'ups':
      return [{ tag: 'ups', value: 'apc' }];
    case 'camera':
    case 'afip_camera':
    case 'dvx':
      return [{ tag: 'cctv', value: '' }];
    default:
      return [];
  }
}

/**
 * Clasifica un host evaluando sus tags de Zabbix (case-insensitive) según las reglas de negocio:
 * 1. ESXi / Virtualización: `esxi` o `servidor:vmware`
 * 2. Access Point: `access point:wms` (WMS / Producción) vs `access point` sin valor (VLAN 1 / Común)
 * 3. Switches / Firewall: `network`
 * 4. Impresoras: `impresoras`
 * 5. UPS: `ups`
 * 6. Servidores: `servidor:windows`, `servidor:linux` o `servidor:dc`
 * 7. CCTV: `cctv`
 * 8. Otros Dispositivos: fallback
 */
export function classifyHostByTags(tags: ZabbixTag[]): HostClassificationResult {
  const normalized = tags.map((t) => ({
    tag: normalizeTagPart(t.tag),
    value: normalizeTagPart(t.value),
  }));

  const hasTag = (tagName: string, expectedValue?: string) =>
    normalized.some(
      (t) =>
        t.tag === tagName &&
        (expectedValue === undefined || t.value === expectedValue)
    );

  // 1. ESXi / Virtualización (`esxi` o `servidor:vmware`)
  if (hasTag('esxi') || hasTag('servidor', 'vmware')) {
    return {
      categoryId: 'esxi',
      subBadge: 'VMware',
      subBadgeTone: 'info',
      priorityOrder: 1,
    };
  }

  // 2. Access Point (`access point:wms` vs `access point` sin valor)
  const apTags = normalized.filter((t) => t.tag === 'access point');
  if (apTags.length > 0) {
    const isWms = apTags.some((t) => t.value === 'wms');
    if (isWms) {
      return {
        categoryId: 'access_point',
        subBadge: 'WMS / Producción',
        subBadgeTone: 'wms',
        priorityOrder: 0,
      };
    }
    return {
      categoryId: 'access_point',
      subBadge: 'VLAN 1 / Común',
      subBadgeTone: 'common',
      priorityOrder: 1,
    };
  }

  // 3. Switches / Firewall (`network`)
  const networkTag = normalized.find((t) => t.tag === 'network');
  if (networkTag) {
    const subBadge =
      networkTag.value === 'firewall'
        ? 'Firewall'
        : networkTag.value === 'switch'
        ? 'Switch'
        : networkTag.value === 'router'
        ? 'Router'
        : undefined;
    return {
      categoryId: 'network',
      subBadge,
      subBadgeTone: 'info',
      priorityOrder: 1,
    };
  }

  // 4. Impresoras (`impresoras`)
  const printerTag = normalized.find((t) => t.tag === 'impresoras');
  if (printerTag) {
    const brand =
      printerTag.value.length > 0
        ? printerTag.value.toUpperCase()
        : undefined;
    return {
      categoryId: 'printers',
      subBadge: brand,
      subBadgeTone: 'neutral',
      priorityOrder: 1,
    };
  }

  // 5. UPS (`ups`)
  if (hasTag('ups')) {
    return {
      categoryId: 'ups',
      priorityOrder: 1,
    };
  }

  // 6. Servidores (`servidor:windows`, `servidor:linux`, `servidor:dc`)
  const isDc = hasTag('servidor', 'dc');
  const isLinux = hasTag('servidor', 'linux');
  const isWindows = hasTag('servidor', 'windows');
  if (isDc || isLinux || isWindows) {
    return {
      categoryId: 'servers',
      subBadge: isDc ? 'DC' : isLinux ? 'Linux' : 'Windows',
      subBadgeTone: 'info',
      priorityOrder: isDc ? 0 : 1,
    };
  }

  // 7. CCTV (`cctv`)
  if (hasTag('cctv')) {
    return {
      categoryId: 'cctv',
      priorityOrder: 1,
    };
  }

  // 8. Otros / Sin Categorizar
  return {
    categoryId: 'other',
    priorityOrder: 2,
  };
}

export function classifyDevice(device: Device): HostClassificationResult {
  return classifyHostByTags(resolveDeviceTags(device));
}
