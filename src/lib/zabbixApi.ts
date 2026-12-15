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

export async function fetchZabbixItemValuesBatch(
  itemIds: string[],
  force = false
): Promise<{ items: LiveZabbixItemValue[]; fetchedAt: string; unconfigured?: boolean }> {
  if (itemIds.length === 0) {
    return { items: [], fetchedAt: new Date().toISOString() };
  }
  return fetchJson<{ items: LiveZabbixItemValue[]; fetchedAt: string; unconfigured?: boolean }>(
    '/api/zabbix/items/values',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemIds, force }),
    }
  );
}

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
 * Hook de sincronización en tiempo real contra el backend de Zabbix.
 * Realiza polling adaptativo: intervalo base 15s, se acelera a 5s si hay problemas críticos/activos,
 * y se reduce a 30s cuando todo está normal. Respeta visibilidad y pausa.
 */
export function useZabbixLive(
  basePollIntervalMs = 15_000,
  isPaused: boolean = false
): UseZabbixLiveResult {
  const [data, setData] = useState<ZabbixDashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const currentIntervalRef = useRef(basePollIntervalMs);

  const computeInterval = useCallback((snapshot: ZabbixDashboardResponse | null): number => {
    if (!snapshot) return basePollIntervalMs;
    const hasCritical = snapshot.sites?.some((s) => s.status === 'critical') ?? false;
    const hasWarning = snapshot.sites?.some((s) => s.status === 'warning') ?? false;
    const activeProblems = snapshot.stats?.activeProblems ?? 0;
    if (hasCritical || activeProblems > 10) return 5_000;    // crítico: 5s
    if (hasWarning || activeProblems > 0) return 10_000;     // warning: 10s
    return 30_000;                                           // normal: 30s
  }, [basePollIntervalMs]);

  const reschedule = useCallback((intervalMs: number) => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    currentIntervalRef.current = intervalMs;
    timerRef.current = window.setInterval(() => {
      if (isPaused || document.visibilityState === 'hidden') return;
      void load(false);
    }, intervalMs);
  }, [isPaused]);

  const load = useCallback(async (force = false) => {
    if (inFlightRef.current && !force) return;
    inFlightRef.current = true;
    setIsRefreshing(true);

    try {
      const snapshot = await fetchZabbixDashboard(force);
      setData(snapshot);
      setError(null);
      setLastSyncAt(snapshot.fetchedAt);
      // Reprogramar timer con intervalo adaptativo (solo si no es force)
      if (!force) reschedule(computeInterval(snapshot));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error conectando con Zabbix');
      if (!force) reschedule(basePollIntervalMs);
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [reschedule, computeInterval, basePollIntervalMs]);

  useEffect(() => {
    void load(false);

    const onVisibility = () => {
      if (isPaused) return;
      if (document.visibilityState === 'visible') {
        void load(false);
        reschedule(currentIntervalRef.current);
      } else if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [load, reschedule, isPaused]);

  return {
    data,
    isLoading,
    isRefreshing,
    isLive: Boolean(data && !error),
    isPaused,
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
