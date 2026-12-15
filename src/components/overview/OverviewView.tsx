import React from 'react';
import {
  Building2,
  Cpu,
  Camera,
  Users,
  ChevronRight,
  ArrowUpRight,
  AlertCircle,
  Settings,
} from 'lucide-react';
import { Site, FunctionalArea, FunctionalAreaId, OperationalStatus } from '../../types/monitoring';
import { StatusBadge } from '../common/StatusBadge';
import { formatAvailability } from '../../lib/utils';

interface OverviewViewProps {
  sites: Site[];
  functionalAreas: FunctionalArea[];
  deviceCountsBySite?: Record<string, number>;
  onSelectSite: (siteId: string) => void;
  onSelectGlobalArea: (areaId: FunctionalAreaId) => void;
  onOpenSettings?: () => void;
  // A-06: sites need device counts for weighted availability
  globalDeviceCountsBySite?: Record<string, number>;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  sites,
  functionalAreas,
  deviceCountsBySite,
  onSelectSite,
  onSelectGlobalArea,
  onOpenSettings,
  globalDeviceCountsBySite, // A-06: device counts for weighted availability
}) => {
  const globalNavAreas = functionalAreas.filter((a) => a.id !== 'infraestructura');

  const totalSites = sites.length;
  const normalSites = sites.filter((s) => s.status === 'normal').length;
  const warningSites = sites.filter((s) => s.status === 'warning').length;

  // A-06: Global availability = Σ(operational hosts) / Σ(total hosts), weighted by site device counts
  const totalDevicesGlobal = sites.reduce((acc, s) => acc + (s.deviceCount || 0), 0);
  const totalOperationalGlobal = sites.reduce((acc, s) => acc + (s.operationalCount || 0), 0);

  const globalAvailNum =
    totalDevicesGlobal > 0
      ? (totalOperationalGlobal / totalDevicesGlobal * 100)
      : 0;

  const globalStatus: OperationalStatus =
    totalDevicesGlobal === 0
      ? 'unknown'
      : warningSites > 0
      ? 'warning'
      : normalSites === totalSites
      ? 'normal'
      : 'critical';

  const globalAvailability = formatAvailability(globalAvailNum, globalStatus, totalDevicesGlobal);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
      {/* Hero Welcome / Executive Status Kicker */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 theme-divider-b">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span
              className="w-2 h-2 rounded-full"
              style={{
                backgroundColor: 'var(--accent-primary)',
                boxShadow: '0 0 10px var(--accent-glow)',
              }}
            />
            <span className="text-xs font-mono uppercase tracking-widest theme-text-accent font-semibold">
              Supervisión de Sitios Distribuidos
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold theme-heading tracking-tight">
            Portal de Soporte Técnico
          </h1>
          <p className="text-sm theme-text-muted mt-1 max-w-2xl font-normal leading-relaxed">
            Consola centralizada para supervisión continua, topología de red y diagnóstico de
            infraestructura técnica distribuida en {totalSites}{' '}
            {totalSites === 1 ? 'sitio' : 'sitios'}.
          </p>
        </div>

        {/* Global health badge */}
        <div className="flex items-center gap-3 theme-card px-4 py-2.5 self-start md:self-auto">
          <div className="text-right">
            <div className="text-[11px] theme-text-muted uppercase font-mono">
              Disponibilidad Red
            </div>
            <div className="text-base font-bold theme-text-primary font-mono">
              {globalAvailability}
            </div>
          </div>
          <div
            className="h-8 w-px"
            style={{ backgroundColor: 'var(--border-divider)' }}
          />
          <div className="flex items-center gap-1.5 text-xs font-mono">
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: 'var(--status-ok-text)' }}
            />
            <span className="theme-text-secondary">
              {normalSites}/{totalSites} Operativos
            </span>
          </div>
        </div>
      </div>

      {/* SECTION 1: SITIOS DISTRIBUIDOS (7 Site Cards) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 theme-text-accent" />
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider theme-text-secondary font-mono">
                Sitios Monitoreados ({totalSites})
              </h2>
              {totalSites > 0 && (
                <div className="text-xs theme-text-muted font-mono">
                  Sitios operativos: {normalSites}/{totalSites}
                </div>
              )}
            </div>
          </div>
          <span className="text-xs theme-text-muted font-normal">
            Selecciona un sitio para acceder al desglose de infraestructura y áreas
          </span>
        </div>

        {/* Grid of Sites */}
        {sites.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4" style={{ contain: 'layout style' }}>
            {sites.map((site) => {
              const isCritical = site.status === 'critical';
              const isWarning = site.status === 'warning';

              return (
                <div
                  key={site.id}
                  onClick={() => onSelectSite(site.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectSite(site.id);
                    }
                  }}
                  className={`group relative text-left p-5 cursor-pointer theme-card-interactive focus:outline-none ${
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
                  {/* Discrete availability accent line on top */}
                  <div
                    className="absolute top-0 left-4 right-4 h-[2px] transition-colors"
                    style={{
                      borderRadius: 'var(--radius-button)',
                      backgroundColor: isCritical
                        ? 'var(--status-crit-text)'
                        : isWarning
                        ? 'var(--status-warn-text)'
                        : 'var(--accent-primary)',
                      opacity: isCritical || isWarning ? 0.9 : 0.45,
                    }}
                  />

                  <div className="flex flex-col gap-3 w-full">
                    {/* First row: Top bar with icon+ID on left, StatusBadge on right */}
                    <div className="flex items-center justify-between gap-2 w-full">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-8 h-8 shrink-0 flex items-center justify-center theme-surface-subtle theme-text-secondary group-hover:theme-text-accent transition-colors"
                          style={{ borderRadius: 'var(--radius-button)' }}
                        >
                          <Building2 className="w-4 h-4" />
                        </div>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 theme-surface-subtle theme-text-muted shrink-0 whitespace-nowrap">
                          {site.id}
                        </span>
                      </div>
                      <div className="flex-shrink-0">
                        <StatusBadge status={site.status} size="sm" />
                      </div>
                    </div>

                    {/* Second row: Title and location taking full width */}
                    <div className="w-full">
                      <h3 className="text-base font-bold theme-heading group-hover:theme-text-accent transition-colors leading-snug">
                        {site.name}
                      </h3>
                      <p className="text-[11px] theme-text-muted tracking-tight">
                        {site.location}
                      </p>
                    </div>
                  </div>

                  {/* Subtitle / Description */}
                  <p className="text-xs theme-text-muted line-clamp-2 leading-relaxed mb-4 min-h-[36px]">
                    {site.description}
                  </p>

                  {/* Bottom Card Footer: Availability indicator + Host count + Navigation cue */}
                  <div className="pt-3 theme-divider-t flex items-center justify-between text-xs font-mono">
                    <div className="flex items-center gap-2">
                      <span className="theme-text-muted text-[11px]">Disponibilidad</span>
                      <span
                        className="font-semibold"
                        style={{
                          color: isCritical
                            ? 'var(--status-crit-text)'
                            : isWarning
                            ? 'var(--status-warn-text)'
                            : 'var(--status-ok-text)',
                        }}
                      >
                        {formatAvailability(site.availability, site.status, site.deviceCount)}
                      </span>
                      {deviceCountsBySite && deviceCountsBySite[site.id] !== undefined && (
                        <span className="text-[10px] theme-text-muted">
                          · {deviceCountsBySite[site.id]}h
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 theme-text-muted group-hover:theme-text-accent transition-colors text-xs font-sans font-medium">
                      <span>Ingresar</span>
                      <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>

                  {/* Active incident badge if any */}
                  {site.activeIncidentsCount > 0 && (
                    <div className="mt-2.5 px-2 py-1 flex items-center justify-between text-[11px] font-mono theme-status-critical">
                      <div className="flex items-center gap-1.5">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>
                          {site.activeIncidentsCount}{' '}
                          {site.activeIncidentsCount === 1 ? 'incidente activo' : 'incidentes activos'}
                        </span>
                      </div>
                      <span className="text-[10px] underline">Ver diagnóstico</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="theme-card p-8 flex flex-col items-center text-center space-y-3">
            <div
              className="w-11 h-11 flex items-center justify-center theme-surface-subtle theme-text-accent"
              style={{ borderRadius: 'var(--radius-button)' }}
            >
              <Building2 className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-md">
              <h3 className="text-sm font-bold theme-heading">
                No hay sitios operativos visibles
              </h3>
              <p className="text-xs theme-text-muted leading-relaxed">
                No hay sitios seleccionados en la configuración de monitoreo o no coinciden con el
                filtro activo.
              </p>
            </div>
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="theme-btn-accent px-4 py-2 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Configurar sitios a monitorear</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* SECTION 2: NAVEGACIÓN GLOBAL POR ÁREAS FUNCIONALES */}
      <section className="space-y-4 pt-6 theme-divider-t">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 theme-text-accent" />
            <h2 className="text-sm font-semibold uppercase tracking-wider theme-text-secondary font-mono">
              Áreas Funcionales Globales (Consolidadas)
            </h2>
          </div>
          <span className="text-xs theme-text-muted font-normal">
            Supervisión transversal del mismo sector en todos los sitios donde está implementado
          </span>
        </div>

        {/* 3 Global Area Cards: Producción, CCTV, RRHH */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {globalNavAreas.map((area) => {
            const implementedSites = sites.filter((s) => s.implementedAreas.includes(area.id));
            const hasAlert = implementedSites.some(
              (s) => s.status === 'critical' || s.status === 'warning'
            );

            const getAreaIcon = () => {
              switch (area.id) {
                case 'produccion':
                  return <Cpu className="w-5 h-5 theme-text-accent" />;
                case 'cctv':
                  return <Camera className="w-5 h-5 theme-text-accent" />;
                case 'rrhh':
                  return <Users className="w-5 h-5 theme-text-accent" />;
                default:
                  return <Cpu className="w-5 h-5 theme-text-accent" />;
              }
            };

            return (
              <div
                key={area.id}
                onClick={() => onSelectGlobalArea(area.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectGlobalArea(area.id);
                  }
                }}
                className="group relative p-6 text-left theme-card-interactive cursor-pointer focus:outline-none"
              >
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 flex items-center justify-center theme-pill-accent"
                      style={{ borderRadius: 'var(--radius-button)' }}
                    >
                      {getAreaIcon()}
                    </div>
                    <div>
                      <span className="text-[10px] font-mono tracking-widest uppercase theme-text-accent font-semibold">
                        Consolidado
                      </span>
                      <h3 className="text-lg font-bold theme-heading group-hover:theme-text-accent transition-colors">
                        {area.name} Global
                      </h3>
                    </div>
                  </div>

                  <ArrowUpRight className="w-4 h-4 theme-text-muted group-hover:theme-text-accent group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                </div>

                <p className="text-xs theme-text-muted leading-relaxed mb-4 min-h-[34px]">
                  {area.description}
                </p>

                {/* Coverage & Sitios implementados */}
                <div className="pt-3 theme-divider-t flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 theme-text-secondary font-mono">
                    <span className="theme-text-muted">Implementado en:</span>
                    <span className="theme-text-accent font-semibold">
                      {implementedSites.length} de {sites.length} sitios
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    {hasAlert ? (
                      <span
                        className="text-[11px] font-mono"
                        style={{ color: 'var(--status-warn-text)' }}
                      >
                        Requiere atención
                      </span>
                    ) : (
                      <span
                        className="text-[11px] font-mono"
                        style={{ color: 'var(--status-ok-text)' }}
                      >
                        Estado normal
                      </span>
                    )}
                  </div>
                </div>

                {/* Subtle list of site pills */}
                <div className="mt-3 flex flex-wrap gap-1">
                  {implementedSites.map((s) => (
                    <span
                      key={s.id}
                      className="text-[10px] font-mono px-2 py-0.5 theme-surface-subtle theme-text-secondary"
                    >
                      {s.name}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
