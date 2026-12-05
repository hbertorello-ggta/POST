import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ArrowLeft,
  Building2,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  HardDrive,
  Power,
  RefreshCw,
  Search,
  Server,
  Sliders,
  Sparkles,
  Square,
  Wrench,
  X,
} from 'lucide-react';
import {
  Device,
  ItemBlockCategory,
  MonitoringConfig,
  ZabbixItemReading,
} from '../../types/monitoring';
import { classifyDevice } from '../../lib/hostClassification';
import { normalizeSiteCode } from '../../constants/sitesDictionary';
import {
  ClassifiedZabbixItem,
  buildSyntheticItemsForDevice,
  classifyZabbixItem,
  getDefaultItemEnabled,
  getStableItemId,
  isItemEnabledForHost,
  isServerOrHypervisor,
} from '../../lib/itemClassification';
import { setHostItemSelection } from '../../lib/monitoringConfig';
import { fetchHostTelemetry } from '../../lib/zabbixApi';
import { sound } from '../../lib/audio';

interface ItemSelectionTabProps {
  configurableHosts: Device[];
  selectedHostId: string | null;
  onSelectHostId: (hostId: string) => void;
  draftConfig: MonitoringConfig;
  onUpdateItemsConfig: (nextItemsConfig: MonitoringConfig['itemsConfig']) => void;
  onBackToHosts: () => void;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function formatServiceDisplayName(item: ZabbixItemReading): string {
  return item.name
    .replace(/^State of service \[[^\]]+\]\s*/i, '')
    .replace(/^Unit \[[^\]]+\]\s*/i, '')
    .trim() || item.name;
}

function formatServiceState(item: ZabbixItemReading): {
  label: string;
  tone: 'ok' | 'crit' | 'warn';
} {
  const raw = String(item.value ?? '').trim().toLowerCase();
  if (raw === '0' || raw === 'active' || raw === 'running') {
    return { label: 'En ejecución', tone: 'ok' };
  }
  if (raw === '6' || raw === 'inactive' || raw === 'failed' || raw === 'stopped') {
    return { label: 'Detenido', tone: 'crit' };
  }
  return { label: 'Degradado', tone: 'warn' };
}

export const ItemSelectionTab: React.FC<ItemSelectionTabProps> = ({
  configurableHosts,
  selectedHostId,
  onSelectHostId,
  draftConfig,
  onUpdateItemsConfig,
  onBackToHosts,
}) => {
  const [hostDropdownOpen, setHostDropdownOpen] = useState(false);
  const [hostDropdownSearch, setHostDropdownSearch] = useState('');
  const [onlyServersFilter, setOnlyServersFilter] = useState(false);
  const [itemSearchQuery, setItemSearchQuery] = useState('');
  const [collapsedBlocks, setCollapsedBlocks] = useState<Record<ItemBlockCategory, boolean>>({
    custom: false,
    services: false,
    core: false,
    technical: false,
  });

  // Cache de items obtenidos desde Zabbix API por hostid
  const [itemsByHostCache, setItemsByHostCache] = useState<Record<string, ZabbixItemReading[]>>({});
  const [itemsSourceByHost, setItemsSourceByHost] = useState<
    Record<string, 'zabbix' | 'fallback'>
  >({});
  const [loadingHostId, setLoadingHostId] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Asegura siempre un host seleccionado válido (prioriza servidores si entra directo por Pestaña 3)
  const selectedHost = useMemo(() => {
    if (configurableHosts.length === 0) return null;
    if (selectedHostId) {
      const found = configurableHosts.find((d) => d.id === selectedHostId);
      if (found) return found;
    }
    const firstServer = configurableHosts.find((d) => isServerOrHypervisor(d));
    return firstServer ?? configurableHosts[0];
  }, [configurableHosts, selectedHostId]);

  useEffect(() => {
    if (selectedHost && selectedHost.id !== selectedHostId) {
      onSelectHostId(selectedHost.id);
    }
  }, [selectedHost, selectedHostId, onSelectHostId]);

  // Cierra el selector de host al hacer clic fuera
  useEffect(() => {
    if (!hostDropdownOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setHostDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [hostDropdownOpen]);

  // Carga los items del host seleccionado (real desde Zabbix si hostid numérico, o sintéticos si local)
  const loadItemsForHost = async (host: Device, force = false) => {
    const isNumericId = /^\d+$/.test(host.id);
    if (!isNumericId) {
      setItemsByHostCache((prev) => ({
        ...prev,
        [host.id]: buildSyntheticItemsForDevice(host),
      }));
      setItemsSourceByHost((prev) => ({ ...prev, [host.id]: 'fallback' }));
      return;
    }

    if (!force && itemsByHostCache[host.id]) return;

    setLoadingHostId(host.id);
    try {
      const res = await fetchHostTelemetry(host.id);
      if (res.items && res.items.length > 0) {
        setItemsByHostCache((prev) => ({ ...prev, [host.id]: res.items }));
        setItemsSourceByHost((prev) => ({ ...prev, [host.id]: 'zabbix' }));
      } else {
        setItemsByHostCache((prev) => ({
          ...prev,
          [host.id]: buildSyntheticItemsForDevice(host),
        }));
        setItemsSourceByHost((prev) => ({ ...prev, [host.id]: 'fallback' }));
      }
    } catch {
      setItemsByHostCache((prev) => ({
        ...prev,
        [host.id]: buildSyntheticItemsForDevice(host),
      }));
      setItemsSourceByHost((prev) => ({ ...prev, [host.id]: 'fallback' }));
    } finally {
      setLoadingHostId((curr) => (curr === host.id ? null : curr));
    }
  };

  useEffect(() => {
    if (!selectedHost) return;
    void loadItemsForHost(selectedHost, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedHost?.id]);

  // Hosts filtrados dentro del selector dropdown
  const filteredDropdownHosts = useMemo(() => {
    const q = normalizeText(hostDropdownSearch);
    return configurableHosts
      .filter((dev) => {
        if (onlyServersFilter && !isServerOrHypervisor(dev)) return false;
        if (!q) return true;
        const cls = classifyDevice(dev);
        return (
          normalizeText(dev.name).includes(q) ||
          normalizeText(dev.ip).includes(q) ||
          normalizeText(dev.siteId).includes(q) ||
          (cls.subBadge ? normalizeText(cls.subBadge).includes(q) : false)
        );
      })
      .sort((a, b) => {
        const srvA = isServerOrHypervisor(a) ? 0 : 1;
        const srvB = isServerOrHypervisor(b) ? 0 : 1;
        if (srvA !== srvB) return srvA - srvB;
        return a.name.localeCompare(b.name);
      });
  }, [configurableHosts, hostDropdownSearch, onlyServersFilter]);

  const rawHostItems: ZabbixItemReading[] = useMemo(() => {
    if (!selectedHost) return [];
    return itemsByHostCache[selectedHost.id] ?? buildSyntheticItemsForDevice(selectedHost);
  }, [selectedHost, itemsByHostCache]);

  const hostItemCfg = selectedHost ? draftConfig.itemsConfig?.[selectedHost.id] : undefined;
  const isServerHost = selectedHost ? isServerOrHypervisor(selectedHost) : true;

  // Por defecto ocultamos servicios nativos estándar de Windows en servidores
  const hideNativeWindows =
    hostItemCfg?.hideNativeWindowsServices !== undefined
      ? hostItemCfg.hideNativeWindowsServices
      : true;

  // Clasifica todos los items del host y resuelve su estado activo
  const classifiedItems: ClassifiedZabbixItem[] = useMemo(() => {
    if (!selectedHost) return [];
    return rawHostItems.map((item) => {
      const classification = classifyZabbixItem(item, selectedHost);
      const stableId = getStableItemId(item);
      const defaultEnabled = getDefaultItemEnabled(item, selectedHost);
      const isEnabled = isItemEnabledForHost(draftConfig, selectedHost, item);
      return {
        item,
        stableId,
        classification,
        defaultEnabled,
        isEnabled,
      };
    });
  }, [rawHostItems, selectedHost, draftConfig]);

  const allKnownItemIds = useMemo(
    () => classifiedItems.map((c) => c.stableId),
    [classifiedItems]
  );

  // Agrupación en los 4 bloques
  const blocks = useMemo(() => {
    const q = normalizeText(itemSearchQuery);
    const matchesSearch = (c: ClassifiedZabbixItem) => {
      if (!q) return true;
      return (
        normalizeText(c.item.name).includes(q) ||
        normalizeText(c.item.key).includes(q) ||
        (c.classification.subBadge ? normalizeText(c.classification.subBadge).includes(q) : false)
      );
    };

    const allServices = classifiedItems.filter((c) => c.classification.block === 'services');
    const hiddenNativeCount = hideNativeWindows
      ? allServices.filter((c) => c.classification.isNativeWindowsService).length
      : 0;
    const visibleServices = allServices
      .filter((c) => !hideNativeWindows || !c.classification.isNativeWindowsService)
      .filter(matchesSearch);

    const allCustom = classifiedItems.filter((c) => c.classification.block === 'custom');
    const visibleCustom = allCustom.filter(matchesSearch);

    const allCore = classifiedItems.filter((c) => c.classification.block === 'core');
    const visibleCore = allCore.filter(matchesSearch);

    const allTechnical = classifiedItems.filter((c) => c.classification.block === 'technical');
    const visibleTechnical = allTechnical.filter(matchesSearch);

    return {
      services: { all: allServices, visible: visibleServices, hiddenNativeCount },
      custom: { all: allCustom, visible: visibleCustom },
      core: { all: allCore, visible: visibleCore },
      technical: { all: allTechnical, visible: visibleTechnical },
    };
  }, [classifiedItems, itemSearchQuery, hideNativeWindows]);

  // Estado efectivo del toggle maestro de contadores técnicos
  const technicalCountersActive = useMemo(() => {
    if (blocks.technical.all.length === 0) {
      return hostItemCfg?.technicalCountersEnabled ?? !isServerHost;
    }
    return blocks.technical.all.some((c) => c.isEnabled);
  }, [blocks.technical.all, hostItemCfg?.technicalCountersEnabled, isServerHost]);

  const totalItemsCount = classifiedItems.length;
  const activeItemsCount = classifiedItems.filter((c) => c.isEnabled).length;

  // Mutación inmutable de itemsConfig para el host actual
  const applyItemChanges = (
    mutator: (enabledSet: Set<string>) => void,
    options?: {
      hideNativeWindowsServices?: boolean;
      technicalCountersEnabled?: boolean;
    }
  ) => {
    if (!selectedHost) return;
    const currentEnabled = new Set(
      classifiedItems.filter((c) => c.isEnabled).map((c) => c.stableId)
    );
    mutator(currentEnabled);
    const nextItemsConfig = setHostItemSelection(
      draftConfig.itemsConfig,
      selectedHost.id,
      allKnownItemIds,
      Array.from(currentEnabled),
      {
        hideNativeWindowsServices:
          options?.hideNativeWindowsServices ?? hideNativeWindows,
        technicalCountersEnabled: options?.technicalCountersEnabled,
      }
    );
    onUpdateItemsConfig(nextItemsConfig);
  };

  const handleToggleSingleItem = (entry: ClassifiedZabbixItem) => {
    sound.playClick();
    applyItemChanges((set) => {
      if (set.has(entry.stableId)) set.delete(entry.stableId);
      else set.add(entry.stableId);
    });
  };

  const handleBatchBlockSelection = (entries: ClassifiedZabbixItem[], enable: boolean) => {
    sound.playClick();
    if (entries.length === 0) return;
    applyItemChanges((set) => {
      for (const entry of entries) {
        if (enable) set.add(entry.stableId);
        else set.delete(entry.stableId);
      }
    });
  };

  const handleToggleHideNativeWindows = () => {
    sound.playClick();
    const nextHide = !hideNativeWindows;
    applyItemChanges(
      (set) => {
        if (nextHide) {
          // Al activar el filtro inteligente, oculta y desmarca en bloque los servicios nativos estándar de Windows
          for (const entry of blocks.services.all) {
            if (entry.classification.isNativeWindowsService) {
              set.delete(entry.stableId);
            }
          }
        }
      },
      { hideNativeWindowsServices: nextHide }
    );
  };

  const handleToggleMasterTechnical = () => {
    sound.playClick();
    const nextEnable = !technicalCountersActive;
    applyItemChanges(
      (set) => {
        for (const entry of blocks.technical.all) {
          if (nextEnable) set.add(entry.stableId);
          else set.delete(entry.stableId);
        }
      },
      { technicalCountersEnabled: nextEnable }
    );
  };

  const toggleBlockCollapse = (block: ItemBlockCategory) => {
    sound.playClick();
    setCollapsedBlocks((prev) => ({ ...prev, [block]: !prev[block] }));
  };

  if (configurableHosts.length === 0 || !selectedHost) {
    return (
      <div className="theme-card p-8 text-center space-y-3">
        <Sliders className="w-7 h-7 theme-text-muted mx-auto" />
        <h3 className="text-sm font-bold theme-heading">
          No hay hosts disponibles para configurar items
        </h3>
        <p className="text-xs theme-text-muted max-w-md mx-auto">
          Habilita al menos un sitio y un equipo en las pestañas anteriores para personalizar sus
          items y servicios.
        </p>
        <button
          type="button"
          onClick={onBackToHosts}
          className="theme-btn px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Ir a Selección de Hosts</span>
        </button>
      </div>
    );
  }

  const hostCls = classifyDevice(selectedHost);
  const hostSiteCode = normalizeSiteCode(selectedHost.siteId);
  const isHostLoading = loadingHostId === selectedHost.id;
  const hostSource = itemsSourceByHost[selectedHost.id];

  return (
    <div className="space-y-5">
      {/* Cabecera de Contexto + Selector de Host + Buscador de Items */}
      <div className="theme-card p-5 space-y-4 relative z-30">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onBackToHosts();
                }}
                className="theme-btn px-2.5 py-1 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                title="Volver al listado de hosts por categoría"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Hosts</span>
              </button>

              <Sliders className="w-4 h-4 theme-text-accent" />
              <h2 className="text-base sm:text-lg font-bold theme-heading">
                Selección Granular de Items y Servicios
              </h2>
              <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 theme-pill-accent">
                Fase 3
              </span>
            </div>
            <p className="text-xs theme-text-muted leading-relaxed max-w-2xl">
              Personaliza qué servicios, items custom, telemetría core y contadores técnicos se
              supervisan en el detalle operativo de cada equipo.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start lg:self-auto shrink-0">
            {hostSource && (
              <span
                className={`text-[10px] font-mono px-2 py-1 ${
                  hostSource === 'zabbix'
                    ? 'theme-status-normal'
                    : 'theme-surface-subtle theme-text-muted'
                }`}
              >
                {hostSource === 'zabbix' ? 'Zabbix API Live' : 'Dataset Local'}
              </span>
            )}
            <div className="px-3 py-1.5 text-xs font-mono theme-surface-subtle">
              <span className="theme-text-muted">Activos: </span>
              <strong className="theme-text-accent">{activeItemsCount}</strong>
              <span className="theme-text-muted"> / {totalItemsCount}</span>
            </div>
          </div>
        </div>

        {/* Selector de Host + Buscador de Items en tiempo real */}
        <div className="pt-4 theme-divider-t grid grid-cols-1 lg:grid-cols-[minmax(280px,380px)_1fr] gap-3 items-center">
          {/* Selector desplegable de Host */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setHostDropdownOpen((prev) => !prev);
              }}
              aria-expanded={hostDropdownOpen}
              className="w-full theme-input px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      selectedHost.status === 'critical'
                        ? 'var(--status-crit-text)'
                        : selectedHost.status === 'warning'
                        ? 'var(--status-warn-text)'
                        : 'var(--status-ok-text)',
                  }}
                />
                <div className="min-w-0">
                  <div className="text-xs font-mono font-bold theme-text-primary truncate">
                    {selectedHost.name}
                  </div>
                  <div className="text-[10px] font-mono theme-text-muted truncate">
                    {hostSiteCode} · {selectedHost.ip}
                    {hostCls.subBadge ? ` · ${hostCls.subBadge}` : ''}
                  </div>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 theme-text-muted shrink-0 transition-transform ${
                  hostDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <AnimatePresence>
              {hostDropdownOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.15 }}
                  className="absolute left-0 right-0 mt-2 theme-card-elevated p-2.5 z-50 space-y-2"
                  style={{
                    backgroundColor: 'var(--bg-surface-elevated)',
                    boxShadow: '0 18px 42px rgba(0, 0, 0, 0.6)',
                  }}
                >
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 theme-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={hostDropdownSearch}
                      onChange={(e) => setHostDropdownSearch(e.target.value)}
                      placeholder="Buscar equipo por nombre, IP o sitio..."
                      className="w-full theme-input pl-8 pr-7 py-1.5 text-xs font-mono"
                    />
                    {hostDropdownSearch && (
                      <button
                        type="button"
                        onClick={() => setHostDropdownSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 theme-text-muted hover:theme-text-primary"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 px-1">
                    <button
                      type="button"
                      onClick={() => {
                        sound.playClick();
                        setOnlyServersFilter((prev) => !prev);
                      }}
                      className={`text-[10px] font-mono px-2 py-0.5 cursor-pointer ${
                        onlyServersFilter ? 'theme-pill-accent' : 'theme-btn'
                      }`}
                    >
                      {onlyServersFilter ? 'Solo Servidores (ON)' : 'Filtrar solo Servidores'}
                    </button>
                    <span className="text-[10px] font-mono theme-text-muted">
                      {filteredDropdownHosts.length} equipos
                    </span>
                  </div>

                  <div className="max-h-64 overflow-y-auto space-y-1 pr-1">
                    {filteredDropdownHosts.map((dev) => {
                      const isCurr = dev.id === selectedHost.id;
                      const devCls = classifyDevice(dev);
                      const hasSavedItemCfg = Boolean(draftConfig.itemsConfig?.[dev.id]?.configured);
                      return (
                        <button
                          key={dev.id}
                          type="button"
                          onClick={() => {
                            sound.playClick();
                            onSelectHostId(dev.id);
                            setHostDropdownOpen(false);
                          }}
                          className="w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
                          style={{
                            borderRadius: 'var(--radius-button)',
                            backgroundColor: isCurr ? 'var(--accent-soft)' : 'transparent',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-semibold theme-text-primary truncate">
                              {dev.name}
                            </div>
                            <div className="text-[10px] font-mono theme-text-muted truncate">
                              {normalizeSiteCode(dev.siteId)} · {dev.ip}
                              {devCls.subBadge ? ` · ${devCls.subBadge}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {hasSavedItemCfg && (
                              <span className="text-[9px] font-mono px-1.5 py-0.5 theme-status-normal">
                                Config
                              </span>
                            )}
                            {isCurr && <Check className="w-3.5 h-3.5 theme-text-accent" />}
                          </div>
                        </button>
                      );
                    })}

                    {filteredDropdownHosts.length === 0 && (
                      <div className="py-4 text-center text-xs theme-text-muted">
                        Sin equipos coincidentes.
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Buscador en tiempo real por nombre o key de Zabbix */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 theme-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={itemSearchQuery}
                onChange={(e) => setItemSearchQuery(e.target.value)}
                placeholder="Buscar item por nombre o clave Zabbix (ej. service.info, vfs.file, proc.num, perf_counter, MSSQL)..."
                aria-label="Buscar item por nombre o clave de Zabbix"
                className="w-full theme-input pl-9 pr-8 py-2 text-xs font-mono"
              />
              {itemSearchQuery && (
                <button
                  type="button"
                  onClick={() => setItemSearchQuery('')}
                  aria-label="Limpiar búsqueda de items"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 theme-text-muted hover:theme-text-primary p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/^\d+$/.test(selectedHost.id) && (
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  void loadItemsForHost(selectedHost, true);
                }}
                disabled={isHostLoading}
                className="theme-btn px-2.5 py-2 text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                title="Recargar items reales desde Zabbix"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isHostLoading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Sincronizar</span>
              </button>
            )}
          </div>
        </div>

        {/* Nota contextual según tipo de equipo */}
        {!isServerHost && (
          <div className="px-3 py-2 text-[11px] theme-surface-subtle flex items-center gap-2 theme-text-secondary">
            <Building2 className="w-3.5 h-3.5 theme-text-accent shrink-0" />
            <span>
              En equipos de red, Access Points, Impresoras y UPS las métricas esenciales (ICMP
              Ping, tóner, telemetría eléctrica APC) ya están activas por defecto. Puedes silenciar
              sensores secundarios abajo si lo deseas.
            </span>
          </div>
        )}
      </div>

      {isHostLoading && rawHostItems.length === 0 ? (
        <div className="theme-card p-8 text-center space-y-2">
          <RefreshCw className="w-6 h-6 theme-text-accent animate-spin mx-auto" />
          <p className="text-xs font-mono theme-text-muted">
            Consultando items y servicios de {selectedHost.name} en Zabbix...
          </p>
        </div>
      ) : (
        <div className="space-y-4 relative z-10">
          {/* BLOQUE 2 (Tarjeta Superior Destacada): Items Personalizados y Reglas Específicas */}
          {(blocks.custom.all.length > 0 || isServerHost) && (
            <div
              className="theme-card overflow-hidden"
              style={{
                borderColor: 'var(--accent-border)',
                boxShadow: '0 0 20px var(--accent-soft)',
              }}
            >
              <div
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 theme-divider-b"
                style={{
                  background:
                    'linear-gradient(90deg, var(--accent-soft) 0%, var(--bg-surface-subtle) 100%)',
                }}
              >
                <button
                  type="button"
                  onClick={() => toggleBlockCollapse('custom')}
                  className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer focus:outline-none"
                >
                  <span
                    className="w-7 h-7 shrink-0 flex items-center justify-center theme-pill-accent"
                    style={{ borderRadius: 'var(--radius-button)' }}
                  >
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold theme-heading">
                        Items Personalizados y Reglas Específicas
                      </h3>
                      <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 theme-pill-accent">
                        Custom / Específico
                      </span>
                      <span className="text-[11px] font-mono px-2 py-0.5 theme-status-normal">
                        {blocks.custom.all.filter((c) => c.isEnabled).length} /{' '}
                        {blocks.custom.all.length} activos
                      </span>
                    </div>
                    <p className="text-[11px] theme-text-muted">
                      Alta prioridad: chequeos de archivos/carpetas (<code>vfs.file.*</code>,{' '}
                      <code>vfs.dir.*</code>), procesos en memoria (<code>proc.num</code>),
                      puertos/URLs (<code>net.tcp.port</code>, <code>web.test</code>) e items
                      manuales.
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {blocks.custom.visible.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleBatchBlockSelection(blocks.custom.visible, true)}
                        className="theme-btn px-2.5 py-1 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCheck className="w-3 h-3 theme-text-accent" />
                        <span>Seleccionar visibles</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBatchBlockSelection(blocks.custom.visible, false)}
                        className="theme-btn px-2.5 py-1 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Square className="w-3 h-3 theme-text-muted" />
                        <span>Deseleccionar visibles</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleBlockCollapse('custom')}
                    className="p-1.5 theme-btn cursor-pointer"
                    aria-label="Colapsar bloque de items personalizados"
                  >
                    {collapsedBlocks.custom ? (
                      <ChevronRight className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {!collapsedBlocks.custom && (
                <div className="divide-y" style={{ borderColor: 'var(--border-divider)' }}>
                  {blocks.custom.visible.length > 0 ? (
                    blocks.custom.visible.map((entry) => (
                      <ItemCheckboxRow
                        key={entry.stableId}
                        entry={entry}
                        onToggle={() => handleToggleSingleItem(entry)}
                        highlightBadge="Custom / Específico"
                      />
                    ))
                  ) : (
                    <div className="px-4 py-4 text-xs theme-text-muted font-mono">
                      {itemSearchQuery
                        ? 'Ningún item personalizado coincide con la búsqueda actual.'
                        : 'Este host no reporta items personalizados (vfs.file, proc.num, net.tcp.port, web.test) en Zabbix.'}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* BLOQUE 1: Servicios Críticos y Aplicaciones */}
          {(blocks.services.all.length > 0 || isServerHost) && (
            <div className="theme-card overflow-hidden">
              <div
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 theme-divider-b"
                style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
              >
                <button
                  type="button"
                  onClick={() => toggleBlockCollapse('services')}
                  className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer focus:outline-none"
                >
                  <span
                    className="w-7 h-7 shrink-0 flex items-center justify-center theme-pill-accent"
                    style={{ borderRadius: 'var(--radius-button)' }}
                  >
                    <Activity className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold theme-heading">
                        Servicios Críticos y Aplicaciones
                      </h3>
                      <span className="text-[11px] font-mono px-2 py-0.5 theme-status-normal">
                        {blocks.services.all.filter((c) => c.isEnabled).length} /{' '}
                        {blocks.services.all.length} supervisados
                      </span>
                      {blocks.services.hiddenNativeCount > 0 && (
                        <span className="text-[10px] font-mono px-2 py-0.5 theme-surface-subtle theme-text-muted">
                          {blocks.services.hiddenNativeCount} nativos Windows ocultos
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] theme-text-muted">
                      Servicios descubiertos por Zabbix (<code>service.info</code>). Los marcados
                      alimentan la tarjeta &ldquo;Servicios Críticos Supervisados&rdquo; del modal.
                    </p>
                  </div>
                </button>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {/* Filtro inteligente incorporado */}
                  <button
                    type="button"
                    onClick={handleToggleHideNativeWindows}
                    className={`px-2.5 py-1 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                      hideNativeWindows ? 'theme-pill-accent font-semibold' : 'theme-btn'
                    }`}
                    title="Ocultar y desmarcar servicios genéricos de Windows (DHCP Client, DNS Client, BFE, DiagTrack, Cifrado, etc.)"
                  >
                    {hideNativeWindows ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                    <span>Ocultar servicios nativos estándar de Windows</span>
                  </button>

                  {blocks.services.visible.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleBatchBlockSelection(blocks.services.visible, true)}
                        className="theme-btn px-2.5 py-1 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCheck className="w-3 h-3 theme-text-accent" />
                        <span>Seleccionar visibles</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBatchBlockSelection(blocks.services.visible, false)}
                        className="theme-btn px-2.5 py-1 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Square className="w-3 h-3 theme-text-muted" />
                        <span>Deseleccionar visibles</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleBlockCollapse('services')}
                    className="p-1.5 theme-btn cursor-pointer"
                    aria-label="Colapsar bloque de servicios"
                  >
                    {collapsedBlocks.services ? (
                      <ChevronRight className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {!collapsedBlocks.services && (
                <div className="divide-y" style={{ borderColor: 'var(--border-divider)' }}>
                  {blocks.services.visible.length > 0 ? (
                    blocks.services.visible.map((entry) => {
                      const stateInfo = formatServiceState(entry.item);
                      return (
                        <ItemCheckboxRow
                          key={entry.stableId}
                          entry={entry}
                          displayTitle={formatServiceDisplayName(entry.item)}
                          onToggle={() => handleToggleSingleItem(entry)}
                          rightExtra={
                            <span
                              className={`text-[10px] font-mono px-2 py-0.5 ${
                                stateInfo.tone === 'ok'
                                  ? 'theme-status-normal'
                                  : stateInfo.tone === 'crit'
                                  ? 'theme-status-critical'
                                  : 'theme-status-warning'
                              }`}
                            >
                              {stateInfo.label}
                            </span>
                          }
                        />
                      );
                    })
                  ) : (
                    <div className="px-4 py-4 text-xs theme-text-muted font-mono">
                      {blocks.services.all.length > 0
                        ? 'Todos los servicios restantes están ocultos por el filtro de búsqueda o de servicios nativos de Windows.'
                        : 'Sin servicios individuales (service.info) descubiertos en este host.'}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* BLOQUE 3: Telemetría Core */}
          <div className="theme-card overflow-hidden">
            <div
              className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 theme-divider-b"
              style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
            >
              <button
                type="button"
                onClick={() => toggleBlockCollapse('core')}
                className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer focus:outline-none"
              >
                <span
                  className="w-7 h-7 shrink-0 flex items-center justify-center theme-pill-accent"
                  style={{ borderRadius: 'var(--radius-button)' }}
                >
                  {isServerHost ? <HardDrive className="w-4 h-4" /> : <Server className="w-4 h-4" />}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold theme-heading">
                      Telemetría Core (CPU, RAM, Discos y Red)
                    </h3>
                    <span className="text-[11px] font-mono px-2 py-0.5 theme-status-normal">
                      {blocks.core.all.filter((c) => c.isEnabled).length} /{' '}
                      {blocks.core.all.length} activos
                    </span>
                  </div>
                  <p className="text-[11px] theme-text-muted">
                    {isServerHost
                      ? 'Particiones (vfs.fs.*), CPU, memoria RAM, latencia ICMP y tráfico base. Activos por defecto para gráficos y almacenamiento.'
                      : 'Métricas esenciales operativas (ICMP Ping/Loss, interfaces, niveles de tóner o telemetría eléctrica SNMP).'}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-2 shrink-0">
                {blocks.core.visible.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleBatchBlockSelection(blocks.core.visible, true)}
                      className="theme-btn px-2.5 py-1 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCheck className="w-3 h-3 theme-text-accent" />
                      <span>Seleccionar visibles</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBatchBlockSelection(blocks.core.visible, false)}
                      className="theme-btn px-2.5 py-1 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Square className="w-3 h-3 theme-text-muted" />
                      <span>Deseleccionar visibles</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => toggleBlockCollapse('core')}
                  className="p-1.5 theme-btn cursor-pointer"
                  aria-label="Colapsar bloque de telemetría core"
                >
                  {collapsedBlocks.core ? (
                    <ChevronRight className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {!collapsedBlocks.core && (
              <div className="divide-y" style={{ borderColor: 'var(--border-divider)' }}>
                {blocks.core.visible.length > 0 ? (
                  blocks.core.visible.map((entry) => (
                    <ItemCheckboxRow
                      key={entry.stableId}
                      entry={entry}
                      onToggle={() => handleToggleSingleItem(entry)}
                    />
                  ))
                ) : (
                  <div className="px-4 py-4 text-xs theme-text-muted font-mono">
                    Sin items de telemetría core coincidentes con la búsqueda actual.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* BLOQUE 4: Contadores Técnicos y Sensores Secundarios */}
          <div className="theme-card overflow-hidden">
            <div
              className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 theme-divider-b"
              style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
            >
              <button
                type="button"
                onClick={() => toggleBlockCollapse('technical')}
                className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer focus:outline-none"
              >
                <span
                  className="w-7 h-7 shrink-0 flex items-center justify-center theme-surface-subtle"
                  style={{ borderRadius: 'var(--radius-button)' }}
                >
                  <Wrench className="w-4 h-4 theme-text-muted" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold theme-heading">
                      Contadores Técnicos y Sensores Secundarios
                    </h3>
                    <span
                      className={`text-[11px] font-mono px-2 py-0.5 ${
                        blocks.technical.all.filter((c) => c.isEnabled).length > 0
                          ? 'theme-status-warning'
                          : 'theme-surface-subtle theme-text-muted'
                      }`}
                    >
                      {blocks.technical.all.filter((c) => c.isEnabled).length} /{' '}
                      {blocks.technical.all.length} activos
                    </span>
                  </div>
                  <p className="text-[11px] theme-text-muted">
                    Contadores avanzados (<code>perf_counter</code>, colas de disco{' '}
                    <code>\PhysicalDisk</code>, errores SNMP o cartuchos secundarios de batería).{' '}
                    {isServerHost
                      ? 'Desmarcados por defecto en servidores para evitar ruido.'
                      : 'Puedes silenciar sensores secundarios puntuales.'}
                  </p>
                </div>
              </button>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {/* Toggle Maestro de Contadores Técnicos */}
                <button
                  type="button"
                  onClick={handleToggleMasterTechnical}
                  disabled={blocks.technical.all.length === 0}
                  className={`px-3 py-1 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    technicalCountersActive ? 'theme-status-warning font-semibold' : 'theme-btn'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>
                    {technicalCountersActive
                      ? 'Desactivar contadores técnicos de bajo nivel'
                      : 'Activar contadores técnicos de bajo nivel'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleBlockCollapse('technical')}
                  className="p-1.5 theme-btn cursor-pointer"
                  aria-label="Colapsar bloque de contadores técnicos"
                >
                  {collapsedBlocks.technical ? (
                    <ChevronRight className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {!collapsedBlocks.technical && (
              <div className="divide-y" style={{ borderColor: 'var(--border-divider)' }}>
                {blocks.technical.visible.length > 0 ? (
                  blocks.technical.visible.map((entry) => (
                    <ItemCheckboxRow
                      key={entry.stableId}
                      entry={entry}
                      onToggle={() => handleToggleSingleItem(entry)}
                    />
                  ))
                ) : (
                  <div className="px-4 py-4 text-xs theme-text-muted font-mono">
                    {blocks.technical.all.length === 0
                      ? 'No se detectaron contadores técnicos de bajo nivel ni sensores secundarios en este host.'
                      : 'Sin contadores técnicos coincidentes con la búsqueda actual.'}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface ItemCheckboxRowProps {
  entry: ClassifiedZabbixItem;
  displayTitle?: string;
  highlightBadge?: string;
  rightExtra?: React.ReactNode;
  onToggle: () => void;
}

const ItemCheckboxRow: React.FC<ItemCheckboxRowProps> = ({
  entry,
  displayTitle,
  highlightBadge,
  rightExtra,
  onToggle,
}) => {
  const { item, classification, isEnabled } = entry;
  const title = displayTitle ?? item.name;

  return (
    <div
      className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors"
      style={{
        backgroundColor: isEnabled ? 'transparent' : 'rgba(0, 0, 0, 0.16)',
        borderColor: 'var(--border-divider)',
        opacity: isEnabled ? 1 : 0.65,
      }}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <button
          type="button"
          role="checkbox"
          aria-checked={isEnabled}
          aria-label={`Activar o silenciar ${title}`}
          onClick={onToggle}
          className="mt-0.5 sm:mt-0 w-4 h-4 rounded-[4px] shrink-0 flex items-center justify-center transition-colors cursor-pointer"
          style={{
            backgroundColor: isEnabled ? 'var(--accent-primary)' : 'var(--bg-input)',
            borderWidth: '1px',
            borderStyle: 'solid',
            borderColor: isEnabled ? 'var(--accent-primary)' : 'var(--border-color)',
            color: 'var(--text-on-accent)',
          }}
        >
          {isEnabled && <Check className="w-3 h-3 stroke-[3]" />}
        </button>

        <button
          type="button"
          onClick={onToggle}
          className="min-w-0 text-left cursor-pointer focus:outline-none"
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold theme-text-primary truncate max-w-full">
              {title}
            </span>
            {highlightBadge && (
              <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 theme-pill-accent">
                {highlightBadge}
              </span>
            )}
            {classification.subBadge && classification.subBadge !== highlightBadge && (
              <span className="text-[9px] font-mono px-1.5 py-0.5 theme-surface-subtle theme-text-muted">
                {classification.subBadge}
              </span>
            )}
          </div>
          <div className="text-[10px] font-mono theme-text-muted truncate">{item.key}</div>
        </button>
      </div>

      <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
        {rightExtra}
        <span className="text-[11px] font-mono theme-text-accent font-semibold">
          {item.value}
          {item.units ? ` ${item.units}` : ''}
        </span>
      </div>
    </div>
  );
};
