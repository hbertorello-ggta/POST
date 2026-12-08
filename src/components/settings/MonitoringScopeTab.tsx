import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Building2,
  Check,
  CheckCheck,
  Info,
  Layers,
  RotateCcw,
  Save,
  Search,
  Sliders,
  Square,
  Tag,
  X,
} from 'lucide-react';
import { Device, MonitoringConfig, SiteCatalogEntry } from '../../types/monitoring';
import { normalizeSiteCode } from '../../constants/sitesDictionary';
import { HostCategoryId } from '../../lib/hostClassification';
import { areItemsConfigsEqual, isHostEnabled } from '../../lib/monitoringConfig';
import { HostSelectionTab } from './HostSelectionTab';
import { ItemSelectionTab } from './ItemSelectionTab';
import { sound } from '../../lib/audio';

export type ScopeSubStep = 'sites' | 'hosts' | 'items';

interface MonitoringScopeTabProps {
  availableSites: SiteCatalogEntry[];
  allDevices: Device[];
  config: MonitoringConfig;
  onSaveConfig: (nextConfig: MonitoringConfig) => void;
  activeSubStep?: ScopeSubStep;
  onChangeSubStep?: (step: ScopeSubStep) => void;
  selectedCategoryFilter?: HostCategoryId | 'all';
  onChangeCategoryFilter?: (category: HostCategoryId | 'all') => void;
  selectedItemHostId?: string | null;
  onChangeItemHostId?: (hostId: string | null) => void;
  readOnly?: boolean;
  readOnlyReason?: string;
  onDraftChange?: (draft: MonitoringConfig) => void;
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function areHostsConfigsEqual(
  a: MonitoringConfig['hostsConfig'],
  b: MonitoringConfig['hostsConfig']
): boolean {
  const keysA = Object.keys(a ?? {}).sort();
  const keysB = Object.keys(b ?? {}).sort();
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (key !== keysB[i]) return false;
    const entryA = a[key];
    const entryB = b[key];
    if (Boolean(entryA?.configured) !== Boolean(entryB?.configured)) return false;
    const idsA = entryA?.enabledHostIds ?? [];
    const idsB = entryB?.enabledHostIds ?? [];
    if (idsA.length !== idsB.length) return false;
    for (let j = 0; j < idsA.length; j++) {
      if (idsA[j] !== idsB[j]) return false;
    }
  }
  return true;
}

export const MonitoringScopeTab: React.FC<MonitoringScopeTabProps> = ({
  availableSites,
  allDevices,
  config,
  onSaveConfig,
  activeSubStep: controlledSubStep,
  onChangeSubStep,
  selectedCategoryFilter: controlledCategoryFilter,
  onChangeCategoryFilter,
  selectedItemHostId: controlledItemHostId,
  onChangeItemHostId,
  onDraftChange,
  readOnly = false,
  readOnlyReason,
}) => {
  const [internalSubStep, setInternalSubStep] = useState<ScopeSubStep>('sites');
  const [internalCategoryFilter, setInternalCategoryFilter] = useState<HostCategoryId | 'all'>('all');
  const [internalItemHostId, setInternalItemHostId] = useState<string | null>(null);

  const activeSubStep = controlledSubStep ?? internalSubStep;
  const setActiveSubStep = (step: ScopeSubStep) => {
    setInternalSubStep(step);
    onChangeSubStep?.(step);
  };

  const selectedCategoryFilter = controlledCategoryFilter ?? internalCategoryFilter;
  const setSelectedCategoryFilter = (cat: HostCategoryId | 'all') => {
    setInternalCategoryFilter(cat);
    onChangeCategoryFilter?.(cat);
  };

  const selectedItemHostId =
    controlledItemHostId !== undefined ? controlledItemHostId : internalItemHostId;
  const setSelectedItemHostId = (hostId: string | null) => {
    setInternalItemHostId(hostId);
    onChangeItemHostId?.(hostId);
  };

  const [draftConfig, setDraftConfig] = useState<MonitoringConfig>(() => ({
    ...config,
    enabledSites: config.enabledSites.map(normalizeSiteCode),
    hostsConfig: config.hostsConfig ?? {},
    itemsConfig: config.itemsConfig ?? {},
  }));
  const [searchQuery, setSearchQuery] = useState('');
  const [toastInfo, setToastInfo] = useState<{ title: string; detail: string } | null>(null);

  // Sincroniza el borrador si la configuración guardada cambia externamente
  useEffect(() => {
    setDraftConfig({
      ...config,
      enabledSites: config.enabledSites.map(normalizeSiteCode),
      hostsConfig: config.hostsConfig ?? {},
      itemsConfig: config.itemsConfig ?? {},
    });
  }, [config]);

  // Notifica cambios del borrador para mantener conteos en vivo en el árbol lateral
  useEffect(() => {
    onDraftChange?.(draftConfig);
  }, [draftConfig, onDraftChange]);

  // Auto-oculta el toast
  useEffect(() => {
    if (!toastInfo) return;
    const timer = window.setTimeout(() => setToastInfo(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toastInfo]);

  const draftSiteSet = useMemo(
    () => new Set(draftConfig.enabledSites.map(normalizeSiteCode)),
    [draftConfig.enabledSites]
  );
  const savedSiteSet = useMemo(
    () => new Set(config.enabledSites.map(normalizeSiteCode)),
    [config.enabledSites]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (draftSiteSet.size !== savedSiteSet.size) return true;
    for (const code of draftSiteSet) {
      if (!savedSiteSet.has(code)) return true;
    }
    if (!areHostsConfigsEqual(draftConfig.hostsConfig, config.hostsConfig)) return true;
    return !areItemsConfigsEqual(draftConfig.itemsConfig, config.itemsConfig);
  }, [
    draftSiteSet,
    savedSiteSet,
    draftConfig.hostsConfig,
    config.hostsConfig,
    draftConfig.itemsConfig,
    config.itemsConfig,
  ]);

  const filteredSites = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    if (!q) return availableSites;

    return availableSites.filter((site) => {
      const matchCode = normalizeSearchText(site.code).includes(q);
      const matchName = normalizeSearchText(site.name).includes(q);
      const matchLocation = site.location ? normalizeSearchText(site.location).includes(q) : false;
      return matchCode || matchName || matchLocation;
    });
  }, [availableSites, searchQuery]);

  const enabledSiteEntries = useMemo(
    () => availableSites.filter((s) => draftSiteSet.has(s.code)),
    [availableSites, draftSiteSet]
  );

  const totalCount = availableSites.length;
  const selectedSitesCount = enabledSiteEntries.length;

  const hostsInEnabledSites = useMemo(
    () => allDevices.filter((d) => draftSiteSet.has(normalizeSiteCode(d.siteId))),
    [allDevices, draftSiteSet]
  );

  const hostsInEnabledSitesCount = hostsInEnabledSites.length;

  const configurableHostsForItems = useMemo(() => {
    // Incluye los hosts de sitios habilitados, priorizando los hosts activos arriba
    return [...hostsInEnabledSites].sort((a, b) => {
      const ea = isHostEnabled(draftConfig, a) ? 0 : 1;
      const eb = isHostEnabled(draftConfig, b) ? 0 : 1;
      return ea - eb;
    });
  }, [hostsInEnabledSites, draftConfig]);

  const configuredItemsHostsCount = useMemo(
    () =>
      Object.values(draftConfig.itemsConfig ?? {}).filter((entry) => entry?.configured).length,
    [draftConfig.itemsConfig]
  );

  const handleToggleSite = (code: string) => {
    sound.playClick();
    const normalized = normalizeSiteCode(code);
    setDraftConfig((prev) => {
      const exists = prev.enabledSites.includes(normalized);
      const nextSet = new Set(prev.enabledSites);
      if (exists) nextSet.delete(normalized);
      else nextSet.add(normalized);

      // Mantiene intacto `prev.hostsConfig[normalized]` si el sitio se desactiva y vuelve a activar
      return {
        ...prev,
        enabledSites: availableSites.map((s) => s.code).filter((c) => nextSet.has(c)),
      };
    });
  };

  const handleSelectAllSites = () => {
    sound.playClick();
    setDraftConfig((prev) => ({
      ...prev,
      enabledSites: availableSites.map((s) => s.code),
    }));
  };

  const handleDeselectAllSites = () => {
    sound.playClick();
    setDraftConfig((prev) => ({
      ...prev,
      enabledSites: [],
    }));
  };

  const handleUpdateHostsConfig = (nextHostsConfig: MonitoringConfig['hostsConfig']) => {
    setDraftConfig((prev) => ({
      ...prev,
      hostsConfig: nextHostsConfig,
    }));
  };

  const handleUpdateItemsConfig = (nextItemsConfig: MonitoringConfig['itemsConfig']) => {
    setDraftConfig((prev) => ({
      ...prev,
      itemsConfig: nextItemsConfig,
    }));
  };

  const handleDiscardChanges = () => {
    sound.playClick();
    setDraftConfig({
      ...config,
      enabledSites: config.enabledSites.map(normalizeSiteCode),
      hostsConfig: config.hostsConfig ?? {},
      itemsConfig: config.itemsConfig ?? {},
    });
  };

  const handleSave = () => {
    sound.playClick();
    onSaveConfig(draftConfig);
    setToastInfo({
      title: 'Configuración guardada',
      detail: `${selectedSitesCount} de ${totalCount} ${
        totalCount === 1 ? 'sitio activo' : 'sitios activos'
      }, hosts e items granulares (${configuredItemsHostsCount} ${
        configuredItemsHostsCount === 1 ? 'equipo configurado' : 'equipos configurados'
      }) sincronizados.`,
    });
  };

  const handleRequestConfigureItems = (device: Device) => {
    setSelectedItemHostId(device.id);
    setActiveSubStep('items');
  };

  return (
    <div className="space-y-5">
      {readOnly && (
        <div className="theme-status-warning px-3.5 py-2.5 text-[11px] leading-snug flex items-center gap-2">
          <span className="font-semibold uppercase font-mono">Solo lectura:</span>
          <span>{readOnlyReason ?? 'Su cuenta no tiene permiso para modificar el alcance de monitoreo.'}</span>
        </div>
      )}
      {/* Selector de Nivel dentro de "Monitoreo y Alcance" (Sitios -> Hosts -> Items) */}
      <div className="theme-card p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setActiveSubStep('sites');
            }}
            className={`px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
              activeSubStep === 'sites' ? 'theme-pill-accent' : 'theme-btn'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>1. Selección de Sitios</span>
            <span className="font-mono text-[10px] px-1.5 py-0.2 theme-surface-subtle">
              {selectedSitesCount}/{totalCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setActiveSubStep('hosts');
            }}
            className={`px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
              activeSubStep === 'hosts' ? 'theme-pill-accent' : 'theme-btn'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>2. Hosts por Categoría</span>
            <span className="font-mono text-[10px] px-1.5 py-0.2 theme-surface-subtle">
              {hostsInEnabledSitesCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setActiveSubStep('items');
            }}
            className={`px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
              activeSubStep === 'items' ? 'theme-pill-accent' : 'theme-btn'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>3. Items y Métricas</span>
            <span className="font-mono text-[10px] px-1.5 py-0.2 theme-surface-subtle">
              {configuredItemsHostsCount}
            </span>
          </button>
        </div>

        {/* Estado de guardado */}
        <div className="px-1.5">
          {hasUnsavedChanges ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono font-medium theme-status-warning">
              <span
                className="w-1.5 h-1.5 rounded-full animate-pulse"
                style={{ backgroundColor: 'var(--status-warn-text)' }}
              />
              Cambios sin guardar
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono font-medium theme-status-normal">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: 'var(--status-ok-text)' }}
              />
              Sincronizado
            </span>
          )}
        </div>
      </div>

      {/* FASE 1: Selector de Sitios */}
      {activeSubStep === 'sites' && (
        <div className="space-y-5">
          <div className="theme-card p-5 space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 theme-text-accent" />
                <h2 className="text-base sm:text-lg font-bold theme-heading">
                  Selección de Sitios a Monitorear
                </h2>
                <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 theme-pill-accent">
                  Tag: sitio
                </span>
              </div>
              <p className="text-xs theme-text-muted leading-relaxed max-w-2xl">
                Define qué plantas, molinos y sedes estarán visibles en la consola operativa.
                Los sitios se resuelven desde la etiqueta{' '}
                <code className="px-1.5 py-0.5 text-[11px] font-mono theme-surface-subtle theme-text-accent">
                  sitio
                </code>{' '}
                de cada host en Zabbix.
              </p>
            </div>

            {/* Barra de Herramientas Superior */}
            <div className="pt-4 theme-divider-t flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 theme-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar sitio por nombre o código (ej. Casa Central, CAP, CR2)..."
                  aria-label="Buscar sitio por nombre o código"
                  className="w-full theme-input pl-9 pr-8 py-2 text-xs font-mono transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 theme-text-muted hover:theme-text-primary p-0.5"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSelectAllSites}
                  disabled={selectedSitesCount === totalCount}
                  className="theme-btn px-3 py-2 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5 theme-text-accent" />
                  <span>Seleccionar todos</span>
                </button>

                <button
                  type="button"
                  onClick={handleDeselectAllSites}
                  disabled={selectedSitesCount === 0}
                  className="theme-btn px-3 py-2 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 theme-text-muted" />
                  <span>Deseleccionar todos</span>
                </button>

                <div
                  className="px-3 py-2 text-xs font-mono theme-surface-subtle flex items-center gap-2"
                  aria-live="polite"
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      backgroundColor:
                        selectedSitesCount > 0
                          ? 'var(--status-ok-text)'
                          : 'var(--status-warn-text)',
                    }}
                  />
                  <span className="theme-text-secondary">
                    Mostrando{' '}
                    <strong className="theme-text-primary">{selectedSitesCount}</strong> de{' '}
                    <strong className="theme-text-primary">{totalCount}</strong> sitios activos
                  </span>
                  {searchQuery.trim() !== '' && (
                    <span
                      className="text-[11px] theme-text-muted border-l pl-2"
                      style={{ borderColor: 'var(--border-divider)' }}
                    >
                      {filteredSites.length} visibles
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Grilla Compacta de Tarjetas con Checkboxes */}
          {filteredSites.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {filteredSites.map((site) => {
                const isChecked = draftSiteSet.has(site.code);

                return (
                  <button
                    key={site.code}
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    onClick={() => handleToggleSite(site.code)}
                    className="group relative text-left px-3.5 py-3 flex items-center justify-between gap-3 transition-all duration-150 focus:outline-none cursor-pointer"
                    style={{
                      borderRadius: 'var(--radius-card)',
                      borderWidth: 'var(--border-width)',
                      borderStyle: 'var(--border-style)',
                      borderColor: isChecked ? 'var(--accent-border)' : 'var(--border-color)',
                      backgroundColor: isChecked
                        ? 'var(--bg-surface-elevated)'
                        : 'var(--bg-surface)',
                      boxShadow: isChecked ? '0 0 0 1px var(--accent-soft)' : 'none',
                      opacity: isChecked ? 1 : 0.72,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r transition-opacity"
                      style={{
                        backgroundColor: 'var(--accent-primary)',
                        opacity: isChecked ? 1 : 0,
                      }}
                    />

                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-4 h-4 rounded-[4px] shrink-0 flex items-center justify-center transition-colors"
                        style={{
                          backgroundColor: isChecked
                            ? 'var(--accent-primary)'
                            : 'var(--bg-input)',
                          borderWidth: '1px',
                          borderStyle: 'solid',
                          borderColor: isChecked
                            ? 'var(--accent-primary)'
                            : 'var(--border-color)',
                          color: 'var(--text-on-accent)',
                        }}
                      >
                        {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>

                      <div className="min-w-0">
                        <div
                          className="text-sm font-semibold truncate transition-colors"
                          style={{
                            color: isChecked
                              ? 'var(--text-primary)'
                              : 'var(--text-secondary)',
                          }}
                        >
                          {site.name}
                        </div>
                        <div className="text-[11px] theme-text-muted truncate flex items-center gap-1.5 mt-0.5">
                          {site.location ? (
                            <span>{site.location}</span>
                          ) : (
                            <span className="font-mono">Tag Zabbix · sitio={site.code}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!site.isFromDictionary && (
                        <span
                          className="text-[9px] font-mono uppercase px-1.5 py-0.5 theme-status-warning"
                          title="Código recibido fuera del diccionario oficial (fallback automático)"
                        >
                          API
                        </span>
                      )}
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-bold tracking-wider uppercase"
                        style={{
                          borderRadius: 'var(--radius-button)',
                          backgroundColor: isChecked
                            ? 'var(--accent-soft)'
                            : 'var(--bg-surface-subtle)',
                          color: isChecked ? 'var(--accent-primary)' : 'var(--text-muted)',
                          borderWidth: '1px',
                          borderStyle: 'solid',
                          borderColor: isChecked
                            ? 'var(--accent-border)'
                            : 'var(--border-divider)',
                        }}
                      >
                        <Tag className="w-2.5 h-2.5 opacity-80" />
                        {site.code}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="theme-card p-8 text-center space-y-3">
              <p className="text-sm font-medium theme-text-secondary">
                No se encontraron sitios que coincidan con &ldquo;{searchQuery}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="theme-btn px-3.5 py-1.5 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <X className="w-3.5 h-3.5" />
                <span>Limpiar filtro</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* FASE 2: Selección de Hosts por Categoría */}
      {activeSubStep === 'hosts' && (
        <HostSelectionTab
          enabledSiteEntries={enabledSiteEntries}
          allDevices={allDevices}
          draftConfig={draftConfig}
          selectedCategoryFilter={selectedCategoryFilter}
          onClearCategoryFilter={() => setSelectedCategoryFilter('all')}
          onUpdateHostsConfig={handleUpdateHostsConfig}
          onRequestConfigureItems={handleRequestConfigureItems}
        />
      )}

      {/* FASE 3: Selección Granular de Items y Servicios */}
      {activeSubStep === 'items' && (
        <ItemSelectionTab
          configurableHosts={configurableHostsForItems}
          selectedHostId={selectedItemHostId}
          onSelectHostId={(id) => setSelectedItemHostId(id)}
          draftConfig={draftConfig}
          onUpdateItemsConfig={handleUpdateItemsConfig}
          onBackToHosts={() => setActiveSubStep('hosts')}
        />
      )}

      {/* Barra Compartida de Guardado y Escalabilidad */}
      <div className="theme-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-2.5 text-xs theme-text-muted">
          <Info className="w-4 h-4 theme-text-accent shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <span className="theme-text-secondary font-medium">
              Jerarquía Sitios → Hosts → Items:
            </span>{' '}
            La selección de hosts se conserva en{' '}
            <code className="font-mono text-[11px] theme-text-accent">hostsConfig</code> y las
            reglas de items por equipo en{' '}
            <code className="font-mono text-[11px] theme-text-accent">itemsConfig</code>.
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-auto">
          {hasUnsavedChanges && (
            <button
              type="button"
              onClick={handleDiscardChanges}
              className="theme-btn px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Descartar</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSave}
            disabled={readOnly}
            className="theme-btn-accent px-4 py-2 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Guardar Configuración</span>
          </button>
        </div>
      </div>

      {/* Toast flotante de confirmación / info Fase 3 */}
      <AnimatePresence>
        {toastInfo && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-6 right-6 z-50 theme-card-elevated px-4 py-3 flex items-center gap-3 max-w-sm"
            style={{
              borderColor: 'var(--status-ok-border)',
              boxShadow: 'var(--shadow-card-hover)',
            }}
          >
            <span className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 theme-status-normal">
              <Check className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold theme-text-primary">{toastInfo.title}</div>
              <div className="text-[11px] theme-text-muted leading-snug mt-0.5">
                {toastInfo.detail}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setToastInfo(null)}
              aria-label="Cerrar notificación"
              className="theme-text-muted hover:theme-text-primary p-1 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
