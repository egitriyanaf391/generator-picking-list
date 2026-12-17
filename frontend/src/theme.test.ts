// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Dibaca langsung dari disk: impor `?raw` kosong di test karena vitest memakai `css: false`.
const css = readFileSync(new URL('./index.css', import.meta.url), 'utf-8');

type Oklch = [number, number, number];

/** Membaca nilai `oklch(L C H)` sebuah variabel di dalam blok selector (`:root` atau `.dark`). */
function readOklch(selector: string, variable: string): Oklch {
  const block = css.match(new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`))?.[1];
  const value = block?.match(new RegExp(`--${variable}:\\s*oklch\\(([^)]+)\\)`))?.[1];
  if (!value) throw new Error(`Variabel --${variable} di ${selector} tidak ditemukan`);
  const [l, c, h] = value.split(/\s+/).map(Number);
  return [l, c, h];
}

/** Luminans relatif WCAG dari warna OKLCH (lewat OKLab → sRGB linear, dipotong ke gamut sRGB). */
function luminance([lightness, chroma, hue]: Oklch): number {
  const rad = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(rad);
  const b = chroma * Math.sin(rad);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const r = clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const bl = clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

function contrast(x: Oklch, y: Oklch): number {
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

describe('tema warna', () => {
  it('perhitungan kontras sesuai WCAG (hitam vs putih = 21:1)', () => {
    expect(contrast([0, 0, 0], [1, 0, 0])).toBeCloseTo(21, 1);
  });

  it.each([':root', '.dark'])('primary di %s berwarna biru', (selector) => {
    const [, chroma, hue] = readOklch(selector, 'primary');
    expect(chroma).toBeGreaterThan(0.08);
    expect(hue).toBeGreaterThanOrEqual(240);
    expect(hue).toBeLessThanOrEqual(270);
  });

  it.each([':root', '.dark'])('teks primary-foreground di atas primary (%s) minimal 4.5:1', (selector) => {
    expect(contrast(readOklch(selector, 'primary'), readOklch(selector, 'primary-foreground'))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([':root', '.dark'])('teks primary (varian link) di atas background (%s) minimal 4.5:1', (selector) => {
    expect(contrast(readOklch(selector, 'primary'), readOklch(selector, 'background'))).toBeGreaterThanOrEqual(4.5);
  });
});
