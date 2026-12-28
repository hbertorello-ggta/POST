import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Device,
  DeviceEvent,
  DeviceTelemetry,
  IncidentCorrelation,
  MetricPeriod,
  MonitoringConfig,
  Site,
  TopologyLink,
  TopologyNode,
  ZabbixItemReading,
} from '../types/monitoring';
import { apiFetch } from './api';

export type { ZabbixItemReading };

export interface ZabbixDashboardResponse {
  source: 'zabbix';
  fetchedAt: string;
  zabbixClock: number;
  userSites: string[];
  sites: Site[];
  devices: Device[];
  incidents: IncidentCorrelation[];
  stats: {
    totalSites: number;
    totalDevices: number;
    activeProblems: number;
  };
}

export interface HostTelemetryResponse {
  hostid: string;
  telemetry: DeviceTelemetry;
  events: DeviceEvent[];
  items: ZabbixItemReading[];
  fetchedAt: string;
}

export interface HistoryPoint {
  time: string;
  clock: number;
  value: number;
  secondary?: number;
}

export interface HostHistoryResponse {
  hostid: string;
  period: MetricPeriod;
  primaryItemId?: string;
  primaryLabel: string;
  primaryUnit: string;
  secondaryLabel: string | null;
  secondaryUnit: string;
  points: HistoryPoint[];
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  return apiFetch<T>(url, init);
}

export function fetchZabbixDashboard(force = false): Promise<ZabbixDashboardResponse> {
  return fetchJson<ZabbixDashboardResponse>(`/api/zabbix/dashboard${force ? '?force=1' : ''}`);
}

export function fetchHostTelemetry(hostid: string): Promise<HostTelemetryResponse> {
  return fetchJson<HostTelemetryResponse>(`/api/hosts/${encodeURIComponent(hostid)}/telemetry`);
}

export function fetchHostHistory(
  hostid: string,
  period: MetricPeriod,
  itemid?: string
): Promise<HostHistoryResponse> {
  const params = new URLSearchParams({ period });
  if (itemid) params.set('itemid', itemid);
  return fetchJson<HostHistoryResponse>(
    `/api/hosts/${encodeURIComponent(hostid)}/history?${params.toString()}`
  );
}

export async function fetchRemoteMonitoringConfig(): Promise<MonitoringConfig | null> {
  try {
    const res = await fetchJson<{ config: MonitoringConfig | null }>('/api/me/config');
    return res.config ?? null;
  } catch {
    return null;
  }
}

export async function saveRemoteMonitoringConfig(config: MonitoringConfig): Promise<void> {
  try {
    await fetchJson('/api/me/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
  } catch {
    // Si la DB no esta disponible, persiste localmente sin romper la UI.
  }
}

export interface LiveZabbixItemValue extends ZabbixItemReading {
  hostid: string;
  state?: number; // 0 = normal, 1 = unsupported/error
  error?: string;
}

export async function fetchSiteTopologyRemote(
  siteCode: string
): Promise<{ nodes: TopologyNode[] | null; links: TopologyLink[] | null; persisted: boolean }> {
  try {
    return await fetchJson<{
      site: string;
      nodes: TopologyNode[] | null;
      links: TopologyLink[] | null;
      persisted: boolean;
    }>(`/api/sites/${encodeURIComponent(siteCode)}/topology`);
  } catch {
    return { nodes: null, links: null, persisted: false };
  }
}

export async function saveSiteTopologyRemote(
  siteCode: string,
  nodes: TopologyNode[],
  links: TopologyLink[]
): Promise<{ ok: boolean; persisted: boolean }> {
  try {
    return await fetchJson<{ ok: boolean; persisted: boolean }>(
      `/api/sites/${encodeURIComponent(siteCode)}/topology`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodes, links }),
      }
    );
  } catch {
    return { ok: false, persisted: false };
  }
}

export async function resetSiteTopologyRemote(siteCode: string): Promise<void> {
  try {
    await apiFetch(`/api/sites/${encodeURIComponent(siteCode)}/topology`, { method: 'DELETE' });
  } catch {
    // ignore offline errors
  }
}

const ZABBIX_BATCH_LIMIT = 500;

export async function fetchZabbixItemValuesBatch(
  itemIds: string[],
  force = false
): Promise<{ items: LiveZabbixItemValue[]; fetchedAt: string; unconfigured?: boolean }> {
  const uniqueIds = Array.from(new Set(itemIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { items: [], fetchedAt: new Date().toISOString() };
  }
  if (uniqueIds.length <= ZABBIX_BATCH_LIMIT) {
    return fetchJson<{ items: LiveZabbixItemValue[]; fetchedAt: string; unconfigured?: boolean }>(
      '/api/zabbix/items/values',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemIds: uniqueIds, force }),
      }
    );
  }
  const allItems: LiveZabbixItemValue[] = [];
  let fetchedAt = new Date().toISOString();
  let unconfigured = false;
  for (let i = 0; i < uniqueIds.length; i += ZABBIX_BATCH_LIMIT) {
    const chunk = uniqueIds.slice(i, i + ZABBIX_BATCH_LIMIT);
    const res = await fetchJson<{ items: LiveZabbixItemValue[]; fetchedAt: string; unconfigured?: boolean }>(
      '/api/zabbix/items/values',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemIds: chunk, force }),
      }
    );
    allItems.push(...res.items);
    fetchedAt = res.fetchedAt;
    if (res.unconfigured) unconfigured = true;
  }
  return { items: allItems, fetchedAt, unconfigured };
}

export type ZabbixPollInterval = '1m' | '5m' | '10m' | 'off';

export const ZABBIX_POLL_INTERVAL_MS: Record<ZabbixPollInterval, number | null> = {
  '1m': 60_000,
  '5m': 300_000,
  '10m': 600_000,
  off: null,
};

export interface UseZabbixLiveResult {
  data: ZabbixDashboardResponse | null;
  isLoading: boolean;
  isRefreshing: boolean;
  isLive: boolean;
  isPaused: boolean;
  error: string | null;
  lastSyncAt: string | null;
  refresh: (force?: boolean) => Promise<void>;
  // Memoized selectors for specific data slices (reduce re-renders)
  sites: Site[];
  devices: Device[];
  incidents: IncidentCorrelation[];
  stats: ZabbixDashboardResponse['stats'] | null;
}

/**
 * Hook de sincronización contra el backend de Zabbix con intervalo configurable
 * (por defecto 5m; acepta null para modo off). Respeta visibilidad de pestaña
 * y permite forzar sincronización inmediata.
 */
export function useZabbixLive(
  pollIntervalMs: number | null = 300_000,
  isPaused: boolean = false
): UseZabbixLiveResult {
  const [data, setData] = useState<ZabbixDashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const lastSyncMsRef = useRef<number>(0);
  const effectiveIntervalMs = isPaused ? null : pollIntervalMs;
  const loadRef = useRef<(force?: boolean) => Promise<void>>(async () => {});

  const startTimer = useCallback((intervalMs: number | null) => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (!intervalMs || intervalMs <= 0) return;
    timerRef.current = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void loadRef.current(false);
    }, intervalMs);
  }, []);

  const load = useCallback(async (force = false) => {
    if (inFlightRef.current && !force) return;
    inFlightRef.current = true;
    setIsRefreshing(true);

    try {
      const snapshot = await fetchZabbixDashboard(force);
      setData(snapshot);
      setError(null);
      setLastSyncAt(snapshot.fetchedAt);
      lastSyncMsRef.current = Date.now();
      if (force) startTimer(effectiveIntervalMs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error conectando con Zabbix');
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [effectiveIntervalMs, startTimer]);

  loadRef.current = load;

  useEffect(() => {
    void loadRef.current(false);
  }, []);

  useEffect(() => {
    startTimer(effectiveIntervalMs);

    const onVisibility = () => {
      if (!effectiveIntervalMs) return;
      if (document.visibilityState === 'visible') {
        const elapsed = Date.now() - lastSyncMsRef.current;
        if (elapsed >= effectiveIntervalMs) {
          void loadRef.current(false);
        }
        startTimer(effectiveIntervalMs);
      } else if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [effectiveIntervalMs, startTimer]);

  return {
    data,
    isLoading,
    isRefreshing,
    isLive: Boolean(data && !error),
    isPaused: effectiveIntervalMs === null,
    error,
    lastSyncAt,
    refresh: (force = true) => load(force),
    // Memoized selectors - prevent re-renders when accessing specific slices
    sites: data?.sites ?? [],
    devices: data?.devices ?? [],
    incidents: data?.incidents ?? [],
    stats: data?.stats ?? null,
  };
}
