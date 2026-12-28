import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense, lazy } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { viewVariants } from './lib/motion';
import {
  SiteId,
  FunctionalAreaId,
  Device,
  FloatingWindowItem,
  MetricPeriod,
  MonitoringConfig,
} from './types/monitoring';
import {
  FUNCTIONAL_AREAS,
  CATEGORIES,
} from './data/mockData';
import { Navbar } from './components/layout/Navbar';
import { Breadcrumbs } from './components/layout/Breadcrumbs';
import { GlassSidebar, SidebarSectionId } from './components/layout/GlassSidebar';
import { OverviewView } from './components/overview/OverviewView';

// Code-split heavy views (loaded on demand)
const SiteDetailView = lazy(() => import('./components/site/SiteDetailView').then(m => ({ default: m.SiteDetailView })));
const GlobalAreaView = lazy(() => import('./components/global/GlobalAreaView').then(m => ({ default: m.GlobalAreaView })));
const NetworkTopologyView = lazy(() => import('./components/topology/NetworkTopologyView').then(m => ({ default: m.NetworkTopologyView })));
const ThemesView = lazy(() => import('./components/themes/ThemesView').then(m => ({ default: m.ThemesView })));
const SettingsView = lazy(() => import('./components/settings/SettingsView').then(m => ({ default: m.SettingsView })));
const ChatView = lazy(() => import('./components/chat/ChatView').then(m => ({ default: m.ChatView })));
const DeviceDetailModal = lazy(() => import('./components/device/DeviceDetailModal').then(m => ({ default: m.DeviceDetailModal })));
const IncidentCorrelationDrawer = lazy(() => import('./components/incident/IncidentCorrelationDrawer').then(m => ({ default: m.IncidentCorrelationDrawer })));
const FloatingWindowManager = lazy(() => import('./components/floating/FloatingWindowManager').then(m => ({ default: m.FloatingWindowManager })));
const GlobalCommandPalette = lazy(() => import('./components/global/GlobalCommandPalette').then(m => ({ default: m.GlobalCommandPalette })));

import { sound } from './lib/audio';
import { useAuth } from './lib/auth';
import {
  buildConfiguredSitesList,
  buildSiteCatalog,
  getEnabledDevices,
  hasStoredMonitoringConfig,
  loadMonitoringConfig,
  saveMonitoringConfig,
} from './lib/monitoringConfig';
import {
  fetchRemoteMonitoringConfig,
  saveRemoteMonitoringConfig,
  useZabbixLive,
  ZABBIX_POLL_INTERVAL_MS,
  ZabbixPollInterval,
} from './lib/zabbixApi';
import { normalizeSiteCode } from './constants/sitesDictionary';
import {
  ThemeId,
  FontOverrideId,
  readInitialTheme,
  readInitialFontOverride,
  applyThemeToDocument,
} from './lib/themes';

type ViewMode = 'overview' | 'site_detail' | 'global_area' | 'topology' | 'themes' | 'settings' | 'chat';

const POLL_STORAGE_KEY = 'post-zabbix-poll-interval';
const VALID_POLL_INTERVALS = new Set<ZabbixPollInterval>(['1m', '5m', '10m', 'off']);

function readSessionPollInterval(): ZabbixPollInterval {
  if (typeof window === 'undefined') return '5m';
  try {
    const raw = window.sessionStorage.getItem(POLL_STORAGE_KEY) as ZabbixPollInterval | null;
    if (raw && VALID_POLL_INTERVALS.has(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return '5m';
}

export default function App() {
  const { session, can, logout } = useAuth();
  const authorizedSiteCodes = session?.sites ?? null;
  const isSiteAuthorized = useCallback(
    (code: string): boolean =>
      !authorizedSiteCodes || authorizedSiteCodes.includes(code.toUpperCase()),
    [authorizedSiteCodes]
  );
  const canViewSettings =
    can('monitoring.scope.configure') ||
    can('users.view') ||
    can('catalog.sites.manage') ||
    can('catalog.categories.manage');

  // Navigation & View state
  const [viewMode, setViewMode] = useState<ViewMode>('overview');
  const [selectedSiteId, setSelectedSiteId] = useState<SiteId>('PLR');
  const [selectedAreaId, setSelectedAreaId] = useState<FunctionalAreaId>('infraestructura');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | undefined>(undefined);

  // Intervalo de sincronizacion con Zabbix (por defecto 5m; solo vive durante la sesion de navegacion)
  const [pollInterval, setPollInterval] = useState<ZabbixPollInterval>(readSessionPollInterval);
  const lastActivePollRef = useRef<Exclude<ZabbixPollInterval, 'off'>>(
    pollInterval === 'off' ? '5m' : pollInterval
  );
  const isPaused = pollInterval === 'off';

  const handleChangePollInterval = useCallback((next: ZabbixPollInterval) => {
    setPollInterval(next);
    if (next !== 'off') lastActivePollRef.current = next;
    try {
      window.sessionStorage.setItem(POLL_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Global Command Palette state (F-07)
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);

  // Toggle pause state for Zabbix polling (usado desde Command Palette)
  const handleTogglePause = useCallback(() => {
    handleChangePollInterval(isPaused ? lastActivePollRef.current : 'off');
  }, [handleChangePollInterval, isPaused]);

  // Close palette handler
  const handleClosePalette = () => setIsPaletteOpen(false);

  // Ctrl+K global keyboard shortcut (F-07)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setIsPaletteOpen(true);
      } else if (e.key === 'Escape') {
        setIsPaletteOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Real-time Zabbix polling (por defecto 5m, configurable desde Navbar)
  const zabbix = useZabbixLive(ZABBIX_POLL_INTERVAL_MS[pollInterval], false);

  const handleLogout = useCallback(() => {
    try {
      window.sessionStorage.removeItem(POLL_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setPollInterval('5m');
    lastActivePollRef.current = '5m';
    void logout();
  }, [logout]);

  // Monitoring Scope Configuration (Stage 1: Sites, Stage 2: Hosts, persisted in localStorage + PostgreSQL)
  const [monitoringConfig, setMonitoringConfig] = useState<MonitoringConfig>(() =>
    loadMonitoringConfig()
  );
  const hydratedRemoteConfigRef = useRef(false);

  // Hidrata la configuracion guardada desde PostgreSQL si existe, o usa user_sites de DB si no hay localStorage.
  useEffect(() => {
    let active = true;
    fetchRemoteMonitoringConfig().then((remote) => {
      if (!active) return;
      if (remote && Array.isArray(remote.enabledSites)) {
        hydratedRemoteConfigRef.current = true;
        const synced = saveMonitoringConfig(remote);
        setMonitoringConfig(synced);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (hydratedRemoteConfigRef.current) return;
    const userSites = zabbix.data?.userSites;
    if (!hasStoredMonitoringConfig() && userSites && userSites.length > 0) {
      hydratedRemoteConfigRef.current = true;
      setMonitoringConfig((prev) => saveMonitoringConfig({ ...prev, enabledSites: userSites }));
    }
  }, [zabbix.data?.userSites]);

  const sourceSites = useMemo(
    () => (zabbix.data ? zabbix.data.sites : []),
    [zabbix.data]
  );

  const sourceDevices = useMemo(
    () => (zabbix.data ? zabbix.data.devices : []),
    [zabbix.data]
  );

  const sourceIncidents = useMemo(
    () => (zabbix.data ? zabbix.data.incidents : []),
    [zabbix.data]
  );

  const extraApiSiteCodes = useMemo(
    () => sourceSites.map((s) => s.id),
    [sourceSites]
  );

  const availableSiteCatalog = useMemo(
    () => buildSiteCatalog(sourceSites, extraApiSiteCodes),
    [sourceSites, extraApiSiteCodes]
  );

  const enabledDevices = useMemo(
    () => getEnabledDevices(monitoringConfig, sourceDevices),
    [monitoringConfig, sourceDevices]
  );

  const deviceCountsBySite = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const dev of enabledDevices) {
      const code = normalizeSiteCode(dev.siteId);
      counts[code] = (counts[code] ?? 0) + 1;
    }
    return counts;
  }, [enabledDevices]);

  const enabledIncidents = useMemo(() => {
    const enabledSiteSet = new Set(monitoringConfig.enabledSites.map(normalizeSiteCode));
    const enabledHostIdSet = new Set(enabledDevices.map((d) => d.id));
    return sourceIncidents.filter((inc) => {
      if (!enabledSiteSet.has(normalizeSiteCode(inc.siteId))) return false;
      return (
        enabledHostIdSet.has(inc.rootCauseDeviceId) ||
        inc.affectedDeviceIds.some((id) => enabledHostIdSet.has(id))
      );
    });
  }, [monitoringConfig.enabledSites, enabledDevices, sourceIncidents]);

  const configuredSites = useMemo(
    () =>
      buildConfiguredSitesList(
        monitoringConfig.enabledSites,
        sourceSites,
        enabledDevices,
        sourceDevices,
        sourceIncidents
      ),
    [monitoringConfig.enabledSites, sourceSites, enabledDevices, sourceDevices, sourceIncidents]
  );

  const allResolvableSites = useMemo(() => {
    const mergedCodes = Array.from(
      new Set([...sourceSites.map((s) => s.id), ...monitoringConfig.enabledSites])
    );
    return buildConfiguredSitesList(
      mergedCodes,
      sourceSites,
      enabledDevices,
      sourceDevices,
      sourceIncidents
    );
  }, [monitoringConfig.enabledSites, sourceSites, enabledDevices, sourceDevices, sourceIncidents]);

  // A-04: Sites visible for drawer, filtered by user authorization (admin sees all)
  const visibleResolvableSites = useMemo(
    () => allResolvableSites.filter((s) => !authorizedSiteCodes || authorizedSiteCodes.includes(String(s.id).toUpperCase())),
    [allResolvableSites, authorizedSiteCodes]
  );

  const visibleConfiguredSites = useMemo(
    () => configuredSites.filter((s) => !authorizedSiteCodes || authorizedSiteCodes.includes(String(s.id).toUpperCase())),
    [configuredSites, authorizedSiteCodes]
  );

  const visibleSiteCatalog = useMemo(
    () => availableSiteCatalog.filter((s) => !authorizedSiteCodes || authorizedSiteCodes.includes(s.code.toUpperCase())),
    [availableSiteCatalog, authorizedSiteCodes]
  );

  // Visual Theme & Typography state
  const [activeThemeId, setActiveThemeId] = useState<ThemeId>(() => readInitialTheme());
  const [fontOverride, setFontOverride] = useState<FontOverrideId>(() => readInitialFontOverride());

  // Business Rules & UX Modes
  const [isSoundEnabled, setIsSoundEnabled] = useState<boolean>(sound.isEnabled());

  // Modal & Drawer states
  const [selectedDeviceForModal, setSelectedDeviceForModal] = useState<Device | null>(null);
  const [isIncidentsDrawerOpen, setIsIncidentsDrawerOpen] = useState(false);
  const [hasOpenedIncidentsDrawer, setHasOpenedIncidentsDrawer] = useState(false);

  // Floating Windows state
  const [floatingWindows, setFloatingWindows] = useState<FloatingWindowItem[]>([]);

  // Apply active theme & font override to <html> and persist in localStorage
  useEffect(() => {
    applyThemeToDocument(activeThemeId, fontOverride);
  }, [activeThemeId, fontOverride]);

  // Count active productive incidents vs support alerts
  const productiveCount = enabledIncidents.filter((i) => i.severity === 'critical').length;
  const supportAlertsCount = enabledIncidents.filter((i) => i.severity === 'warning').length;

  // Sound alert on initial mount if there are active productive incidents
  // (removed - was causing loud alert on startup)
  useEffect(() => {
    // No-op: sound alerts disabled to avoid loud startup noise
  }, []);

  // Find current active objects
  const currentSite = allResolvableSites.find((s) => s.id === selectedSiteId);
  const currentArea = FUNCTIONAL_AREAS.find((a) => a.id === selectedAreaId);
  const currentCategory = CATEGORIES.find((c) => c.id === selectedCategoryId);

  // Handlers for Navigation
  const handleNavigateHome = useCallback(() => {
    sound.playClick();
    setViewMode('overview');
    setSelectedSiteId('PLR');
    setSelectedAreaId('infraestructura');
    setSelectedCategoryId(undefined);
  }, []);

  const handleSelectSite = useCallback((siteId: string) => {
    if (!isSiteAuthorized(siteId)) return;
    sound.playClick();
    const validSiteId = siteId as SiteId;
    setSelectedSiteId(validSiteId);
    const siteObj = allResolvableSites.find((s) => s.id === validSiteId);
    if (siteObj && !siteObj.implementedAreas.includes(selectedAreaId)) {
      setSelectedAreaId(siteObj.implementedAreas[0] || 'infraestructura');
    }
    setViewMode('site_detail');
    setSelectedCategoryId(undefined);
  }, [isSiteAuthorized, selectedAreaId, allResolvableSites]);

  const handleSelectGlobalArea = useCallback((areaId: FunctionalAreaId) => {
    sound.playClick();
    setSelectedAreaId(areaId);
    setViewMode('global_area');
    setSelectedCategoryId(undefined);
  }, []);

  const handleSelectSiteArea = useCallback((siteId: SiteId, areaId: FunctionalAreaId) => {
    if (!isSiteAuthorized(siteId)) return;
    sound.playClick();
    setSelectedSiteId(siteId);
    setSelectedAreaId(areaId);
    setViewMode('site_detail');
    setSelectedCategoryId(undefined);
  }, [isSiteAuthorized]);

  const handleOpenTopology = useCallback(() => {
    if (!can('topology.view')) return;
    sound.playClick();
    setViewMode('topology');
  }, [can]);

  const handleSidebarSelect = useCallback((section: SidebarSectionId) => {
    sound.playClick();
    if (section === 'asistente') {
      if (!can('assistant.use')) return;
      setViewMode('chat');
    } else if (section === 'tema') {
      setViewMode('themes');
    } else if (section === 'configuracion') {
      if (!canViewSettings && !can('users.view')) return;
      setViewMode('settings');
    }
  }, [can, canViewSettings]);

  const handleSaveMonitoringConfig = useCallback((nextConfig: MonitoringConfig) => {
    const persisted = saveMonitoringConfig(nextConfig);
    setMonitoringConfig(persisted);
    void saveRemoteMonitoringConfig(persisted);
  }, []);

  // Mantiene el modal y ventanas flotantes sincronizados con el último sondeo de Zabbix
  const activeModalDevice = useMemo(() => {
    if (!selectedDeviceForModal) return null;
    return enabledDevices.find((d) => d.id === selectedDeviceForModal.id) ?? selectedDeviceForModal;
  }, [selectedDeviceForModal, enabledDevices]);

  const syncedFloatingWindows = useMemo(
    () =>
      floatingWindows.map((w) => {
        const latest = enabledDevices.find((d) => d.id === w.device.id);
        return latest ? { ...w, device: latest } : w;
      }),
    [floatingWindows, enabledDevices]
  );

  // Device Detail Handlers
  const handleOpenDeviceDetail = useCallback((device: Device) => {
    sound.playClick();
    setSelectedDeviceForModal(device);
  }, []);

  const handleCloseDeviceDetail = useCallback(() => {
    setSelectedDeviceForModal(null);
  }, []);

  // Floating Window Management Handlers
  const handlePinFloatingWindow = useCallback((device: Device) => {
    sound.playClick();
    setFloatingWindows((prev) => {
      if (prev.some((w) => w.device.id === device.id)) {
        return prev.map((w) => (w.device.id === device.id ? { ...w, minimized: false } : w));
      }
      const newWindow: FloatingWindowItem = {
        id: `win-${device.id}-${Date.now()}`,
        device,
        period: '24h',
        x: 80 + (prev.length % 5) * 40,
        y: 120 + (prev.length % 5) * 40,
        minimized: false,
      };
      return [...prev, newWindow];
    });
  }, []);

  const handleCloseFloatingWindow = useCallback((id: string) => {
    setFloatingWindows((prev) => prev.filter((w) => w.id !== id));
  }, []);

  const handleToggleMinimizeFloatingWindow = useCallback((id: string) => {
    setFloatingWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, minimized: !w.minimized } : w))
    );
  }, []);

  const handleToggleSound = useCallback(() => {
    const newState = sound.toggle();
    setIsSoundEnabled(newState);
  }, []);

  // Direccion de la transicion: entrar a un nivel mas profundo = zoom in, volver = zoom out.
  const VIEW_DEPTH: Record<string, number> = {
    overview: 0,
    themes: 1,
    settings: 1,
    chat: 1,
    global_area: 1,
    site_detail: 1,
    topology: 2,
  };
  const depth = VIEW_DEPTH[viewMode] ?? 0;
  const prevDepth = useRef(depth);
  const direction = depth >= prevDepth.current ? 1 : -1;
  useEffect(() => {
    prevDepth.current = depth;
  }, [depth]);
  const viewKey =
    viewMode === 'site_detail' || viewMode === 'topology'
      ? `${viewMode}-${selectedSiteId}`
      : viewMode === 'global_area'
      ? `global_area-${selectedAreaId}`
      : viewMode;

  // Suspense fallbacks for lazy-loaded views
  const ViewLoadingFallback = () => (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div className="theme-card p-8 flex flex-col items-center justify-center text-center space-y-3">
        <div className="w-8 h-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
        <div className="text-sm font-bold theme-heading">Cargando vista...</div>
        <div className="text-xs theme-text-muted font-mono">Descargando componentes bajo demanda</div>
      </div>
    </div>
  );

  const ModalLoadingFallback = () => (
    <div className="fixed inset-0 flex items-center justify-center z-50 bg-black/50">
      <div className="theme-card p-8 flex flex-col items-center justify-center text-center space-y-3">
        <div className="w-8 h-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
        <div className="text-sm font-bold theme-heading">Cargando modal...</div>
      </div>
    </div>
  );

  const DrawerLoadingFallback = () => (
    <div className="fixed inset-0 flex items-end justify-end z-40">
      <div className="theme-card w-full max-w-md p-6 flex flex-col items-center justify-center text-center space-y-3">
        <div className="w-8 h-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
        <div className="text-sm font-bold theme-heading">Cargando panel...</div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col theme-app-shell">
      {/* Primary Top Header Navigation */}
      <Navbar
        user={
          session
            ? {
                displayName: session.user.displayName,
                username: session.user.username,
                roleLabel: session.user.role.label,
                isSuperadmin: session.user.role.isSuperadmin,
              }
            : null
        }
        onLogout={handleLogout}
        activeIncidentsCount={enabledIncidents.length}
        activeProductiveCount={productiveCount}
        activeSupportCount={supportAlertsCount}
        onOpenIncidents={() => {
          sound.playClick();
          setHasOpenedIncidentsDrawer(true);
          setIsIncidentsDrawerOpen(true);
        }}
        floatingWindowsCount={floatingWindows.length}
        onNavigateHome={handleNavigateHome}
        devices={enabledDevices}
        sites={visibleConfiguredSites}
        onSelectDevice={handleOpenDeviceDetail}
        onSelectSite={handleSelectSite}
        isSoundEnabled={isSoundEnabled}
        onToggleSound={handleToggleSound}
        zabbixLive={{
          isLive: zabbix.isLive,
          isRefreshing: zabbix.isRefreshing,
          lastSyncAt: zabbix.lastSyncAt,
          error: zabbix.error,
          pollInterval,
          onChangePollInterval: handleChangePollInterval,
          onRefresh: () => void zabbix.refresh(true),
        }}
      />

      {/* Breadcrumb Navigation Trail */}
      <Breadcrumbs
        currentSite={viewMode === 'site_detail' || viewMode === 'topology' ? currentSite : undefined}
        currentArea={viewMode === 'global_area' ? currentArea : undefined}
        currentCategory={currentCategory}
        isGlobalAreaView={viewMode === 'global_area'}
        isTopologyView={viewMode === 'topology'}
        isThemesView={viewMode === 'themes'}
        isSettingsView={viewMode === 'settings'}
        isChatView={viewMode === 'chat'}
        onNavigateHome={handleNavigateHome}
        onNavigateSite={handleSelectSite}
        onNavigateArea={(areaId: string) => {
          setSelectedAreaId(areaId as FunctionalAreaId);
          setSelectedCategoryId(undefined);
        }}
      />

      {/* Zabbix Offline / Error Banner */}
      {zabbix.error && (
        <div
          className="px-4 py-2 text-center text-xs font-mono flex items-center justify-center gap-3 theme-status-warning"
          style={{ borderRadius: 0, borderLeft: 'none', borderRight: 'none', borderTop: 'none' }}
        >
          <span>
            <strong>Conexión Zabbix interrumpida:</strong> {zabbix.error}.{' '}
            {zabbix.data ? 'Mostrando última lectura en caché.' : 'Esperando reconexión con Zabbix.'}
          </span>
          <button
            type="button"
            onClick={() => void zabbix.refresh(true)}
            className="underline font-semibold hover:opacity-80 cursor-pointer"
          >
            Reintentar ahora
          </button>
        </div>
      )}

      {/* Compact Left Sidebar */}
      <GlassSidebar
        activeSection={
          viewMode === 'chat'
            ? 'asistente'
            : viewMode === 'themes'
            ? 'tema'
            : viewMode === 'settings'
            ? 'configuracion'
            : null
        }
        onSelectSection={handleSidebarSelect}
        visibleSections={[
          ...(can('assistant.use') ? (['asistente'] as SidebarSectionId[]) : []),
          'tema',
          ...(canViewSettings ? (['configuracion'] as SidebarSectionId[]) : []),
        ]}
        currentUser={
          session
            ? {
                name: session.user.displayName,
                role: session.user.role.label.toUpperCase(),
                initials: session.user.displayName
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join('')
                  .toUpperCase() || session.user.username.slice(0, 2).toUpperCase(),
              }
            : undefined
        }
      />

      {/* Main Dynamic Viewport */}
      <main className="flex-1 pb-16 pl-[96px] lg:pl-[96px]">
        {zabbix.isLoading && !zabbix.data ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <div className="theme-card p-8 flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-8 h-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
              <div className="text-sm font-bold theme-heading">Conectando con Zabbix en tiempo real...</div>
              <div className="text-xs theme-text-muted font-mono">
                Sincronizando hosts, problemas activos y telemetría desde la API de Zabbix
              </div>
            </div>
          </div>
        ) : (
        <motion.div
          key={viewKey}
          custom={direction}
          variants={viewVariants}
          initial="initial"
          animate="animate"
        >
            {viewMode === 'overview' && (
              <OverviewView
                sites={visibleConfiguredSites}
                functionalAreas={FUNCTIONAL_AREAS}
                deviceCountsBySite={deviceCountsBySite}
                onSelectSite={handleSelectSite}
                onSelectGlobalArea={handleSelectGlobalArea}
                onOpenSettings={
                  canViewSettings || can('users.view')
                    ? () => {
                        sound.playClick();
                        setViewMode('settings');
                      }
                    : undefined
                }
              />
            )}

            {viewMode === 'chat' && (
              <Suspense fallback={<ViewLoadingFallback />}>
                <ChatView onBackToOverview={handleNavigateHome} />
              </Suspense>
            )}

            {viewMode === 'settings' && (
              <Suspense fallback={<ViewLoadingFallback />}>
                <SettingsView
                  availableSites={visibleSiteCatalog}
                  allDevices={sourceDevices.filter((d) => isSiteAuthorized(String(d.siteId)))}
                  enabledDevicesCount={enabledDevices.length}
                  monitoringConfig={monitoringConfig}
                  onSaveMonitoringConfig={handleSaveMonitoringConfig}
                  onBackToOverview={handleNavigateHome}
                />
              </Suspense>
            )}

            {viewMode === 'themes' && (
              <Suspense fallback={<ViewLoadingFallback />}>
                <ThemesView
                  activeThemeId={activeThemeId}
                  fontOverride={fontOverride}
                  onSelectTheme={(id) => {
                    sound.playClick();
                    setActiveThemeId(id);
                  }}
                  onChangeFontOverride={(fontId) => {
                    sound.playClick();
                    setFontOverride(fontId);
                  }}
                  onBackToOverview={handleNavigateHome}
                />
              </Suspense>
            )}

            {viewMode === 'site_detail' && currentSite && (
              <Suspense fallback={<ViewLoadingFallback />}>
                <SiteDetailView
                  site={currentSite}
                  allFunctionalAreas={FUNCTIONAL_AREAS}
                  categories={CATEGORIES}
                  devices={enabledDevices}
                  initialAreaId={selectedAreaId}
                  onBackToOverview={handleNavigateHome}
                  onSelectDevice={handleOpenDeviceDetail}
                  onOpenTopology={handleOpenTopology}
                  onPinFloatingWindow={handlePinFloatingWindow}
                  canViewTopology={can('topology.view')}
                />
              </Suspense>
            )}

            {viewMode === 'global_area' && currentArea && (
              <Suspense fallback={<ViewLoadingFallback />}>
                <GlobalAreaView
                  areaId={selectedAreaId}
                  sites={visibleConfiguredSites}
                  devices={enabledDevices}
                  functionalAreas={FUNCTIONAL_AREAS}
                  onBackToOverview={handleNavigateHome}
                  onSelectSiteArea={handleSelectSiteArea}
                />
              </Suspense>
            )}

            {viewMode === 'topology' && currentSite && (
              <Suspense fallback={<ViewLoadingFallback />}>
                <NetworkTopologyView
                  key={`topology-${currentSite.id}`}
                  site={currentSite}
                  allSiteDevices={enabledDevices.filter((d) => d.siteId === selectedSiteId)}
                  onSelectDevice={handleOpenDeviceDetail}
                  onBackToSite={() => setViewMode('site_detail')}
                  canEdit={can('topology.edit')}
                />
              </Suspense>
            )}
        </motion.div>
        )}
      </main>

      {/* Modal: Device Complete Technical Diagnostics */}
      <AnimatePresence>
        {activeModalDevice && (
          <Suspense fallback={<ModalLoadingFallback />}>
            <DeviceDetailModal
              key="device-modal"
              device={activeModalDevice}
              monitoringConfig={monitoringConfig}
              onClose={handleCloseDeviceDetail}
              onPinFloatingWindow={handlePinFloatingWindow}
              onOpenTopology={handleOpenTopology}
            />
          </Suspense>
        )}
      </AnimatePresence>

      {/* Drawer: Incident Correlation, Root Cause & Power/UPS Assessment */}
      {(hasOpenedIncidentsDrawer || isIncidentsDrawerOpen) && (
        <Suspense fallback={<DrawerLoadingFallback />}>
          <IncidentCorrelationDrawer
            isOpen={isIncidentsDrawerOpen}
            onClose={() => setIsIncidentsDrawerOpen(false)}
            incidents={enabledIncidents}
            sites={visibleResolvableSites}
            devices={enabledDevices}
            onSelectDevice={handleOpenDeviceDetail}
            onSelectSite={handleSelectSite}
          />
        </Suspense>
      )}

      {/* Floating Draggable Diagnostic Windows Layer */}
      {floatingWindows.length > 0 && (
        <Suspense fallback={<div />}>
          <FloatingWindowManager
            windows={syncedFloatingWindows}
            onCloseWindow={handleCloseFloatingWindow}
            onToggleMinimize={handleToggleMinimizeFloatingWindow}
            onUpdatePosition={(id: string, x: number, y: number) => {
              setFloatingWindows((prev) =>
                prev.map((w) => (w.id === id ? { ...w, x, y } : w))
              );
            }}
            onUpdatePeriod={(id: string, period: MetricPeriod) => {
              setFloatingWindows((prev) =>
                prev.map((w) => (w.id === id ? { ...w, period } : w))
              );
            }}
            onOpenDeviceDetail={handleOpenDeviceDetail}
          />
        </Suspense>
      )}

      {/* Global Command Palette (F-07) */}
      {isPaletteOpen && (
        <Suspense fallback={<div />}>
          <GlobalCommandPalette
            isOpen={isPaletteOpen}
            onClose={handleClosePalette}
            devices={enabledDevices}
            sites={visibleConfiguredSites}
            enabledSites={monitoringConfig.enabledSites as SiteId[]}
            enabledAreas={FUNCTIONAL_AREAS.map((a) => a.id) as FunctionalAreaId[]}
            onSelectDevice={handleOpenDeviceDetail}
            onSelectSite={handleSelectSite}
            onNavigateHome={handleNavigateHome}
            onNavigateGlobalArea={handleSelectGlobalArea}
            onOpenSettings={() => {
              sound.playClick();
              setViewMode('settings');
            }}
            onTogglePause={handleTogglePause}
            isPaused={isPaused}
            isLive={zabbix.isLive}
          />
        </Suspense>
      )}
    </div>
  );
}

