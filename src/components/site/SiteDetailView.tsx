import React, { useEffect, useState } from 'react';
import {
  Site,
  FunctionalArea,
  FunctionalAreaId,
  DeviceCategory,
  Device,
} from '../../types/monitoring';
import { filterDevices } from '../../utils/monitoringLogic';
import { StatusBadge } from '../common/StatusBadge';
import { formatAvailability } from '../../lib/utils';
import { DeviceIcon } from '../common/DeviceIcon';
import {
  Cpu,
  Camera,
  Users,
  Server,
  Network,
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  Layers,
  Search,
  Maximize2,
  Clock,
  AlertTriangle,
} from 'lucide-react';

interface SiteDetailViewProps {
  site: Site;
  allFunctionalAreas: FunctionalArea[];
  categories: DeviceCategory[];
  devices: Device[];
  initialAreaId?: FunctionalAreaId;
  onBackToOverview: () => void;
  onSelectDevice: (device: Device) => void;
  onOpenTopology: () => void;
  onPinFloatingWindow: (device: Device) => void;
  canViewTopology?: boolean;
}

export const SiteDetailView: React.FC<SiteDetailViewProps> = ({
  site,
  allFunctionalAreas,
  categories,
  devices,
  initialAreaId,
  onBackToOverview,
  onSelectDevice,
  onOpenTopology,
  onPinFloatingWindow,
  canViewTopology = true,
}) => {
  const implementedAreas = allFunctionalAreas.filter((a) =>
    site.implementedAreas.includes(a.id)
  );

  const [activeAreaId, setActiveAreaId] = useState<FunctionalAreaId>(
    initialAreaId && site.implementedAreas.includes(initialAreaId)
      ? initialAreaId
      : implementedAreas[0]?.id || 'infraestructura'
  );

  useEffect(() => {
    if (!site.implementedAreas.includes(activeAreaId)) {
      setActiveAreaId(implementedAreas[0]?.id || 'infraestructura');
      setSelectedCategoryId('all');
    }
  }, [site.id, site.implementedAreas, activeAreaId, implementedAreas]);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [deviceSearch, setDeviceSearch] = useState<string>('');

  const areaCategories = categories.filter((c) => c.areaId === activeAreaId);

  const siteAreaDevices = filterDevices(
    devices,
    site.id,
    activeAreaId,
    selectedCategoryId === 'all' ? undefined : selectedCategoryId,
    deviceSearch
  );

  const getAreaIcon = (areaId: FunctionalAreaId) => {
    switch (areaId) {
      case 'infraestructura':
        return <Server className="w-4 h-4" />;
      case 'produccion':
        return <Cpu className="w-4 h-4" />;
      case 'cctv':
        return <Camera className="w-4 h-4" />;
      case 'rrhh':
        return <Users className="w-4 h-4" />;
      default:
        return <Layers className="w-4 h-4" />;
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* 7.1 Encabezado del Sitio */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 theme-divider-b">
        <div className="flex items-center gap-3">
          <button
            onClick={onBackToOverview}
            className="p-2 theme-btn"
            title="Regresar a la pantalla principal (Overview)"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono tracking-widest uppercase theme-text-accent font-semibold">
                Detalle de Sitio
              </span>
              <span className="theme-text-muted">·</span>
              <span className="text-xs theme-text-muted">{site.location}</span>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-extrabold theme-heading">{site.fullName}</h1>
              <StatusBadge status={site.status} size="md" />
            </div>
          </div>
        </div>

        {/* Site Telemetry Badges & Quick Action */}
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
          <div className="theme-card px-3 py-1.5">
            <span className="theme-text-muted text-[11px]">Disponibilidad: </span>
            <span
              className="font-bold"
              style={{
                color: site.status === 'critical' ? 'var(--status-crit-text)' : site.status === 'warning' ? 'var(--status-warn-text)' : 'var(--status-ok-text)',
              }}
            >
              {formatAvailability(site.availability, site.status, site.deviceCount)}
            </span>
          </div>

          <div className="theme-card px-3 py-1.5 theme-text-muted text-[11px] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>Último sync: {site.lastUpdate.split(' ')[1] ?? site.lastUpdate}</span>
          </div>

          {canViewTopology && (
            <button
              onClick={onOpenTopology}
              className="flex items-center gap-1.5 px-3 py-1.5 theme-pill-accent hover:opacity-90 transition-all font-sans font-medium"
              title="Abrir la Topología de Red y Switches de este sitio"
            >
              <Network className="w-4 h-4" />
              <span>Topología de Red</span>
            </button>
          )}
        </div>
      </div>

      {/* 7.2 Tabs de Áreas Funcionales Implementadas */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 theme-divider-b pb-px overflow-x-auto scrollbar-none">
          {implementedAreas.map((area) => {
            const isActive = activeAreaId === area.id;
            const areaDevices = devices.filter(
              (d) => d.siteId === site.id && d.areaId === area.id
            );
            const hasIssue = areaDevices.some(
              (d) => d.status === 'critical' || d.status === 'warning'
            );

            return (
              <button
                key={area.id}
                onClick={() => {
                  setActiveAreaId(area.id);
                  setSelectedCategoryId('all');
                }}
                className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition-all whitespace-nowrap shrink-0 ${
                  isActive ? 'theme-text-accent' : 'border-transparent theme-text-muted hover:theme-text-primary'
                }`}
                style={{
                  borderBottomColor: isActive ? 'var(--accent-primary)' : 'transparent',
                  backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                {getAreaIcon(area.id)}
                <span>{area.name}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                    isActive ? 'theme-pill-accent' : 'theme-surface-subtle theme-text-muted'
                  }`}
                >
                  {areaDevices.length}
                </span>
                {hasIssue && (
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: 'var(--status-crit-text)' }}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* 7.3 Categorías y Buscador */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-1">
            <button
              onClick={() => setSelectedCategoryId('all')}
              className={`px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedCategoryId === 'all' ? 'theme-btn-accent font-semibold' : 'theme-btn'
              }`}
            >
              Todos ({devices.filter((d) => d.siteId === site.id && d.areaId === activeAreaId).length})
            </button>

            {areaCategories.map((cat) => {
              const catDevices = devices.filter(
                (d) =>
                  d.siteId === site.id &&
                  d.areaId === activeAreaId &&
                  d.categoryId === cat.id
              );
              if (catDevices.length === 0) return null;

              const isCatActive = selectedCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    isCatActive ? 'theme-pill-accent font-semibold' : 'theme-btn'
                  }`}
                >
                  <DeviceIcon type={cat.deviceType} className="w-3.5 h-3.5" />
                  <span>{cat.name}</span>
                  <span className="text-[10px] opacity-75 font-mono">({catDevices.length})</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64 shrink-0">
            <Search className="w-3.5 h-3.5 theme-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={deviceSearch}
              onChange={(e) => setDeviceSearch(e.target.value)}
              placeholder="Filtrar por nombre o IP..."
              className="w-full theme-input pl-8 pr-3 py-1 text-xs font-mono"
            />
          </div>
        </div>

        {/* Special Banner for Switches Category */}
        {activeAreaId === 'infraestructura' &&
          (selectedCategoryId === 'all' || selectedCategoryId === 'infra_switches') && (
            <div className="p-3.5 theme-card flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3">
                <div
                  className="w-8 h-8 flex items-center justify-center theme-pill-accent shrink-0"
                  style={{ borderRadius: 'var(--radius-button)' }}
                >
                  <Network className="w-4 h-4" />
                </div>
                <div className="text-xs">
                  <span className="font-semibold theme-text-primary">
                    Visualización de Topología de Switches de {site.name}
                  </span>
                  <p className="theme-text-muted text-[11px]">
                    Explora la jerarquía de interconexión (Core, Distribución y Acceso), puertos, VLANs y enlaces en el diagrama interactivo.
                  </p>
                </div>
              </div>
              {canViewTopology && (
                <button
                  onClick={onOpenTopology}
                  className="px-3.5 py-1.5 theme-btn-accent font-semibold text-xs whitespace-nowrap shrink-0 flex items-center gap-1.5"
                >
                  <span>Abrir Diagrama de Red</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

        {/* 7.4 Listado de Dispositivos */}
        <div className="space-y-2">
          {siteAreaDevices.length === 0 ? (
            <div className="text-center py-12 theme-card theme-text-muted text-xs">
              No se encontraron dispositivos para los filtros seleccionados en este sector.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {siteAreaDevices.map((device) => {
                const isCritical = device.status === 'critical';
                const isWarning = device.status === 'warning';

                return (
                  <div
                    key={device.id}
                    className={`group p-4 theme-card-interactive text-left flex flex-col justify-between ${
                      isCritical
                        ? 'theme-card-critical'
                        : isWarning
                        ? 'theme-card-warning'
                        : ''
                    }`}
                    style={{
                      borderColor: isCritical
                        ? 'var(--status-crit-border)'
                        : isWarning
                        ? 'var(--status-warn-border)'
                        : undefined,
                    }}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="w-7 h-7 flex items-center justify-center theme-surface-subtle theme-text-secondary group-hover:theme-text-accent transition-colors shrink-0"
                            style={{ borderRadius: 'var(--radius-button)' }}
                          >
                            <DeviceIcon type={device.type} className="w-4 h-4" />
                          </div>
                          <div>
                            <h3
                              onClick={() => onSelectDevice(device)}
                              className="text-xs font-bold font-mono theme-text-primary hover:theme-text-accent transition-colors cursor-pointer"
                              title={`${device.name} — ver métricas técnicas completas`}
                            >
                              {device.name}
                            </h3>
                            <div className="truncate max-w-[160px]">
                              <span className="text-[11px] theme-text-muted font-mono" title={device.ip}>
                                {device.ip}
                              </span>
                            </div>
                          </div>
                        </div>

                        <StatusBadge status={device.status} size="sm" />
                      </div>

                      <p className="text-[11px] theme-text-muted line-clamp-1 mb-2 font-sans">
                        {device.model}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono mb-3">
                        {device.telemetry.uptimeDays !== undefined && (
                          <span className="px-1.5 py-0.5 theme-surface-subtle theme-text-muted">
                            Up: {device.telemetry.uptimeDays}d
                          </span>
                        )}
                        {device.status === 'critical' ? (
                        <span className="px-1.5 py-0.5 theme-surface-subtle" style={{ color: 'var(--status-crit-text)' }}>
                          Ping: —
                        </span>
                      ) : device.telemetry.pingLatencyMs !== undefined ? (
                        <span className="px-1.5 py-0.5 theme-surface-subtle theme-text-muted">
                          Ping: {device.telemetry.pingLatencyMs}ms
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 theme-surface-subtle theme-text-muted">
                          Ping: —
                        </span>
                      )}
                        {device.telemetry.cpuUsagePercent !== undefined && (
                          <span className="px-1.5 py-0.5 theme-surface-subtle theme-text-muted">
                            CPU: {device.telemetry.cpuUsagePercent}%
                          </span>
                        )}
                        {device.telemetry.ramUsagePercent !== undefined && (
                          <span className="px-1.5 py-0.5 theme-surface-subtle theme-text-muted">
                            RAM: {device.telemetry.ramUsagePercent}%
                          </span>
                        )}
                        {device.telemetry.totalPorts !== undefined && (
                          <span className="px-1.5 py-0.5 theme-surface-subtle theme-text-muted">
                            Puertos: {device.telemetry.activePortsCount}/{device.telemetry.totalPorts}
                          </span>
                        )}
                        {device.telemetry.batteryCapacityPercent !== undefined && (
                          <span className="px-1.5 py-0.5 theme-status-normal">
                            Bat: {device.telemetry.batteryCapacityPercent}%
                            {device.telemetry.batteryRuntimeMinutes !== undefined
                              ? ` (${device.telemetry.batteryRuntimeMinutes}m)`
                              : ''}
                          </span>
                        )}
                        {device.telemetry.inputVoltage !== undefined && (
                          <span className="px-1.5 py-0.5 theme-surface-subtle theme-text-muted">
                            In: {device.telemetry.inputVoltage}V
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 theme-divider-t flex items-center justify-between text-xs font-mono">
                      <span className="theme-text-muted text-[11px]">
                        Disp: <strong className="theme-text-primary">{formatAvailability(device.availability, device.status)}</strong>
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => onPinFloatingWindow(device)}
                          className="p-1 theme-text-muted hover:theme-text-accent transition-colors"
                          style={{ borderRadius: 'var(--radius-button)' }}
                          title="Fijar a ventana flotante para comparar"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => onSelectDevice(device)}
                          className="px-2 py-0.5 theme-text-accent hover:opacity-80 text-[11px] font-sans font-medium flex items-center gap-1 transition-opacity"
                        >
                          <span>Detalle</span>
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Section 7.5: Active Incidents for this Site */}
          {site.events && site.events.length > 0 && (
            <div className="mt-8 p-4 rounded-xl glass-panel border border-slate-800/80 space-y-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider font-mono text-slate-200">
                  Incidencias Activas del Sitio
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-950/60 text-rose-300 border border-rose-800/40">
                  {site.events.length}
                </span>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                {site.events.map((ev) => (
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
