import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { isDaytime } from '../babylon/SunController';
import { getSetting, getSettings, updateSettings } from '../services/settingsStore';
import type { AppSettings } from '../services/settingsStore';

type ThemeMode = 'dark' | 'light' | 'auto' | 'system';
type ResolvedTheme = 'dark' | 'light';

/* ── colour palettes (Apple system-inspired) ── */
// Index-aligned across dark/light: SettingsModal maps a pick to the same
// index when the theme flips.

export const BG_DARK = [
  { hex: '#111113', label: 'Graphite' },
  { hex: '#000000', label: 'Black' },
  { hex: '#1c1c1e', label: 'Space Gray' },
  { hex: '#0e1525', label: 'Midnight' },
  { hex: '#17142a', label: 'Deep Purple' },
  { hex: '#0f1a16', label: 'Forest' },
];

export const BG_LIGHT = [
  { hex: '#f2f2f7', label: 'System Gray' },
  { hex: '#ffffff', label: 'White' },
  { hex: '#e5e5ea', label: 'Silver' },
  { hex: '#eef4fb', label: 'Sky' },
  { hex: '#f3f0fa', label: 'Lavender' },
  { hex: '#eef7f1', label: 'Mint' },
];

export const PRIMARY_ACCENTS = [
  { hex: '#0a84ff', label: 'Blue' },
  { hex: '#5e5ce6', label: 'Indigo' },
  { hex: '#ff375f', label: 'Pink' },
  { hex: '#ff9f0a', label: 'Orange' },
  { hex: '#bf5af2', label: 'Purple' },
  { hex: '#40c8e0', label: 'Teal' },
];

export const STATUS_ACCENTS = [
  { hex: '#30d158', label: 'Green' },
  { hex: '#0a84ff', label: 'Blue' },
  { hex: '#ffd60a', label: 'Yellow' },
  { hex: '#ff375f', label: 'Pink' },
  { hex: '#40c8e0', label: 'Teal' },
  { hex: '#bf5af2', label: 'Purple' },
];

export const PANEL_BG_DARK = [
  { hex: '#1c1c1e', label: 'Space Gray' },
  { hex: '#000000', label: 'Black' },
  { hex: '#2c2c2e', label: 'Graphite' },
  { hex: '#141c2e', label: 'Midnight' },
  { hex: '#1f1a33', label: 'Deep Purple' },
  { hex: '#13211b', label: 'Forest' },
];

export const PANEL_BG_LIGHT = [
  { hex: '#ffffff', label: 'White' },
  { hex: '#f2f2f7', label: 'System Gray' },
  { hex: '#e5e5ea', label: 'Silver' },
  { hex: '#f0f6ff', label: 'Sky' },
  { hex: '#f6f2ff', label: 'Lavender' },
  { hex: '#f0faf4', label: 'Mint' },
];

/* ── defaults per theme ── */

const THEME_DEFAULTS = {
  dark: {
    bg: '#111113', surface: '#1c1c1e', accent: '#0a84ff', green: '#30d158',
    border: 'rgba(255, 255, 255, 0.10)', border2: 'rgba(255, 255, 255, 0.18)',
    // Specular rim of glass surfaces (subtle / large border style)
    glassEdge: 'rgba(255, 255, 255, 0.14)', glassEdgeStrong: 'rgba(255, 255, 255, 0.26)',
    backdrop: 'rgba(0, 0, 0, 0.32)',
  },
  light: {
    bg: '#f2f2f7', surface: '#ffffff', accent: '#007aff', green: '#34c759',
    border: 'rgba(0, 0, 0, 0.10)', border2: 'rgba(0, 0, 0, 0.18)',
    glassEdge: 'rgba(255, 255, 255, 0.75)', glassEdgeStrong: 'rgba(255, 255, 255, 0.95)',
    backdrop: 'rgba(0, 0, 0, 0.18)',
  },
};

/** Translucency of modal sheets (always glass, independent of panelOpacity). */
const MODAL_GLASS_ALPHA = 0.72;
/** Side-panel glass alpha at panelOpacity = 100 %; lower keeps the scene visible through it. */
const PANEL_GLASS_MAX_ALPHA = 0.6;

/* ── helpers ── */

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function darkenHex(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = 1 - amount;
  return `#${[r, g, b].map(c => Math.round(c * f).toString(16).padStart(2, '0')).join('')}`;
}

function lightenHex(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `#${[r, g, b].map(c => Math.round(c + (255 - c) * amount).toString(16).padStart(2, '0')).join('')}`;
}

// Large continuous radii in the Apple style; inner elements derive concentric radii from it.
const CORNER_MAP = { sharp: '0px', soft: '22px', round: '32px' } as const;

/* ── apply appearance CSS variables ── */

function applyAppearance(resolved: ResolvedTheme) {
  const s = getSettings().appearance;
  const d = THEME_DEFAULTS[resolved];
  const root = document.documentElement.style;

  // Background
  const bg = s.bgColor || d.bg;
  root.setProperty('--bg', bg);

  // Primary accent
  const accent = s.primaryAccent || d.accent;
  root.setProperty('--accent', accent);
  const accentDim = resolved === 'dark' ? darkenHex(accent, 0.7) : lightenHex(accent, 0.85);
  root.setProperty('--accent-dim', accentDim);

  // Status accent
  const status = s.statusAccent || d.green;
  root.setProperty('--green', status);

  // Panel / surface
  const surface = s.panelBgColor || d.surface;
  root.setProperty('--surface', surface);

  // Modal surface: translucent glass tinted with panelBgColor
  const [sr, sg, sb] = hexToRgb(surface);
  root.setProperty('--surface-alpha', `rgba(${sr}, ${sg}, ${sb}, ${MODAL_GLASS_ALPHA})`);

  // Side panel / floating controls glass (same tint, strength from panelOpacity)
  const alpha = (s.panelOpacity / 100) * PANEL_GLASS_MAX_ALPHA;
  root.setProperty('--side-panel-bg', `rgba(${sr}, ${sg}, ${sb}, ${alpha.toFixed(3)})`);

  // Panel dots
  if (s.panelDots) {
    const dotColor = resolved === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    root.setProperty('--panel-dots', `radial-gradient(circle at 1px 1px, ${dotColor} 1px, transparent 0)`);
    root.setProperty('--panel-dots-size', '24px 24px');
  } else {
    root.setProperty('--panel-dots', 'none');
    root.setProperty('--panel-dots-size', 'auto');
  }

  // Backdrop
  root.setProperty('--backdrop-bg', s.backdropObscure ? d.backdrop : 'transparent');
  root.setProperty('--backdrop-blur', s.backdropBlur ? 'blur(10px)' : 'none');

  // Borders — --border/--border2 always available for inputs/sliders;
  // --panel-border controls panel/card/modal borders separately
  root.setProperty('--border', d.border);
  root.setProperty('--border2', d.border2);
  if (s.borderStyle === 'none') {
    root.setProperty('--panel-border', 'transparent');
    root.setProperty('--panel-border-width', '0px');
  } else if (s.borderStyle === 'large') {
    root.setProperty('--panel-border', d.glassEdgeStrong);
    root.setProperty('--panel-border-width', '2px');
  } else {
    root.setProperty('--panel-border', d.glassEdge);
    root.setProperty('--panel-border-width', '1px');
  }

  // Corner radius
  root.setProperty('--corner-radius', CORNER_MAP[s.cornerRadius]);

  // Notify listeners (e.g. 3D scene) that appearance changed
  window.dispatchEvent(new CustomEvent('appearance-changed'));
}

/* ── context ── */

interface ThemeValue {
  theme: ThemeMode;
  resolved: ResolvedTheme;
  setTheme: (t: ThemeMode) => void;
  updateAutoTheme: (minutes?: number) => void;
  refreshAppearance: () => void;
}

const ThemeContext = createContext<ThemeValue>({
  theme: 'dark',
  resolved: 'dark',
  setTheme: () => {},
  updateAutoTheme: () => {},
  refreshAppearance: () => {},
});

const DEFAULT_LAT = 43.6077;
const DEFAULT_LNG = 3.8766;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(
    () => getSetting('appearance').theme,
  );

  const [resolved, setResolved] = useState<ResolvedTheme>(() => {
    if (theme === 'auto') return isDaytime(DEFAULT_LAT, DEFAULT_LNG) ? 'light' : 'dark';
    if (theme === 'system') return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    return theme as ResolvedTheme;
  });

  const themeRef = useRef(theme);
  themeRef.current = theme;

  const resolvedRef = useRef(resolved);
  resolvedRef.current = resolved;

  const setTheme = useCallback((t: ThemeMode) => {
    updateSettings('appearance', { theme: t });
    setThemeState(t);
  }, []);

  const updateAutoTheme = useCallback((minutes?: number) => {
    if (themeRef.current !== 'auto') return;
    const day = isDaytime(DEFAULT_LAT, DEFAULT_LNG, minutes);
    setResolved(day ? 'light' : 'dark');
  }, []);

  const refreshAppearance = useCallback(() => {
    applyAppearance(resolvedRef.current);
  }, []);

  // When theme mode changes, resolve immediately
  useEffect(() => {
    if (theme === 'auto') {
      setResolved(isDaytime(DEFAULT_LAT, DEFAULT_LNG) ? 'light' : 'dark');
    } else if (theme === 'system') {
      setResolved(window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    } else {
      setResolved(theme as ResolvedTheme);
    }
  }, [theme]);

  // Listen for system theme changes
  useEffect(() => {
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setResolved(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [theme]);

  // Apply data-theme attribute AND custom appearance variables
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolved);
    applyAppearance(resolved);
  }, [resolved]);

  return (
    <ThemeContext.Provider value={{ theme, resolved, setTheme, updateAutoTheme, refreshAppearance }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
