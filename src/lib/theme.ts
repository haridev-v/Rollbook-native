import { ThemeSpec } from '../types/rollbook';

export const THEME_PRESETS: ThemeSpec[] = [
  {
    id: 'heritage_oxblood',
    name: 'Heritage Oxblood',
    subtitle: 'Original mineral sage header, deep oxblood glass dock & warm parchment',
    dockHex: '#4E121E',
    headerHex: '#719588',
    paperHex: '#F8F9F2',
    accentHex: '#28615F',
    highlightHex: '#502832',
  },
  {
    id: 'petrol_stone',
    name: 'Petrol & Stone',
    subtitle: 'Deep petrol glass dock, cool film-leader stone header & archival paper',
    dockHex: '#133D42',
    headerHex: '#7E8B8A',
    paperHex: '#F6F5F0',
    accentHex: '#1C595D',
    highlightHex: '#662030',
  },
  {
    id: 'racing_green_brass',
    name: 'Racing Green & Brass',
    subtitle: 'British racing green glass dock, aged camera brass header & silver pearl',
    dockHex: '#143A28',
    headerHex: '#B8935A',
    paperHex: '#F5F6F2',
    accentHex: '#1D563B',
    highlightHex: '#6E2C24',
  },
  {
    id: 'darkroom_graphite',
    name: 'Darkroom Graphite',
    subtitle: 'Anodized graphite glass dock, neutral film-leader grey & darkroom ruby',
    dockHex: '#24292E',
    headerHex: '#798086',
    paperHex: '#F5F5F2',
    accentHex: '#2D3B44',
    highlightHex: '#7E2434',
  },
  {
    id: 'royal_amethyst',
    name: 'Royal Amethyst',
    subtitle: 'Imperial plum glass dock, warm champagne taupe header & soft alabaster',
    dockHex: '#3F1936',
    headerHex: '#988B88',
    paperHex: '#F8F6F4',
    accentHex: '#533159',
    highlightHex: '#732346',
  },
  {
    id: 'vintage_silver',
    name: 'Vintage Silver',
    subtitle: 'Brushed silver camera top plate, fine metallic edge & oxblood glass dock',
    dockHex: '#4E121E',
    headerHex: '#C8CFCF',
    paperHex: '#F7F6F1',
    accentHex: '#28615F',
    highlightHex: '#502832',
  },
  {
    id: 'material_honesty',
    name: 'Material Honesty',
    subtitle: 'Raw satin chrome top plate, vulcanite chassis, unbleached cotton rag & blued steel',
    dockHex: '#1F2123',
    headerHex: '#C8CCD0',
    paperHex: '#F4F1EA',
    accentHex: '#3F4347',
    highlightHex: '#7D3F2A',
  },
  {
    id: 'field_draft',
    name: 'Field Draft',
    subtitle: 'Lightweight flat-shader finish for slower or battery-saving phones — fast, zero heavy GPU passes',
    dockHex: '#22262A',
    headerHex: '#D9DCDF',
    paperHex: '#F6F5F0',
    accentHex: '#26585B',
    highlightHex: '#783228',
  },
];

export const LIGHTWEIGHT_THEME_ID = 'field_draft';

export function isLightweightTheme(themeId: string): boolean {
  return themeId === LIGHTWEIGHT_THEME_ID;
}

/** Detects slower or constrained hardware so first-launch can auto-select Field Draft. */
export function detectSlowDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  try {
    const nav = navigator as Navigator & { deviceMemory?: number };
    if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4) return true;
    if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4) {
      return true;
    }
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return true;
    }
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
      if (
        renderer.includes('swiftshader') ||
        renderer.includes('llvmpipe') ||
        renderer.includes('software') ||
        renderer.includes('basic render')
      ) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export const DEFAULT_THEME: ThemeSpec =
  THEME_PRESETS.find((t) => t.id === 'vintage_silver') ?? THEME_PRESETS[0];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 6 ? clean : '000000', 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

function linearize(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatio(h1: string, h2: string): number {
  const l1 = relativeLuminance(h1);
  const l2 = relativeLuminance(h2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function deriveThemeTokens(spec: ThemeSpec) {
  const paperLum = relativeLuminance(spec.paperHex);
  const isLightPaper = paperLum >= 0.35;
  const ink = isLightPaper
    ? mixHex('#141718', spec.accentHex, 0.18)
    : '#F6F5F0';
  const inkMuted = isLightPaper
    ? mixHex('#434B4D', spec.accentHex, 0.1)
    : '#C4CCCE';
  const surface = isLightPaper
    ? mixHex('#FFFFFF', spec.paperHex, 0.22)
    : mixHex('#1C2122', spec.paperHex, 0.18);

  const darkHeaderInk = mixHex('#111716', spec.headerHex, 0.1);
  const lightHeaderInk = '#F7F5EE';
  const headerInk =
    contrastRatio(spec.headerHex, darkHeaderInk) >= contrastRatio(spec.headerHex, lightHeaderInk)
      ? darkHeaderInk
      : lightHeaderInk;

  const dockInactive = relativeLuminance(spec.dockHex) < 0.36 ? '#FFF6EA' : '#1B1F22';
  const dockActive = mixHex('#181A1D', spec.dockHex, 0.55);

  return {
    ink,
    inkMuted,
    surface,
    headerInk,
    dockInactive,
    dockActive,
    border: isLightPaper ? 'rgba(28, 32, 33, 0.12)' : 'rgba(246, 245, 240, 0.14)',
  };
}

export function applyThemeToDocument(spec: ThemeSpec) {
  const tokens = deriveThemeTokens(spec);
  const root = document.documentElement;
  root.style.setProperty('--rb-dock', spec.dockHex);
  root.style.setProperty('--rb-header', spec.headerHex);
  root.style.setProperty('--rb-paper', spec.paperHex);
  root.style.setProperty('--rb-surface', tokens.surface);
  root.style.setProperty('--rb-accent', spec.accentHex);
  root.style.setProperty('--rb-highlight', spec.highlightHex);
  root.style.setProperty('--rb-ink', tokens.ink);
  root.style.setProperty('--rb-ink-muted', tokens.inkMuted);
  root.style.setProperty('--rb-header-ink', tokens.headerInk);
  root.style.setProperty('--rb-dock-inactive', tokens.dockInactive);
  root.style.setProperty('--rb-dock-active', tokens.dockActive);
  root.style.setProperty('--rb-border', tokens.border);
}
