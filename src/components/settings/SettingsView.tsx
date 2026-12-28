import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  BatteryCharging,
  Bell,
  Building2,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cpu,
  Database,
  Layers,
  Network,
  Plug,
  Printer,
  Radar,
  RefreshCw,
  Server,
  Settings,
  Sliders,
  Users,
  Wifi,
  XCircle,
} from 'lucide-react';
import { apiUrl } from '../../lib/api';
import { Device, MonitoringConfig, SiteCatalogEntry } from '../../types/monitoring';
import { MonitoringScopeTab, ScopeSubStep } from './MonitoringScopeTab';
import {
  HOST_CATEGORIES,
  HostCategoryId,
  classifyDevice,
} from '../../lib/hostClassification';
import { isHostEnabled } from '../../lib/monitoringConfig';
import { normalizeSiteCode } from '../../constants/sitesDictionary';
import { sound } from '../../lib/audio';
import { useAuth } from '../../lib/auth';
import { UsersPermissionsTab } from './UsersPermissionsTab';

export type SettingsTabId = 'monitoring' | 'alerts' | 'users' | 'integrations';

interface SettingsTabDefinition {
  id: SettingsTabId;
  label: string;
  description: string;
  icon: React.ElementType;
  available: boolean;
  stageTag?: string;
}

const OTHER_MODULES: SettingsTabDefinition[] = [
  {
    id: 'alerts',
    label: 'Alertas y Umbrales',
    description: 'Severidad, sonidos y notificaciones',
    icon: Bell,
    available: false,
    stageTag: 'Pronto',
  },
  {
    id: 'users',
    label: 'Usuarios y permisos',
    description: 'Cuentas, permisos individuales y acceso a sitios',
    icon: Users,
    available: true,
    stageTag: 'Live',
  },
  {
    id: 'integrations',
    label: 'Integraciones',
    description: 'Zabbix 7.4 API y base PostgreSQL',
    icon: Plug,
    available: true,
    stageTag: 'Live',
  },
];

function getCategoryTreeIcon(categoryId: HostCategoryId): React.ElementType {
  switch (categoryId) {
    case 'servers':
      return Server;
    case 'esxi':
      return Layers;
    case 'network':
      return Network;
    case 'access_point':
      return Wifi;
    case 'printers':
      return Printer;
    case 'ups':
      return BatteryCharging;
    case 'cctv':
      return Camera;
    case 'other':
    default:
      return Cpu;
  }
}

interface SettingsViewProps {
  availableSites: SiteCatalogEntry[];
  allDevices: Device[];
  enabledDevicesCount: number;
  monitoringConfig: MonitoringConfig;
  onSaveMonitoringConfig: (nextConfig: MonitoringConfig) => void;
  onBackToOverview: () => void;
}

interface HealthStatus {
  ok: boolean;
  db: boolean;
  dbError?: string;
  zabbix: {
    configured: boolean;
    version?: string;
    authOk?: boolean;
    error?: string;
  };
}

const IntegrationsStatusPanel: React.FC<{ totalHosts: number }> = ({ totalHosts }) => {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const checkHealth = () => {
    setLoading(true);
    fetch(apiUrl('/api/health'))
      .then((r) => r.json())
      .then((d: HealthStatus) => setHealth(d))
      .catch(() => setHealth(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    checkHealth();
  }, []);

  return (
    <div className="theme-card p-6 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold theme-heading">Estado de Integraciones en Tiempo Real</h2>
          <p className="text-xs theme-text-muted mt-0.5">
            Verificación directa desde el backend proxy hacia Zabbix API y PostgreSQL.
          </p>
        </div>
        <button
          type="button"
          onClick={checkHealth}
          disabled={loading}
          className="theme-btn px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Verificar ahora</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 theme-surface-subtle space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-sm theme-heading">
              <Server className="w-4 h-4 theme-text-accent" />
              <span>Zabbix JSON-RPC API</span>
            </div>
            {health?.zabbix?.authOk ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono theme-status-normal px-2 py-0.5">
                <CheckCircle2 className="w-3 h-3" /> Conectado
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono theme-status-critical px-2 py-0.5">
                <XCircle className="w-3 h-3" /> {loading ? 'Verificando...' : 'Sin conexión'}
              </span>
            )}
          </div>
          <div className="text-xs font-mono theme-text-muted space-y-1">
            <div>Versión: <strong className="theme-text-primary">{health?.zabbix?.version ?? '—'}</strong></div>
            <div>Hosts sincronizados: <strong className="theme-text-accent">{totalHosts}</strong></div>
            {health?.zabbix?.error && (
              <div className="text-amber-400">Error: {health.zabbix.error}</div>
            )}
          </div>
        </div>

        <div className="p-4 theme-surface-subtle space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-sm theme-heading">
              <Database className="w-4 h-4 theme-text-accent" />
              <span>PostgreSQL (DB POST)</span>
            </div>
            {health?.db ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono theme-status-normal px-2 py-0.5">
                <CheckCircle2 className="w-3 h-3" /> Activa
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono theme-status-warning px-2 py-0.5">
                <XCircle className="w-3 h-3" /> {loading ? 'Verificando...' : 'Desconectada'}
              </span>
            )}
          </div>
          <div className="text-xs font-mono theme-text-muted space-y-1">
            <div>Persistencia de sitios, categorías y configuración de usuario</div>
            {health?.dbError && <div className="text-amber-400">Error: {health.dbError}</div>}
          </div>
        </div>
      </div>
    </div>
  );
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  availableSites,
  allDevices,
  enabledDevicesCount,
  monitoringConfig,
  onSaveMonitoringConfig,
  onBackToOverview,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const { can } = useAuth();
  const canConfigureScope = can('monitoring.scope.configure');

  const visibleOtherModules = useMemo(
    () =>
      OTHER_MODULES.filter((tab) => {
        if (tab.id === 'users') return can('users.view');
        if (tab.id === 'integrations') return can('settings.integrations.view');
        return true;
      }),
    [can]
  );

  const [activeTab, setActiveTab] = useState<SettingsTabId>(() => {
    if (canConfigureScope) return 'monitoring';
    if (can('users.view')) return 'users';
    if (can('settings.integrations.view')) return 'integrations';
    return 'monitoring';
  });
  const [monitoringSubStep, setMonitoringSubStep] = useState<ScopeSubStep>('sites');
  const [selectedHostCategory, setSelectedHostCategory] = useState<HostCategoryId | 'all'>('all');
  const [selectedItemHostId, setSelectedItemHostId] = useState<string | null>(null);

  // Estados de expansión del árbol de Módulos -> Monitoreo y Alcance -> Hosts -> Sub-categorías
  const [isMonitoringTreeOpen, setIsMonitoringTreeOpen] = useState<boolean>(true);
  const [isHostsTreeOpen, setIsHostsTreeOpen] = useState<boolean>(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  // Reflejo en vivo del borrador de MonitoringScopeTab para contadores en tiempo real en el árbol
  const [liveDraftConfig, setLiveDraftConfig] = useState<MonitoringConfig>(monitoringConfig);

  useEffect(() => {
    setLiveDraftConfig(monitoringConfig);
  }, [monitoringConfig]);

  const enabledSiteSet = useMemo(
    () => new Set(liveDraftConfig.enabledSites.map(normalizeSiteCode)),
    [liveDraftConfig.enabledSites]
  );

  const hostTreeStats = useMemo(() => {
    const devicesInEnabledSites = allDevices.filter((d) =>
      enabledSiteSet.has(normalizeSiteCode(d.siteId))
    );

    const byCategory = new Map<HostCategoryId, { total: number; enabled: number }>();
    for (const cat of HOST_CATEGORIES) {
      byCategory.set(cat.id, { total: 0, enabled: 0 });
    }

    let totalEnabled = 0;
    for (const dev of devicesInEnabledSites) {
      const catId = classifyDevice(dev).categoryId;
      const bucket = byCategory.get(catId)!;
      bucket.total += 1;
      if (isHostEnabled(liveDraftConfig, dev)) {
        bucket.enabled += 1;
        totalEnabled += 1;
      }
    }

    const activeCategories = HOST_CATEGORIES.map((cat) => ({
      ...cat,
      ...(byCategory.get(cat.id) ?? { total: 0, enabled: 0 }),
    })).filter((c) => c.total > 0);

    return {
      totalHosts: devicesInEnabledSites.length,
      totalEnabled,
      activeCategories,
    };
  }, [allDevices, enabledSiteSet, liveDraftConfig]);

  const currentOtherTabDef = OTHER_MODULES.find((t) => t.id === activeTab);

  const handleClickMonitoringRoot = () => {
    sound.playClick();
    if (activeTab !== 'monitoring') {
      setActiveTab('monitoring');
      setIsMonitoringTreeOpen(true);
    } else {
      setIsMonitoringTreeOpen((prev) => !prev);
    }
  };

  const handleSelectSitesStep = () => {
    sound.playClick();
    setActiveTab('monitoring');
    setIsMonitoringTreeOpen(true);
    setMonitoringSubStep('sites');
  };

  const handleSelectHostsStep = () => {
    sound.playClick();
    setActiveTab('monitoring');
    setIsMonitoringTreeOpen(true);
    if (monitoringSubStep !== 'hosts') {
      setMonitoringSubStep('hosts');
      setSelectedHostCategory('all');
      setIsHostsTreeOpen(true);
    } else {
      setSelectedHostCategory('all');
      setIsHostsTreeOpen((prev) => !prev);
    }
  };

  const handleSelectHostCategory = (categoryId: HostCategoryId | 'all') => {
    sound.playClick();
    setActiveTab('monitoring');
    setIsMonitoringTreeOpen(true);
    setIsHostsTreeOpen(true);
    setMonitoringSubStep('hosts');
    setSelectedHostCategory(categoryId);
  };

  const handleSelectItemsStep = () => {
    sound.playClick();
    setActiveTab('monitoring');
    setIsMonitoringTreeOpen(true);
    setMonitoringSubStep('items');
  };

  const configuredItemsHostsCount = useMemo(
    () =>
      Object.values(liveDraftConfig.itemsConfig ?? {}).filter((entry) => entry?.configured).length,
    [liveDraftConfig.itemsConfig]
  );

  const treeTransition = prefersReducedMotion
    ? { duration: 0.01 }
    : {
        height: { duration: 0.26, ease: [0.22, 1, 0.36, 1] },
        opacity: { duration: 0.18 },
      };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-7">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 theme-divider-b">
        <div className="flex items-start gap-3.5">
          <button
            type="button"
            onClick={onBackToOverview}
            className="mt-1 px-3 py-2 theme-btn flex items-center gap-2 text-xs font-medium shrink-0 cursor-pointer"
            title="Volver a Sitios Operativos"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver</span>
          </button>

          <div>
            <div className="flex items-center gap-2 mb-1">
              <Settings className="w-3.5 h-3.5 theme-text-accent" />
              <span className="text-[11px] uppercase tracking-widest font-semibold theme-text-accent font-mono">
                {can('users.view') ? 'Consola de admin · POST NOC' : 'Alcance de monitoreo · POST NOC'}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight theme-heading">
              {can('users.view') ? 'Consola de administración' : 'Alcance de monitoreo'}
            </h1>
            <p className="text-sm theme-text-muted mt-1 max-w-2xl leading-relaxed">
              Gestiona el alcance de supervisión de sitios, hosts por categoría y futuras
              integraciones del centro de soporte técnico.
            </p>
          </div>
        </div>

        <div className="theme-card px-3.5 py-2 flex items-center gap-3 text-xs self-start lg:self-auto">
          <div className="flex items-center gap-2">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: 'var(--status-ok-text)' }}
            />
            <div>
              <span className="theme-text-muted block text-[10px] uppercase font-mono">
                Sitios habilitados
              </span>
              <span className="font-mono font-semibold theme-text-primary">
                {monitoringConfig.enabledSites.length} / {availableSites.length}
              </span>
            </div>
          </div>
          <div className="h-6 w-px" style={{ backgroundColor: 'var(--border-divider)' }} />
          <div>
            <span className="theme-text-muted block text-[10px] uppercase font-mono">
              Hosts activos
            </span>
            <span className="font-mono font-semibold theme-text-accent">
              {enabledDevicesCount}
            </span>
          </div>
        </div>
      </div>

      {/* Layout modular: árbol lateral animado + panel de contenido */}
      <div className="grid grid-cols-1 lg:grid-cols-[290px_1fr] gap-6 items-start">
        {/* Sub-menú lateral en árbol con animaciones NOC */}
        <aside
          aria-label="Módulos de configuración"
          className="theme-card p-2.5 space-y-1.5 lg:sticky lg:top-24"
        >
          <div className="px-2.5 py-1.5 flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-widest theme-text-muted">
              Módulos
            </span>
            <span className="text-[9px] font-mono theme-text-muted opacity-75">
              Árbol de alcance
            </span>
          </div>

          <div className="space-y-1">
            {/* NODO RAÍZ 1: Monitoreo y Alcance (Árbol Expandible) */}
            <div>
              <motion.button
                type="button"
                onClick={handleClickMonitoringRoot}
                onMouseEnter={() => setHoveredNodeId('mod-monitoring')}
                onMouseLeave={() => setHoveredNodeId(null)}
                aria-expanded={isMonitoringTreeOpen}
                whileHover={prefersReducedMotion ? undefined : { x: 2 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                className="relative w-full text-left px-3 py-2.5 flex items-start justify-between gap-2 focus:outline-none cursor-pointer overflow-hidden"
                style={{
                  borderRadius: 'var(--radius-button)',
                }}
              >
                {/* Fondo activo o hover */}
                {activeTab === 'monitoring' && (
                  <motion.span
                    layoutId="settings-module-active-bg"
                    transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                    className="absolute inset-0"
                    style={{
                      borderRadius: 'var(--radius-button)',
                      backgroundColor: 'var(--accent-soft)',
                      borderWidth: '1px',
                      borderStyle: 'solid',
                      borderColor: 'var(--accent-border)',
                    }}
                  />
                )}
                {activeTab !== 'monitoring' && hoveredNodeId === 'mod-monitoring' && (
                  <motion.span
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0"
                    style={{
                      borderRadius: 'var(--radius-button)',
                      backgroundColor: 'var(--bg-surface-subtle)',
                      borderWidth: '1px',
                      borderStyle: 'solid',
                      borderColor: 'var(--border-color)',
                    }}
                  />
                )}

                <div className="relative z-10 flex items-start gap-2.5 min-w-0">
                  <motion.span
                    animate={
                      prefersReducedMotion
                        ? undefined
                        : {
                            scale: hoveredNodeId === 'mod-monitoring' ? 1.1 : 1,
                          }
                    }
                    transition={{ type: 'spring', stiffness: 400, damping: 22 }}
                    className="mt-0.5 shrink-0"
                  >
                    <Radar
                      className="w-4 h-4"
                      style={{
                        color:
                          activeTab === 'monitoring' || hoveredNodeId === 'mod-monitoring'
                            ? 'var(--accent-primary)'
                            : 'var(--text-muted)',
                      }}
                    />
                  </motion.span>
                  <div className="min-w-0">
                    <div
                      className="text-xs font-semibold truncate"
                      style={{
                        color:
                          activeTab === 'monitoring'
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                      }}
                    >
                      Monitoreo y Alcance
                    </div>
                    <div className="text-[11px] theme-text-muted truncate mt-0.5">
                      Sitios, hosts por tag y métricas
                    </div>
                  </div>
                </div>

                <div className="relative z-10 flex items-center gap-1.5 shrink-0 mt-0.5">
                  <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 theme-status-normal">
                    Activo
                  </span>
                  <motion.span
                    animate={{ rotate: isMonitoringTreeOpen ? 90 : 0 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0.01 }
                        : { type: 'spring', stiffness: 380, damping: 26 }
                    }
                    className="theme-text-muted flex items-center"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </motion.span>
                </div>
              </motion.button>

              {/* RAMA DE ÁRBOL NIVEL 2: Sitios / Hosts (+ Sub-categorías) / Items */}
              <AnimatePresence initial={false}>
                {isMonitoringTreeOpen && (
                  <motion.div
                    key="monitoring-tree-children"
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    transition={treeTransition}
                    className="overflow-hidden"
                  >
                    <div
                      className="relative ml-4 pl-3 mt-1.5 mb-1 space-y-1 border-l"
                      style={{ borderColor: 'var(--border-divider)' }}
                    >
                      {/* Hijo 2.1: Sitios a Monitorear */}
                      {(() => {
                        const isSitesActive =
                          activeTab === 'monitoring' && monitoringSubStep === 'sites';
                        const isHovered = hoveredNodeId === 'tree-sites';

                        return (
                          <motion.button
                            type="button"
                            onClick={handleSelectSitesStep}
                            onMouseEnter={() => setHoveredNodeId('tree-sites')}
                            onMouseLeave={() => setHoveredNodeId(null)}
                            initial={prefersReducedMotion ? undefined : { opacity: 0, x: -6 }}
                            animate={prefersReducedMotion ? undefined : { opacity: 1, x: 0 }}
                            transition={{ duration: 0.18, delay: 0.02 }}
                            whileHover={prefersReducedMotion ? undefined : { x: 3 }}
                            whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                            className="relative w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 focus:outline-none cursor-pointer group"
                            style={{ borderRadius: 'var(--radius-button)' }}
                          >
                            {/* Conector horizontal del árbol */}
                            <span
                              aria-hidden="true"
                              className="absolute -left-3 top-1/2 w-2.5 h-px transition-colors"
                              style={{
                                backgroundColor:
                                  isSitesActive || isHovered
                                    ? 'var(--accent-primary)'
                                    : 'var(--border-divider)',
                              }}
                            />

                            {(isSitesActive || isHovered) && (
                              <motion.span
                                layoutId={isSitesActive ? 'settings-tree-active-pill' : undefined}
                                initial={!isSitesActive ? { opacity: 0 } : undefined}
                                animate={!isSitesActive ? { opacity: 1 } : undefined}
                                className="absolute inset-0"
                                style={{
                                  borderRadius: 'var(--radius-button)',
                                  backgroundColor: isSitesActive
                                    ? 'var(--accent-soft)'
                                    : 'var(--bg-surface-subtle)',
                                  borderWidth: '1px',
                                  borderStyle: 'solid',
                                  borderColor: isSitesActive
                                    ? 'var(--accent-border)'
                                    : 'var(--border-color)',
                                }}
                              />
                            )}

                            <div className="relative z-10 flex items-center gap-2 min-w-0">
                              <Building2
                                className="w-3.5 h-3.5 shrink-0 transition-transform group-hover:scale-110"
                                style={{
                                  color:
                                    isSitesActive || isHovered
                                      ? 'var(--accent-primary)'
                                      : 'var(--text-muted)',
                                }}
                              />
                              <span
                                className="text-xs font-medium truncate"
                                style={{
                                  color: isSitesActive
                                    ? 'var(--text-primary)'
                                    : 'var(--text-secondary)',
                                }}
                              >
                                Sitios a Monitorear
                              </span>
                            </div>

                            <span className="relative z-10 text-[10px] font-mono px-1.5 py-0.5 theme-surface-subtle theme-text-secondary shrink-0">
                              {enabledSiteSet.size}/{availableSites.length}
                            </span>
                          </motion.button>
                        );
                      })()}

                      {/* Hijo 2.2: Hosts por Categoría (Nodo Expandible con Sub-categorías) */}
                      <div>
                        {(() => {
                          const isHostsRootActive =
                            activeTab === 'monitoring' &&
                            monitoringSubStep === 'hosts' &&
                            selectedHostCategory === 'all';
                          const isInHostsBranch =
                            activeTab === 'monitoring' && monitoringSubStep === 'hosts';
                          const isHovered = hoveredNodeId === 'tree-hosts';

                          return (
                            <motion.button
                              type="button"
                              onClick={handleSelectHostsStep}
                              onMouseEnter={() => setHoveredNodeId('tree-hosts')}
                              onMouseLeave={() => setHoveredNodeId(null)}
                              aria-expanded={isHostsTreeOpen}
                              initial={prefersReducedMotion ? undefined : { opacity: 0, x: -6 }}
                              animate={prefersReducedMotion ? undefined : { opacity: 1, x: 0 }}
                              transition={{ duration: 0.18, delay: 0.05 }}
                              whileHover={prefersReducedMotion ? undefined : { x: 3 }}
                              whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                              className="relative w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 focus:outline-none cursor-pointer group"
                              style={{ borderRadius: 'var(--radius-button)' }}
                            >
                              {/* Conector horizontal */}
                              <span
                                aria-hidden="true"
                                className="absolute -left-3 top-1/2 w-2.5 h-px transition-colors"
                                style={{
                                  backgroundColor:
                                    isInHostsBranch || isHovered
                                      ? 'var(--accent-primary)'
                                      : 'var(--border-divider)',
                                }}
                              />

                              {(isHostsRootActive || isHovered) && (
                                <motion.span
                                  layoutId={
                                    isHostsRootActive ? 'settings-tree-active-pill' : undefined
                                  }
                                  initial={!isHostsRootActive ? { opacity: 0 } : undefined}
                                  animate={!isHostsRootActive ? { opacity: 1 } : undefined}
                                  className="absolute inset-0"
                                  style={{
                                    borderRadius: 'var(--radius-button)',
                                    backgroundColor: isHostsRootActive
                                      ? 'var(--accent-soft)'
                                      : 'var(--bg-surface-subtle)',
                                    borderWidth: '1px',
                                    borderStyle: 'solid',
                                    borderColor: isHostsRootActive
                                      ? 'var(--accent-border)'
                                      : 'var(--border-color)',
                                  }}
                                />
                              )}

                              <div className="relative z-10 flex items-center gap-2 min-w-0">
                                <Layers
                                  className="w-3.5 h-3.5 shrink-0 transition-transform group-hover:scale-110"
                                  style={{
                                    color:
                                      isInHostsBranch || isHovered
                                        ? 'var(--accent-primary)'
                                        : 'var(--text-muted)',
                                  }}
                                />
                                <span
                                  className="text-xs font-medium truncate"
                                  style={{
                                    color: isInHostsBranch
                                      ? 'var(--text-primary)'
                                      : 'var(--text-secondary)',
                                  }}
                                >
                                  Hosts por Categoría
                                </span>
                              </div>

                              <div className="relative z-10 flex items-center gap-1 shrink-0">
                                <span className="text-[10px] font-mono px-1.5 py-0.5 theme-surface-subtle theme-text-accent">
                                  {hostTreeStats.totalEnabled}/{hostTreeStats.totalHosts}
                                </span>
                                <motion.span
                                  animate={{ rotate: isHostsTreeOpen ? 90 : 0 }}
                                  transition={
                                    prefersReducedMotion
                                      ? { duration: 0.01 }
                                      : { type: 'spring', stiffness: 380, damping: 26 }
                                  }
                                  className="theme-text-muted flex items-center"
                                >
                                  <ChevronRight className="w-3 h-3" />
                                </motion.span>
                              </div>
                            </motion.button>
                          );
                        })()}

                        {/* RAMA NIVEL 3: Sub-categorías de Hosts (Animación estilo árbol en cascada) */}
                        <AnimatePresence initial={false}>
                          {isHostsTreeOpen && (
                            <motion.div
                              key="hosts-subcategories-tree"
                              initial={
                                prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }
                              }
                              animate={
                                prefersReducedMotion
                                  ? { opacity: 1 }
                                  : { opacity: 1, height: 'auto' }
                              }
                              exit={
                                prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }
                              }
                              transition={treeTransition}
                              className="overflow-hidden"
                            >
                              <div
                                className="relative ml-3.5 pl-2.5 mt-1 mb-1 space-y-0.5 border-l"
                                style={{ borderColor: 'var(--border-divider)' }}
                              >
                                {/* Opción: Todas las categorías */}
                                {(() => {
                                  const isAllCats =
                                    activeTab === 'monitoring' &&
                                    monitoringSubStep === 'hosts' &&
                                    selectedHostCategory === 'all';
                                  const isHovered = hoveredNodeId === 'cat-all';

                                  return (
                                    <motion.button
                                      type="button"
                                      onClick={() => handleSelectHostCategory('all')}
                                      onMouseEnter={() => setHoveredNodeId('cat-all')}
                                      onMouseLeave={() => setHoveredNodeId(null)}
                                      initial={
                                        prefersReducedMotion ? undefined : { opacity: 0, x: -6 }
                                      }
                                      animate={
                                        prefersReducedMotion ? undefined : { opacity: 1, x: 0 }
                                      }
                                      transition={{ duration: 0.16, delay: 0.02 }}
                                      whileHover={prefersReducedMotion ? undefined : { x: 3 }}
                                      whileTap={
                                        prefersReducedMotion ? undefined : { scale: 0.985 }
                                      }
                                      className="relative w-full text-left px-2 py-1.5 flex items-center justify-between gap-2 text-[11px] focus:outline-none cursor-pointer group"
                                      style={{ borderRadius: 'var(--radius-button)' }}
                                    >
                                      <span
                                        aria-hidden="true"
                                        className="absolute -left-2.5 top-1/2 w-2 h-px transition-colors"
                                        style={{
                                          backgroundColor:
                                            isAllCats || isHovered
                                              ? 'var(--accent-primary)'
                                              : 'var(--border-divider)',
                                        }}
                                      />

                                      {(isAllCats || isHovered) && (
                                        <motion.span
                                          initial={{ opacity: 0 }}
                                          animate={{ opacity: 1 }}
                                          className="absolute inset-0"
                                          style={{
                                            borderRadius: 'var(--radius-button)',
                                            backgroundColor: isAllCats
                                              ? 'var(--accent-soft)'
                                              : 'var(--bg-surface-subtle)',
                                          }}
                                        />
                                      )}

                                      <span
                                        className="relative z-10 font-medium truncate"
                                        style={{
                                          color: isAllCats
                                            ? 'var(--accent-primary)'
                                            : 'var(--text-secondary)',
                                        }}
                                      >
                                        Todas las categorías
                                      </span>
                                      <span className="relative z-10 font-mono text-[10px] theme-text-muted shrink-0">
                                        {hostTreeStats.totalEnabled}
                                      </span>
                                    </motion.button>
                                  );
                                })()}

                                {/* Sub-categorías activas de hosts */}
                                {hostTreeStats.activeCategories.map((cat, idx) => {
                                  const CatIcon = getCategoryTreeIcon(cat.id);
                                  const isCatSelected =
                                    activeTab === 'monitoring' &&
                                    monitoringSubStep === 'hosts' &&
                                    selectedHostCategory === cat.id;
                                  const nodeKey = `cat-${cat.id}`;
                                  const isHovered = hoveredNodeId === nodeKey;

                                  return (
                                    <motion.button
                                      key={cat.id}
                                      type="button"
                                      onClick={() => handleSelectHostCategory(cat.id)}
                                      onMouseEnter={() => setHoveredNodeId(nodeKey)}
                                      onMouseLeave={() => setHoveredNodeId(null)}
                                      initial={
                                        prefersReducedMotion ? undefined : { opacity: 0, x: -8 }
                                      }
                                      animate={
                                        prefersReducedMotion ? undefined : { opacity: 1, x: 0 }
                                      }
                                      transition={{
                                        duration: 0.18,
                                        delay: prefersReducedMotion ? 0 : 0.03 * (idx + 1),
                                        ease: [0.22, 1, 0.36, 1],
                                      }}
                                      whileHover={prefersReducedMotion ? undefined : { x: 3 }}
                                      whileTap={
                                        prefersReducedMotion ? undefined : { scale: 0.985 }
                                      }
                                      className="relative w-full text-left px-2 py-1.5 flex items-center justify-between gap-2 text-[11px] focus:outline-none cursor-pointer group"
                                      style={{ borderRadius: 'var(--radius-button)' }}
                                    >
                                      {/* Conector horizontal de sub-categoría */}
                                      <span
                                        aria-hidden="true"
                                        className="absolute -left-2.5 top-1/2 w-2 h-px transition-colors"
                                        style={{
                                          backgroundColor:
                                            isCatSelected || isHovered
                                              ? 'var(--accent-primary)'
                                              : 'var(--border-divider)',
                                        }}
                                      />

                                      {(isCatSelected || isHovered) && (
                                        <motion.span
                                          layoutId={
                                            isCatSelected ? 'settings-tree-active-pill' : undefined
                                          }
                                          initial={!isCatSelected ? { opacity: 0 } : undefined}
                                          animate={!isCatSelected ? { opacity: 1 } : undefined}
                                          className="absolute inset-0"
                                          style={{
                                            borderRadius: 'var(--radius-button)',
                                            backgroundColor: isCatSelected
                                              ? 'var(--accent-soft)'
                                              : 'var(--bg-surface-subtle)',
                                            borderWidth: isCatSelected ? '1px' : '0px',
                                            borderStyle: 'solid',
                                            borderColor: 'var(--accent-border)',
                                          }}
                                        />
                                      )}

                                      <div className="relative z-10 flex items-center gap-2 min-w-0">
                                        <CatIcon
                                          className="w-3 h-3 shrink-0 transition-transform duration-150 group-hover:scale-110"
                                          style={{
                                            color:
                                              isCatSelected || isHovered
                                                ? 'var(--accent-primary)'
                                                : 'var(--text-muted)',
                                          }}
                                        />
                                        <span
                                          className="truncate"
                                          style={{
                                            fontWeight: isCatSelected ? 600 : 400,
                                            color: isCatSelected
                                              ? 'var(--text-primary)'
                                              : isHovered
                                              ? 'var(--text-primary)'
                                              : 'var(--text-secondary)',
                                          }}
                                        >
                                          {cat.label}
                                        </span>
                                      </div>

                                      <span
                                        className="relative z-10 font-mono text-[10px] px-1.5 py-0.2 rounded shrink-0 transition-colors"
                                        style={{
                                          color: isCatSelected
                                            ? 'var(--accent-primary)'
                                            : 'var(--text-muted)',
                                          backgroundColor: isCatSelected
                                            ? 'rgba(0,0,0,0.18)'
                                            : 'transparent',
                                        }}
                                      >
                                        {cat.enabled}/{cat.total}
                                      </span>
                                    </motion.button>
                                  );
                                })}

                                {hostTreeStats.activeCategories.length === 0 && (
                                  <div className="px-2 py-1.5 text-[10px] theme-text-muted">
                                    Sin hosts en sitios activos
                                  </div>
                                )}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>

                      {/* Hijo 2.3: Items y Métricas */}
                      {(() => {
                        const isItemsActive =
                          activeTab === 'monitoring' && monitoringSubStep === 'items';
                        const isHovered = hoveredNodeId === 'tree-items';

                        return (
                          <motion.button
                            type="button"
                            onClick={handleSelectItemsStep}
                            onMouseEnter={() => setHoveredNodeId('tree-items')}
                            onMouseLeave={() => setHoveredNodeId(null)}
                            initial={prefersReducedMotion ? undefined : { opacity: 0, x: -6 }}
                            animate={prefersReducedMotion ? undefined : { opacity: 1, x: 0 }}
                            transition={{ duration: 0.18, delay: 0.08 }}
                            whileHover={prefersReducedMotion ? undefined : { x: 3 }}
                            whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                            className="relative w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 focus:outline-none cursor-pointer group"
                            style={{ borderRadius: 'var(--radius-button)' }}
                          >
                            <span
                              aria-hidden="true"
                              className="absolute -left-3 top-1/2 w-2.5 h-px transition-colors"
                              style={{
                                backgroundColor:
                                  isItemsActive || isHovered
                                    ? 'var(--accent-primary)'
                                    : 'var(--border-divider)',
                              }}
                            />

                            {(isItemsActive || isHovered) && (
                              <motion.span
                                layoutId={isItemsActive ? 'settings-tree-active-pill' : undefined}
                                initial={!isItemsActive ? { opacity: 0 } : undefined}
                                animate={!isItemsActive ? { opacity: 1 } : undefined}
                                className="absolute inset-0"
                                style={{
                                  borderRadius: 'var(--radius-button)',
                                  backgroundColor: isItemsActive
                                    ? 'var(--accent-soft)'
                                    : 'var(--bg-surface-subtle)',
                                  borderWidth: '1px',
                                  borderStyle: 'solid',
                                  borderColor: isItemsActive
                                    ? 'var(--accent-border)'
                                    : 'var(--border-color)',
                                }}
                              />
                            )}

                            <div className="relative z-10 flex items-center gap-2 min-w-0">
                              <Sliders
                                className="w-3.5 h-3.5 shrink-0 transition-transform group-hover:scale-110"
                                style={{
                                  color:
                                    isItemsActive || isHovered
                                      ? 'var(--accent-primary)'
                                      : 'var(--text-muted)',
                                }}
                              />
                              <span
                                className="text-xs font-medium truncate"
                                style={{
                                  color: isItemsActive
                                    ? 'var(--text-primary)'
                                    : 'var(--text-secondary)',
                                }}
                              >
                                Items y Métricas
                              </span>
                            </div>

                            <span className="relative z-10 text-[10px] font-mono px-1.5 py-0.5 theme-surface-subtle theme-text-secondary shrink-0">
                              {configuredItemsHostsCount}
                            </span>
                          </motion.button>
                        );
                      })()}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* OTROS MÓDULOS: Alertas, Usuarios, Integraciones */}
            {visibleOtherModules.map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              const hoverKey = `mod-${tab.id}`;
              const isHovered = hoveredNodeId === hoverKey;
              const isDisabled = !tab.available;

              return (
                <motion.button
                  key={tab.id}
                  type="button"
                  disabled={isDisabled}
                  onClick={(_e) => {
                    if (isDisabled) return;
                    sound.playClick();
                    setActiveTab(tab.id);
                  }}
                  onMouseEnter={() => setHoveredNodeId(isDisabled ? null : hoverKey)}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  aria-current={isSelected ? 'page' : undefined}
                  aria-disabled={isDisabled}
                  title={isDisabled ? 'Próximamente' : undefined}
                  whileHover={prefersReducedMotion ? undefined : isDisabled ? undefined : { x: 2 }}
                  whileTap={prefersReducedMotion ? undefined : isDisabled ? undefined : { scale: 0.985 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                  className={`relative w-full text-left px-3 py-2.5 flex items-start justify-between gap-2.5 focus:outline-none cursor-pointer overflow-hidden group ${
                    isDisabled ? 'opacity-60 cursor-not-allowed' : ''
                  }`}
                  style={{ borderRadius: 'var(--radius-button)' }}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="settings-module-active-bg"
                      transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                      className="absolute inset-0"
                      style={{
                        borderRadius: 'var(--radius-button)',
                        backgroundColor: 'var(--accent-soft)',
                        borderWidth: '1px',
                        borderStyle: 'solid',
                        borderColor: 'var(--accent-border)',
                      }}
                    />
                  )}
                  {!isSelected && isHovered && (
                    <motion.span
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="absolute inset-0"
                      style={{
                        borderRadius: 'var(--radius-button)',
                        backgroundColor: 'var(--bg-surface-subtle)',
                        borderWidth: '1px',
                        borderStyle: 'solid',
                        borderColor: 'var(--border-color)',
                      }}
                    />
                  )}

                  <div className="relative z-10 flex items-start gap-2.5 min-w-0">
                    <Icon
                      className="w-4 h-4 mt-0.5 shrink-0 transition-transform duration-150 group-hover:scale-110"
                      style={{
                        color:
                          isSelected || isHovered
                            ? 'var(--accent-primary)'
                            : 'var(--text-muted)',
                      }}
                    />
                    <div className="min-w-0">
                      <div
                        className="text-xs font-semibold truncate"
                        style={{
                          color: isSelected
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                        }}
                      >
                        {tab.label}
                      </div>
                      <div className="text-[11px] theme-text-muted truncate mt-0.5">
                        {tab.description}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`relative z-10 shrink-0 text-[9px] font-mono uppercase px-1.5 py-0.5 ${
                      tab.available
                        ? 'theme-status-normal'
                        : 'theme-surface-subtle theme-text-muted'
                    }`}
                  >
                    {tab.stageTag}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </aside>

        {/* Área de contenido del módulo activo */}
        <section className="min-w-0">
          {activeTab === 'monitoring' ? (
            <MonitoringScopeTab
              availableSites={availableSites}
              allDevices={allDevices}
              config={monitoringConfig}
              onSaveConfig={onSaveMonitoringConfig}
              activeSubStep={monitoringSubStep}
              onChangeSubStep={(step) => {
                setMonitoringSubStep(step);
                if (step === 'hosts') {
                  setIsHostsTreeOpen(true);
                }
              }}
              selectedCategoryFilter={selectedHostCategory}
              onChangeCategoryFilter={setSelectedHostCategory}
              selectedItemHostId={selectedItemHostId}
              onChangeItemHostId={setSelectedItemHostId}
              onDraftChange={setLiveDraftConfig}
              readOnly={!canConfigureScope}
              readOnlyReason="Su cuenta no tiene el permiso monitoring.scope.configure para modificar el alcance del monitoreo."
            />
          ) : activeTab === 'integrations' ? (
            <IntegrationsStatusPanel totalHosts={allDevices.length} />
          ) : activeTab === 'users' ? (
            <UsersPermissionsTab />
          ) : (
            <div className="theme-card p-8 flex flex-col items-center text-center space-y-3">
              <div
                className="w-11 h-11 flex items-center justify-center theme-pill-accent"
                style={{ borderRadius: 'var(--radius-button)' }}
              >
                <Clock className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-md">
                <div className="text-[10px] font-mono uppercase tracking-widest theme-text-accent">
                  Módulo en hoja de ruta
                </div>
                <h2 className="text-lg font-bold theme-heading">
                  {currentOtherTabDef?.label ?? 'Módulo'}
                </h2>
                <p className="text-xs theme-text-muted leading-relaxed">
                  {currentOtherTabDef?.description}. Esta sección se habilitará en las próximas
                  etapas sobre la misma consola de configuración.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  setActiveTab('monitoring');
                }}
                className="theme-btn px-3.5 py-2 text-xs font-medium mt-2 cursor-pointer"
              >
                Volver a Monitoreo y Alcance
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
