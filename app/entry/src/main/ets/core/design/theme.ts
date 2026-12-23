/**
 * P1-01 design tokens: the single source of truth for native workbench
 * spacing, radii, type, touch targets and semantic colour contrast.
 *
 * Colour resources live in resources/base|dark/element/color.json and follow
 * the system (or the in-app appearance override). The hex values below mirror
 * those resources so contrast can be unit-tested without a device.
 */

export type ThemeMode = 'system' | 'light' | 'dark';

export const THEME_MODE_SYSTEM: ThemeMode = 'system';
export const THEME_MODE_LIGHT: ThemeMode = 'light';
export const THEME_MODE_DARK: ThemeMode = 'dark';

/** Unknown/absent values fall back to "follow system". */
export function parseThemeMode(value: string | undefined | null): ThemeMode {
  if (value === THEME_MODE_LIGHT) {
    return THEME_MODE_LIGHT;
  }
  if (value === THEME_MODE_DARK) {
    return THEME_MODE_DARK;
  }
  return THEME_MODE_SYSTEM;
}

/** Settings row cycles system → light → dark → system. */
export function nextThemeMode(value: string | undefined | null): ThemeMode {
  const current: ThemeMode = parseThemeMode(value);
  if (current === THEME_MODE_SYSTEM) {
    return THEME_MODE_LIGHT;
  }
  if (current === THEME_MODE_LIGHT) {
    return THEME_MODE_DARK;
  }
  return THEME_MODE_SYSTEM;
}

export function themeModeLabel(value: string | undefined | null): string {
  const mode: ThemeMode = parseThemeMode(value);
  if (mode === THEME_MODE_LIGHT) {
    return '浅色';
  }
  if (mode === THEME_MODE_DARK) {
    return '深色';
  }
  return '跟随系统';
}

/**
 * Primary rows/buttons use 48vp; compact secondary controls (settings pills,
 * legacy P0 controls) may use 44vp. The platform Toggle's visual is about
 * 36×20vp and its settings row is not a whole-row hit target in this
 * iteration — see artifacts/native/P1-01/README.md for measured deviations.
 */
export const TOUCH = {
  min: 44,
  primary: 48,
  buttonPrimary: 52,
  buttonSecondary: 48,
  topBar: 56,
  row: 56,
  icon: 24,
  iconButton: 48,
};

/** Spacing follows a 4vp rhythm (design.md §4.4). */
export const SPACE = {
  x1: 4,
  x2: 8,
  x3: 12,
  x4: 16,
  x5: 20,
  x6: 24,
  x7: 32,
  x8: 48,
};

/**
 * Radius hierarchy (HarmonyOS 7 Liquid Glass pass).
 *
 * Radius expresses containment, not decoration:
 *   xs/s  small inline status + keycaps (no standalone outline)
 *   m     list rows and compact fields
 *   l     inner cards and grouped sections
 *   xl    sheets, drawers and the workspace sidebar
 *   full  only for capsules: primary CTA, switches, active-tab pill
 *
 * Do not wrap every text action in a rounded outline. Text actions sit on
 * the glass surface directly; selected rows use a single tinted shape.
 */
export const RADIUS = {
  xs: 6,
  s: 10,
  m: 14,
  l: 20,
  xl: 28,
  full: 999,
};

/** Shared shell/chrome measurements (P1-02 uses these too). */
export const SHELL = {
  topBarHeight: 56,
  pageGutter: 20,
  pageGutterCompact: 16,
  sidebarWidth: 280,
  rightRailWidth: 340,
  minContentWidth: 360,
  composerRadius: 28,
  panelRadius: 28,
  cardRadius: 20,
};

/**
 * Backdrop sampling used by the frosted chrome. systemMaterial is scoped to
 * Navigation title bars, bottom TabBars and dialogs on API 26, so ordinary
 * surfaces use one backgroundEffect pass (never blur + backdropBlur + blurStyle
 * together). Colors come from the theme's glass_* resources.
 */
export const GLASS = {
  radiusSoft: 16,
  radius: 24,
  radiusStrong: 30,
  saturation: 1.16,
  brightness: 1.04,
};

export const MOTION = {
  pressMs: 100,
  fastMs: 180,
  mediumMs: 280,
  slowMs: 700,
  pulseMs: 2800,
  sweepMs: 5200,
};

/** Reduced motion removes transitions while keeping state changes immediate. */
export function motionMs(baseMs: number, reduceMotion: boolean): number {
  if (reduceMotion) {
    return 0;
  }
  return baseMs > 0 ? baseMs : 0;
}

export function shouldAnimate(reduceMotion: boolean): boolean {
  return !reduceMotion;
}

export interface TypeToken {
  readonly size: number;
  readonly lineHeight: number;
  readonly weight: number;
}

/**
 * Font sizes are fp and never fixed px. P1-05 adds
 * AppScope/resources/base/profile/configuration.json with
 * fontSizeScale=followSystem (fontSizeMaxScale=1.75), so numeric .fontSize()
 * values now actually follow the system setting up to that cap.
 */
export const TYPE_HERO: TypeToken = { size: 30, lineHeight: 38, weight: 700 };
export const TYPE_H1: TypeToken = { size: 24, lineHeight: 32, weight: 700 };
export const TYPE_H2: TypeToken = { size: 20, lineHeight: 28, weight: 700 };
export const TYPE_BRAND: TypeToken = { size: 17, lineHeight: 24, weight: 700 };
export const TYPE_TITLE: TypeToken = { size: 16, lineHeight: 22, weight: 500 };
export const TYPE_ROW: TypeToken = { size: 15, lineHeight: 22, weight: 500 };
export const TYPE_SUBTITLE: TypeToken = { size: 14, lineHeight: 20, weight: 500 };
export const TYPE_BODY: TypeToken = { size: 16, lineHeight: 24, weight: 400 };
export const TYPE_BODY_SM: TypeToken = { size: 14, lineHeight: 22, weight: 400 };
export const TYPE_CAPTION: TypeToken = { size: 12.5, lineHeight: 19, weight: 400 };
export const TYPE_CAPTION_SM: TypeToken = { size: 12, lineHeight: 18, weight: 400 };
export const TYPE_MICRO: TypeToken = { size: 11, lineHeight: 16, weight: 500 };
export const TYPE_CODE: TypeToken = { size: 14, lineHeight: 22, weight: 400 };
export const TYPE_BUTTON: TypeToken = { size: 16, lineHeight: 22, weight: 500 };

/** Semantic colours mirrored from element/color.json for contrast tests. */
export interface SemanticPalette {
  readonly bg: string;
  readonly card: string;
  readonly inputBg: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textTertiary: string;
  readonly brand: string;
  readonly brandText: string;
  readonly onBrand: string;
  readonly error: string;
  readonly warning: string;
  readonly brandTint: string;
  readonly onBrandTint: string;
}

export const LIGHT_PALETTE: SemanticPalette = {
  bg: '#EDF3F8',
  card: '#FFFFFF',
  inputBg: '#F5F7FA',
  textPrimary: '#16212C',
  textSecondary: '#55616F',
  textTertiary: '#5F6B79',
  brand: '#0A7F74',
  brandText: '#08766C',
  onBrand: '#FFFFFF',
  error: '#B3261E',
  warning: '#8A5300',
  brandTint: '#E4F5F2',
  onBrandTint: '#075E57',
};

export const DARK_PALETTE: SemanticPalette = {
  bg: '#070C12',
  card: '#131A22',
  inputBg: '#1B242E',
  textPrimary: '#F2F5F8',
  textSecondary: '#B0BCC8',
  textTertiary: '#8E9AA8',
  brand: '#5FE0CF',
  brandText: '#6FE5D6',
  onBrand: '#003A35',
  error: '#FF938A',
  warning: '#FFD08A',
  brandTint: '#0E2B29',
  onBrandTint: '#8FEDE0',
};

export function paletteFor(mode: string | undefined | null): SemanticPalette {
  return parseThemeMode(mode) === THEME_MODE_DARK ? DARK_PALETTE : LIGHT_PALETTE;
}

function channelToLinear(value: number): number {
  const v: number = value / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/** WCAG relative luminance for #RRGGBB. */
export function relativeLuminance(hex: string): number {
  const clean: string = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length !== 6) {
    return 0;
  }
  const r: number = parseInt(clean.slice(0, 2), 16);
  const g: number = parseInt(clean.slice(2, 4), 16);
  const b: number = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

/** WCAG contrast ratio between two #RRGGBB colours. */
export function contrastRatio(foreground: string, background: string): number {
  const a: number = relativeLuminance(foreground);
  const b: number = relativeLuminance(background);
  const light: number = Math.max(a, b);
  const dark: number = Math.min(a, b);
  return (light + 0.05) / (dark + 0.05);
}
