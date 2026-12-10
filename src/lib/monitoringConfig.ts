import {
  OFFICIAL_SITE_CODES,
  getSiteOfficialName,
  isKnownOfficialSite,
  normalizeSiteCode,
} from '../constants/sitesDictionary';
import {
  Device,
  IncidentCorrelation,
  ItemMonitoringConfig,
  MonitoringConfig,
  Site,
  SiteCatalogEntry,
  SiteId,
} from '../types/monitoring';
import { apiUrl } from './api';

export const MONITORING_CONFIG_STORAGE_KEY = 'post-monitoring-config';
export const MONITORING_CONFIG_VERSION = 1;

export function createDefaultMonitoringConfig(
  initialSites: readonly string[] = OFFICIAL_SITE_CODES
): MonitoringConfig {
  return {
    version: MONITORING_CONFIG_VERSION,
    enabledSites: Array.from(new Set(initialSites.map(normalizeSiteCode).filter(Boolean))),
    hostsConfig: {},
    itemsConfig: {},
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function hasStoredMonitoringConfig(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.localStorage.getItem(MONITORING_CONFIG_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function loadMonitoringConfig(): MonitoringConfig {
  const fallback = createDefaultMonitoringConfig();
  if (typeof window === 'undefined') return fallback;

  try {
    const raw = window.localStorage.getItem(MONITORING_CONFIG_STORAGE_KEY);
    if (!raw) return fallback;

    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return fallback;

    const enabledSites = Array.isArray(parsed.enabledSites)
      ? Array.from(
          new Set(
            parsed.enabledSites
              .filter((code): code is string => typeof code === 'string')
              .map(normalizeSiteCode)
              .filter(Boolean)
          )
        )
      : fallback.enabledSites;

    const hostsConfig = isPlainObject(parsed.hostsConfig)
      ? (parsed.hostsConfig as MonitoringConfig['hostsConfig'])
      : {};

    const itemsConfig = isPlainObject(parsed.itemsConfig)
      ? (parsed.itemsConfig as MonitoringConfig['itemsConfig'])
      : {};

    return {
      version: typeof parsed.version === 'number' ? parsed.version : MONITORING_CONFIG_VERSION,
      enabledSites,
      hostsConfig,
      itemsConfig,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
    };
  } catch {
    return fallback;
  }
}

export function saveMonitoringConfig(config: MonitoringConfig): MonitoringConfig {
  const normalized: MonitoringConfig = {
    version: MONITORING_CONFIG_VERSION,
    enabledSites: Array.from(
      new Set(config.enabledSites.map(normalizeSiteCode).filter(Boolean))
    ),
    hostsConfig: config.hostsConfig ?? {},
    itemsConfig: config.itemsConfig ?? {},
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MONITORING_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }

  return normalized;
}

/**
 * Determina si un host específico está habilitado según la jerarquía Sitios -> Hosts.
 * - Si el sitio no está habilitado en Fase 1, retorna false.
 * - Si el sitio está habilitado y aún no tiene configuración explícita de hosts (`hostsConfig[site]`),
 *   todos sus hosts se consideran habilitados por defecto.
 */
export function isHostEnabled(config: MonitoringConfig, device: Device): boolean {
  const siteCode = normalizeSiteCode(device.siteId);
  const enabledSiteSet = new Set(config.enabledSites.map(normalizeSiteCode));
  if (!enabledSiteSet.has(siteCode)) return false;

  const siteHostsCfg = config.hostsConfig?.[siteCode];
  if (!siteHostsCfg || !siteHostsCfg.configured) {
    return true;
  }

  const enabledIds = Array.isArray(siteHostsCfg.enabledHostIds)
    ? siteHostsCfg.enabledHostIds
    : [];
  return enabledIds.includes(device.id);
}

/**
 * Devuelve todos los dispositivos cuya configuración de Sitio + Host esté habilitada.
 */
export function getEnabledDevices(config: MonitoringConfig, devices: Device[]): Device[] {
  return devices.filter((device) => isHostEnabled(config, device));
}

/**
 * Actualiza de forma inmutable la selección de hosts para un sitio dentro de `hostsConfig`,
 * conservando las selecciones de los demás sitios (incluso si están temporalmente deshabilitados).
 */
export function setSiteHostSelection(
  hostsConfig: MonitoringConfig['hostsConfig'],
  siteCode: string,
  allSiteHostIds: string[],
  nextEnabledIds: string[]
): MonitoringConfig['hostsConfig'] {
  const normalizedSite = normalizeSiteCode(siteCode);
  const validSet = new Set(nextEnabledIds);
  const orderedEnabled = allSiteHostIds.filter((id) => validSet.has(id));
  const orderedDisabled = allSiteHostIds.filter((id) => !validSet.has(id));

  return {
    ...hostsConfig,
    [normalizedSite]: {
      configured: true,
      enabledHostIds: orderedEnabled,
      disabledHostIds: orderedDisabled,
      updatedAt: new Date().toISOString(),
    },
  };
}

/**
 * Actualiza de forma inmutable la configuración granular de items para un host específico
 * dentro de `itemsConfig[hostId]`, preservando las selecciones de los demás hosts.
 */
export function setHostItemSelection(
  itemsConfig: MonitoringConfig['itemsConfig'],
  hostId: string,
  allKnownItemIds: string[],
  nextEnabledIds: string[],
  options?: {
    hideNativeWindowsServices?: boolean;
    technicalCountersEnabled?: boolean;
  }
): MonitoringConfig['itemsConfig'] {
  const prev = itemsConfig?.[hostId] ?? {};
  const enabledSet = new Set(nextEnabledIds);
  const orderedEnabled = allKnownItemIds.filter((id) => enabledSet.has(id));
  const orderedDisabled = allKnownItemIds.filter((id) => !enabledSet.has(id));

  // Preservar posibles IDs configurados previamente que no estén en el snapshot actual
  const knownSet = new Set(allKnownItemIds);
  for (const prevEnabled of prev.enabledItemIds ?? []) {
    if (!knownSet.has(prevEnabled) && enabledSet.has(prevEnabled)) {
      orderedEnabled.push(prevEnabled);
    }
  }
  for (const prevDisabled of prev.disabledItemIds ?? []) {
    if (!knownSet.has(prevDisabled) && !enabledSet.has(prevDisabled)) {
      orderedDisabled.push(prevDisabled);
    }
  }

  const nextEntry: ItemMonitoringConfig = {
    ...prev,
    configured: true,
    enabledItemIds: orderedEnabled,
    disabledItemIds: orderedDisabled,
    hideNativeWindowsServices:
      options?.hideNativeWindowsServices !== undefined
        ? options.hideNativeWindowsServices
        : prev.hideNativeWindowsServices,
    technicalCountersEnabled:
      options?.technicalCountersEnabled !== undefined
        ? options.technicalCountersEnabled
        : prev.technicalCountersEnabled,
    updatedAt: new Date().toISOString(),
  };

  return {
    ...itemsConfig,
    [hostId]: nextEntry,
  };
}

function sameStringArray(a: readonly string[] = [], b: readonly string[] = []): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function areItemsConfigsEqual(
  a: MonitoringConfig['itemsConfig'],
  b: MonitoringConfig['itemsConfig']
): boolean {
  const keysA = Object.keys(a ?? {}).sort();
  const keysB = Object.keys(b ?? {}).sort();
  if (keysA.length !== keysB.length) return false;

  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (key !== keysB[i]) return false;
    const entryA = a[key];
    const entryB = b[key];
    if (Boolean(entryA?.configured) !== Boolean(entryB?.configured)) return false;
    if (entryA?.hideNativeWindowsServices !== entryB?.hideNativeWindowsServices) return false;
    if (entryA?.technicalCountersEnabled !== entryB?.technicalCountersEnabled) return false;
    if (!sameStringArray(entryA?.enabledItemIds, entryB?.enabledItemIds)) return false;
    if (!sameStringArray(entryA?.disabledItemIds, entryB?.disabledItemIds)) return false;
  }

  return true;
}

/**
 * Construye el catálogo inicial de sitios configurables combinando el diccionario oficial
 * y metadatos conocidos (ubicación) de `baseSites`.
 */
export function buildSiteCatalog(
  baseSites: Site[],
  extraApiCodes: string[] = []
): SiteCatalogEntry[] {
  const siteMetaMap = new Map<string, Site>();
  for (const site of baseSites) {
    siteMetaMap.set(normalizeSiteCode(site.id), site);
  }

  const orderedCodes: string[] = [];
  const seen = new Set<string>();

  const pushCode = (rawCode: string) => {
    const code = normalizeSiteCode(rawCode);
    if (!code || seen.has(code)) return;
    seen.add(code);
    orderedCodes.push(code);
  };

  for (const code of OFFICIAL_SITE_CODES) {
    pushCode(code);
  }
  for (const code of extraApiCodes) {
    pushCode(code);
  }

  return orderedCodes.map((code) => {
    const meta = siteMetaMap.get(code);
    const known = isKnownOfficialSite(code);
    return {
      code,
      name: meta?.name || getSiteOfficialName(code),
      location: meta?.location,
      isFromDictionary: known,
    };
  });
}

interface ApiSiteRow {
  code?: string;
  active?: boolean;
}

/**
 * Consulta opcional al backend (/api/sites) para descubrir códigos de sitios activos
 * provenientes de Zabbix/PostgreSQL. Si el backend no está disponible, falla de forma silenciosa.
 */
export async function fetchApiSiteCodes(): Promise<string[]> {
  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 2000);
    const res = await fetch(apiUrl('/api/sites'), { signal: controller.signal });
    window.clearTimeout(timeoutId);

    if (!res.ok) return [];
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return [];

    return (data as ApiSiteRow[])
      .filter((row) => row && typeof row.code === 'string' && row.active !== false)
      .map((row) => normalizeSiteCode(row.code!))
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Mapea los códigos habilitados en la configuración a objetos `Site` listos para el Dashboard,
 * recalculando disponibilidad, estado e incidentes en función de los hosts habilitados.
 */
export function buildConfiguredSitesList(
  enabledSiteCodes: string[],
  baseSites: Site[],
  enabledDevices?: Device[],
  allDevices?: Device[],
  incidents: IncidentCorrelation[] = []
): Site[] {
  const siteMap = new Map<string, Site>();
  for (const site of baseSites) {
    siteMap.set(normalizeSiteCode(site.id), site);
  }

  const result: Site[] = [];
  const seen = new Set<string>();

  for (const rawCode of enabledSiteCodes) {
    const code = normalizeSiteCode(rawCode);
    if (!code || seen.has(code)) continue;
    seen.add(code);

    const existing = siteMap.get(code);
    const officialName = getSiteOfficialName(code);

    const baseSite: Site = existing
      ? { ...existing, name: existing.name || officialName }
      : {
          id: code as SiteId,
          name: officialName,
          fullName: officialName,
          location: `Tag Zabbix · sitio=${code}`,
          status: 'normal',
          availability: 100.0,
          deviceCount: 0,
          operationalCount: 0,
          lastUpdate: 'Sincronizado',
          activeIncidentsCount: 0,
          implementedAreas: ['infraestructura'],
          description: `Sitio detectado dinámicamente por etiqueta sitio=${code}.`,
        };

    // Si disponemos de los dispositivos del sitio, recalculamos estado/disponibilidad con los hosts habilitados
    if (enabledDevices && allDevices) {
      const totalKnownSiteDevices = allDevices.filter(
        (d) => normalizeSiteCode(d.siteId) === code
      );
      const activeSiteDevices = enabledDevices.filter(
        (d) => normalizeSiteCode(d.siteId) === code
      );

      if (totalKnownSiteDevices.length > 0) {
        if (activeSiteDevices.length === 0) {
          result.push({
            ...baseSite,
            status: 'unknown',
            availability: 0,
            activeIncidentsCount: 0,
          });
          continue;
        }

        const avgAvailability = Number(
          (
            activeSiteDevices.reduce((acc, d) => acc + d.availability, 0) /
            activeSiteDevices.length
          ).toFixed(2)
        );
        const hasCritical = activeSiteDevices.some((d) => d.status === 'critical');
        const hasWarning = activeSiteDevices.some((d) => d.status === 'warning');
        const activeIds = new Set(activeSiteDevices.map((d) => d.id));
        const activeIncidents = incidents.filter(
          (inc) =>
            normalizeSiteCode(inc.siteId) === code &&
            (activeIds.has(inc.rootCauseDeviceId) ||
              inc.affectedDeviceIds.some((id) => activeIds.has(id)))
        ).length;

        result.push({
          ...baseSite,
          availability: avgAvailability,
          status: hasCritical ? 'critical' : hasWarning ? 'warning' : 'normal',
          deviceCount: totalKnownSiteDevices.length,
          operationalCount: activeSiteDevices.filter((d) => d.availability > 0.01).length,
          activeIncidentsCount: activeIncidents,
        });
        continue;
      }
    }

    result.push(baseSite);
  }

  return result;
}
