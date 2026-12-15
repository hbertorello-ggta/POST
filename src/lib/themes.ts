export type ThemeId =
  | 'midnight-noc'
  | 'cyberpunk-overdrive'
  | 'industrial-amber'
  | 'clean-swiss-light'
  | 'paper-brutalist'
  | 'matrix-terminal'
  | 'solar-flare'
  | 'nordic-frost';

export type ThemeLuminanceTag = 'Oscuro' | 'Claro' | 'Alto Contraste';

export type FontOverrideId =
  | 'default'
  | 'inter'
  | 'jetbrains-mono'
  | 'space-grotesk'
  | 'ibm-plex-sans';

export interface FontOverrideOption {
  id: FontOverrideId;
  label: string;
  sans: string;
  mono?: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  subtitle: string;
  description: string;
  typeTag: ThemeLuminanceTag;
  isLight: boolean;
  fontsLabel: string;
  fontSans: string;
  fontMono: string;
  fontDisplay: string;
  metaThemeColor: string;
  geometryLabel: string;
  swatches: string[];
}

export const THEME_STORAGE_KEY = 'post-theme';
export const FONT_OVERRIDE_STORAGE_KEY = 'post-font-override';
export const DEFAULT_THEME_ID: ThemeId = 'midnight-noc';

export const FONT_OVERRIDES: FontOverrideOption[] = [
  {
    id: 'default',
    label: 'Por defecto del tema',
    sans: '',
  },
  {
    id: 'inter',
    label: 'Inter',
    sans: "'Inter', system-ui, -apple-system, sans-serif",
  },
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono',
    sans: "'JetBrains Mono', monospace",
    mono: "'JetBrains Mono', monospace",
  },
  {
    id: 'space-grotesk',
    label: 'Space Grotesk',
    sans: "'Space Grotesk', system-ui, sans-serif",
  },
  {
    id: 'ibm-plex-sans',
    label: 'IBM Plex Sans',
    sans: "'IBM Plex Sans', system-ui, sans-serif",
  },
];

export const THEMES: ThemeDefinition[] = [
  {
    id: 'midnight-noc',
    name: 'Midnight NOC',
    subtitle: 'Actual / Default',
    description:
      'Azul noche profundo con tarjetas pizarra, acentos cian/esmeralda y esquinas suaves de 8px.',
    typeTag: 'Oscuro',
    isLight: false,
    fontsLabel: 'Inter + JetBrains Mono',
    fontSans: "'Inter', system-ui, -apple-system, sans-serif",
    fontMono: "'JetBrains Mono', monospace",
    fontDisplay: "'Inter', system-ui, sans-serif",
    metaThemeColor: '#0b1120',
    geometryLabel: '1px solid · 8px',
    swatches: ['#0b1120', '#111827', '#22d3ee', '#10b981'],
  },
  {
    id: 'cyberpunk-overdrive',
    name: 'Cyberpunk Overdrive',
    subtitle: 'Futurista / Neón',
    description:
      'Negro puro con bordes en amarillo neón y magenta, geometría 0px y resplandor en incidentes.',
    typeTag: 'Alto Contraste',
    isLight: false,
    fontsLabel: 'Orbitron / Rajdhani + Share Tech Mono',
    fontSans: "'Rajdhani', 'Orbitron', sans-serif",
    fontMono: "'Share Tech Mono', monospace",
    fontDisplay: "'Orbitron', sans-serif",
    metaThemeColor: '#050505',
    geometryLabel: '1.5px solid · 0px',
    swatches: ['#050505', '#0c0c10', '#fcee0a', '#ff003c'],
  },
  {
    id: 'industrial-amber',
    name: 'Industrial Amber',
    subtitle: 'Maquinaria / Bunker',
    description:
      'Carbón mate con paneles acero, naranja seguridad, bordes gruesos de 2px y divisores punteados.',
    typeTag: 'Oscuro',
    isLight: false,
    fontsLabel: 'Chakra Petch + IBM Plex Mono',
    fontSans: "'Chakra Petch', sans-serif",
    fontMono: "'IBM Plex Mono', monospace",
    fontDisplay: "'Chakra Petch', sans-serif",
    metaThemeColor: '#18181b',
    geometryLabel: '2px dashed · 2px',
    swatches: ['#18181b', '#27272a', '#f97316', '#facc15'],
  },
  {
    id: 'clean-swiss-light',
    name: 'Clean Swiss Light',
    subtitle: 'Corporativo / Minimalista',
    description:
      'Fondo gris hielo, tarjetas blancas elevadas con sombras difusas, cobalto y radios de 12px.',
    typeTag: 'Claro',
    isLight: true,
    fontsLabel: 'Plus Jakarta Sans + Fira Code',
    fontSans: "'Plus Jakarta Sans', system-ui, sans-serif",
    fontMono: "'Fira Code', monospace",
    fontDisplay: "'Plus Jakarta Sans', system-ui, sans-serif",
    metaThemeColor: '#f4f6f9',
    geometryLabel: '1px solid · 12px',
    swatches: ['#f4f6f9', '#ffffff', '#2563eb', '#059669'],
  },
  {
    id: 'paper-brutalist',
    name: 'Paper Brutalist',
    subtitle: 'Editorial / Retro-Tech',
    description:
      'Papel cálido con bordes negros sólidos de 2px, sombra desplazada dura 4x4 y acentos terracota.',
    typeTag: 'Claro',
    isLight: true,
    fontsLabel: 'Space Grotesk + Space Mono',
    fontSans: "'Space Grotesk', sans-serif",
    fontMono: "'Space Mono', monospace",
    fontDisplay: "'Space Grotesk', sans-serif",
    metaThemeColor: '#f5f2eb',
    geometryLabel: '2px solid · 0px · 4×4',
    swatches: ['#f5f2eb', '#ffffff', '#c84b31', '#4a6b3e'],
  },
  {
    id: 'matrix-terminal',
    name: 'Matrix Terminal',
    subtitle: 'Hacker / Fósforo Verde',
    description:
      'Terminal monocromática verde fósforo sobre negro profundo, scanlines sutiles y esquinas rectas.',
    typeTag: 'Alto Contraste',
    isLight: false,
    fontsLabel: 'JetBrains Mono',
    fontSans: "'JetBrains Mono', monospace",
    fontMono: "'JetBrains Mono', monospace",
    fontDisplay: "'JetBrains Mono', monospace",
    metaThemeColor: '#020804',
    geometryLabel: '1px solid · 0px · CRT',
    swatches: ['#020804', '#041007', '#00ff41', '#008f11'],
  },
  {
    id: 'solar-flare',
    name: 'Solar Flare',
    subtitle: 'Naranja Cálido / Ámbar',
    description:
      'Marrón volcánico y cobre oscuro con acentos ámbar/dorado y esquinas amplias de 14px.',
    typeTag: 'Oscuro',
    isLight: false,
    fontsLabel: 'Outfit + Source Code Pro',
    fontSans: "'Outfit', sans-serif",
    fontMono: "'Source Code Pro', monospace",
    fontDisplay: "'Outfit', sans-serif",
    metaThemeColor: '#1c110a',
    geometryLabel: '1px solid · 14px',
    swatches: ['#1c110a', '#29180e', '#fb923c', '#f59e0b'],
  },
  {
    id: 'nordic-frost',
    name: 'Nordic Frost',
    subtitle: 'Oscuro Suave / Pastel Frío',
    description:
      'Gris azulado nórdico sin sombras agresivas, azul hielo y verde menta para guardias prolongadas.',
    typeTag: 'Oscuro',
    isLight: false,
    fontsLabel: 'DM Sans + Roboto Mono',
    fontSans: "'DM Sans', sans-serif",
    fontMono: "'Roboto Mono', monospace",
    fontDisplay: "'DM Sans', sans-serif",
    metaThemeColor: '#2e3440',
    geometryLabel: '1px solid · 10px',
    swatches: ['#2e3440', '#3b4252', '#88c0d0', '#a3be8c'],
  },
];

export function isValidThemeId(value: string | null | undefined): value is ThemeId {
  return Boolean(value && THEMES.some((t) => t.id === value));
}

export function normalizeStoredTheme(raw: string | null | undefined): ThemeId {
  if (isValidThemeId(raw)) return raw;
  if (raw === 'light') return 'clean-swiss-light';
  if (raw === 'dark') return 'midnight-noc';
  return DEFAULT_THEME_ID;
}

export function isValidFontOverride(value: string | null | undefined): value is FontOverrideId {
  return Boolean(value && FONT_OVERRIDES.some((f) => f.id === value));
}

export function getThemeDefinition(id: ThemeId): ThemeDefinition {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export function readInitialTheme(): ThemeId {
  if (typeof window === 'undefined') return DEFAULT_THEME_ID;
  try {
    return normalizeStoredTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export function readInitialFontOverride(): FontOverrideId {
  if (typeof window === 'undefined') return 'default';
  try {
    const raw = window.localStorage.getItem(FONT_OVERRIDE_STORAGE_KEY);
    return isValidFontOverride(raw) ? raw : 'default';
  } catch {
    return 'default';
  }
}

export function applyThemeToDocument(themeId: ThemeId, fontOverride: FontOverrideId = 'default'): void {
  if (typeof document === 'undefined') return;
  const def = getThemeDefinition(themeId);
  const root = document.documentElement;

  root.setAttribute('data-theme', themeId);
  root.classList.remove('light', 'dark');
  root.classList.add(def.isLight ? 'light' : 'dark');

  if (fontOverride === 'default') {
    root.removeAttribute('data-font-override');
  } else {
    root.setAttribute('data-font-override', fontOverride);
  }

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', def.metaThemeColor);
  }

  // Ensure fonts for this theme are loaded (non-blocking, deduped)
  try {
    const w = window as unknown as { __POST_FONTS__?: { ensure: (theme: string, override: string) => void } };
    w.__POST_FONTS__?.ensure(themeId, fontOverride);
  } catch {
    // no-op if font loader not available
  }

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, themeId);
    window.localStorage.setItem(FONT_OVERRIDE_STORAGE_KEY, fontOverride);
  } catch {
    // Ignore storage quota / privacy restrictions
  }
}
