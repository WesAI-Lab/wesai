export type AccentPaletteId =
  | 'turquoise'
  | 'emerald'
  | 'azure'
  | 'cobalt'
  | 'violet'
  | 'amber'
  | 'rose';

export interface AccentPaletteDefinition {
  id: AccentPaletteId;
  name: string;
  hex: string;
  secondaryHex: string;
  lightInkHex: string;
  onSolid: '#020202' | '#ffffff';
}

export const DEFAULT_ACCENT_PALETTE: AccentPaletteId = 'turquoise';
export const ACCENT_PALETTE_STORAGE_KEY = 'wesai_accent_palette';
export const ACCENT_PALETTE_EVENT = 'palette-change';

export const ACCENT_PALETTES: readonly AccentPaletteDefinition[] = [
  {
    id: 'turquoise',
    name: 'Turquoise',
    hex: '#34d399',
    secondaryHex: '#22d3ee',
    lightInkHex: '#047857',
    onSolid: '#020202',
  },
  {
    id: 'emerald',
    name: 'Emerald',
    hex: '#10b981',
    secondaryHex: '#14b8a6',
    lightInkHex: '#047857',
    onSolid: '#020202',
  },
  {
    id: 'azure',
    name: 'Vivid Azure',
    hex: '#22d3ee',
    secondaryHex: '#3b82f6',
    lightInkHex: '#0e7490',
    onSolid: '#020202',
  },
  {
    id: 'cobalt',
    name: 'Cobalt',
    hex: '#3b82f6',
    secondaryHex: '#6366f1',
    lightInkHex: '#1d4ed8',
    onSolid: '#ffffff',
  },
  {
    id: 'violet',
    name: 'Violet',
    hex: '#8b5cf6',
    secondaryHex: '#d946ef',
    lightInkHex: '#6d28d9',
    onSolid: '#ffffff',
  },
  {
    id: 'amber',
    name: 'Amber',
    hex: '#f59e0b',
    secondaryHex: '#f97316',
    lightInkHex: '#b45309',
    onSolid: '#020202',
  },
  {
    id: 'rose',
    name: 'Rose',
    hex: '#f43f5e',
    secondaryHex: '#ec4899',
    lightInkHex: '#be123c',
    onSolid: '#ffffff',
  },
] as const;

const VALID_PALETTE_IDS = new Set<string>(ACCENT_PALETTES.map((p) => p.id));

export function isValidAccentPalette(value: unknown): value is AccentPaletteId {
  return typeof value === 'string' && VALID_PALETTE_IDS.has(value);
}

export function resolveAccentPaletteId(value: unknown): AccentPaletteId {
  return isValidAccentPalette(value) ? value : DEFAULT_ACCENT_PALETTE;
}

export function getAccentPalette(value: unknown): AccentPaletteDefinition {
  const id = resolveAccentPaletteId(value);
  return ACCENT_PALETTES.find((p) => p.id === id) || ACCENT_PALETTES[0];
}

export function readStoredAccentPalette(): AccentPaletteId {
  if (typeof window === 'undefined') return DEFAULT_ACCENT_PALETTE;
  try {
    return resolveAccentPaletteId(window.localStorage.getItem(ACCENT_PALETTE_STORAGE_KEY));
  } catch {
    return DEFAULT_ACCENT_PALETTE;
  }
}

export function applyAccentPalette(
  rawId: unknown,
  options?: { persist?: boolean; dispatch?: boolean }
): AccentPaletteId {
  const id = resolveAccentPaletteId(rawId);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-palette', id);
  }
  if (options?.persist !== false && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ACCENT_PALETTE_STORAGE_KEY, id);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
  if (options?.dispatch !== false && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ACCENT_PALETTE_EVENT));
  }
  return id;
}
