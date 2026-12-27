// Logic of the design language without React (app-foundation registry module `design`).
// Registry-owned: do not edit in an application; `frontend-registry check` fails on any change.
// Brand override at runtime, contrast checks, amounts, swipe and popover geometry, token reading
// for canvas charts. Pure functions first; the few DOM helpers say so.

/** The brand variables an app's brand file or a platform may set (docs/design-language.md). */
export const BRAND_KEYS = [
  '--brand-core',
  '--brand-partner',
  '--brand-partner-end',
  '--brand-text',
  '--brand-indicator',
  '--brand-on-core',
  '--brand-soft',
  '--brand-negative',
  '--brand-positive',
  '--brand-positive-text',
  '--brand-warning',
  '--brand-logo-field',
  '--brand-logo-ink',
  '--brand-surface',
  '--brand-page',
  '--brand-accent-2',
  '--brand-on-accent-2',
  '--brand-accent-2-dark',
  '--brand-on-accent-2-dark',
  '--brand-core-dark',
  '--brand-on-core-dark',
  '--brand-text-dark',
  '--brand-indicator-dark',
  '--brand-soft-dark',
  '--brand-negative-dark',
  '--brand-positive-dark',
  '--brand-warning-dark',
  '--brand-surface-dark',
  '--brand-page-dark',
  '--brand-ink',
  '--brand-ink-muted',
  '--brand-ink-subtle',
  '--brand-line',
  '--brand-fill',
  '--brand-line-input',
  '--brand-raised',
  '--brand-ink-dark',
  '--brand-ink-muted-dark',
  '--brand-ink-subtle-dark',
  '--brand-line-dark',
  '--brand-fill-dark',
  '--brand-line-input-dark',
  '--brand-raised-dark',
  '--brand-font',
  '--brand-font-display',
  '--brand-font-numeric',
  '--brand-font-adjust',
  '--brand-tracking',
  '--brand-logo-radius',
  '--brand-tabbar-style',
  '--brand-shape',
  '--brand-list',
  '--brand-density',
  '--brand-head',
  '--brand-nav',
  '--brand-surfaces',
  '--brand-sel',
  '--brand-accent2',
  '--brand-elevation',
  '--brand-sheet',
  '--brand-content-max',
  '--brand-content-align',
  '--brand-chip',
  '--brand-data-1',
  '--brand-data-1-text',
  '--brand-data-2',
  '--brand-data-2-text',
  '--brand-data-3',
  '--brand-data-3-text',
  '--brand-data-4',
  '--brand-data-4-text',
  '--brand-data-5',
  '--brand-data-5-text',
  '--brand-data-6',
  '--brand-data-6-text',
  '--brand-data-7',
  '--brand-data-7-text',
  '--brand-data-8',
  '--brand-data-8-text',
  '--brand-data-positive',
  '--brand-data-positive-text',
  '--brand-data-negative',
  '--brand-data-negative-text',
  '--brand-data-neutral',
  '--brand-data-neutral-text',
  '--brand-data-muted',
  '--brand-data-muted-text',
] as const;
export type BrandKey = (typeof BRAND_KEYS)[number];
export type Brand = Partial<Record<BrandKey, string>>;

const MAX_VALUE = 240;
// A value is a colour, a font list, a length or a color-mix of those: no declarations, blocks,
// URLs, imports or escapes can pass.
const SAFE_VALUE = /^[\w\s#%.,'"()+\-*/]+$/;

/**
 * The entries of `input` that are known brand variables with a harmless value. Anything else
 * (unknown keys, objects, url(), semicolons, braces, overlong strings) is dropped, so a brand
 * file served by a platform cannot inject CSS.
 */
export function sanitizeBrand(input: unknown): Brand {
  const out: Brand = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const key of BRAND_KEYS) {
    const value = (input as Record<string, unknown>)[key];
    if (typeof value !== 'string') continue;
    const v = value.trim();
    if (!v || v.length > MAX_VALUE || !SAFE_VALUE.test(v) || /url\s*\(|expression\s*\(|\/\*/i.test(v)) continue;
    out[key] = v;
  }
  return out;
}

/** DOM: sets the sanitized brand as inline custom properties on `root` (they win over the brand
 *  file). Returns the keys set. */
export function applyBrand(input: unknown, root: HTMLElement = document.documentElement): BrandKey[] {
  const brand = sanitizeBrand(input);
  const keys = Object.keys(brand) as BrandKey[];
  for (const key of keys) root.style.setProperty(key, brand[key] as string);
  for (const [name, allowed] of Object.entries(PRESETS)) {
    const value = brand[PRESET_KEYS[name as keyof typeof PRESETS]];
    if (value && (allowed as readonly string[]).includes(value)) setPreset(root, name, value, allowed[0]);
  }
  // data-brand names the brand on the root (a "name" in the brand file, else the one already
  // there, else "custom"). Writing it, even unchanged, tells profile-theme.js to take the status
  // bar colour (theme-color) from the page again.
  const name = input && typeof input === 'object' && typeof (input as { name?: unknown }).name === 'string' ? (input as { name: string }).name : '';
  root.setAttribute('data-brand', name || root.getAttribute('data-brand') || 'custom');
  return keys;
}

/** The presets a brand chooses as data-ds-* on `root` (the first value is the default and writes
 *  no attribute): --brand-shape medium|sharp|soft|round|rounder, --brand-list flat|grouped, --brand-density
 *  regular|compact, --brand-head outside|inside, --brand-nav side|top, --brand-surfaces v1|v2
 *  (data-ds-surface), --brand-sel tint|bar, --brand-accent2 off|on, --brand-elevation
 *  flat|raised|medium|deep|floating, --brand-sheet solid|glass, --brand-content-align center|start
 *  (data-ds-align), --brand-chip regular|large (data-ds-chip: the icon chip of rows 28 or 40, a 40 one
 *  stands at the top of a two-line row with the row's air). CSS cannot switch token blocks on a variable's value in every browser, an
 *  attribute can. An attribute already written in index.html wins (pass `force` to overwrite it). */
export const PRESETS = { shape: ['medium', 'sharp', 'soft', 'round', 'rounder'], list: ['flat', 'grouped'], density: ['regular', 'compact'], head: ['outside', 'inside'], nav: ['side', 'top'], surface: ['v1', 'v2'], sel: ['tint', 'bar'], accent2: ['off', 'on'], elevation: ['flat', 'raised', 'medium', 'deep', 'floating'], sheet: ['solid', 'glass'], align: ['center', 'start'], chip: ['regular', 'large'] } as const;
/** The brand key of a preset: --brand-<name>, except surface (--brand-surface is the box colour). */
export const PRESET_KEYS: Record<keyof typeof PRESETS, BrandKey> = { shape: '--brand-shape', list: '--brand-list', density: '--brand-density', head: '--brand-head', nav: '--brand-nav', surface: '--brand-surfaces', sel: '--brand-sel', accent2: '--brand-accent2', elevation: '--brand-elevation', sheet: '--brand-sheet', align: '--brand-content-align', chip: '--brand-chip' };
function setPreset(root: HTMLElement, name: string, value: string, standard: string): void {
  if (value === standard) root.removeAttribute(`data-ds-${name}`);
  else root.setAttribute(`data-ds-${name}`, value);
}
/** Reads the presets from the CSS (an app's brand file) and writes the attributes. */
export function applyPresets(root: HTMLElement = document.documentElement, force = false): void {
  if (typeof getComputedStyle !== 'function') return;
  const style = getComputedStyle(root);
  for (const [name, allowed] of Object.entries(PRESETS)) {
    if (!force && root.hasAttribute(`data-ds-${name}`)) continue;
    const value = style.getPropertyValue(PRESET_KEYS[name as keyof typeof PRESETS]).trim();
    if ((allowed as readonly string[]).includes(value)) setPreset(root, name, value, allowed[0]);
  }
}

/** The steps a person chooses on /settings (F164), the same words as the presets: radii from
 *  sharp (boxes 6) over medium (10, the module's default) to rounder (28); the shadow under boxes
 *  from flat (the line only, the default) to floating. In order, for a picker. */
export const LOOK_STEPS = { shape: ['sharp', 'medium', 'soft', 'round', 'rounder'], elevation: ['flat', 'raised', 'medium', 'deep', 'floating'] } as const;
export type LookKey = keyof typeof LOOK_STEPS;
export type LookChoice = { shape?: (typeof PRESETS.shape)[number]; elevation?: (typeof PRESETS.elevation)[number] };
/** Where a person's choice is kept (localStorage, per origin: one app) and the attribute on <html>
 *  that profile-theme.js and applyLook write. */
export const LOOK_STORAGE: Record<LookKey, string> = { shape: 'profile.shape', elevation: 'profile.elevation' };
export const LOOK_ATTR: Record<LookKey, string> = { shape: 'data-ds-shape-choice', elevation: 'data-ds-elevation-choice' };
/** DOM: the app's own step (the brand's preset on <html>, else the module's default). */
export function lookDefault(key: LookKey, root: HTMLElement = document.documentElement): string {
  const v = root.getAttribute(`data-ds-${key}`);
  return v && (PRESETS[key] as readonly string[]).includes(v) ? v : PRESETS[key][0];
}
/** DOM: writes (or, with undefined, removes) a person's choice on <html>; unknown words are
 *  dropped. The tokens switch at once, no reload. */
export function applyLook(choice: LookChoice, root: HTMLElement = document.documentElement): void {
  for (const key of Object.keys(LOOK_ATTR) as LookKey[]) {
    if (!(key in choice)) continue;
    const v = choice[key];
    if (v && (PRESETS[key] as readonly string[]).includes(v)) root.setAttribute(LOOK_ATTR[key], v);
    else root.removeAttribute(LOOK_ATTR[key]);
  }
}

/** The layout breakpoints in px, the same numbers as --ds-bp-* in tokens.css (a test checks):
 *  narrow phone below 360, tablet upright from 744, sidebar (desk) from 900, list beside detail
 *  (split) from 1024, wide from 1240, extra wide (gutter 24) from 1600, huge (27", content 1760)
 *  from 1920, full (content as wide as the window beside the sidebar) from 2400. */
export const BREAKPOINTS = { narrow: 360, tablet: 744, desk: 900, split: 1024, wide: 1240, xwide: 1600, huge: 1920, full: 2400 } as const;
export type Breakpoint = 'phone' | 'tablet' | 'desk' | 'split' | 'wide';
/** The breakpoint a width falls in. */
export function breakpointOf(width: number): Breakpoint {
  if (width >= BREAKPOINTS.wide) return 'wide';
  if (width >= BREAKPOINTS.split) return 'split';
  if (width >= BREAKPOINTS.desk) return 'desk';
  if (width >= BREAKPOINTS.tablet) return 'tablet';
  return 'phone';
}

/**
 * DOM: fetches the platform brand (a JSON object of --brand-* values; the app's server answers
 * 200 with `{}` when the platform sets none, never 404) and applies it. Failures leave the
 * built-in brand: the page never breaks over its colours.
 */
export async function loadBrand(url?: string, root?: HTMLElement): Promise<BrandKey[]> {
  try {
    // Relative to the document, so an app served under a sub-path asks its own server
    const res = await fetch(url ?? new URL('brand.json', document.baseURI).href, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    return applyBrand(await res.json(), root);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------- colour and contrast

export interface RGBA { r: number; g: number; b: number; a: number }

/** #rgb, #rgba, #rrggbb, #rrggbbaa, rgb()/rgba() (comma or space syntax); null otherwise. */
export function parseColor(input: string): RGBA | null {
  const s = input.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,8})$/.exec(s);
  if (hex) {
    let h = hex[1] ?? '';
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  const fn = /^rgba?\(([^)]+)\)$/.exec(s);
  if (fn) {
    const parts = (fn[1] ?? '').split(/[\s,/]+/).filter(Boolean);
    const [pr, pg, pb, pa] = parts;
    if (pr === undefined || pg === undefined || pb === undefined) return null;
    const ch = (p: string) => (p.endsWith('%') ? (parseFloat(p) * 255) / 100 : parseFloat(p));
    const alpha = pa === undefined ? 1 : pa.endsWith('%') ? parseFloat(pa) / 100 : parseFloat(pa);
    const c = { r: ch(pr), g: ch(pg), b: ch(pb), a: alpha };
    return [c.r, c.g, c.b, c.a].every((x) => Number.isFinite(x)) ? c : null;
  }
  return null;
}

/** `top` drawn over an opaque `bottom`. */
export function composite(top: RGBA, bottom: RGBA): RGBA {
  const a = top.a;
  return { r: top.r * a + bottom.r * (1 - a), g: top.g * a + bottom.g * (1 - a), b: top.b * a + bottom.b * (1 - a), a: 1 };
}

/** WCAG relative luminance of an opaque colour. */
export function luminance({ r, g, b }: RGBA): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** CIELAB lightness L* (0 to 100) of an opaque colour (D65). */
export function lightness(c: string | RGBA): number {
  const rgb = typeof c === 'string' ? parseColor(c) : c;
  if (!rgb) return NaN;
  const y = luminance(rgb);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
}

/** The lightness step of a box over the page (positive when the box is lighter). The design
 *  language asks for at least 3.5 in light and 6 in dark (the box lighter than the page). */
export function lightnessGap(box: string | RGBA, page: string | RGBA): number {
  return lightness(box) - lightness(page);
}
export const BOX_GAP = { light: 3.5, dark: 6 } as const;

/** WCAG contrast ratio (1 to 21) of a foreground over a background; a translucent foreground is
 *  composited over the background first. */
export function contrastRatio(fg: string | RGBA, bg: string | RGBA): number {
  const b = typeof bg === 'string' ? parseColor(bg) : bg;
  let f = typeof fg === 'string' ? parseColor(fg) : fg;
  if (!f || !b) return NaN;
  if (f.a < 1) f = composite(f, b);
  const l1 = luminance(f);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** The contrast pairs of a palette, resolved to colours (light or dark mode). */
export interface PaletteColours {
  core: string;
  /** The app colour as a mark (active underline, progress, dot); defaults to core. */
  indicator?: string;
  onCore: string;
  text: string;
  soft: string;
  page: string;
  surface: string;
}

export interface ContrastCheck { pair: string; ratio: number; min: number; ok: boolean }

/**
 * The checks the design language promises for a brand (both modes, see docs): the text tone on
 * page, surface and soft at 4.5:1, glyphs on the core at 4.5:1, the indicator (the core unless the
 * brand sets --brand-indicator) against page and surface at 3:1: it draws marks such as the
 * active underline, progress and unread dots (WCAG 1.4.11).
 */
export function checkPalette(p: PaletteColours): ContrastCheck[] {
  const checks: Array<[string, string, string, number]> = [
    ['text on page', p.text, p.page, 4.5],
    ['text on surface', p.text, p.surface, 4.5],
    ['text on soft', p.text, p.soft, 4.5],
    ['on-core on core', p.onCore, p.core, 4.5],
    ['indicator on page', p.indicator ?? p.core, p.page, 3],
    ['indicator on surface', p.indicator ?? p.core, p.surface, 3],
  ];
  return checks.map(([pair, fg, bg, min]) => {
    const ratio = Math.round(contrastRatio(fg, bg) * 100) / 100;
    return { pair, ratio, min, ok: ratio >= min };
  });
}

/**
 * DOM: the computed colour of a token as rgba(), for canvas and chart libraries that cannot read
 * CSS variables (ECharts). `scope` decides the mode: pass an element inside a dark subtree to read
 * the dark value. color-mix and light-dark are resolved by the browser.
 */
export function resolveColor(token: string, scope: Element = document.documentElement): string {
  const probe = document.createElement('span');
  probe.style.color = `var(${token})`;
  probe.style.display = 'none';
  scope.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  return normalizeColor(computed);
}

/** DOM: several tokens at once (see resolveColor). */
export function resolveTokens<T extends string>(tokens: readonly T[], scope?: Element): Record<T, string> {
  const out = {} as Record<T, string>;
  for (const t of tokens) out[t] = resolveColor(t, scope);
  return out;
}

/** A colour as #rrggbb (or #rrggbbaa when not opaque), for chart code that mixes hex strings.
 *  Takes what parseColor reads (resolveColor's rgba() included); null otherwise. */
export function toHex(css: string): string | null {
  const c = parseColor(css);
  if (!c) return null;
  const h = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${h(c.r)}${h(c.g)}${h(c.b)}${c.a < 1 ? h(c.a * 255) : ''}`;
}

/** The colours a chart needs, resolved from the tokens in the mode of `scope` (hex). */
export interface ChartPalette {
  /** Series 1 to 8 (`--ds-color-data-1` … `-8`; a brand may move a slot with `--brand-data-N`). */
  series: string[];
  /** The same slots as text on page and box (labels, legends). */
  seriesText: string[];
  /** "Other", the rest of a breakdown (`--ds-color-data-0`). */
  other: string;
  /** The brand as a mark: the one highlighted series, the current point. */
  accent: string;
  ink: string;
  inkMuted: string;
  /** Grid and axis lines. */
  line: string;
  /** The box a chart sits on; tooltips and labels on it. */
  surface: string;
  page: string;
  positive: string;
  negative: string;
  /** Data by meaning, not by slot: money in (green), money out (warm, not the alarm red), a stock
   *  or net (blue), a debt or rest (grey). Never by colour alone: side, sign or legend too. */
  data: { positive: string; negative: string; neutral: string; muted: string };
}

/**
 * DOM: the chart palette from the tokens, for canvas libraries (ECharts) that cannot read CSS
 * variables. Read it again when `data-theme` or `data-brand` changes (a platform brand at run time
 * recolours the chart then); pass an element inside a dark preview to get its dark values.
 */
export function chartPalette(scope?: Element): ChartPalette {
  const hex = (token: string) => toHex(resolveColor(token, scope)) ?? '#000000';
  const slots = [1, 2, 3, 4, 5, 6, 7, 8];
  return {
    series: slots.map((i) => hex(`--ds-color-data-${i}`)),
    seriesText: slots.map((i) => hex(`--ds-color-data-${i}-text`)),
    other: hex('--ds-color-data-0'),
    accent: hex('--ds-color-indicator'),
    ink: hex('--ds-color-text'),
    inkMuted: hex('--ds-color-text-muted'),
    line: hex('--ds-color-line'),
    surface: hex('--ds-color-bg-surface'),
    page: hex('--ds-color-bg-page'),
    positive: hex('--ds-color-positive'),
    negative: hex('--ds-color-negative'),
    data: {
      positive: hex('--ds-color-data-positive'), negative: hex('--ds-color-data-negative'),
      neutral: hex('--ds-color-data-neutral'), muted: hex('--ds-color-data-muted'),
    },
  };
}

/** DOM: a length token in px (e.g. --ds-row-height). */
export function resolveLength(token: string, scope: Element = document.documentElement): number {
  const probe = document.createElement('span');
  probe.style.position = 'absolute';
  probe.style.width = `var(${token})`;
  probe.style.visibility = 'hidden';
  scope.appendChild(probe);
  const px = probe.getBoundingClientRect().width;
  probe.remove();
  return px;
}

let canvas: HTMLCanvasElement | null = null;
/** DOM: any CSS colour string (oklab(), color(srgb …)) to rgba() through a 1 px canvas. */
export function normalizeColor(css: string): string {
  const direct = parseColor(css);
  if (direct) return `rgba(${Math.round(direct.r)}, ${Math.round(direct.g)}, ${Math.round(direct.b)}, ${direct.a})`;
  canvas ??= document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return css;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgba(${r}, ${g}, ${b}, ${Math.round((a / 255) * 1000) / 1000})`;
}

// ---------------------------------------------------------------- amounts

export interface AmountFormat {
  /** BCP 47 locale (default de-CH: 1’234.50). */
  locale?: string;
  /** Fraction digits (default 2). */
  decimals?: number;
  /** A plus sign before positive values (changes, transfers in). */
  signed?: boolean;
}

/** The number of an amount: grouped, fixed decimals, a real minus (U+2212) and no unit. The Swiss
 *  group mark is the typographic apostrophe (U+2019) whatever the engine's ICU says. */
export function formatAmount(value: number, { locale = 'de-CH', decimals = 2, signed = false }: AmountFormat = {}): string {
  if (!Number.isFinite(value)) return '–';
  const abs = new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Math.abs(value)).replace(/'/g, '\u2019');
  const zero = Number(Math.abs(value).toFixed(decimals)) === 0;
  if (value < 0 && !zero) return `−${abs}`;
  if (signed && value > 0 && !zero) return `+${abs}`;
  return abs;
}

/** The decimal and group marks of a locale (de-CH: '.' and '’', de-DE: ',' and '.'). */
export function numberMarks(locale = 'de-CH'): { decimal: string; group: string } {
  let decimal = '.', group = ',';
  try {
    for (const p of new Intl.NumberFormat(locale).formatToParts(12345.6)) {
      if (p.type === 'decimal') decimal = p.value;
      else if (p.type === 'group') group = p.value;
    }
  } catch { /* an unknown locale: '.' and ',' */ }
  return { decimal, group: group.replace(/'/g, '’') };
}

const GROUPS_OF_3 = /^\d{1,3}(?:x\d{3})+$/;

/**
 * A number typed by a person, whatever their keyboard: "1’234.50", "1'234.50", "1234,50",
 * "1.234,50", "1,234.50", "−84.60", "12.–", "CHF 120", "15 %". Never drops a mark silently:
 * - apostrophes and spaces group thousands, by threes ("1’23’4" is no number); a currency (CHF, EUR, USD, Fr., €, $) or % around it
 *   is left out; a leading minus (also U+2212 or a dash) or plus is the sign;
 * - with both '.' and ',' the last one is the decimal mark and the other must group by threes;
 * - one mark that repeats groups thousands ("1.234.567"), by threes or the text is no number;
 * - one mark once is the decimal mark, except the locale's own group mark before exactly three
 *   digits: de-DE reads "1.234" as 1234, de-CH (group ’) reads "1,234" and "1.234" as 1.234.
 *   An iPhone with region Germany types ',' as its decimal: "12,5" is 12.5 in every locale.
 * - letters between digits ("12 EUR 50"), an exponent ("1e3"), brackets ("(12.00)") and more than
 *   15 significant digits (a float would round them) are no number.
 * Returns undefined for an empty text and for anything else that is no number (the caller shows
 * its error; an input keeps what was typed).
 */
export function parseNumber(text: string, locale = 'de-CH'): number | undefined {
  const marked = String(text ?? '').trim()
    .replace(/^(?:CHF|EUR|USD|Fr\.|€|\$)\s*|\s*(?:CHF|EUR|USD|Fr\.|€|\$|%)$/gi, '');
  // An apostrophe or a space groups by threes: "1’234", never "1’23’4" or "1234 567"
  if (/(?:^|\D)\d{4,}[\s  '’‘]|[\s  '’‘](?:\d{0,2}|\d{4,})(?!\d)/.test(marked)) return undefined;
  let t = marked.replace(/[\s  '’‘]/g, '');
  if (!t) return undefined;
  let sign = '';
  if (/^[-−–+]/.test(t)) { sign = t[0] === '+' ? '' : '-'; t = t.slice(1); }
  // "12.–" or "12,-": Swiss for no cents
  t = t.replace(/([.,])[-–]$/, '$1');
  if (!/^[\d.,]+$/.test(t) || !/\d/.test(t)) return undefined;
  const dots = t.split('.').length - 1, commas = t.split(',').length - 1;
  let int = t, frac = '';
  const splitAt = (i: number) => { int = t.slice(0, i); frac = t.slice(i + 1); };
  if (dots && commas) {
    const dec = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ',';
    if ((dec === '.' ? dots : commas) > 1) return undefined;
    splitAt(t.lastIndexOf(dec));
    const grp = dec === '.' ? ',' : '.';
    if (!GROUPS_OF_3.test(int.split(grp).join('x'))) return undefined;
    int = int.split(grp).join('');
  } else if (dots + commas > 1) {
    const mark = dots ? '.' : ',';
    if (!GROUPS_OF_3.test(t.split(mark).join('x'))) return undefined;
    int = t.split(mark).join('');
  } else if (dots + commas === 1) {
    const mark = dots ? '.' : ',';
    const { decimal, group } = numberMarks(locale);
    const at = t.indexOf(mark);
    if (mark !== decimal && mark === group && GROUPS_OF_3.test(t.replace(mark, 'x'))) int = t.replace(mark, '');
    else splitAt(at);
  }
  if (!/^\d*$/.test(int) || !/^\d*$/.test(frac) || (int === '' && frac === '')) return undefined;
  // More than 15 significant digits do not survive a float: never round silently
  if (`${int}${frac}`.replace(/^0+/, '').replace(/0+$/, '').length > 15) return undefined;
  const n = Number(`${sign}${int || '0'}.${frac || '0'}`);
  return Number.isFinite(n) ? n : undefined;
}

/** What an amount field reads in its text (AmountField): empty, a number, no number, more fraction
 *  digits than allowed (never rounded), or a single mark before exactly three digits where at most
 *  `decimals` are allowed ("1.234" with 2: 1’234 meant, or a typo; the field asks). */
export type AmountReading =
  | { state: 'empty' }
  | { state: 'ok'; value: number }
  | { state: 'invalid' }
  | { state: 'decimals'; value: number }
  | { state: 'ambiguous'; whole: number };

/** Reads an amount as `parseNumber` does and checks its fraction digits against `decimals`. */
export function readAmount(text: string, { locale = 'de-CH', decimals = 2 }: { locale?: string; decimals?: number } = {}): AmountReading {
  if (!String(text ?? '').trim()) return { state: 'empty' };
  const value = parseNumber(text, locale);
  if (value === undefined) return { state: 'invalid' };
  if (fractionDigits(value) <= decimals) return { state: 'ok', value };
  const bare = String(text).trim().replace(/^(?:CHF|EUR|USD|Fr\.|€|\$)\s*|\s*(?:CHF|EUR|USD|Fr\.|€|\$)$/gi, '').replace(/^[-−–+]/, '');
  if (decimals < 3 && /^\d{1,3}[.,]\d{3}$/.test(bare)) return { state: 'ambiguous', whole: Math.round(value * 1000) };
  return { state: 'decimals', value };
}

/** The fraction digits a number really has (0.1 + 0.2 counts as 1; noise past ten digits goes). */
export function fractionDigits(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const s = String(Number(Math.abs(value).toFixed(10)));
  if (/e/i.test(s)) return 10;
  const d = s.indexOf('.');
  return d < 0 ? 0 : s.length - d - 1;
}

/** A number as a person reads it in a field (after blur): grouped as the locale groups ('’' in
 *  de-CH), at least `decimals` fraction digits and never fewer than the value has, so nothing is
 *  rounded away (12500.5 stays 12’500.50 with decimals 2, 12.345 stays 12.345; float noise past
 *  ten digits goes). A plain '-', so the text parses back. */
export function formatNumberInput(value: number, { locale = 'de-CH', decimals = 0, grouping = true }: { locale?: string; decimals?: number; grouping?: boolean } = {}): string {
  if (!Number.isFinite(value)) return '';
  const own = (() => { const s = String(Math.abs(value)); if (/e/i.test(s)) return 10; const d = s.indexOf('.'); return d < 0 ? 0 : s.length - d - 1; })();
  const max = Math.min(10, Math.max(decimals, own));
  return new Intl.NumberFormat(locale, { minimumFractionDigits: Math.min(decimals, max), maximumFractionDigits: max, useGrouping: grouping }).format(value)
    .replace(/'/g, '’').replace(/−/g, '-');
}

export type AmountTone = 'positive' | 'negative' | 'neutral' | 'accent';

/** The tone an amount takes from its sign: money in positive, out stays ink (undefined). */
export function amountTone(value: number, { inPositive = true }: { inPositive?: boolean } = {}): AmountTone | undefined {
  if (!Number.isFinite(value) || value === 0) return undefined;
  if (value > 0) return inPositive ? 'positive' : undefined;
  return undefined;
}

/** What a hidden amount shows (privacy mode): the same character count class, no digits. */
export const MASKED_AMOUNT = '•••••';

// ---------------------------------------------------------------- swipe

/** Movement in px before a touch counts as a swipe or a scroll (behaviour, not look). */
export const SWIPE_SLOP = 8;
/** A long press opens the context menu after this many ms. */
export const LONG_PRESS_MS = 500;

export type SwipeSide = 'start' | 'end';

/**
 * Where a row settles when the finger lifts. `dx` is the drag (negative: to the left, which
 * reveals the end actions), `velocity` px/ms, `reveal` the width of the actions on that side.
 * Past half the actions or on a flick it opens; past the commit line (`commit` of the row width,
 * half as in Mail, F170, and never before the actions are fully out: `swipeCommitLine`) it runs
 * the first action of that side.
 */
export function swipeRelease(
  dx: number,
  velocity: number,
  { startWidth, endWidth, rowWidth, commit = SWIPE_COMMIT }: { startWidth: number; endWidth: number; rowWidth: number; commit?: number },
): { open: SwipeSide | null; commit: SwipeSide | null } {
  const side: SwipeSide | null = dx < 0 && endWidth > 0 ? 'end' : dx > 0 && startWidth > 0 ? 'start' : null;
  if (!side) return { open: null, commit: null };
  const width = side === 'end' ? endWidth : startWidth;
  const dist = Math.abs(dx);
  // Flicked back: the last movement counts, the row closes and nothing runs
  if (Math.abs(velocity) > 0.5 && Math.sign(velocity) === -Math.sign(dx)) return { open: null, commit: null };
  if (rowWidth > 0 && dist > swipeCommitLine(width, rowWidth, commit)) return { open: null, commit: side };
  const flick = Math.abs(velocity) > 0.5 && Math.sign(velocity) === Math.sign(dx);
  return { open: dist > width / 2 || flick ? side : null, commit: null };
}

/** The drawn offset: free up to the actions, then resisting (a third of the rest). With the row's
 *  width (a full swipe, as in Mail, F167) it follows the finger all the way, up to the row's width. */
export function swipeOffset(dx: number, { startWidth, endWidth, rowWidth = 0 }: { startWidth: number; endWidth: number; rowWidth?: number }): number {
  const limit = dx < 0 ? endWidth : startWidth;
  if (limit === 0) return 0;
  const dist = Math.abs(dx);
  if (rowWidth > 0) return Math.sign(dx) * Math.min(dist, rowWidth);
  const drawn = dist <= limit ? dist : limit + (dist - limit) / 3;
  return Math.sign(dx) * drawn;
}

/** The share of the row's width past which a full swipe runs the first action: half, as in Mail
 *  (owner 2026-12-08, F170; 0.6 before). */
export const SWIPE_COMMIT = 0.5;

/** How far past its fully shown actions a finger may slip before a full swipe commits. */
export const SWIPE_OVERSHOOT = 24;

/** Where a full swipe commits (px from the row's edge): `commit` of the row's width, but never
 *  before the side's actions are fully out and a finger's slip beyond (three actions on a narrow
 *  phone are wider than half the row: pulling them open must not run the first). */
export function swipeCommitLine(actionsWidth: number, rowWidth: number, commit = SWIPE_COMMIT): number {
  return Math.max(rowWidth * commit, actionsWidth + SWIPE_OVERSHOOT);
}

/** Past the commit line of a full swipe (where `swipeRelease` commits): the first action of that
 *  side has taken the whole revealed width and runs on release. */
export function swipeArmed(dx: number, { startWidth, endWidth, rowWidth, commit = SWIPE_COMMIT }: { startWidth: number; endWidth: number; rowWidth: number; commit?: number }): boolean {
  const width = dx < 0 ? endWidth : startWidth;
  return width > 0 && rowWidth > 0 && Math.abs(dx) > swipeCommitLine(width, rowWidth, commit);
}

/** How long the row springs to its place (ms): the finger's speed carries it (`distance` px,
 *  `velocity` px/ms), between 160 and 300 ms; without speed the full 300. */
export function swipeSettleMs(distance: number, velocity: number): number {
  const speed = Math.abs(velocity);
  if (!(speed > 0) || distance <= 0) return SWIPE_SETTLE_MS;
  return Math.round(Math.min(SWIPE_SETTLE_MS, Math.max(SWIPE_SETTLE_MIN_MS, distance / speed)));
}
/** The spring back of a swipe row at rest speed, and its shortest. */
export const SWIPE_SETTLE_MS = 300;
export const SWIPE_SETTLE_MIN_MS = 160;

// ---------------------------------------------------------------- popover geometry

export interface Box { top: number; left: number; width: number; height: number }

/**
 * Where a popover or menu goes: below the anchor (above if there is no room), aligned to the
 * anchor's end or start, always `margin` inside the viewport.
 */
export function placeAt(
  anchor: Box,
  pop: { width: number; height: number },
  viewport: { width: number; height: number },
  { margin = 8, gap = 8, align = 'end' }: { margin?: number; gap?: number; align?: 'start' | 'end' } = {},
): { top: number; left: number } {
  const below = anchor.top + anchor.height + gap;
  const above = anchor.top - gap - pop.height;
  let top = below + pop.height <= viewport.height - margin || above < margin ? below : above;
  top = Math.max(margin, Math.min(top, viewport.height - margin - pop.height));
  let left = align === 'end' ? anchor.left + anchor.width - pop.width : anchor.left;
  left = Math.max(margin, Math.min(left, viewport.width - margin - pop.width));
  return { top: Math.round(top), left: Math.round(left) };
}

// ---------------------------------------------------------------- stored toggles

/** DOM: a remembered open/closed state (folded section heads, sidebar groups). */
export function readToggle(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(`ds.fold.${key}`);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

export function writeToggle(key: string, open: boolean): void {
  try {
    localStorage.setItem(`ds.fold.${key}`, open ? '1' : '0');
  } catch {
    // storage blocked: the state lasts for the page
  }
}

// ---------------------------------------------------------------- Slider

/** Decimals a step needs (0.25 → 2), so snapped values print without float noise. */
export function stepDecimals(step: number): number {
  const s = String(step);
  const e = /e-(\d+)$/.exec(s);
  if (e) return Number(e[1]);
  const dot = s.indexOf('.');
  return dot < 0 ? 0 : s.length - dot - 1;
}

/** A raw value snapped to the slider's steps (counted from min) and kept within min and max. */
export function snapValue(raw: number, min: number, max: number, step = 1): number {
  if (!(max > min)) return min;
  const clamped = Math.min(max, Math.max(min, raw));
  const s = step > 0 ? step : 1;
  const snapped = min + Math.round((clamped - min) / s) * s;
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(stepDecimals(s)));
}

/** The value under a pointer at `x` on a track from `left` of `width`, whose thumb (`thumb` wide)
 *  centres travel from left + thumb/2 to left + width − thumb/2. */
export function sliderValueAt(x: number, left: number, width: number, thumb: number, min: number, max: number, step = 1): number {
  const span = width - thumb;
  const f = span > 0 ? (x - left - thumb / 2) / span : 0;
  return snapValue(min + f * (max - min), min, max, step);
}

/** A slider's position (0 to 1) for a value. */
export function sliderFraction(value: number, min: number, max: number): number {
  return max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
}

/** A key's new value: arrows one step, Page Up/Down a tenth of the range (at least a step), Home
 *  and End the ends; undefined for other keys. */
export function sliderKey(key: string, value: number, min: number, max: number, step = 1): number | undefined {
  const s = step > 0 ? step : 1;
  const page = Math.max(s, Math.round((max - min) / 10 / s) * s);
  const to: Record<string, number> = {
    ArrowRight: value + s, ArrowUp: value + s, ArrowLeft: value - s, ArrowDown: value - s,
    PageUp: value + page, PageDown: value - page, Home: min, End: max,
  };
  return key in to ? snapValue(to[key]!, min, max, s) : undefined;
}

/** Up to `count` round scale values from min to max, both ends included (0, 1, 2, 3 % for 0–3;
 *  0, 25, 50, 75, 100 for 0–100). */
export function sliderTicks(min: number, max: number, count = 5): number[] {
  if (!(max > min) || count < 2) return [min];
  const raw = (max - min) / (count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const nice = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= raw - 1e-9) ?? raw;
  const dec = Math.max(0, -Math.floor(Math.log10(nice)) + 1);
  const out = [min];
  for (let v = Math.ceil((min + 1e-9) / nice) * nice; v < max - nice / 2 + 1e-9; v += nice) {
    const r = Number(v.toFixed(dec));
    if (r > min + nice / 2 - 1e-9) out.push(r);
  }
  out.push(max);
  return out;
}
