// The arithmetic of DesignChart.tsx (app-foundation registry module `design`), without React and
// without a DOM: dates, round scale values, paths with gaps, shares. Registry-owned: do not edit in
// an application; `frontend-registry check` fails on any change.

/** A day ("2026-03-12", read in local time), an ISO time, milliseconds or a Date. */
export type ChartDate = Date | string | number;

export interface ChartPoint {
  /** The day or moment. */
  date: ChartDate;
  /** The value; null (or not finite) is a gap: the line stops and starts again. */
  value: number | null;
}

/** A point on the time axis: milliseconds and value. */
export interface TimePoint { t: number; v: number | null }
/** What the plot shows: a span of time by a span of values. */
export interface ChartView { x0: number; x1: number; y0: number; y1: number }

const DAY = 86_400_000;

/** A chart date as milliseconds. A plain day is midnight here, not in Greenwich. */
export function chartTime(date: ChartDate): number {
  if (typeof date === 'number') return date;
  if (typeof date !== 'string') return date.getTime();
  const day = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(date);
  return day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3] ?? 1)).getTime() : new Date(date).getTime();
}

/** The points oldest first; a point without a readable date is left out. */
export function chartSeries(points: readonly ChartPoint[]): TimePoint[] {
  const out: TimePoint[] = [];
  let sorted = true;
  for (const p of points) {
    const t = chartTime(p.date);
    if (!Number.isFinite(t)) continue;
    if (out.length && t < out[out.length - 1]!.t) sorted = false;
    out.push({ t, v: p.value != null && Number.isFinite(p.value) ? p.value : null });
  }
  return sorted ? out : out.sort((a, b) => a.t - b.t);
}

const clean = (v: number) => Number(v.toPrecision(12)) + 0; // no 0.30000000000000004, no -0

/** Round values for the value axis: 3 to 5 lines that hold min and max with the least empty room.
 *  One value alone sits in the middle; nothing but zeros is one line at 0. */
export function valueScale(min: number, max: number, zero = false): { y0: number; y1: number; ticks: number[] } {
  let lo = zero ? Math.min(0, min) : min, hi = zero ? Math.max(0, max) : max;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { y0: 0, y1: 1, ticks: [] };
  if (lo === hi) {
    if (lo === 0) return { y0: -1, y1: 1, ticks: [0] };
    const room = Math.abs(lo) / 10;
    lo -= room; hi += room;
  }
  const span = hi - lo, mag = 10 ** Math.floor(Math.log10(span));
  let best: { y0: number; y1: number; step: number; score: number } | undefined;
  for (const m of [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10]) {
    const step = m * mag;
    const y0 = Math.floor(lo / step + 1e-9) * step, y1 = Math.ceil(hi / step - 1e-9) * step;
    const lines = Math.round((y1 - y0) / step) + 1;
    if (lines < 3 || lines > 5) continue;
    const score = span / (y1 - y0) - (lines === 5 ? 0.05 : 0);
    if (!best || score > best.score) best = { y0, y1, step, score };
  }
  if (!best) return { y0: lo, y1: hi, ticks: [clean(lo), clean(hi)] };
  const ticks: number[] = [];
  for (let i = 0; i <= Math.round((best.y1 - best.y0) / best.step); i++) ticks.push(clean(best.y0 + i * best.step));
  return { y0: ticks[0]!, y1: ticks[ticks.length - 1]!, ticks };
}

const formats = new Map<string, Intl.DateTimeFormat>();
function dateFormat(locale: string, kind: 'time' | 'day' | 'month' | 'year' | 'full' | 'fullTime' | 'short'): Intl.DateTimeFormat {
  const key = `${locale} ${kind}`;
  let f = formats.get(key);
  if (!f) {
    const options: Intl.DateTimeFormatOptions = {
      time: { hour: '2-digit', minute: '2-digit' }, day: { day: 'numeric', month: 'short' }, month: { month: 'short' }, year: { year: 'numeric' },
      full: { day: 'numeric', month: 'long', year: 'numeric' }, fullTime: { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' },
      short: { day: '2-digit', month: '2-digit', year: 'numeric' },
    }[kind] as Intl.DateTimeFormatOptions;
    formats.set(key, f = new Intl.DateTimeFormat(locale, options));
  }
  return f;
}

/** A date to read out: "12. März 2026"; with the time when the whole chart spans two days or less;
 *  `short` for a table: "12.03.2026". */
export function chartDateText(t: number, locale = 'de-CH', span = Infinity, short = false): string {
  return dateFormat(locale, span > 0 && span <= 2 * DAY ? 'fullTime' : short ? 'short' : 'full').format(t);
}

export interface TimeTick { t: number; text: string }
type Step = ['h' | 'd' | 'm' | 'y', number];
const STEPS: Step[] = [['h', 1], ['h', 2], ['h', 3], ['h', 6], ['h', 12], ['d', 1], ['d', 2], ['d', 7], ['d', 14], ['m', 1], ['m', 2], ['m', 3], ['m', 6],
  ['y', 1], ['y', 2], ['y', 5], ['y', 10], ['y', 20], ['y', 50]];
const STEP_MS = { h: DAY / 24, d: DAY, m: 30.4 * DAY, y: 365.25 * DAY };

/** The calendar moments of one step inside the span: full hours, days, Mondays, firsts of a month, New Year. */
function calendar(x0: number, x1: number, [unit, n]: Step): number[] {
  const from = new Date(x0), y = from.getFullYear(), m = from.getMonth(), d = from.getDate();
  // Weeks count from a Monday, so a week's line keeps its day when the span moves
  const day = Date.UTC(y, m, d) / DAY;
  const start = unit === 'd' && n >= 7 ? d - (((day + 3) % n) + n) % n : d;
  const at = (i: number) => (unit === 'h' ? new Date(y, m, d, i * n) : unit === 'd' ? new Date(y, m, start + i * n)
    : unit === 'm' ? new Date(y, Math.floor(m / n) * n + i * n, 1) : new Date(Math.floor(y / n) * n + i * n, 0, 1)).getTime();
  const out: number[] = [];
  for (let i = 0, t = at(0); t <= x1 && i < 400; t = at(++i)) if (t >= x0) out.push(t);
  return out;
}

/** 2 to 5 dates for the time axis at calendar moments, as many as fit `width` px with `charWidth`
 *  px a letter. January carries its year ("Okt.", "2026", "Apr."). `format` words them itself. */
export function timeTicks(x0: number, x1: number, width: number, { locale = 'de-CH', charWidth = 8, format }: { locale?: string; charWidth?: number; format?: (date: Date, span: number) => string } = {}): TimeTick[] {
  const span = x1 - x0;
  if (!Number.isFinite(span)) return [];
  const word = (t: number, unit: Step[0]) => {
    if (format) return format(new Date(t), span);
    const date = new Date(t);
    if (unit === 'h') return date.getHours() === 0 ? dateFormat(locale, 'day').format(t) : dateFormat(locale, 'time').format(t);
    if (unit === 'd') return dateFormat(locale, 'day').format(t);
    return dateFormat(locale, unit === 'y' || date.getMonth() === 0 ? 'year' : 'month').format(t);
  };
  if (span <= 0) return [{ t: x0, text: word(x0, 'd') }];
  for (const step of STEPS) {
    if (span / (STEP_MS[step[0]] * step[1]) > 7) continue;
    const ticks = calendar(x0, x1, step).map((t) => ({ t, text: word(t, step[0]) }));
    if (ticks.length > 5) continue;
    const need = (Math.max(0, ...ticks.map((k) => k.text.length)) + 1.5) * charWidth;
    if (ticks.some((k, i) => i > 0 && ((k.t - ticks[i - 1]!.t) / span) * width < need)) continue;
    if (ticks.length >= 2) return ticks;
    break; // coarser steps have fewer still
  }
  // A narrow box or an odd span: its two ends
  return [x0, x1].map((t) => ({ t, text: word(t, span < 60 * DAY ? 'd' : 'm') }));
}

/** The runs between gaps. */
export function chartRuns(points: readonly TimePoint[]): Array<Array<{ t: number; v: number }>> {
  const runs: Array<Array<{ t: number; v: number }>> = [];
  let run: Array<{ t: number; v: number }> | null = null;
  for (const p of points) {
    if (p.v == null) run = null;
    else if (run) run.push({ t: p.t, v: p.v });
    else runs.push(run = [{ t: p.t, v: p.v }]);
  }
  return runs;
}

/** At most about `max` points to draw: of every bucket the lowest and the highest, so no peak is
 *  lost. Reading a value always uses the full series. */
export function thinRuns(runs: Array<Array<{ t: number; v: number }>>, max = 600): Array<Array<{ t: number; v: number }>> {
  const total = runs.reduce((n, r) => n + r.length, 0);
  if (total <= max) return runs;
  const size = Math.ceil((total / max) * 2);
  return runs.map((run) => {
    if (run.length <= 4) return run;
    const out = [run[0]!];
    for (let i = 1; i < run.length - 1; i += size) {
      let lo = i, hi = i;
      for (let j = i + 1; j < Math.min(i + size, run.length - 1); j++) {
        if (run[j]!.v < run[lo]!.v) lo = j;
        if (run[j]!.v > run[hi]!.v) hi = j;
      }
      out.push(run[Math.min(lo, hi)]!);
      if (lo !== hi) out.push(run[Math.max(lo, hi)]!);
    }
    out.push(run[run.length - 1]!);
    return out;
  });
}

/** Where a moment and a value stand in the plot, 0 to 1 from the left and from the top. A single
 *  moment stands in the middle. */
export const viewX = (t: number, { x0, x1 }: ChartView) => (x1 > x0 ? (t - x0) / (x1 - x0) : 0.5);
export const viewY = (v: number, { y0, y1 }: ChartView) => (y1 > y0 ? (y1 - v) / (y1 - y0) : 0.5);

/** SVG paths in a 100 × 100 box: the line, and the area down to 0 (or to the plot's edge where 0 is outside). */
export function chartPaths(runs: Array<Array<{ t: number; v: number }>>, view: ChartView, { step = false, area = false } = {}): { line: string; area: string } {
  const base = (viewY(Math.min(view.y1, Math.max(view.y0, 0)), view) * 100).toFixed(2);
  let line = '', fill = '';
  for (const run of runs) {
    if (run.length < 2) continue; // a value between two gaps is a dot, not a line
    let d = '';
    for (const p of run) {
      const x = (viewX(p.t, view) * 100).toFixed(2), y = (viewY(p.v, view) * 100).toFixed(2);
      d += d ? (step ? `H${x}V${y}` : `L${x},${y}`) : `M${x},${y}`;
    }
    line += d;
    if (area) fill += `${d}V${base}H${(viewX(run[0]!.t, view) * 100).toFixed(2)}Z`;
  }
  return { line, area: fill };
}

/** The index of the point nearest to a moment (points sorted by time); -1 without points. */
export function nearestIndex(points: ReadonlyArray<{ t: number }>, t: number): number {
  let lo = 0, hi = points.length - 1;
  if (hi < 0) return -1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid]!.t <= t) lo = mid; else hi = mid;
  }
  return Math.abs(points[hi]!.t - t) < Math.abs(points[lo]!.t - t) ? hi : lo;
}

/** The next index for a key on a chart: arrows one point, with Shift (or Page keys) a tenth, at most
 *  10; Home and End. Undefined for any other key. */
export function chartKey(key: string, index: number, count: number, shift = false): number | undefined {
  const far = Math.max(1, Math.min(10, Math.round(count / 10)));
  const by = shift ? far : 1;
  const to: Record<string, number> = { ArrowLeft: index - by, ArrowDown: index - by, ArrowRight: index + by, ArrowUp: index + by, PageDown: index - far, PageUp: index + far, Home: 0, End: count - 1 };
  return key in to ? Math.min(count - 1, Math.max(0, to[key]!)) : undefined;
}

/** Whether two series tell the same story: every moment they share has the same value, and they
 *  share at least two. Then a change of period is a zoom; otherwise the chart is another one. */
export function sameStory(a: readonly TimePoint[], b: readonly TimePoint[]): boolean {
  let i = 0, j = 0, shared = 0;
  while (i < a.length && j < b.length) {
    const p = a[i]!, q = b[j]!;
    if (p.t === q.t) { if (p.v !== q.v) return false; shared++; i++; j++; } else if (p.t < q.t) i++; else j++;
  }
  return shared >= 2;
}

/** The new series with the old one's points before and after it: what a zoom shows on its way. */
export function joinSeries(old: readonly TimePoint[], next: readonly TimePoint[]): TimePoint[] {
  const first = next[0]?.t ?? Infinity, last = next[next.length - 1]?.t ?? -Infinity;
  return [...old.filter((p) => p.t < first), ...next, ...old.filter((p) => p.t > last)];
}

/** Whole percentages that add up to 100 (largest remainder); a value of 0 or less has none. */
export function sharePercents(values: readonly number[]): number[] {
  const parts = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const sum = parts.reduce((a, b) => a + b, 0);
  if (sum <= 0) return parts.map(() => 0);
  const exact = parts.map((v) => (v / sum) * 100), out = exact.map(Math.floor);
  const order = exact.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  let rest = 100 - out.reduce((a, b) => a + b, 0);
  for (const [, i] of order) { if (rest-- <= 0) break; out[i]!++; }
  return out;
}
