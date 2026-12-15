import React from 'react';
import {
  ArrowLeft,
  Check,
  Palette,
  Type,
  Sparkles,
  CheckCircle2,
  AlertOctagon,
} from 'lucide-react';
import {
  THEMES,
  FONT_OVERRIDES,
  ThemeId,
  FontOverrideId,
  getThemeDefinition,
} from '../../lib/themes';

interface ThemesViewProps {
  activeThemeId: ThemeId;
  fontOverride: FontOverrideId;
  onSelectTheme: (themeId: ThemeId) => void;
  onChangeFontOverride: (fontId: FontOverrideId) => void;
  onBackToOverview: () => void;
}

export const ThemesView: React.FC<ThemesViewProps> = ({
  activeThemeId,
  fontOverride,
  onSelectTheme,
  onChangeFontOverride,
  onBackToOverview,
}) => {
  const activeTheme = getThemeDefinition(activeThemeId);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header & Font Override Selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-5 theme-divider-b">
        <div className="flex items-start gap-3.5">
          <button
            type="button"
            onClick={onBackToOverview}
            className="mt-1 px-3 py-2 theme-btn flex items-center gap-2 text-xs font-medium shrink-0"
            title="Volver a Sitios Operativos"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver</span>
          </button>

          <div>
            <div className="flex items-center gap-2 mb-1">
              <Palette className="w-3.5 h-3.5 theme-text-accent" />
              <span
                className="text-[11px] uppercase tracking-widest font-semibold theme-text-accent"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Personalización Visual del NOC
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight theme-heading">
              Catálogo de Temas Visuales
            </h1>
            <p className="text-sm theme-text-muted mt-1 max-w-2xl leading-relaxed">
              Selecciona una identidad visual para transformar colores, tipografías, radios de
              esquina, bordes y atmósfera en toda la consola en tiempo real.
            </p>
          </div>
        </div>

        {/* Controls: Active theme pill + Font Override dropdown */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 self-start lg:self-auto">
          <div className="theme-card px-3.5 py-2 flex items-center gap-2.5 text-xs">
            <Sparkles className="w-3.5 h-3.5 theme-text-accent shrink-0" />
            <div>
              <span className="theme-text-muted block text-[10px] uppercase" style={{ fontFamily: 'var(--font-mono)' }}>
                Tema activo
              </span>
              <span className="font-semibold theme-text-primary">{activeTheme.name}</span>
            </div>
          </div>

          <label className="theme-card px-3.5 py-2 flex items-center gap-2.5 text-xs cursor-pointer">
            <Type className="w-4 h-4 theme-text-accent shrink-0" />
            <div className="flex flex-col">
              <span
                className="text-[10px] uppercase theme-text-muted"
                style={{ fontFamily: 'var(--font-mono)' }}
              >
                Forzar tipografía personalizada
              </span>
              <select
                aria-label="Forzar tipografía personalizada"
                value={fontOverride}
                onChange={(e) => onChangeFontOverride(e.target.value as FontOverrideId)}
                className="bg-transparent theme-text-primary font-medium text-xs focus:outline-none cursor-pointer pr-2 pt-0.5"
                style={{ colorScheme: activeTheme.isLight ? 'light' : 'dark' }}
              >
                {FONT_OVERRIDES.map((opt) => (
                  <option
                    key={opt.id}
                    value={opt.id}
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </label>
        </div>
      </div>

      {/* Themes Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5" style={{ contain: 'layout style' }}>
        {THEMES.map((theme) => {
          const isActive = theme.id === activeThemeId;

          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => onSelectTheme(theme.id)}
              aria-pressed={isActive}
              className="group text-left flex flex-col overflow-hidden transition-all duration-200 focus:outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderWidth: 'var(--border-width)',
                borderStyle: 'var(--border-style)',
                borderColor: isActive ? 'var(--accent-primary)' : 'var(--border-color)',
                borderRadius: 'var(--radius-card)',
                boxShadow: isActive
                  ? '0 0 0 2px var(--accent-primary), var(--shadow-card-hover)'
                  : 'var(--shadow-card)',
              }}
            >
              {/* MINI-MOCKUP VISUAL DEL TEMA (aislado con data-theme={theme.id}) */}
              <div
                data-theme={theme.id}
                className="relative w-full p-3.5 overflow-hidden select-none"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  backgroundImage: 'var(--bg-app-image)',
                  backgroundSize:
                    theme.id === 'cyberpunk-overdrive'
                      ? '20px 20px, 20px 20px, auto, auto'
                      : theme.id === 'paper-brutalist'
                      ? '12px 12px'
                      : 'auto',
                  color: 'var(--text-primary)',
                  fontFamily: theme.fontSans,
                  borderBottom: 'var(--border-width) var(--border-divider-style) var(--border-divider)',
                }}
              >
                {/* Scanline overlay inside Matrix mockup */}
                {theme.id === 'matrix-terminal' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'repeating-linear-gradient(to bottom, rgba(0, 255, 65, 0.06) 0px, rgba(0, 255, 65, 0.06) 1px, transparent 1px, transparent 3px)',
                    }}
                  />
                )}

                {/* Mini Mockup Header: Type Tag + Active Badge */}
                <div className="relative z-10 flex items-center justify-between gap-2 mb-3">
                  <span
                    className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-primary)',
                      border: '1px solid var(--accent-border)',
                      borderRadius: 'var(--radius-button)',
                      fontFamily: theme.fontMono,
                    }}
                  >
                    {theme.typeTag}
                  </span>

                  {isActive ? (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                      style={{
                        backgroundColor: 'var(--accent-primary)',
                        color: 'var(--text-on-accent)',
                        borderRadius: 'var(--radius-button)',
                        fontFamily: theme.fontMono,
                        boxShadow: '0 0 10px var(--accent-glow)',
                      }}
                    >
                      <Check className="w-3 h-3 stroke-[2.5]" />
                      Activo
                    </span>
                  ) : (
                    <span
                      className="text-[10px] opacity-75 group-hover:opacity-100 transition-opacity"
                      style={{ color: 'var(--text-muted)', fontFamily: theme.fontMono }}
                    >
                      Vista previa
                    </span>
                  )}
                </div>

                {/* Mini Mockup Site Card showing real bg, border, radius, shadow, font & 99.78% */}
                <div
                  className="relative z-10 p-3 transition-transform duration-200 group-hover:translate-y-[-1px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderWidth: 'var(--border-width)',
                    borderStyle: 'var(--border-style)',
                    borderColor: 'var(--border-color)',
                    borderRadius: 'var(--radius-card)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="min-w-0">
                      <div
                        className="text-sm font-bold truncate leading-tight"
                        style={{
                          color: 'var(--text-primary)',
                          fontFamily: theme.fontDisplay,
                        }}
                      >
                        Planta Pilar
                      </div>
                      <div
                        className="text-[10px] truncate mt-0.5"
                        style={{
                          color: 'var(--text-muted)',
                          fontFamily: theme.fontMono,
                        }}
                      >
                        10.20.0.1 · CORE-SW01
                      </div>
                    </div>

                    <span
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-semibold shrink-0"
                      style={{
                        backgroundColor: 'var(--status-ok-bg)',
                        color: 'var(--status-ok-text)',
                        border: '1px solid var(--status-ok-border)',
                        borderRadius: 'var(--radius-button)',
                        fontFamily: theme.fontMono,
                      }}
                    >
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      Normal
                    </span>
                  </div>

                  {/* Divider */}
                  <div
                    className="my-2"
                    style={{
                      borderTop: '1px var(--border-divider-style) var(--border-divider)',
                    }}
                  />

                  {/* Availability sample 99.78% + Critical mini badge */}
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      <div
                        className="text-[9px] uppercase tracking-wider"
                        style={{
                          color: 'var(--text-muted)',
                          fontFamily: theme.fontMono,
                        }}
                      >
                        Disponibilidad
                      </div>
                      <div
                        className="text-lg font-bold leading-none mt-0.5"
                        style={{
                          color: 'var(--accent-primary)',
                          fontFamily: theme.fontMono,
                        }}
                      >
                        99.78%
                      </div>
                    </div>

                    <span
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-semibold"
                      style={{
                        backgroundColor: 'var(--status-crit-bg)',
                        color: 'var(--status-crit-text)',
                        border: '1px solid var(--status-crit-border)',
                        borderRadius: 'var(--radius-button)',
                        fontFamily: theme.fontMono,
                      }}
                    >
                      <AlertOctagon className="w-2.5 h-2.5" />
                      Crítico
                    </span>
                  </div>
                </div>
              </div>

              {/* Card Metadata Footer (uses currently active app theme) */}
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold theme-text-primary">{theme.name}</h2>
                    <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                      {theme.swatches.map((hex, i) => (
                        <span
                          key={`${theme.id}-swatch-${i}`}
                          className="w-3 h-3 rounded-full border border-white/20"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                  <div
                    className="text-[11px] font-medium theme-text-accent mt-0.5"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {theme.subtitle}
                  </div>
                  <p className="text-xs theme-text-muted mt-1.5 leading-relaxed">
                    {theme.description}
                  </p>
                </div>

                <div
                  className="pt-2.5 theme-divider-t flex items-center justify-between gap-2 text-[10px] theme-text-muted"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  <span className="truncate" title={theme.fontsLabel}>
                    {theme.fontsLabel}
                  </span>
                  <span className="shrink-0 opacity-85">{theme.geometryLabel}</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
