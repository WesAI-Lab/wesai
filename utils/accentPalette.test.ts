import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCENT_PALETTES,
  DEFAULT_ACCENT_PALETTE,
  getAccentPalette,
  isValidAccentPalette,
  resolveAccentPaletteId,
  applyAccentPalette,
  ACCENT_PALETTE_STORAGE_KEY,
} from './accentPalette';

describe('accentPalette', () => {
  it('defines all 7 unique brand accent palettes with tuned gradient and light-ink colors', () => {
    assert.equal(ACCENT_PALETTES.length, 7);
    const ids = new Set(ACCENT_PALETTES.map((p) => p.id));
    assert.equal(ids.size, 7);
    for (const palette of ACCENT_PALETTES) {
      assert.match(palette.hex, /^#[0-9a-f]{6}$/i);
      assert.match(palette.secondaryHex, /^#[0-9a-f]{6}$/i);
      assert.match(palette.lightInkHex, /^#[0-9a-f]{6}$/i);
      assert.ok(palette.onSolid === '#020202' || palette.onSolid === '#ffffff');
    }
  });

  it('validates known palette IDs and falls back safely to turquoise', () => {
    assert.equal(isValidAccentPalette('violet'), true);
    assert.equal(isValidAccentPalette('azure'), true);
    assert.equal(isValidAccentPalette('neon-pink'), false);
    assert.equal(isValidAccentPalette(null), false);
    assert.equal(resolveAccentPaletteId('amber'), 'amber');
    assert.equal(resolveAccentPaletteId('invalid'), DEFAULT_ACCENT_PALETTE);
    assert.equal(resolveAccentPaletteId(undefined), DEFAULT_ACCENT_PALETTE);
  });

  it('returns the full palette definition for valid and invalid inputs', () => {
    assert.equal(getAccentPalette('rose').name, 'Rose');
    assert.equal(getAccentPalette('unknown').id, DEFAULT_ACCENT_PALETTE);
  });

  it('applies normalized palette ID to documentElement and localStorage when present', () => {
    const originalDoc = (globalThis as any).document;
    const originalWin = (globalThis as any).window;
    const attrs: Record<string, string> = {};
    const store: Record<string, string> = {};
    let dispatchedEvents = 0;

    (globalThis as any).document = {
      documentElement: {
        setAttribute: (k: string, v: string) => {
          attrs[k] = v;
        },
      },
    };
    (globalThis as any).window = {
      localStorage: {
        setItem: (k: string, v: string) => {
          store[k] = v;
        },
      },
      dispatchEvent: () => {
        dispatchedEvents += 1;
        return true;
      },
    };

    try {
      const applied = applyAccentPalette('cobalt');
      assert.equal(applied, 'cobalt');
      assert.equal(attrs['data-palette'], 'cobalt');
      assert.equal(store[ACCENT_PALETTE_STORAGE_KEY], 'cobalt');
      assert.equal(dispatchedEvents, 1);

      const fallback = applyAccentPalette('bogus', { persist: true, dispatch: false });
      assert.equal(fallback, DEFAULT_ACCENT_PALETTE);
      assert.equal(attrs['data-palette'], DEFAULT_ACCENT_PALETTE);
      assert.equal(store[ACCENT_PALETTE_STORAGE_KEY], DEFAULT_ACCENT_PALETTE);
      assert.equal(dispatchedEvents, 1);
    } finally {
      (globalThis as any).document = originalDoc;
      (globalThis as any).window = originalWin;
    }
  });
});
