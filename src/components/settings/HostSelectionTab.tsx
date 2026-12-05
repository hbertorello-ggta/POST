import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BatteryCharging,
  Building2,
  Camera,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Cpu,
  Filter,
  Layers,
  Minus,
  Network,
  Printer,
  Search,
  Server,
  Square,
  Wifi,
  X,
} from 'lucide-react';
import {
  Device,
  MonitoringConfig,
  SiteCatalogEntry,
} from '../../types/monitoring';
import { normalizeSiteCode } from '../../constants/sitesDictionary';
import {
  HOST_CATEGORIES,
  HostCategoryId,
  HostClassificationResult,
  classifyDevice,
} from '../../lib/hostClassification';
import { isHostEnabled, setSiteHostSelection } from '../../lib/monitoringConfig';
import { sound } from '../../lib/audio';

interface HostSelectionTabProps {
  enabledSiteEntries: SiteCatalogEntry[];
  allDevices: Device[];
  draftConfig: MonitoringConfig;
  selectedCategoryFilter?: HostCategoryId | 'all';
  onClearCategoryFilter?: () => void;
  onUpdateHostsConfig: (nextHostsConfig: MonitoringConfig['hostsConfig']) => void;
  onRequestConfigureItems: (device: Device) => void;
}

interface ClassifiedHostRow {
  device: Device;
  siteCode: string;
  siteName: string;
  classification: HostClassificationResult;
  isEnabled: boolean;
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function getCategoryIcon(categoryId: HostCategoryId): React.ReactNode {
  const cls = 'w-4 h-4 theme-text-accent';
  switch (categoryId) {
    case 'servers':
      return <Server className={cls} />;
    case 'esxi':
      return <Layers className={cls} />;
    case 'network':
      return <Network className={cls} />;
    case 'access_point':
      return <Wifi className={cls} />;
    case 'printers':
      return <Printer className={cls} />;
    case 'ups':
      return <BatteryCharging className={cls} />;
    case 'cctv':
      return <Camera className={cls} />;
    case 'other':
    default:
      return <Cpu className={cls} />;
  }
}

export const HostSelectionTab: React.FC<HostSelectionTabProps> = ({
  enabledSiteEntries,
  allDevices,
  draftConfig,
  selectedCategoryFilter = 'all',
  onClearCategoryFilter,
  onUpdateHostsConfig,
  onRequestConfigureItems,
}) => {
  // Lista vacía = "Todos los sitios habilitados"
  const [selectedSiteCodes, setSelectedSiteCodes] = useState<string[]>([]);
  const [siteDropdownOpen, setSiteDropdownOpen] = useState(false);
  const [siteFilterSearch, setSiteFilterSearch] = useState('');
  const [hostSearchQuery, setHostSearchQuery] = useState('');
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const dropdownRef = useRef<HTMLDivElement>(null);

  const enabledSiteSet = useMemo(
    () => new Set(enabledSiteEntries.map((s) => normalizeSiteCode(s.code))),
    [enabledSiteEntries]
  );

  const siteNameByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of enabledSiteEntries) {
      map.set(normalizeSiteCode(s.code), s.name);
    }
    return map;
  }, [enabledSiteEntries]);

  // Limpia filtros si un sitio fue deshabilitado en Fase 1
  useEffect(() => {
    setSelectedSiteCodes((prev) => prev.filter((code) => enabledSiteSet.has(code)));
  }, [enabledSiteSet]);

  // Cierra el dropdown al hacer click fuera
  useEffect(() => {
    if (!siteDropdownOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setSiteDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [siteDropdownOpen]);

  // Todos los hosts que pertenecen a los sitios habilitados en Fase 1
  const hostsInEnabledSites = useMemo(
    () =>
      allDevices.filter((d) => enabledSiteSet.has(normalizeSiteCode(d.siteId))),
    [allDevices, enabledSiteSet]
  );

  // Mapa de IDs por sitio (para actualizar hostsConfig[siteCode] preservando orden)
  const hostIdsBySite = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const d of hostsInEnabledSites) {
      const code = normalizeSiteCode(d.siteId);
      const list = map.get(code) ?? [];
      list.push(d.id);
      map.set(code, list);
    }
    return map;
  }, [hostsInEnabledSites]);

  // Sitios visibles dentro del dropdown según su propio buscador
  const filteredDropdownSites = useMemo(() => {
    const q = normalizeSearch(siteFilterSearch);
    if (!q) return enabledSiteEntries;
    return enabledSiteEntries.filter(
      (s) =>
        normalizeSearch(s.code).includes(q) ||
        normalizeSearch(s.name).includes(q)
    );
  }, [enabledSiteEntries, siteFilterSearch]);

  const activeSiteFilterSet = useMemo(() => {
    if (selectedSiteCodes.length === 0) return enabledSiteSet;
    return new Set(selectedSiteCodes);
  }, [selectedSiteCodes, enabledSiteSet]);

  // Hosts filtrados por sitio(s) + buscador de hostname/IP
  const filteredHosts: ClassifiedHostRow[] = useMemo(() => {
    const q = normalizeSearch(hostSearchQuery);

    return hostsInEnabledSites
      .filter((device) => {
        const siteCode = normalizeSiteCode(device.siteId);
        if (!activeSiteFilterSet.has(siteCode)) return false;

        if (!q) return true;
        const classification = classifyDevice(device);
        return (
          normalizeSearch(device.name).includes(q) ||
          normalizeSearch(device.ip).includes(q) ||
          normalizeSearch(device.model).includes(q) ||
          normalizeSearch(siteCode).includes(q) ||
          (classification.subBadge
            ? normalizeSearch(classification.subBadge).includes(q)
            : false)
        );
      })
      .map((device) => {
        const siteCode = normalizeSiteCode(device.siteId);
        return {
          device,
          siteCode,
          siteName: siteNameByCode.get(siteCode) ?? siteCode,
          classification: classifyDevice(device),
          isEnabled: isHostEnabled(draftConfig, device),
        };
      });
  }, [hostsInEnabledSites, activeSiteFilterSet, hostSearchQuery, siteNameByCode, draftConfig]);

  // Agrupación por las 8 categorías oficiales
  const groupedCategories = useMemo(() => {
    const buckets = new Map<HostCategoryId, ClassifiedHostRow[]>();
    for (const cat of HOST_CATEGORIES) {
      buckets.set(cat.id, []);
    }

    for (const row of filteredHosts) {
      const list = buckets.get(row.classification.categoryId);
      if (list) list.push(row);
    }

    // Ordena dentro de cada categoría: prioridad (WMS primero), luego sitio, luego nombre
    for (const [, list] of buckets) {
      list.sort((a, b) => {
        if (a.classification.priorityOrder !== b.classification.priorityOrder) {
          return a.classification.priorityOrder - b.classification.priorityOrder;
        }
        if (a.siteCode !== b.siteCode) {
          return a.siteCode.localeCompare(b.siteCode);
        }
        return a.device.name.localeCompare(b.device.name);
      });
    }

    return HOST_CATEGORIES.map((cat) => {
      const rows = buckets.get(cat.id) ?? [];
      const enabledCount = rows.filter((r) => r.isEnabled).length;
      return {
        category: cat,
        rows,
        enabledCount,
      };
    }).filter((group) => {
      if (group.rows.length === 0) return false;
      if (selectedCategoryFilter !== 'all' && group.category.id !== selectedCategoryFilter) {
        return false;
      }
      return true;
    });
  }, [filteredHosts, selectedCategoryFilter]);

  const activeCategoryLabel = useMemo(() => {
    if (selectedCategoryFilter === 'all') return null;
    return HOST_CATEGORIES.find((c) => c.id === selectedCategoryFilter)?.label ?? null;
  }, [selectedCategoryFilter]);

  const visibleRowsInView = useMemo(
    () => groupedCategories.flatMap((g) => g.rows),
    [groupedCategories]
  );

  const visibleTotalCount = visibleRowsInView.length;
  const visibleSelectedCount = visibleRowsInView.filter((r) => r.isEnabled).length;
  const totalEnabledInActiveSites = hostsInEnabledSites.filter((d) =>
    isHostEnabled(draftConfig, d)
  ).length;

  const applyBatchSelection = (targetRows: ClassifiedHostRow[], enable: boolean) => {
    sound.playClick();
    if (targetRows.length === 0) return;

    // Agrupa cambios por sitio para actualizar hostsConfig[siteCode] de una sola vez
    const idsBySiteToToggle = new Map<string, Set<string>>();
    for (const row of targetRows) {
      const set = idsBySiteToToggle.get(row.siteCode) ?? new Set<string>();
      set.add(row.device.id);
      idsBySiteToToggle.set(row.siteCode, set);
    }

    let nextHostsConfig = { ...draftConfig.hostsConfig };
    for (const [siteCode, targetIds] of idsBySiteToToggle) {
      const allSiteIds = hostIdsBySite.get(siteCode) ?? [];
      const currentlyEnabled = allSiteIds.filter((id) => {
        const dev = hostsInEnabledSites.find((d) => d.id === id);
        return dev ? isHostEnabled(draftConfig, dev) : false;
      });
      const nextSet = new Set(currentlyEnabled);
      for (const id of targetIds) {
        if (enable) nextSet.add(id);
        else nextSet.delete(id);
      }
      nextHostsConfig = setSiteHostSelection(
        nextHostsConfig,
        siteCode,
        allSiteIds,
        Array.from(nextSet)
      );
    }

    onUpdateHostsConfig(nextHostsConfig);
  };

  const handleToggleSingleHost = (row: ClassifiedHostRow) => {
    applyBatchSelection([row], !row.isEnabled);
  };

  const handleToggleCategory = (rows: ClassifiedHostRow[], allSelected: boolean) => {
    applyBatchSelection(rows, !allSelected);
  };

  const handleToggleSiteFilter = (siteCode: string) => {
    sound.playClick();
    const norm = normalizeSiteCode(siteCode);
    setSelectedSiteCodes((prev) =>
      prev.includes(norm) ? prev.filter((c) => c !== norm) : [...prev, norm]
    );
  };

  const handleToggleCollapse = (categoryId: HostCategoryId) => {
    sound.playClick();
    setCollapsedCategories((prev) => ({
      ...prev,
      [categoryId]: !prev[categoryId],
    }));
  };

  if (enabledSiteEntries.length === 0) {
    return (
      <div className="theme-card p-8 text-center space-y-2">
        <Building2 className="w-7 h-7 theme-text-muted mx-auto" />
        <h3 className="text-sm font-bold theme-heading">
          No hay sitios habilitados para configurar hosts
        </h3>
        <p className="text-xs theme-text-muted max-w-md mx-auto">
          Activa al menos un sitio en la pestaña{' '}
          <strong className="theme-text-secondary">1. Selección de Sitios</strong> para listar y
          seleccionar sus hosts por categoría.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Filtro Superior de Sitios + Buscador de Hosts + Acciones Rápidas */}
      <div className="theme-card p-5 space-y-4 relative z-30">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Layers className="w-4 h-4 theme-text-accent" />
              <h2 className="text-base sm:text-lg font-bold theme-heading">
                Selección de Hosts por Categoría
              </h2>
              <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 theme-pill-accent">
                Clasificación por Tags
              </span>
            </div>
            <p className="text-xs theme-text-muted leading-relaxed max-w-2xl">
              Filtra por sitio habilitado y selecciona qué equipos formarán parte del monitoreo
              operativo. Las categorías se resuelven automáticamente según los tags de Zabbix.
            </p>
          </div>

          <div className="px-3 py-1.5 text-xs font-mono theme-surface-subtle shrink-0 self-start">
            <span className="theme-text-muted">Total habilitados: </span>
            <strong className="theme-text-primary">{totalEnabledInActiveSites}</strong>
            <span className="theme-text-muted"> / {hostsInEnabledSites.length}</span>
          </div>
        </div>

        {/* Barra de Filtro de Sitios (Control de Caos Visual) */}
        <div className="pt-4 theme-divider-t space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider theme-text-muted flex items-center gap-1.5 mr-1">
              <Filter className="w-3.5 h-3.5 theme-text-accent" />
              Sitios:
            </span>

            {/* Botón "Todos los sitios habilitados" */}
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setSelectedSiteCodes([]);
              }}
              className={`px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                selectedSiteCodes.length === 0 ? 'theme-btn-accent font-semibold' : 'theme-btn'
              }`}
            >
              Todos los sitios habilitados ({enabledSiteEntries.length})
            </button>

            {/* Dropdown buscable para seleccionar uno o varios sitios específicos */}
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  setSiteDropdownOpen((prev) => !prev);
                }}
                aria-expanded={siteDropdownOpen}
                className={`px-3 py-1.5 text-xs font-medium inline-flex items-center gap-2 cursor-pointer ${
                  selectedSiteCodes.length > 0 ? 'theme-pill-accent font-semibold' : 'theme-btn'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>
                  {selectedSiteCodes.length > 0
                    ? `${selectedSiteCodes.length} ${
                        selectedSiteCodes.length === 1 ? 'sitio filtrado' : 'sitios filtrados'
                      }`
                    : 'Filtrar sitios específicos'}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    siteDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <AnimatePresence>
                {siteDropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    transition={{ duration: 0.15 }}
                    className="absolute left-0 mt-2 w-72 sm:w-80 theme-card-elevated p-2.5 z-50 space-y-2"
                    style={{
                      backgroundColor: 'var(--bg-surface-elevated)',
                      boxShadow: '0 18px 42px rgba(0, 0, 0, 0.55)',
                    }}
                  >
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 theme-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={siteFilterSearch}
                        onChange={(e) => setSiteFilterSearch(e.target.value)}
                        placeholder="Buscar sitio habilitado (ej. CAP, Pilar)..."
                        className="w-full theme-input pl-8 pr-7 py-1.5 text-xs font-mono"
                      />
                      {siteFilterSearch && (
                        <button
                          type="button"
                          onClick={() => setSiteFilterSearch('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 theme-text-muted hover:theme-text-primary"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <div className="max-h-60 overflow-y-auto space-y-1 pr-1">
                      {filteredDropdownSites.map((site) => {
                        const isPicked = selectedSiteCodes.includes(site.code);
                        const siteCount = hostIdsBySite.get(site.code)?.length ?? 0;

                        return (
                          <button
                            key={site.code}
                            type="button"
                            onClick={() => handleToggleSiteFilter(site.code)}
                            className="w-full text-left px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
                            style={{
                              borderRadius: 'var(--radius-button)',
                              backgroundColor: isPicked ? 'var(--accent-soft)' : 'transparent',
                            }}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-3.5 h-3.5 rounded-[3px] flex items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: isPicked
                                    ? 'var(--accent-primary)'
                                    : 'var(--bg-input)',
                                  border: '1px solid var(--border-color)',
                                  color: 'var(--text-on-accent)',
                                }}
                              >
                                {isPicked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </span>
                              <span className="font-mono font-bold theme-text-accent shrink-0">
                                {site.code}
                              </span>
                              <span className="theme-text-primary truncate">- {site.name}</span>
                            </div>
                            <span className="text-[10px] font-mono theme-text-muted shrink-0">
                              {siteCount}h
                            </span>
                          </button>
                        );
                      })}

                      {filteredDropdownSites.length === 0 && (
                        <div className="py-4 text-center text-xs theme-text-muted">
                          Sin sitios coincidentes.
                        </div>
                      )}
                    </div>

                    {selectedSiteCodes.length > 0 && (
                      <div className="pt-2 theme-divider-t flex justify-between items-center text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            sound.playClick();
                            setSelectedSiteCodes([]);
                          }}
                          className="theme-text-accent hover:underline font-medium"
                        >
                          Ver todos los sitios
                        </button>
                        <button
                          type="button"
                          onClick={() => setSiteDropdownOpen(false)}
                          className="theme-btn px-2 py-0.5 text-[11px]"
                        >
                          Listo
                        </button>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Chips de sitios específicos seleccionados */}
            {selectedSiteCodes.map((code) => (
              <span
                key={code}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono theme-pill-accent"
              >
                <span>
                  {code} - {siteNameByCode.get(code) ?? code}
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleSiteFilter(code)}
                  aria-label={`Quitar filtro ${code}`}
                  className="hover:opacity-75"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            {/* Chip de sub-categoría seleccionada desde el árbol lateral */}
            {activeCategoryLabel && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono theme-status-normal">
                <span>Categoría: {activeCategoryLabel}</span>
                {onClearCategoryFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      onClearCategoryFilter();
                    }}
                    aria-label="Mostrar todas las categorías"
                    className="hover:opacity-75 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            )}
          </div>

          {/* Buscador general de Hosts + Acciones rápidas globales */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 theme-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={hostSearchQuery}
                onChange={(e) => setHostSearchQuery(e.target.value)}
                placeholder="Buscar host por hostname, IP o etiqueta (ej. SRV-CAP, 10.20., WMS, Linux)..."
                aria-label="Buscar host por nombre o IP"
                className="w-full theme-input pl-9 pr-8 py-2 text-xs font-mono"
              />
              {hostSearchQuery && (
                <button
                  type="button"
                  onClick={() => setHostSearchQuery('')}
                  aria-label="Limpiar búsqueda de hosts"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 theme-text-muted hover:theme-text-primary p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => applyBatchSelection(visibleRowsInView, true)}
                disabled={visibleTotalCount === 0 || visibleSelectedCount === visibleTotalCount}
                className="theme-btn px-3 py-2 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5 theme-text-accent" />
                <span>Seleccionar visibles</span>
              </button>

              <button
                type="button"
                onClick={() => applyBatchSelection(visibleRowsInView, false)}
                disabled={visibleSelectedCount === 0}
                className="theme-btn px-3 py-2 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 theme-text-muted" />
                <span>Deseleccionar visibles</span>
              </button>

              <div className="px-3 py-2 text-xs font-mono theme-surface-subtle">
                <span className="theme-text-secondary">
                  Visibles:{' '}
                  <strong className="theme-text-primary">{visibleSelectedCount}</strong> /{' '}
                  <strong className="theme-text-primary">{visibleTotalCount}</strong>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Cuadros Colapsables por Categoría de Infraestructura */}
      {groupedCategories.length > 0 ? (
        <div className="space-y-3.5 relative z-10">
          {groupedCategories.map(({ category, rows, enabledCount }) => {
            const isCollapsed = Boolean(collapsedCategories[category.id]);
            const allSelected = enabledCount === rows.length && rows.length > 0;
            const someSelected = enabledCount > 0 && enabledCount < rows.length;

            return (
              <div key={category.id} className="theme-card overflow-hidden">
                {/* Encabezado del Cuadro de Categoría */}
                <div
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 theme-divider-b"
                  style={{ backgroundColor: 'var(--bg-surface-subtle)' }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Checkbox maestro de categoría */}
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={allSelected ? true : someSelected ? 'mixed' : false}
                      aria-label={`Seleccionar o deseleccionar toda la categoría ${category.label}`}
                      title={
                        allSelected
                          ? `Deseleccionar toda la categoría (${rows.length})`
                          : `Seleccionar toda la categoría (${rows.length})`
                      }
                      onClick={() => handleToggleCategory(rows, allSelected)}
                      className="w-4 h-4 rounded-[4px] shrink-0 flex items-center justify-center transition-colors cursor-pointer"
                      style={{
                        backgroundColor:
                          allSelected || someSelected
                            ? 'var(--accent-primary)'
                            : 'var(--bg-input)',
                        borderWidth: '1px',
                        borderStyle: 'solid',
                        borderColor:
                          allSelected || someSelected
                            ? 'var(--accent-primary)'
                            : 'var(--border-color)',
                        color: 'var(--text-on-accent)',
                      }}
                    >
                      {allSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      {someSelected && <Minus className="w-3 h-3 stroke-[3]" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleCollapse(category.id)}
                      className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer focus:outline-none"
                    >
                      <span
                        className="w-7 h-7 shrink-0 flex items-center justify-center theme-pill-accent"
                        style={{ borderRadius: 'var(--radius-button)' }}
                      >
                        {getCategoryIcon(category.id)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-bold theme-heading truncate">
                            {category.label}
                          </h3>
                          <span
                            className={`text-[11px] font-mono px-2 py-0.5 ${
                              enabledCount > 0
                                ? 'theme-status-normal'
                                : 'theme-surface-subtle theme-text-muted'
                            }`}
                          >
                            {enabledCount} / {rows.length} activos
                          </span>
                        </div>
                        <p className="text-[11px] theme-text-muted truncate">
                          {category.description}
                        </p>
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleCategory(rows, allSelected)}
                      className="text-[11px] font-medium theme-btn px-2.5 py-1 hidden sm:inline-flex items-center gap-1 cursor-pointer"
                    >
                      {allSelected ? 'Deseleccionar categoría' : 'Seleccionar categoría'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleCollapse(category.id)}
                      aria-label={isCollapsed ? 'Expandir categoría' : 'Colapsar categoría'}
                      className="p-1.5 theme-btn cursor-pointer"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Lista de Hosts dentro de la categoría */}
                {!isCollapsed && (
                  <div className="divide-y" style={{ borderColor: 'var(--border-divider)' }}>
                    {rows.map((row) => {
                      const { device, siteCode, siteName, classification, isEnabled } = row;
                      const isWms = classification.subBadgeTone === 'wms';

                      return (
                        <div
                          key={device.id}
                          className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors"
                          style={{
                            backgroundColor: isEnabled
                              ? 'transparent'
                              : 'rgba(0, 0, 0, 0.14)',
                            borderColor: 'var(--border-divider)',
                            opacity: isEnabled ? 1 : 0.68,
                          }}
                        >
                          {/* Zona izquierda: Checkbox + Hostname + IP + Badges */}
                          <div className="flex items-center gap-3 min-w-0 flex-wrap sm:flex-nowrap">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={isEnabled}
                              aria-label={`Habilitar monitoreo de ${device.name}`}
                              onClick={() => handleToggleSingleHost(row)}
                              className="w-4 h-4 rounded-[4px] shrink-0 flex items-center justify-center transition-colors cursor-pointer"
                              style={{
                                backgroundColor: isEnabled
                                  ? 'var(--accent-primary)'
                                  : 'var(--bg-input)',
                                borderWidth: '1px',
                                borderStyle: 'solid',
                                borderColor: isEnabled
                                  ? 'var(--accent-primary)'
                                  : 'var(--border-color)',
                                color: 'var(--text-on-accent)',
                              }}
                            >
                              {isEnabled && <Check className="w-3 h-3 stroke-[3]" />}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleSingleHost(row)}
                              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer focus:outline-none"
                            >
                              {/* Dot de estado */}
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                title={`Estado actual: ${device.status}`}
                                style={{
                                  backgroundColor:
                                    device.status === 'critical'
                                      ? 'var(--status-crit-text)'
                                      : device.status === 'warning'
                                      ? 'var(--status-warn-text)'
                                      : 'var(--status-ok-text)',
                                }}
                              />

                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs sm:text-sm font-semibold theme-text-primary font-mono truncate">
                                    {device.name}
                                  </span>
                                  <span className="text-[11px] font-mono theme-text-muted">
                                    {device.ip}
                                  </span>
                                </div>
                              </div>
                            </button>

                            {/* Badges: Sitio + Sub-badge técnico */}
                            <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                              <span
                                className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 theme-surface-subtle theme-text-secondary"
                                title={`Sitio: ${siteName}`}
                              >
                                {siteCode}
                              </span>

                              {classification.subBadge && (
                                <span
                                  className={`text-[10px] font-mono font-semibold px-2 py-0.5 ${
                                    isWms
                                      ? 'theme-status-warning'
                                      : classification.subBadgeTone === 'common'
                                      ? 'theme-surface-subtle theme-text-muted'
                                      : classification.subBadgeTone === 'info'
                                      ? 'theme-pill-accent'
                                      : 'theme-surface-subtle theme-text-secondary'
                                  }`}
                                  style={
                                    isWms
                                      ? {
                                          boxShadow: '0 0 10px rgba(245, 158, 11, 0.22)',
                                        }
                                      : undefined
                                  }
                                >
                                  {classification.subBadge}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Zona derecha: Indicador de items personalizados + Acción Fase 3 */}
                          <div className="flex items-center justify-end gap-2 shrink-0 pl-7 sm:pl-0">
                            {draftConfig.itemsConfig?.[device.id]?.configured && (
                              <span
                                className="text-[10px] font-mono px-2 py-0.5 theme-status-normal"
                                title="Items y servicios configurados manualmente"
                              >
                                {draftConfig.itemsConfig[device.id]?.enabledItemIds?.length ?? 0} items
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                sound.playClick();
                                onRequestConfigureItems(device);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium theme-btn hover:theme-text-accent transition-colors cursor-pointer"
                              title="Configuración granular de Items y Servicios"
                            >
                              <span>Configurar Items</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="theme-card p-8 text-center space-y-3">
          <p className="text-sm font-medium theme-text-secondary">
            No se encontraron hosts para el filtro aplicado.
          </p>
          <p className="text-xs theme-text-muted max-w-md mx-auto">
            Prueba ampliando el filtro de sitios habilitados o limpiando el buscador de hostname/IP.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {selectedCategoryFilter !== 'all' && onClearCategoryFilter && (
              <button
                type="button"
                onClick={onClearCategoryFilter}
                className="theme-btn px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Ver todas las categorías
              </button>
            )}
            {selectedSiteCodes.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedSiteCodes([])}
                className="theme-btn px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Mostrar todos los sitios habilitados
              </button>
            )}
            {hostSearchQuery && (
              <button
                type="button"
                onClick={() => setHostSearchQuery('')}
                className="theme-btn px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Limpiar buscador
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
