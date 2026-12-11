import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { fadeVariants, getClickOrigin, zoomFromPoint } from '../../lib/motion';
import {
  Device,
  MetricPeriod,
  MonitoringConfig,
  ZabbixItemReading,
} from '../../types/monitoring';
import { StatusBadge } from '../common/StatusBadge';
import { DeviceIcon } from '../common/DeviceIcon';
import {
  fetchHostHistory,
  fetchHostTelemetry,
  HostHistoryResponse,
  HostTelemetryResponse,
} from '../../lib/zabbixApi';
import {
  buildSyntheticItemsForDevice,
  classifyZabbixItem,
  isItemEnabledForHost,
  isServiceEnabledForHost,
} from '../../lib/itemClassification';
import { loadMonitoringConfig } from '../../lib/monitoringConfig';
import {
  X,
  Maximize2,
  Clock,
  Activity,
  HardDrive,
  Cpu,
  Zap,
  Network,
  Video,
  Shield,
  Layers,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Sparkles,
  Calendar,
  Share2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';

interface DeviceDetailModalProps {
  device: Device;
  monitoringConfig?: MonitoringConfig;
  onClose: () => void;
  onPinFloatingWindow: (device: Device) => void;
  onOpenTopology?: () => void;
}

export const DeviceDetailModal: React.FC<DeviceDetailModalProps> = ({
  device,
  monitoringConfig,
  onClose,
  onPinFloatingWindow,
  onOpenTopology,
}) => {
  const [selectedPeriod, setSelectedPeriod] = useState<MetricPeriod>('24h');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [metricSearch, setMetricSearch] = useState<string>('');
  const [itemsViewMode, setItemsViewMode] = useState<'selected' | 'all'>('selected');
  const [liveDetail, setLiveDetail] = useState<HostTelemetryResponse | null>(null);
  const [historyData, setHistoryData] = useState<HostHistoryResponse | null>(null);
  const [isHistoryLoading, setIsHistoryLoading] = useState<boolean>(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const effectiveConfig = useMemo(
    () => monitoringConfig ?? loadMonitoringConfig(),
    [monitoringConfig]
  );

  const isNumericHostId = /^\d+$/.test(device.id);

  // Trae telemetría detallada e items reales de Zabbix cada 15s mientras el modal está abierto
  useEffect(() => {
    if (!isNumericHostId) return;
    let active = true;
    const loadTelemetry = async () => {
      try {
        const res = await fetchHostTelemetry(device.id);
        if (active) setLiveDetail(res);
      } catch {
        // mantiene ultimo snapshot disponible
      }
    };
    void loadTelemetry();
    const timer = window.setInterval(() => void loadTelemetry(), 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [device.id, isNumericHostId]);

  // Trae serie histórica real desde Zabbix según período e item seleccionado
  useEffect(() => {
    if (!isNumericHostId) {
      setIsHistoryLoading(false);
      return;
    }
    let active = true;
    setIsHistoryLoading(true);
    setHistoryError(null);
    fetchHostHistory(device.id, selectedPeriod, selectedItemId || undefined)
      .then((res) => {
        if (active) setHistoryData(res);
      })
      .catch((err) => {
        if (active) setHistoryError(err instanceof Error ? err.message : 'Error leyendo historial');
      })
      .finally(() => {
        if (active) setIsHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [device.id, selectedPeriod, selectedItemId, isNumericHostId]);

  const telemetry = useMemo(
    () => ({ ...device.telemetry, ...(liveDetail?.telemetry ?? {}) }),
    [device.telemetry, liveDetail?.telemetry]
  );
  const events = liveDetail?.events ?? device.events;

  // Items reales desde Zabbix (o dataset local representativo si el host es simulado)
  const liveItems: ZabbixItemReading[] = useMemo(() => {
    if (isNumericHostId) return liveDetail?.items ?? [];
    return buildSyntheticItemsForDevice(device);
  }, [isNumericHostId, liveDetail?.items, device]);

  // Clasifica y ordena items: Custom / Específico primero, luego Core, Servicios y Técnicos
  const classifiedModalItems = useMemo(() => {
    const blockOrder = { custom: 0, core: 1, services: 2, technical: 3 };
    return liveItems
      .map((item) => {
        const classification = classifyZabbixItem(item, device);
        const isEnabled = isItemEnabledForHost(effectiveConfig, device, item);
        return { item, classification, isEnabled };
      })
      .sort((a, b) => {
        const orderDiff = blockOrder[a.classification.block] - blockOrder[b.classification.block];
        if (orderDiff !== 0) return orderDiff;
        return a.item.name.localeCompare(b.item.name);
      });
  }, [liveItems, device, effectiveConfig]);

  const selectedModalItems = useMemo(
    () => classifiedModalItems.filter((entry) => entry.isEnabled),
    [classifiedModalItems]
  );

  const displayedModalItems =
    itemsViewMode === 'selected' ? selectedModalItems : classifiedModalItems;

  // Servicios filtrados según la configuración del Bloque 1 para este servidor
  const allDiscoveredServices = useMemo(() => {
    const base = telemetry.services ?? [];
    if (base.length > 0 && isNumericHostId) return base;

    // En modo local (mockData), incorporamos también los servicios sintéticos descubiertos (ej. ESET, GTA, nativos)
    const seen = new Set(base.map((s) => s.name.toLowerCase()));
    const merged = [...base];
    for (const entry of classifiedModalItems) {
      if (entry.classification.block !== 'services') continue;
      const cleanName = entry.item.name
        .replace(/^State of service \[[^\]]+\]\s*/i, '')
        .replace(/^Unit \[[^\]]+\]\s*/i, '')
        .trim();
      if (seen.has(cleanName.toLowerCase())) continue;
      seen.add(cleanName.toLowerCase());
      merged.push({
        itemid: entry.item.itemid,
        key: entry.item.key,
        name: cleanName,
        status:
          entry.item.value === '0' || entry.item.value === 'active'
            ? 'running'
            : entry.item.value === '6' || entry.item.value === 'inactive'
            ? 'stopped'
            : 'degraded',
        critical: true,
      });
    }
    return merged;
  }, [telemetry.services, isNumericHostId, classifiedModalItems]);

  const supervisedServices = useMemo(
    () =>
      allDiscoveredServices.filter((srv) =>
        isServiceEnabledForHost(effectiveConfig, device, srv, liveItems)
      ),
    [allDiscoveredServices, effectiveConfig, device, liveItems]
  );

  const numericItems = useMemo(() => {
    const pool = selectedModalItems.length > 0 ? selectedModalItems : classifiedModalItems;
    return pool
      .map((c) => c.item)
      .filter((it) => it.valueType === 0 || it.valueType === 3);
  }, [selectedModalItems, classifiedModalItems]);

  // B-04: métricas del selector agrupadas por bloque y filtradas por buscador
  const BLOCK_LABELS: Record<string, string> = {
    custom: 'Custom / Específico',
    core: 'Métricas principales',
    services: 'Servicios y aplicaciones',
    technical: 'Métricas técnicas',
  };

  const groupedMetricItems = useMemo(() => {
    const byId = new Map(classifiedModalItems.map((c) => [c.item.itemid, c.classification.block]));
    const needle = metricSearch.trim().toLowerCase();
    const filtered = numericItems.filter(
      (it) =>
        needle.length === 0 ||
        it.name.toLowerCase().includes(needle) ||
        it.key.toLowerCase().includes(needle)
    );
    const groups = new Map<string, typeof numericItems>();
    for (const it of filtered) {
      const block = byId.get(it.itemid) ?? 'technical';
      const list = groups.get(block) ?? [];
      list.push(it);
      groups.set(block, list);
    }
    const order: string[] = ['custom', 'core', 'services', 'technical'];
    return order
      .filter((b) => groups.has(b))
      .map((b) => ({ block: b, label: BLOCK_LABELS[b], items: groups.get(b)! }));
  }, [numericItems, classifiedModalItems, metricSearch]);
  const chartData = historyData?.points ?? [];

  // El modal crece desde donde se hizo click y vuelve hacia ahi al cerrar.
  const [zoom] = useState(() => zoomFromPoint(getClickOrigin()));

  const periods: { id: MetricPeriod; label: string }[] = [
    { id: '1h', label: '1 Hora' },
    { id: '6h', label: '6 Horas' },
    { id: '24h', label: '24 Horas' },
    { id: '7d', label: '7 Días' },
    { id: '30d', label: '30 Días' },
  ];

  return (
    <motion.div
      variants={fadeVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md"
    >
      <motion.div
        initial={zoom.initial}
        animate={zoom.animate}
        exit={zoom.exit}
        className="relative w-full max-w-4xl max-h-[92vh] flex flex-col theme-card-elevated overflow-hidden"
        style={{ backgroundColor: 'var(--bg-surface)' }}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 theme-divider-b flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 theme-pill-accent flex items-center justify-center"
              style={{ borderRadius: 'var(--radius-button)' }}
            >
              <DeviceIcon type={device.type} className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                {device.hostname ? (
                  <span className="text-base font-extrabold font-mono theme-text-primary">
                    {device.hostname}
                  </span>
                ) : (
                  <span className="text-base font-extrabold font-mono theme-text-primary">
                    {device.name}
                  </span>
                )}
                <StatusBadge status={device.status} size="sm" />
                <span className="text-[11px] font-mono px-2 py-0.5 theme-surface-subtle theme-text-accent">
                  {device.ip}
                </span>
              </div>
              <p className="text-xs theme-text-muted font-sans mt-0.5">
                {device.model} · Sitio {device.siteId.toUpperCase()}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                onPinFloatingWindow(device);
                onClose();
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-slate-800/80 transition-colors"
              title="Fijar en ventana flotante para comparar"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800/80 transition-colors"
              title="Cerrar modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body (Scrollable) */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Top KPI Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800/80 text-xs">
              <span className="text-slate-400 font-mono text-[11px]">Disponibilidad</span>
              <div className="text-lg font-bold font-mono text-emerald-400 mt-1">
                {device.availability.toFixed(2)}%
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">Últimos 30 días</div>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800/80 text-xs">
              <span className="text-slate-400 font-mono text-[11px]">Tiempo Activo (Uptime)</span>
              <div className="text-lg font-bold font-mono text-slate-100 mt-1">
                {telemetry.uptimeDays !== undefined ? `${telemetry.uptimeDays} días` : '—'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">Reportado por Zabbix</div>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800/80 text-xs">
              <span className="text-slate-400 font-mono text-[11px]">Latencia Ping (ICMP)</span>
              <div className="text-lg font-bold font-mono text-cyan-400 mt-1">
                {telemetry.pingLatencyMs !== undefined
                  ? `${telemetry.pingLatencyMs} ms`
                  : 'N/A'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Pérdida: {telemetry.packetLossPercent ?? 0}%
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800/80 text-xs">
              <span className="text-slate-400 font-mono text-[11px]">Agente de Monitoreo</span>
              <div className="text-sm font-bold font-mono text-slate-200 mt-1.5 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                <span>Zabbix 7.4 Live</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">Último sondeo: {device.lastSeen}</div>
            </div>
          </div>

          {/* Device Type-Specific Detailed Panels */}

          {/* 1. SWITCHES: Port Map & Interfaces */}
          {device.type === 'switch' && (
            <div className="space-y-4 p-4 rounded-xl glass-panel border border-slate-800/80">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Network className="w-4 h-4 text-cyan-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider font-mono text-slate-200">
                    Matriz de Puertos e Interfaces ({telemetry.activePortsCount ?? 0} / {telemetry.totalPorts ?? 0} Activos)
                  </h3>
                </div>
                {onOpenTopology && (
                  <button
                    onClick={onOpenTopology}
                    className="text-xs text-cyan-400 hover:underline flex items-center gap-1 font-mono"
                  >
                    <span>Ver en Topología</span>
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {telemetry.ports && telemetry.ports.length > 0 ? (
                <div className="p-3 bg-slate-950/80 rounded-lg border border-slate-800 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {telemetry.ports.map((port) => (
                      <div
                        key={port.id}
                        className="p-2 rounded bg-slate-900/70 border border-slate-800 flex items-center justify-between text-[11px] font-mono"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${port.status === 'up' ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                          <div className="min-w-0">
                            <div className="text-slate-200 truncate">{port.name}</div>
                            {port.description ? (
                              <div className="text-[10px] text-slate-500 truncate">{port.description}</div>
                            ) : null}
                          </div>
                        </div>
                        <span className="text-cyan-400 shrink-0 ml-2">
                          ↓ {port.trafficInMbps} / ↑ {port.trafficOutMbps} Mbps
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-slate-950/60 rounded-lg border border-slate-800 text-xs text-slate-400 font-mono">
                  Este switch está monitoreado por ICMP Ping en Zabbix (sin interfaces SNMP descubiertas).
                </div>
              )}
            </div>
          )}

          {/* 2. SERVERS & ESXI: CPU, RAM, Storage Partitions & Services */}
          {(device.type === 'server' || device.type === 'esxi') && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Storage Partitions */}
                <div className="p-4 rounded-xl glass-panel border border-slate-800/80 space-y-3">
                  <div className="flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-cyan-400" />
                    <h3 className="text-xs font-bold uppercase tracking-wider font-mono text-slate-200">
                      Uso de Almacenamiento & Particiones
                    </h3>
                  </div>

                  <div className="space-y-2.5">
                    {telemetry.storagePartitions && telemetry.storagePartitions.length > 0 ? (
                      telemetry.storagePartitions.map((part) => {
                        const pct = Math.round((part.usedGb / part.totalGb) * 100);
                        return (
                          <div key={part.name} className="space-y-1">
                            <div className="flex justify-between text-xs font-mono">
                              <span className="text-slate-300">{part.name}</span>
                              <span className="text-slate-400">
                                {part.usedGb} GB / {part.totalGb} GB ({pct}%)
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  pct > 85 ? 'bg-rose-500' : pct > 70 ? 'bg-amber-400' : 'bg-cyan-500'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="text-xs text-slate-500 font-mono">
                        Sin particiones de almacenamiento reportadas por el agente.
                      </div>
                    )}
                  </div>
                </div>

                {/* System Services Status (filtered by Phase 3 Block 1 selection) */}
                <div className="p-4 rounded-xl glass-panel border border-slate-800/80 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Activity className="w-4 h-4 text-cyan-400 shrink-0" />
                      <h3 className="text-xs font-bold uppercase tracking-wider font-mono text-slate-200 truncate">
                        Servicios Críticos Supervisados ({supervisedServices.length})
                      </h3>
                    </div>
                    {allDiscoveredServices.length > supervisedServices.length && (
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {allDiscoveredServices.length - supervisedServices.length} filtrados
                      </span>
                    )}
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                    {supervisedServices.length > 0 ? (
                      supervisedServices.map((srv) => {
                        const isRunning = srv.status === 'running';
                        return (
                          <div
                            key={srv.itemid || srv.key || srv.name}
                            className={`flex items-center justify-between p-2 rounded-lg border text-xs transition-colors ${
                              isRunning
                                ? 'bg-slate-950/60 border-slate-800'
                                : 'bg-rose-950/60 border-rose-500/70 text-rose-100'
                            }`}
                          >
                            <span
                              className={`font-mono truncate pr-2 ${
                                isRunning ? 'text-slate-300' : 'text-rose-100 font-semibold'
                              }`}
                            >
                              {srv.name}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-mono shrink-0 px-1.5 py-0.5 rounded ${
                                isRunning
                                  ? 'text-emerald-400'
                                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/50 font-bold'
                              }`}
                            >
                              {isRunning ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <XCircle className="w-3 h-3 text-rose-400" />
                              )}
                              <span>
                                {isRunning
                                  ? 'En Ejecución'
                                  : srv.status === 'stopped'
                                  ? 'Detenido'
                                  : 'Degradado'}
                              </span>
                            </span>
                          </div>
                        );
                      })
                    ) : (
                      <div className="text-xs text-slate-500 font-mono">
                        {allDiscoveredServices.length > 0
                          ? 'Todos los servicios de este servidor fueron desmarcados en Configuración → Items.'
                          : 'Sin servicios Windows/Linux individuales configurados en Zabbix.'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. UPS APC: Battery, Runtime, Voltage, Electrical Diagnostic */}
          {device.type === 'ups' && (
            <div className="p-4 rounded-xl glass-panel border border-slate-800/80 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider font-mono text-slate-200">
                    Telemetría Eléctrica & Baterías (APC Smart-UPS SNMP)
                  </h3>
                </div>
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">
                  Fuente: {telemetry.powerSource === 'battery' ? 'Batería' : telemetry.powerSource === 'bypass' ? 'Bypass' : 'Red Comercial (Utility)'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800">
                  <span className="text-[11px] text-slate-400 font-mono">Tensión Entrada</span>
                  <div className="text-base font-bold font-mono text-slate-100 mt-1">
                    {telemetry.inputVoltage !== undefined ? `${telemetry.inputVoltage} V AC` : '—'}
                  </div>
                  <div className="text-[10px] text-emerald-400 mt-0.5">SNMP Real</div>
                </div>

                <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800">
                  <span className="text-[11px] text-slate-400 font-mono">Tensión Salida</span>
                  <div className="text-base font-bold font-mono text-slate-100 mt-1">
                    {telemetry.outputVoltage !== undefined ? `${telemetry.outputVoltage} V AC` : '—'}
                  </div>
                  <div className="text-[10px] text-emerald-400 mt-0.5">Estabilizada</div>
                </div>

                <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800">
                  <span className="text-[11px] text-slate-400 font-mono">Temp. Batería</span>
                  <div className="text-base font-bold font-mono text-cyan-400 mt-1">
                    {telemetry.batteryTemperatureC !== undefined ? `${telemetry.batteryTemperatureC} °C` : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Ambiente: {telemetry.temperature !== undefined ? `${telemetry.temperature} °C` : '—'}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800">
                  <span className="text-[11px] text-slate-400 font-mono">Nivel de Batería</span>
                  <div className="text-base font-bold font-mono text-emerald-400 mt-1">
                    {telemetry.batteryCapacityPercent !== undefined ? `${telemetry.batteryCapacityPercent}%` : '—'}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Carga: {telemetry.loadPercent !== undefined ? `${telemetry.loadPercent}%` : 'N/A'}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-blue-950/30 border border-blue-900/40 text-xs text-blue-200 leading-relaxed font-sans">
                <strong>Análisis de Correlación Eléctrica:</strong> Este equipo APC se encuentra funcionando con parámetros de entrada nominales. En caso de incidentes en switches o servidores adyacentes, esta telemetría confirma que el suministro eléctrico no ha sufrido cortes generales.
              </div>
            </div>
          )}

          {/* 4. CAMERAS / AFIP CAMERAS: RTSP stream status, fps, bitrate */}
          {(device.type === 'camera' || device.type === 'afip_camera') && (
            <div className="p-4 rounded-xl glass-panel border border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Video className="w-4 h-4 text-cyan-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider font-mono text-slate-200">
                    Estado de Transmisión RTSP & Parámetros de Video
                  </h3>
                </div>
                <span
                  className={`text-xs font-mono px-2 py-0.5 rounded border ${
                    device.telemetry.rtspStatus === 'active'
                      ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/40'
                      : 'bg-amber-950/60 text-amber-300 border-amber-800/40'
                  }`}
                >
                  RTSP: {device.telemetry.rtspStatus === 'active' ? 'Flujo Activo' : 'Inestable'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                <div className="p-2.5 rounded bg-slate-950/60 border border-slate-800">
                  <span className="text-slate-400 text-[10px]">Resolución</span>
                  <div className="text-slate-200 font-bold mt-1">
                    {device.telemetry.resolution || '1080p (FHD)'}
                  </div>
                </div>
                <div className="p-2.5 rounded bg-slate-950/60 border border-slate-800">
                  <span className="text-slate-400 text-[10px]">Tasa de Cuadros</span>
                  <div className="text-slate-200 font-bold mt-1">
                    {device.telemetry.fps || 25} FPS
                  </div>
                </div>
                <div className="p-2.5 rounded bg-slate-950/60 border border-slate-800">
                  <span className="text-slate-400 text-[10px]">Tasa de Bits (Bitrate)</span>
                  <div className="text-cyan-400 font-bold mt-1">
                    {device.telemetry.bitrateKbps || 4096} Kbps
                  </div>
                </div>
                <div className="p-2.5 rounded bg-slate-950/60 border border-slate-800">
                  <span className="text-slate-400 text-[10px]">Pérdida de Paquetes</span>
                  <div className="text-slate-200 font-bold mt-1">
                    {device.telemetry.packetLossPercent || 0}%
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 10: HISTÓRICOS & GRÁFICOS CON SELECTOR DE PERÍODO */}
          <div className="p-5 rounded-xl glass-panel border border-slate-800/80 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-xs font-bold uppercase tracking-wider font-mono text-slate-200">
                  Histórico Real de Métricas (Zabbix)
                </h3>
                <p className="text-[11px] text-slate-400 font-sans truncate">
                  {historyData?.primaryLabel || 'Cargando serie desde Zabbix...'}
                  {historyData?.secondaryLabel ? ` y ${historyData.secondaryLabel}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {numericItems.length > 1 && (
                  <div className="flex flex-col gap-1">
                    <input
                      type="text"
                      value={metricSearch}
                      onChange={(e) => setMetricSearch(e.target.value)}
                      placeholder="Buscar métrica..."
                      className="bg-slate-950/90 border border-slate-800 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-200 w-[200px] focus:outline-none focus:border-cyan-600"
                    />
                    <select
                      value={selectedItemId}
                      onChange={(e) => setSelectedItemId(e.target.value)}
                      className="bg-slate-950/90 border border-slate-800 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-200 max-w-[200px]"
                      title="Elegir métrica de Zabbix a graficar"
                    >
                      <option value="">Métrica automática</option>
                      {groupedMetricItems.length === 0 && (
                        <option value="" disabled>
                          Sin coincidencias
                        </option>
                      )}
                      {groupedMetricItems.map((group) => (
                        <optgroup key={group.block} label={group.label}>
                          {group.items.map((it) => (
                            <option key={it.itemid} value={it.itemid}>
                              {it.name} ({it.value}{it.units ? ` ${it.units}` : ''})
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>
                )}

                {/* Period Selector (1h, 6h, 24h, 7d, 30d) */}
                <div className="flex items-center gap-1 p-1 bg-slate-950/90 rounded-lg border border-slate-800">
                  {periods.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setSelectedPeriod(p.id)}
                      className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors font-mono ${
                        selectedPeriod === p.id
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {p.id}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Recharts Chart Viewport */}
            <div className="w-full h-56 pt-2">
              {isHistoryLoading ? (
                <div className="w-full h-full flex items-center justify-center text-xs font-mono text-slate-400">
                  Consultando histórico en Zabbix...
                </div>
              ) : historyError ? (
                <div className="w-full h-full flex items-center justify-center text-xs font-mono text-amber-400">
                  {historyError}
                </div>
              ) : chartData.length === 0 ? (
                <div className="w-full h-full flex items-center justify-center text-xs font-mono text-slate-400">
                  Sin datos históricos disponibles en Zabbix para este período.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="metricGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#06B6D4" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="secGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="time"
                      stroke="#475569"
                      fontSize={10}
                      tickLine={false}
                      fontFamily="monospace"
                    />
                    <YAxis
                      stroke="#475569"
                      fontSize={10}
                      tickLine={false}
                      fontFamily="monospace"
                      domain={historyData?.primaryUnit === '%' ? [0, 100] : ['auto', 'auto']}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        fontSize: '11px',
                        fontFamily: 'monospace',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      name={`${historyData?.primaryLabel ?? 'Valor'}${historyData?.primaryUnit ? ` (${historyData.primaryUnit})` : ''}`}
                      stroke="#06B6D4"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#metricGrad)"
                    />
                    {historyData?.secondaryLabel && (
                      <Area
                        type="monotone"
                        dataKey="secondary"
                        name={`${historyData.secondaryLabel}${historyData.secondaryUnit ? ` (${historyData.secondaryUnit})` : ''}`}
                        stroke="#3B82F6"
                        strokeWidth={1.5}
                        strokeDasharray="3 3"
                        fillOpacity={1}
                        fill="url(#secGrad)"
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Real Zabbix Items Table (with Phase 3 Custom Highlight & Active/All Filter) */}
          {classifiedModalItems.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider font-mono text-slate-300">
                  Items Monitoreados en Zabbix ({displayedModalItems.length}
                  {itemsViewMode === 'selected' &&
                  classifiedModalItems.length !== selectedModalItems.length
                    ? ` de ${classifiedModalItems.length}`
                    : ''}
                  )
                </h3>

                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-950/90 border border-slate-800 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setItemsViewMode('selected')}
                    className={`px-2.5 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer ${
                      itemsViewMode === 'selected'
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Seleccionados (Activos) ({selectedModalItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setItemsViewMode('all')}
                    className={`px-2.5 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer ${
                      itemsViewMode === 'all'
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/50 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Ver todos en Zabbix ({classifiedModalItems.length})
                  </button>
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 divide-y divide-slate-800/70">
                {displayedModalItems.length > 0 ? (
                  displayedModalItems.map(({ item: it, classification, isEnabled }) => {
                    const isCustom = classification.block === 'custom';
                    return (
                      <div
                        key={it.itemid}
                        className={`px-3 py-2 flex items-center justify-between gap-3 text-xs font-mono ${
                          isCustom ? 'bg-cyan-950/20' : ''
                        } ${!isEnabled ? 'opacity-55' : ''}`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-slate-200 truncate">{it.name}</span>
                            {isCustom && (
                              <span className="inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 shrink-0">
                                <Sparkles className="w-2.5 h-2.5" />
                                Custom / Específico
                              </span>
                            )}
                            {!isEnabled && itemsViewMode === 'all' && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 shrink-0">
                                Silenciado
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">{it.key}</div>
                        </div>
                        <div className="text-cyan-400 font-semibold shrink-0">
                          {it.value} {it.units}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="px-3 py-4 text-xs font-mono text-slate-500 text-center">
                    No hay items activos seleccionados para este equipo. Cambia a &ldquo;Ver todos
                    en Zabbix&rdquo; para consultar métricas crudas.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Recent Events for this Device */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider font-mono text-slate-300">
              Registro de Eventos y Alarmas del Equipo ({events.length})
            </h3>
            {events.length === 0 ? (
              <div className="p-3 rounded-lg bg-slate-900/40 border border-slate-800 text-xs text-slate-400">
                Sin alertas activas en Zabbix para este equipo.
              </div>
            ) : (
              <div className="space-y-2">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className={`p-3 rounded-lg border flex items-start justify-between gap-3 text-xs ${
                      ev.severity === 'critical'
                        ? 'bg-rose-950/40 border-rose-900/60 text-rose-200'
                        : 'bg-amber-950/30 border-amber-900/40 text-amber-200'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        <span className="font-semibold">{ev.message}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        Detectado: {ev.timestamp} · Duración: {ev.duration}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded uppercase font-bold shrink-0 ${
                        ev.status === 'active'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {ev.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-slate-800/80 bg-slate-950/60 flex items-center justify-between">
          <div className="text-[11px] text-slate-500 font-mono">
            Zabbix Host ID: {device.id} · Item ID: {historyData?.primaryItemId ?? '—'} · Interfaz: {device.ip}
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-900 text-slate-300 hover:text-white border border-slate-800 hover:border-slate-700 text-xs font-medium transition-colors"
          >
            Cerrar Detalle
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};
