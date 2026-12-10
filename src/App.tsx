import React, { useState, useEffect, useRef, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Routes,
  Route,
  Navigate,
  useNavigate,
  useLocation,
  useSearchParams,
} from 'react-router-dom';
import { ROUTES, parseRoute, routeToViewMode } from './lib/route';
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
  SITES,
  FUNCTIONAL_AREAS,
  CATEGORIES,
  DEVICES,
  ACTIVE_INCIDENTS,
} from './data/mockData';
import { Navbar } from './components/layout/Navbar';
import { Breadcrumbs } from './components/layout/Breadcrumbs';
import { GlassSidebar, SidebarSectionId } from './components/layout/GlassSidebar';
import { OverviewView } from './components/overview/OverviewView';
import { SiteDetailView } from './components/site/SiteDetailView';
import { GlobalAreaView } from './components/global/GlobalAreaView';
import { NetworkTopologyView } from './components/topology/NetworkTopologyView';
import { ThemesView } from './components/themes/ThemesView';
import { SettingsView } from './components/settings/SettingsView';
import { ChatView } from './components/chat/ChatView';
import { DeviceDetailModal } from './components/device/DeviceDetailModal';
import { IncidentCorrelationDrawer } from './components/incident/IncidentCorrelationDrawer';
import { FloatingWindowManager } from './components/floating/FloatingWindowManager';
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

export default function App() {
  const { session, can, logout } = useAuth();
  const authorizedSiteCodes = session?.sites ?? null;
  const isSiteAuthorized = (code: string): boolean =>
    !authorizedSiteCodes || authorizedSiteCodes.includes(code.toUpperCase());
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

  // React Router integration
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  // Sync URL with viewMode
  useEffect(() => {
    const routeInfo = parseRoute(location.pathname);
    const newViewMode = routeToViewMode(routeInfo);

    // Update viewMode based on URL
    if (routeInfo.route === 'siteDetail' && routeInfo.siteId) {
      setViewMode('site_detail');
      setSelectedSiteId(routeInfo.siteId as SiteId);
    } else if (routeInfo.route === 'topology' && routeInfo.siteId) {
      setViewMode('topology');
      setSelectedSiteId(routeInfo.siteId as SiteId);
    } else if (routeInfo.route === 'globalArea' && routeInfo.areaId) {
      setViewMode('global_area');
      setSelectedAreaId(routeInfo.areaId as FunctionalAreaId);
    } else if (routeInfo.route === 'settings') {
      setViewMode('settings');
      if (routeInfo.configTab) {
        // Handle config tab if needed
      }
    } else if (routeInfo.route === 'themes') {
      setViewMode('themes');
    } else if (routeInfo.route === 'chat') {
      setViewMode('chat');
    } else {
      setViewMode('overview');
    }
  }, [location.pathname]);

  // Real-time Zabbix polling (every 15s)
  const zabbix = useZabbixLive(15_000);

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
    () => (zabbix.data ? zabbix.data.sites : zabbix.error ? SITES : []),
    [zabbix.data, zabbix.error]
  );

  const sourceDevices = useMemo(
    () => (zabbix.data ? zabbix.data.devices : zabbix.error ? DEVICES : []),
    [zabbix.data, zabbix.error]
  );

  const sourceIncidents = useMemo(
    () => (zabbix.data ? zabbix.data.incidents : zabbix.error ? ACTIVE_INCIDENTS : []),
    [zabbix.data, zabbix.error]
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
  const handleNavigateHome = () => {
    sound.playClick();
    setViewMode('overview');
    setSelectedSiteId('PLR');
    setSelectedAreaId('infraestructura');
    setSelectedCategoryId(undefined);
    navigate('/');
  };

  const handleSelectSite = (siteId: string) => {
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
    navigate(ROUTES.siteDetail(validSiteId));
  };

  const handleSelectGlobalArea = (areaId: FunctionalAreaId) => {
    sound.playClick();
    setSelectedAreaId(areaId);
    setViewMode('global_area');
    setSelectedCategoryId(undefined);
    navigate(ROUTES.globalArea(areaId));
  };

  const handleSelectSiteArea = (siteId: SiteId, areaId: FunctionalAreaId) => {
    if (!isSiteAuthorized(siteId)) return;
    sound.playClick();
    setSelectedSiteId(siteId);
    setSelectedAreaId(areaId);
    setViewMode('site_detail');
    setSelectedCategoryId(undefined);
    navigate(ROUTES.siteDetail(siteId));
  };

  const handleOpenTopology = () => {
    if (!can('topology.view')) return;
    sound.playClick();
    setViewMode('topology');
    navigate(ROUTES.topology(selectedSiteId));
  };

  const handleOpenSettings = (tab?: string) => {
    sound.playClick();
    setViewMode('settings');
    navigate(ROUTES.settings(tab));
  };

  const handleOpenThemes = () => {
    sound.playClick();
    setViewMode('themes');
    navigate('/themes');
  };

  const handleSidebarSelect = (section: SidebarSectionId) => {
    sound.playClick();
    if (section === 'tema') {
      handleOpenThemes();
    } else if (section === 'configuracion') {
      if (!canViewSettings && !can('users.view')) return;
      handleOpenSettings();
    } else if (section === 'asistente') {
      setViewMode('chat');
      navigate('/chat');
    }
  };

  const handleSaveMonitoringConfig = (nextConfig: MonitoringConfig) => {
    const persisted = saveMonitoringConfig(nextConfig);
    setMonitoringConfig(persisted);
    void saveRemoteMonitoringConfig(persisted);
  };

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
  const handleOpenDeviceDetail = (device: Device) => {
    sound.playClick();
    setSelectedDeviceForModal(device);
  };

  const handleCloseDeviceDetail = () => {
    setSelectedDeviceForModal(null);
  };

  // Floating Window Management Handlers
  const handlePinFloatingWindow = (device: Device) => {
    sound.playClick();
    if (floatingWindows.some((w) => w.device.id === device.id)) {
      setFloatingWindows((prev) =>
        prev.map((w) => (w.device.id === device.id ? { ...w, minimized: false } : w))
      );
      return;
    }

    const newWindow: FloatingWindowItem = {
      id: `win-${device.id}-${Date.now()}`,
      device,
      period: '24h',
      x: 80 + (floatingWindows.length % 5) * 40,
      y: 180 + (floatingWindows.length % 5) * 40,
      minimized: false,
    };

    setFloatingWindows((prev) => [...prev, newWindow]);
  };

  const handleCloseFloatingWindow = (id: string) => {
    setFloatingWindows((prev) => prev.filter((w) => w.id !== id));
  };

  const handleToggleMinimizeFloatingWindow = (id: string) => {
    setFloatingWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, minimized: !w.minimized } : w))
    );
  };

  const handleToggleSound = () => {
    const newState = sound.toggle();
    setIsSoundEnabled(newState);
  };

  // Direccion de la transicion: entrar a un nivel mas profundo = zoom in, volver = zoom out.
  const VIEW_DEPTH: Record<string, number> = {
    overview: 0,
    themes: 1,
    settings: 1,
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
        onLogout={() => void logout()}
        activeIncidentsCount={enabledIncidents.length}
        activeProductiveCount={productiveCount}
        activeSupportCount={supportAlertsCount}
        onOpenIncidents={() => {
          sound.playClick();
          setIsIncidentsDrawerOpen(true);
        }}
        floatingWindowsCount={floatingWindows.length}
        onNavigateHome={handleNavigateHome}
        devices={enabledDevices}
        sites={visibleConfiguredSites}
        onSelectDevice={handleOpenDeviceDetail}
        onSelectSite={handleSelectSite}
        onOpenSettings={handleOpenSettings}
        isSoundEnabled={isSoundEnabled}
        onToggleSound={handleToggleSound}
        zabbixLive={{
          isLive: zabbix.isLive,
          isRefreshing: zabbix.isRefreshing,
          lastSyncAt: zabbix.lastSyncAt,
          error: zabbix.error,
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
            {zabbix.data ? 'Mostrando última lectura en caché.' : 'Mostrando datos locales de respaldo.'}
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
          viewMode === 'themes'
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
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={viewKey}
            custom={direction}
            variants={viewVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            {viewMode === 'overview' && (
              <OverviewView
                sites={visibleConfiguredSites}
                functionalAreas={FUNCTIONAL_AREAS}
                deviceCountsBySite={deviceCountsBySite}
                onSelectSite={handleSelectSite}
                onSelectGlobalArea={handleSelectGlobalArea}
                onOpenSettings={handleOpenSettings}
              />
            )}

            {viewMode === 'chat' && <ChatView onBackToOverview={handleNavigateHome} />}

            {viewMode === 'settings' && (
              <SettingsView
                availableSites={visibleSiteCatalog}
                allDevices={sourceDevices.filter((d) => isSiteAuthorized(String(d.siteId)))}
                enabledDevicesCount={enabledDevices.length}
                monitoringConfig={monitoringConfig}
                onSaveMonitoringConfig={handleSaveMonitoringConfig}
                onBackToOverview={handleNavigateHome}
              />
            )}

            {viewMode === 'themes' && (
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
            )}

            {viewMode === 'site_detail' && currentSite && (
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
            )}

            {viewMode === 'global_area' && currentArea && (
              <GlobalAreaView
                areaId={selectedAreaId}
                sites={visibleConfiguredSites}
                devices={enabledDevices}
                functionalAreas={FUNCTIONAL_AREAS}
                onBackToOverview={handleNavigateHome}
                onSelectSiteArea={handleSelectSiteArea}
              />
            )}

            {viewMode === 'topology' && currentSite && (
              <NetworkTopologyView
                key={`topology-${currentSite.id}`}
                site={currentSite}
                allSiteDevices={enabledDevices.filter((d) => d.siteId === selectedSiteId)}
                onSelectDevice={handleOpenDeviceDetail}
                onBackToSite={() => setViewMode('site_detail')}
                canEdit={can('topology.edit')}
              />
            )}
          </motion.div>
        </AnimatePresence>
        )}
      </main>

      {/* Modal: Device Complete Technical Diagnostics */}
      <AnimatePresence>
        {activeModalDevice && (
          <DeviceDetailModal
            key="device-modal"
            device={activeModalDevice}
            monitoringConfig={monitoringConfig}
            onClose={handleCloseDeviceDetail}
            onPinFloatingWindow={handlePinFloatingWindow}
            onOpenTopology={handleOpenTopology}
          />
        )}
      </AnimatePresence>

      {/* Drawer: Incident Correlation, Root Cause & Power/UPS Assessment */}
      <IncidentCorrelationDrawer
        isOpen={isIncidentsDrawerOpen}
        onClose={() => setIsIncidentsDrawerOpen(false)}
        incidents={enabledIncidents}
        sites={allResolvableSites}
        devices={enabledDevices}
        onSelectDevice={handleOpenDeviceDetail}
        onSelectSite={handleSelectSite}
      />

      {/* Floating Draggable Diagnostic Windows Layer */}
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
    </div>
  );
}

