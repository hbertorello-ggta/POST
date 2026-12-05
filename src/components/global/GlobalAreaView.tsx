import React from 'react';
import {
  Site,
  FunctionalArea,
  FunctionalAreaId,
  Device,
  SiteId,
} from '../../types/monitoring';
import { getGlobalAreaSummaries } from '../../utils/monitoringLogic';
import { StatusBadge } from '../common/StatusBadge';
import {
  ChevronRight,
  Cpu,
  Camera,
  Users,
  ArrowLeft,
  Layers,
} from 'lucide-react';

interface GlobalAreaViewProps {
  areaId: FunctionalAreaId;
  sites: Site[];
  devices: Device[];
  functionalAreas: FunctionalArea[];
  onSelectSiteArea: (siteId: SiteId, areaId: FunctionalAreaId) => void;
  onBackToOverview: () => void;
}

export const GlobalAreaView: React.FC<GlobalAreaViewProps> = ({
  areaId,
  sites,
  devices,
  functionalAreas,
  onSelectSiteArea,
  onBackToOverview,
}) => {
  const currentArea = functionalAreas.find((a) => a.id === areaId);
  const areaSummaries = getGlobalAreaSummaries(sites, devices, areaId);

  const implementedSummaries = areaSummaries.filter((s) => s.isImplemented);
  const nonImplementedSummaries = areaSummaries.filter((s) => !s.isImplemented);

  const totalMonitoredDevices = implementedSummaries.reduce(
    (acc, s) => acc + s.totalDevices,
    0
  );

  const getAreaIcon = () => {
    switch (areaId) {
      case 'produccion':
        return <Cpu className="w-5 h-5 theme-text-accent" />;
      case 'cctv':
        return <Camera className="w-5 h-5 theme-text-accent" />;
      case 'rrhh':
        return <Users className="w-5 h-5 theme-text-accent" />;
      default:
        return <Layers className="w-5 h-5 theme-text-accent" />;
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Header with Back button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 theme-divider-b">
        <div className="flex items-center gap-3">
          <button
            onClick={onBackToOverview}
            className="p-2 theme-btn"
            title="Volver a la pantalla principal"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase font-mono tracking-widest theme-text-accent font-semibold">
                Navegación Global Consolidada
              </span>
            </div>
            <h1 className="text-2xl font-extrabold theme-heading flex items-center gap-2.5">
              <div
                className="w-7 h-7 theme-pill-accent flex items-center justify-center"
                style={{ borderRadius: 'var(--radius-button)' }}
              >
                {getAreaIcon()}
              </div>
              <span>{currentArea?.name} – Vista Corporativa</span>
            </h1>
          </div>
        </div>

        {/* Global Area Stats summary */}
        <div className="flex items-center gap-4 text-xs font-mono theme-card px-4 py-2">
          <div>
            <div className="theme-text-muted text-[10px]">Sitios Activos</div>
            <div className="theme-text-primary font-bold">
              {implementedSummaries.length} / {sites.length}
            </div>
          </div>
          <div className="h-6 w-px" style={{ backgroundColor: 'var(--border-divider)' }} />
          <div>
            <div className="theme-text-muted text-[10px]">Dispositivos Supervisados</div>
            <div className="theme-text-accent font-bold">{totalMonitoredDevices}</div>
          </div>
        </div>
      </div>

      {/* Explanatory description */}
      <div className="p-4 theme-card text-xs theme-text-secondary leading-relaxed">
        <p>
          Esta pantalla consolida el estado funcional de <strong>{currentArea?.name}</strong> en
          todos los sitios de la compañía. Al seleccionar un sitio, ingresarás al detalle de
          dispositivos locales de ese sector específico.
        </p>
      </div>

      {/* Grid of Implemented Sites for this Area */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider theme-text-secondary font-mono">
          Sitios con {currentArea?.name} Implementado ({implementedSummaries.length})
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {implementedSummaries.map((summary) => {
            const isCritical = summary.status === 'critical';
            const isWarning = summary.status === 'warning';

            return (
              <div
                key={summary.siteId}
                onClick={() => onSelectSiteArea(summary.siteId, areaId)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectSiteArea(summary.siteId, areaId);
                  }
                }}
                className={`group p-5 text-left theme-card-interactive cursor-pointer ${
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
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <h3 className="text-lg font-bold theme-heading group-hover:theme-text-accent transition-colors">
                      {summary.siteName}
                    </h3>
                    <p className="text-xs theme-text-muted">
                      Sector {currentArea?.name}
                    </p>
                  </div>
                  <StatusBadge status={summary.status} size="sm" />
                </div>

                {/* Device Breakdown Counters */}
                <div className="grid grid-cols-3 gap-2 p-2.5 theme-surface-subtle mb-4 text-xs font-mono">
                  <div className="text-center">
                    <div className="font-bold text-sm" style={{ color: 'var(--status-ok-text)' }}>
                      {summary.normalCount}
                    </div>
                    <div className="text-[10px] theme-text-muted">Normal</div>
                  </div>
                  <div
                    className="text-center border-x"
                    style={{ borderColor: 'var(--border-divider)' }}
                  >
                    <div className="font-bold text-sm" style={{ color: 'var(--status-warn-text)' }}>
                      {summary.warningCount}
                    </div>
                    <div className="text-[10px] theme-text-muted">Alerta</div>
                  </div>
                  <div className="text-center">
                    <div className="font-bold text-sm" style={{ color: 'var(--status-crit-text)' }}>
                      {summary.criticalCount}
                    </div>
                    <div className="text-[10px] theme-text-muted">Crítico</div>
                  </div>
                </div>

                {/* Bottom link & availability */}
                <div className="pt-2 theme-divider-t flex items-center justify-between text-xs font-mono">
                  <span className="theme-text-muted">
                    Disp: <strong className="theme-text-primary">{summary.availability}%</strong>
                  </span>
                  <div className="flex items-center gap-1 theme-text-accent group-hover:translate-x-0.5 transition-transform font-sans font-medium">
                    <span>Ver dispositivos locales</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Non-implemented sites section (if any) */}
      {nonImplementedSummaries.length > 0 && (
        <section className="space-y-3 pt-6 theme-divider-t">
          <h2 className="text-xs font-semibold uppercase tracking-wider theme-text-muted font-mono">
            Sitios sin {currentArea?.name} ({nonImplementedSummaries.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {nonImplementedSummaries.map((summary) => (
              <div
                key={summary.siteId}
                className="p-3.5 theme-card text-xs flex items-center justify-between theme-text-muted opacity-65"
              >
                <span className="font-medium theme-text-secondary">{summary.siteName}</span>
                <span className="text-[10px] font-mono px-2 py-0.5 theme-surface-subtle theme-text-muted">
                  No implementado
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
