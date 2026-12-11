import React, { useState, useEffect, useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  Layers,
  RefreshCw,
  Search,
  Volume2,
  VolumeX,
  LogOut,
  UserCircle,
  Pause,
  Play,
  Clock,
} from 'lucide-react';
import { Device, Site } from '../../types/monitoring';
import { timeAgo } from '../../lib/date';

export interface NavbarUser {
  displayName: string;
  username: string;
  roleLabel: string;
  isSuperadmin: boolean;
}

interface NavbarProps {
  user: NavbarUser | null;
  onLogout: () => void;
  activeIncidentsCount: number;
  activeProductiveCount?: number;
  activeSupportCount?: number;
  onOpenIncidents: () => void;
  floatingWindowsCount: number;
  onNavigateHome: () => void;
  devices: Device[];
  sites: Site[];
  onSelectDevice: (device: Device) => void;
  onSelectSite: (siteId: string) => void;
  isSoundEnabled?: boolean;
  onToggleSound?: () => void;
  isPaused?: boolean;
  onTogglePause?: () => void;
  zabbixLive?: {
    isLive: boolean;
    isRefreshing: boolean;
    lastSyncAt: string | null;
    error: string | null;
    onRefresh: () => void;
  };
}

export const Navbar: React.FC<NavbarProps> = ({
  user,
  onLogout,
  activeIncidentsCount,
  activeProductiveCount = 0,
  activeSupportCount = 0,
  onOpenIncidents,
  floatingWindowsCount,
  onNavigateHome,
  devices,
  sites,
  onSelectDevice,
  onSelectSite,
  isSoundEnabled = true,
  onToggleSound,
  isPaused = false,
  onTogglePause,
  zabbixLive,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  // Busqueda global: coincidencia exacta primero, luego prefijo, luego subcadena.
  const q = searchQuery.trim().toLowerCase();
  const hasQuery = q.length > 1;
  const rankDevice = (d: Device): number => {
    const name = d.name.toLowerCase();
    const ip = d.ip.toLowerCase();
    if (name === q || ip === q) return 0;
    if (name.startsWith(q) || ip.startsWith(q)) return 1;
    return 2;
  };

  // Filtered search results
  const filteredDevices = hasQuery
    ? devices
        .filter(
          (d) =>
            d.name.toLowerCase().includes(q) ||
            d.ip.toLowerCase().includes(q) ||
            d.model.toLowerCase().includes(q)
        )
        .sort((a, b) => rankDevice(a) - rankDevice(b))
        .slice(0, 6)
    : [];

  const filteredSites = hasQuery
    ? sites.filter((s) => s.name.toLowerCase().includes(q))
    : [];

  const noResults = hasQuery && filteredDevices.length === 0 && filteredSites.length === 0;

  return (
    <header className="sticky top-0 z-40 w-full theme-topbar">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand / Logo Zone */}
        <div className="flex items-center gap-4 shrink-0">
          <button
            onClick={onNavigateHome}
            className="flex items-center gap-3 text-left group focus:outline-none"
            title="Ir a Pantalla Principal (Overview)"
          >
            <div
              className="w-9 h-9 flex items-center justify-center transition-colors theme-pill-accent"
              style={{ boxShadow: '0 0 14px var(--accent-glow)' }}
            >
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span
                  className="text-base font-bold tracking-wider font-mono theme-text-primary"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  POST
                </span>
                <span className="text-[10px] font-mono tracking-widest px-1.5 py-0.5 uppercase theme-pill-accent">
                  NOC/SOC
                </span>
              </div>
              <p className="text-[11px] theme-text-muted tracking-tight font-medium">
                IT Operations Center
              </p>
            </div>
          </button>
        </div>

        {/* Search Bar / Quick Lookup */}
        <div className="relative flex-1 max-w-md hidden md:block">
          <div className="relative">
            <Search className="w-4 h-4 theme-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setIsSearchOpen(true);
              }}
              onFocus={() => setIsSearchOpen(true)}
              placeholder="Buscar switch, servidor, IP (ej: 10.20.0.1, FortiGate, Pilar)..."
              className="w-full theme-input pl-9 pr-7 py-1.5 text-xs transition-all font-mono"
            />
            {searchQuery && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setIsSearchOpen(false);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 theme-text-muted hover:theme-text-primary text-xs"
              >
                ✕
              </button>
            )}
          </div>

          {/* Autocomplete Dropdown */}
          {isSearchOpen && (noResults || filteredDevices.length > 0 || filteredSites.length > 0) && (
            <div className="absolute top-full left-0 right-0 mt-1.5 theme-card-elevated p-2 z-50 max-h-80 overflow-y-auto">
              {filteredSites.length > 0 && (
                <div className="mb-2">
                  <div className="text-[10px] uppercase font-mono tracking-wider theme-text-muted px-2 py-1">
                    Sitios
                  </div>
                  {filteredSites.map((site) => (
                    <button
                      key={site.id}
                      onClick={() => {
                        onSelectSite(site.id);
                        setIsSearchOpen(false);
                        setSearchQuery('');
                      }}
                      className="w-full text-left px-2 py-1.5 flex items-center justify-between text-xs theme-text-primary hover:opacity-85 transition-opacity"
                      style={{ borderRadius: 'var(--radius-button)' }}
                    >
                      <span className="font-semibold">{site.name}</span>
                      <span className="text-[11px] theme-text-muted">{site.location}</span>
                    </button>
                  ))}
                </div>
              )}

              {noResults && (
                <div className="px-2 py-1.5 text-xs theme-text-muted text-center font-mono">
                  No coincidencias
                </div>
              )}

              {filteredDevices.length > 0 && (
                <div>
                  <div className="text-[10px] uppercase font-mono tracking-wider theme-text-muted px-2 py-1">
                    Dispositivos
                  </div>
                  {filteredDevices.map((dev) => (
                    <button
                      key={dev.id}
                      onClick={() => {
                        onSelectDevice(dev);
                        setIsSearchOpen(false);
                        setSearchQuery('');
                      }}
                      className="w-full text-left px-2 py-1.5 flex items-center justify-between text-xs theme-text-primary hover:opacity-85 transition-opacity group"
                      style={{ borderRadius: 'var(--radius-button)' }}
                    >
                      <div>
                        <div className="font-mono theme-text-accent font-medium">{dev.name}</div>
                        <div className="text-[11px] theme-text-muted">{dev.model}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-[11px] theme-text-secondary">{dev.ip}</div>
                        <div className="text-[10px] uppercase theme-text-muted font-mono">
                          {dev.siteId}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Info & Actions Zone */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* ZABBIX LIVE STATUS & MANUAL REFRESH */}
          {zabbixLive && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={zabbixLive.onRefresh}
                disabled={zabbixLive.isRefreshing}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono transition-all cursor-pointer ${
                  zabbixLive.error
                    ? 'theme-status-warning'
                    : zabbixLive.isLive
                    ? 'theme-status-normal'
                    : 'theme-btn'
                }`}
                title={
                  zabbixLive.error
                    ? `Error Zabbix: ${zabbixLive.error} (clic para reintentar)`
                    : zabbixLive.lastSyncAt
                    ? `Zabbix conectado en tiempo real · Última sincronización: ${
                        new Date(zabbixLive.lastSyncAt).toLocaleTimeString('es-AR')
                      } (clic para actualizar ahora)`
                    : 'Conectando con Zabbix...'
                }
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    zabbixLive.error
                      ? 'bg-amber-400'
                      : zabbixLive.isLive
                      ? 'bg-emerald-400 animate-pulse'
                      : isPaused
                      ? 'bg-amber-400'
                      : 'bg-slate-400'
                  }`}
                />
                <span className="hidden lg:inline font-semibold">
                  {zabbixLive.error
                    ? 'Offline'
                    : isPaused
                    ? 'Pausado'
                    : zabbixLive.isLive
                    ? 'Zabbix Live'
                    : 'Conectando'}
                </span>
                <RefreshCw
                  className={`w-3 h-3 opacity-80 ${zabbixLive.isRefreshing ? 'animate-spin' : ''}`}
                />
              </button>

              {/* Paused Data Freshness Indicator & Sondeo Pause Toggle */}
              {zabbixLive.lastSyncAt && (
                <>
                  <span className="hidden md:flex items-center gap-1 text-[10px] font-mono theme-text-muted">
                    <Clock className="w-2.5 h-2.5" />
                    Última actualización: {timeAgo(zabbixLive.lastSyncAt)}
                  </span>

                  {onTogglePause && (
                    <button
                      onClick={onTogglePause}
                      className={`p-1.5 text-[10px] font-mono rounded transition-all ${
                        isPaused
                          ? 'theme-status-warning'
                          : 'theme-text-muted hover:theme-text-accent'
                      }`}
                      title={
                        isPaused
                          ? 'Reanudar sondeo de datos (clic para continuar)'
                          : 'Pausar sondeo de datos (clic para detener refresco automático)'
                      }
                    >
                      {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* SONIDO TOGGLE */}
          {onToggleSound && (
            <button
              onClick={onToggleSound}
              className={`p-1.5 text-xs transition-all theme-btn ${
                isSoundEnabled ? 'theme-text-accent' : 'theme-text-muted opacity-70'
              }`}
              title={
                isSoundEnabled
                  ? 'Sonido de alertas habilitado (clic para silenciar)'
                  : 'Sonido silenciado (clic para activar)'
              }
            >
              {isSoundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          )}

          {/* Incidents / Alerts Button */}
          <button
            onClick={onOpenIncidents}
            className={`flex items-center gap-2 px-3 py-1.5 text-xs font-medium transition-all ${
              activeProductiveCount > 0
                ? 'theme-status-critical'
                : activeIncidentsCount > 0
                ? 'theme-status-warning'
                : 'theme-btn'
            }`}
            title="Abrir panel de Incidentes Correlacionados y Diagnóstico Eléctrico"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Eventos</span>
            {activeProductiveCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold theme-status-critical">
                {activeProductiveCount} PROD
              </span>
            )}
            {activeSupportCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold theme-status-warning">
                {activeSupportCount}
              </span>
            )}
          </button>

          {/* Perfil / sesion del usuario autenticado */}
          {user && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsUserMenuOpen((v) => !v)}
                className="flex items-center gap-2 px-2 py-1.5 theme-surface-subtle transition-all cursor-pointer"
                style={{ borderRadius: 'var(--radius-button)' }}
                title="Sesión iniciada"
                aria-haspopup="menu"
                aria-expanded={isUserMenuOpen}
              >
                <UserCircle className="w-4 h-4 theme-text-accent shrink-0" />
                <span className="hidden sm:flex flex-col text-left leading-tight">
                  <span className="text-[11px] font-semibold theme-text-primary max-w-[130px] truncate">
                    {user.displayName}
                  </span>
                  <span className="text-[9px] font-mono uppercase tracking-wide theme-text-muted">
                    {user.roleLabel}
                  </span>
                </span>
              </button>

              {isUserMenuOpen && (
                <div className="absolute right-0 top-full mt-1.5 theme-card-elevated p-1.5 z-50 min-w-[210px] shadow-xl">
                  <div className="px-2 py-1.5">
                    <div className="text-[11px] font-semibold theme-text-primary truncate">
                      {user.displayName}
                    </div>
                    <div className="text-[10px] font-mono theme-text-muted truncate">
                      {user.username} · {user.roleLabel}
                    </div>
                  </div>
                  <div className="my-1 h-px" style={{ backgroundColor: 'var(--border-divider)' }} />
                  <button
                    type="button"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full text-left px-2 py-1.5 text-xs font-medium flex items-center gap-2 theme-text-secondary hover:theme-text-primary transition-colors cursor-pointer"
                    style={{ borderRadius: 'var(--radius-button)' }}
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Cerrar sesión
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Floating Windows indicator */}
          {floatingWindowsCount > 0 && (
            <div
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono theme-pill-accent"
              title="Ventanas de métricas flotantes activas en pantalla"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{floatingWindowsCount}</span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
