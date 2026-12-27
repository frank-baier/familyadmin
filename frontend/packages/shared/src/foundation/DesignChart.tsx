// Charts to read values from (app-foundation registry module `design`): LineChart (a course over
// time with axes, gaps, a comparison and a reading under finger, mouse and keys), Bars, ShareBar,
// Legend and ProgressRing. Own SVG and HTML, no library; the arithmetic is chart-core.ts, the look
// design.css (tokens only). A file of its own, so an app without charts does not load it. A canvas
// chart (ECharts) for anything more complex takes its colours from useChartPalette().
// Registry-owned: do not edit in an application; `frontend-registry check` fails on any change.
import {
  useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject,
} from 'react';
import {
  chartDateText, chartKey, chartPaths, chartRuns, chartSeries, joinSeries, nearestIndex, sameStory, sharePercents, thinRuns, timeTicks, valueScale, viewX, viewY,
  type ChartPoint, type ChartView, type TimePoint, type TimeTick,
} from './chart-core';
import { MASKED_AMOUNT, formatAmount, fractionDigits } from './design-core';
import { TextAction, seriesColor, type SeriesColor, type Tone } from './Design';

export type { ChartDate, ChartPoint } from './chart-core';
export type { SeriesColor } from './Design';

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');
type Vars = CSSProperties & Record<`--${string}`, string | number>;

/** The default number: de-CH, no digits after the mark unless the value is small ("170’537", "8.4"). */
const plainNumber = (value: number) => formatAmount(value, { decimals: Math.abs(value) < 100 ? Math.min(2, fractionDigits(value)) : 0 });
/** The default scale number: as many digits as the step needs; from a million on "1.2 Mio.". */
function scaleNumber(value: number, step: number): string {
  if (step >= 100_000 && Math.abs(value) >= 1_000_000) return `${formatAmount(value / 1_000_000, { decimals: Math.min(2, fractionDigits(value / 1_000_000)) })} Mio.`;
  return formatAmount(value, { decimals: Math.min(4, fractionDigits(step)) });
}

// ================================================================ Reading a chart

/** Finger down and still for this long reads too; a quicker move up or down scrolls the page. */
const HOLD_MS = 240;
/** A tap shows its value this long. */
const TAP_MS = 1600;
/** A finger's way before it counts as a drag. */
const SLOP = 6;

interface Gesture { id: number; x: number; y: number; live: boolean; off: boolean; timer: number }

/**
 * The reading on a chart: which of `count` marks a finger, the mouse or the arrow keys are on.
 * Sideways reads at once, up and down scrolls the page (`touch-action: pan-y`), a still finger reads
 * after a moment and then keeps the page still. Letting go, leaving, Escape and blur end it.
 */
function useReading({ count, indexAt, rest, onChange, onTap }: {
  count: number; indexAt: (fraction: number) => number; rest: number;
  onChange?: (index: number | null) => void; onTap?: (index: number) => void;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const now = useRef<number | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const box = useRef({ left: 0, width: 1 });
  const tap = useRef(0);
  const change = useRef(onChange);
  useLayoutEffect(() => { change.current = onChange; });

  const read = useCallback((i: number | null) => {
    clearTimeout(tap.current);
    if (now.current === i) return;
    now.current = i;
    setIndex(i);
    change.current?.(i);
  }, []);
  const kind = useRef('');
  const measure = () => {
    const r = surface.current?.getBoundingClientRect();
    if (r) box.current = { left: r.left, width: r.width || 1 };
  };
  const at = (clientX: number) => indexAt(Math.min(1, Math.max(0, (clientX - box.current.left) / box.current.width)));

  // Once the finger reads, the page (and a pull to refresh) keeps still. React's touchmove is passive.
  useEffect(() => {
    const el = surface.current;
    if (!el) return undefined;
    const hold = (e: TouchEvent) => {
      if (!gesture.current?.live) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener('touchmove', hold, { passive: false });
    return () => el.removeEventListener('touchmove', hold);
  }, [count]);
  useEffect(() => () => { clearTimeout(tap.current); clearTimeout(gesture.current?.timer); }, []);

  const end = (e: ReactPointerEvent, lifted: boolean) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    clearTimeout(g.timer);
    gesture.current = null;
    if (lifted && !g.live && !g.off) {
      const i = at(e.clientX);
      if (onTap) return onTap(i);
      read(i);
      tap.current = window.setTimeout(() => read(null), TAP_MS);
      return;
    }
    if (g.live) read(null);
  };

  const props = {
    ref: surface,
    onPointerEnter: measure,
    onPointerDown: (e: ReactPointerEvent) => {
      measure();
      kind.current = e.pointerType;
      if (e.pointerType !== 'touch') return;
      if (gesture.current) { gesture.current.off = true; return; } // a second finger: a pinch, no reading
      const x = e.clientX;
      const g: Gesture = { id: e.pointerId, x, y: e.clientY, live: false, off: false, timer: 0 };
      g.timer = window.setTimeout(() => { if (!g.off && gesture.current === g) { g.live = true; read(at(g.x)); } }, HOLD_MS);
      gesture.current = g;
    },
    onPointerMove: (e: ReactPointerEvent) => {
      if (e.pointerType !== 'touch') return read(at(e.clientX));
      const g = gesture.current;
      if (!g || g.id !== e.pointerId || g.off) return;
      if (!g.live) {
        const dx = Math.abs(e.clientX - g.x), dy = Math.abs(e.clientY - g.y);
        if (dy > SLOP && dy >= dx) { g.off = true; clearTimeout(g.timer); return; }
        if (dx <= SLOP) return;
        g.live = true;
        clearTimeout(g.timer);
      }
      e.stopPropagation();
      read(at(e.clientX));
    },
    onPointerUp: (e: ReactPointerEvent) => end(e, true),
    onPointerCancel: (e: ReactPointerEvent) => { kind.current = ''; end(e, false); },
    onPointerLeave: (e: ReactPointerEvent) => { if (e.pointerType !== 'touch') read(null); },
    onContextMenu: (e: { preventDefault: () => void }) => { if (gesture.current) e.preventDefault(); },
    // A finger's tap was read as it lifted (a click knows its pointer only from Safari 18.2 on)
    onClick: (e: { clientX: number }) => {
      const finger = kind.current === 'touch';
      kind.current = '';
      if (onTap && !finger) onTap(at(e.clientX));
    },
    onBlur: () => read(null),
    onKeyDown: (e: ReactKeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape' && now.current != null) { e.preventDefault(); e.stopPropagation(); return read(null); }
      if ((e.key === 'Enter' || e.key === ' ') && onTap) { e.preventDefault(); return onTap(now.current ?? rest); }
      const to = chartKey(e.key, now.current ?? rest, count, e.shiftKey);
      if (to == null) return;
      e.preventDefault();
      read(to);
    },
  };
  return { index, read, props };
}

/** The width of an element and of a letter in it, for how many labels fit; 320 before the first measure. */
function useRoom(ref: RefObject<HTMLElement | null>): { width: number; letter: number } {
  const [room, setRoom] = useState({ width: 320, letter: 8 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const width = Math.round(el.clientWidth / 8) * 8;
      const letter = Math.round(parseFloat(getComputedStyle(el).fontSize) * 6) / 10 || 8;
      if (width) setRoom((r) => (r.width === width && r.letter === letter ? r : { width, letter }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return room;
}

// ================================================================ Legend

export interface LegendItem {
  /** The series' name. */
  label: string;
  /** Its colour: a data slot (1 to 8) or a tone; default the brand's series colour. */
  color?: SeriesColor;
  /** Its value, after the name. */
  value?: ReactNode;
  /** The mark as the chart draws the series: a dot (default), a line, a dashed line or an area. */
  mark?: 'dot' | 'line' | 'dashed' | 'area';
  /** What `hidden` and `onToggle` call it; default the label. */
  id?: string;
}

export interface LegendProps {
  /** The series in the chart's order. */
  items: LegendItem[];
  /** The ids of the series that are switched off (muted, struck mark). */
  hidden?: string[];
  /** Makes every entry a switch (44 high on touch) that shows or hides its series. */
  onToggle?: (id: string) => void;
  /** The list's name for screen readers ("Legende"). */
  label?: string;
  className?: string;
}

/** Which colour is which series: a mark and a name, optionally the value; with `onToggle` a switch each. */
export function Legend({ items, hidden = [], onToggle, label = 'Legende', className }: LegendProps) {
  return (
    <ul className={cx('ds-legend', onToggle && 'ds-legend--switch', className)} aria-label={label}>
      {items.map((item) => {
        const id = item.id ?? item.label;
        const off = hidden.includes(id);
        const style: Vars | undefined = item.color ? { color: seriesColor(item.color) } : undefined;
        const body = <><i className="ds-legend__mark" data-mark={item.mark ?? 'dot'} style={style} aria-hidden="true" /><span>{item.label}</span>{item.value != null && <b className="ds-legend__value">{item.value}</b>}</>;
        return (
          <li key={id}>
            {onToggle
              ? <button type="button" className="ds-legend__item" aria-pressed={!off} data-off={off ? '' : undefined} onClick={() => onToggle(id)}>{body}</button>
              : <span className="ds-legend__item" data-off={off ? '' : undefined}>{body}</span>}
          </li>
        );
      })}
    </ul>
  );
}

// ================================================================ Line chart

export interface ChartReading {
  /** The day or moment under the finger. */
  date: Date;
  /** The value there. */
  value: number;
  /** The comparison's value nearest to it; null where it has none. */
  compare: number | null;
}

export interface LineChartWords {
  /** Nothing to draw yet. */
  empty: string;
  /** The button that shows the values as a table, and the one that closes it. */
  table: string;
  tableClose: string;
  /** The table's date column. */
  date: string;
  /** In the chart's name: "… bis …, Tief …, Hoch …". */
  to: string;
  low: string;
  high: string;
  /** In the name instead of the values while `masked`. */
  masked: string;
}

const LINE_WORDS: LineChartWords = { empty: 'Noch keine Werte', table: 'Als Tabelle', tableClose: 'Tabelle schliessen', date: 'Datum', to: 'bis', low: 'Tief', high: 'Hoch', masked: 'Werte verborgen' };

export interface LineChartProps {
  /** The course: a date and a value each. A null value is a gap. Handing over another span of the
   *  same course zooms to it; a different course fades in. */
  points: ChartPoint[];
  /** What the line shows ("Nettovermögen"): the start of its name, the table's column. */
  label: string;
  /** A second course on the same scale, dashed and grey: the year before (its dates moved to this
   *  year), the money paid in. */
  compare?: { label: string; points: ChartPoint[] };
  /** Called with the date and value under the finger, mouse or keys, and with null when it ends: the
   *  large figure above the chart follows. Without it the chart shows the reading in a line of its own.
   *  Keep that state in a small component around figure and chart, so a drag redraws only those. */
  onRead?: (reading: ChartReading | null) => void;
  /** Fills the area under the line, down to zero. */
  area?: boolean;
  /** The line stays level until the next value (a balance), instead of a straight way to it. */
  step?: boolean;
  /** Takes 0 into the scale. */
  zero?: boolean;
  /** The line's colour: a data slot (1 to 8) or a tone; default the brand's series colour. */
  color?: SeriesColor;
  /** A value in words, for the reading, the name and the table (default de-CH: "170’537"). */
  format?: (value: number) => string;
  /** A value on the scale, shorter ("150’000", "150k"); `step` is the distance between two lines. */
  formatScale?: (value: number, step: number) => string;
  /** A date in words, for the reading, the name and the table (default "12. März 2026"). */
  formatDate?: (date: Date) => string;
  /** A date on the axis; `span` is the shown time in ms (default "8. Dez.", "Okt.", "2026"). */
  formatTick?: (date: Date, span: number) => string;
  /** The locale of the default dates (default "de-CH"). */
  locale?: string;
  /** Privacy: the line stays, every value is dots, nothing can be read. */
  masked?: boolean;
  /** The values as a table: a button for screen readers and the keyboard, seen once focused
   *  (`hidden`, the default), or for everybody under the chart (`visible`). */
  table?: 'hidden' | 'visible';
  /** The chart's own words, German by default. */
  words?: Partial<LineChartWords>;
  className?: string;
}

interface Plot {
  main: TimePoint[];
  other: TimePoint[];
  /** The points with a value, which a finger can land on. */
  marks: Array<{ t: number; v: number }>;
  view: ChartView;
  y: Array<{ v: number; text: string }>;
  x: TimeTick[];
  /** Its labels, which hang on the width and the format too. */
  sig: string;
}

function plotOf(main: TimePoint[], other: TimePoint[], { zero, scale, ticks }: { zero: boolean; scale: (v: number, step: number) => string; ticks: (x0: number, x1: number) => TimeTick[] }): Plot {
  const marks = main.filter((p): p is { t: number; v: number } => p.v != null);
  let lo = Infinity, hi = -Infinity, x0 = Infinity, x1 = -Infinity;
  for (const series of [main, other]) {
    for (const { t, v } of series) {
      if (t < x0) x0 = t;
      if (t > x1) x1 = t;
      if (v != null) { if (v < lo) lo = v; if (v > hi) hi = v; }
    }
  }
  if (!marks.length) return { main, other, marks, view: { x0: 0, x1: 1, y0: 0, y1: 1 }, y: [], x: [], sig: 'empty' };
  const s = valueScale(lo, hi, zero);
  const step = s.ticks.length > 1 ? s.ticks[1]! - s.ticks[0]! : Math.abs(s.ticks[0] ?? 1);
  const y = s.ticks.map((v) => ({ v, text: scale(v, step) }));
  const x = ticks(x0, x1);
  return { main, other, marks, view: { x0, x1, y0: s.y0, y1: s.y1 }, y, x, sig: `${y.map((k) => k.text)}|${x.map((k) => k.text)}` };
}

const lerp = (a: ChartView, b: ChartView, p: number): ChartView => ({ x0: a.x0 + (b.x0 - a.x0) * p, x1: a.x1 + (b.x1 - a.x1) * p, y0: a.y0 + (b.y0 - a.y0) * p, y1: a.y1 + (b.y1 - a.y1) * p });
const sameView = (a: ChartView, b: ChartView) => a.x0 === b.x0 && a.x1 === b.x1 && a.y0 === b.y0 && a.y1 === b.y1;
const sameSeries = (a: TimePoint[], b: TimePoint[]) => a.length === b.length && a.every((p, i) => p.t === b[i]!.t && p.v === b[i]!.v);
const samePlot = (a: Plot, b: Plot) => a === b || (a.sig === b.sig && sameView(a.view, b.view) && sameSeries(a.main, b.main) && sameSeries(a.other, b.other));
const flat = (v: ChartView) => v.x0 === v.x1;
const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const longest = (texts: string[], start = '') => texts.reduce((a, b) => (b.length > a.length ? b : a), start);

/** Puts every mark (label, grid line, dot) where its own date and value are in this view. */
function placeMarks(root: HTMLElement, view: ChartView) {
  for (const el of root.querySelectorAll<HTMLElement>('[data-t], [data-v]')) {
    let seen = true;
    if (el.dataset.t) { const x = viewX(Number(el.dataset.t), view); el.style.setProperty('--ds-chart-x', String(x)); seen = x > -0.001 && x < 1.001; }
    if (el.dataset.v) { const y = viewY(Number(el.dataset.v), view); el.style.setProperty('--ds-chart-y', String(y)); seen &&= y > -0.001 && y < 1.001; }
    el.style.visibility = seen ? '' : 'hidden';
  }
}

/**
 * A course over time to read values from: few round values on the right, calendar dates below, gaps
 * where values are missing. A finger sideways, the mouse or the arrow keys show line, dot, date and
 * value (`onRead`, or a line above the chart); up and down still scrolls. Another span of the same
 * course (1 year to 5) zooms in 300 ms: each label moves with its value, so none is ever wrong.
 */
export function LineChart({
  points, label, compare, onRead, area = false, step = false, zero = false, color, format = plainNumber, formatScale = scaleNumber, formatDate, formatTick,
  locale = 'de-CH', masked = false, table = 'hidden', words, className,
}: LineChartProps) {
  const w = { ...LINE_WORDS, ...words };
  const root = useRef<HTMLDivElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const { width, letter } = useRoom(plotRef);
  const comparePoints = compare?.points;
  const main = useMemo(() => chartSeries(points), [points]);
  const other = useMemo(() => (comparePoints ? chartSeries(comparePoints) : []), [comparePoints]);
  const fresh = useMemo(
    () => plotOf(main, other, {
      zero,
      scale: masked ? () => MASKED_AMOUNT : formatScale,
      ticks: (x0, x1) => timeTicks(x0, x1, width, { locale, charWidth: letter, format: formatTick }),
    }),
    [main, other, zero, masked, formatScale, formatTick, width, letter, locale],
  );

  // The plot on screen and, while it changes, the one before. Compared by content: an app that
  // hands over a new array or formatter on every render does not start a change.
  const [stage, setStage] = useState<{ plot: Plot; from: Plot | null; how: 'zoom' | 'fade' | null; widest: string }>(() => ({ plot: fresh, from: null, how: null, widest: longest(fresh.y.map((k) => k.text)) }));
  let { plot } = stage;
  if (!samePlot(fresh, plot)) {
    const same = sameStory(plot.main, fresh.main) && (plot.other.length ? sameStory(plot.other, fresh.other) : !fresh.other.length);
    const how = !plot.marks.length || !fresh.marks.length || calm() ? null
      : same && !flat(plot.view) && !flat(fresh.view) ? (sameView(plot.view, fresh.view) ? null : 'zoom') : 'fade';
    setStage({ plot: fresh, from: how === 'zoom' ? plot : null, how, widest: longest(fresh.y.map((k) => k.text), stage.widest) });
    plot = fresh;
  }
  const { from, how, widest } = stage;

  const { marks, view } = plot;
  const last = marks[marks.length - 1];
  const span = view.x1 - view.x0;
  const dateText = (t: number) => (formatDate ? formatDate(new Date(t)) : chartDateText(t, locale, span));
  const compareAt = (t: number): number | null => {
    const i = nearestIndex(plot.other, t);
    if (i < 0) return null;
    // The nearest one within one of its own steps; further away it says nothing about this date
    const near = plot.other[i]!, gap = plot.other.length > 1 ? (plot.other[plot.other.length - 1]!.t - plot.other[0]!.t) / (plot.other.length - 1) : 0;
    return Math.abs(near.t - t) <= gap ? near.v : null;
  };
  const readable = marks.length > 1 && !masked;
  const { index, read, props: surface } = useReading({
    count: marks.length,
    rest: marks.length - 1,
    indexAt: (f) => nearestIndex(marks, view.x0 + f * span),
    onChange: onRead && ((i) => {
      const m = i == null ? undefined : marks[i];
      onRead(m ? { date: new Date(m.t), value: m.v, compare: compareAt(m.t) } : null);
    }),
  });
  const at = readable && index != null ? marks[index] : undefined;

  // ---- drawing: the resting picture comes from React, a zoom writes the frames in between
  const runs = useMemo(() => ({ main: thinRuns(chartRuns(plot.main)), other: thinRuns(chartRuns(plot.other)) }), [plot]);
  const rest = useMemo(() => ({ main: chartPaths(runs.main, view, { step, area }), other: chartPaths(runs.other, view, { step }) }), [runs, view, step, area]);
  const shown = useRef(view);
  const drawn = useRef(plot);
  useLayoutEffect(() => {
    const el = root.current, box = plotRef.current;
    if (!el || !box || drawn.current === plot) { shown.current = view; return undefined; }
    drawn.current = plot;
    read(null); // a reading belongs to the course it was taken from
    const css = getComputedStyle(el);
    const ms = (name: string) => { const v = css.getPropertyValue(name).trim(); return parseFloat(v) * (v.endsWith('ms') ? 1 : 1000) || 0; };
    const easing = css.getPropertyValue('--ds-ease-standard').trim() || 'ease-out';
    const path = (name: string) => box.querySelector<SVGPathElement>(`.ds-chart__${name}`);
    const line = path('line'), fill = path('area'), dashed = path('compare');
    const draw = (v: ChartView, r: typeof runs) => {
      const a = chartPaths(r.main, v, { step, area });
      line?.setAttribute('d', a.line);
      fill?.setAttribute('d', a.area);
      dashed?.setAttribute('d', chartPaths(r.other, v, { step }).line);
      placeMarks(el, v);
      shown.current = v;
    };
    if (how === 'fade') {
      draw(view, runs); // a zoom cut short left its last frame, which React does not know of
      const fade = box.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: ms('--ds-duration-release'), easing });
      return () => fade?.cancel();
    }
    if (how !== 'zoom' || !from || !box.animate) { draw(view, runs); return undefined; }
    const start = shown.current; // where an interrupted zoom stands, not where it wanted to go
    const way = { main: thinRuns(chartRuns(joinSeries(from.main, plot.main))), other: thinRuns(chartRuns(joinSeries(from.other, plot.other))) };
    // An empty animation is the clock: it knows the token's easing and stops with the page's timeline
    const clock = box.animate([], { duration: ms('--ds-duration-slow'), easing });
    let frame = 0;
    const settle = () => {
      cancelAnimationFrame(frame);
      el.removeAttribute('data-moving');
      draw(view, runs);
    };
    const next = () => {
      const p = clock.effect?.getComputedTiming().progress;
      if (p == null || clock.playState === 'finished') return;
      draw(lerp(start, view, p), way);
      frame = requestAnimationFrame(next);
    };
    el.setAttribute('data-moving', '');
    draw(start, way);
    frame = requestAnimationFrame(next);
    clock.onfinish = () => { settle(); setStage((s) => (s.plot === plot ? { ...s, from: null, how: null } : s)); };
    return () => { cancelAnimationFrame(frame); clock.onfinish = null; clock.cancel(); el.removeAttribute('data-moving'); };
    // A change of plot only: the other values belong to the same render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plot]);

  const fadeId = useId();
  // Everything that does not follow the finger, so a drag redraws only the cursor
  const still = useMemo(() => {
    const gone = <T extends { text: string }>(old: T[] | undefined, now: T[], key: (k: T) => string) => (old ?? []).filter((k) => !now.some((n) => key(n) === key(k)));
    const yKey = (k: { v: number; text: string }) => `${k.v} ${k.text}`, xKey = (k: TimeTick) => `${k.t} ${k.text}`;
    const state = <T extends { text: string }>(old: T[] | undefined, key: (k: T) => string, k: T) => (old && !old.some((o) => key(o) === key(k)) ? 'in' : undefined);
    const ys = [...plot.y.map((k) => ({ k, fade: state(from?.y, yKey, k) })), ...gone(from?.y, plot.y, yKey).map((k) => ({ k, fade: 'out' as const }))];
    const xs = [...plot.x.map((k) => ({ k, fade: state(from?.x, xKey, k) })), ...gone(from?.x, plot.x, xKey).map((k) => ({ k, fade: 'out' as const }))];
    const crossing = view.y0 < 0 && view.y1 > 0;
    // Values below zero hang from the line above them: there the area stays even
    const fades = view.y0 >= 0;
    const top = (v: number): Vars => ({ '--ds-chart-y': viewY(v, view) });
    const single = runs.main.filter((r) => r.length === 1).map((r) => r[0]!);
    const dot = (p: { t: number; v: number }, end = false) => <i key={`${p.t}`} className="ds-chart__dot" data-end={end ? '' : undefined} data-t={p.t} data-v={p.v} style={{ '--ds-chart-x': viewX(p.t, view), '--ds-chart-y': viewY(p.v, view) } as Vars} />;
    return {
      grid: marks.length
        ? ys.map(({ k, fade }) => <i key={yKey(k)} className="ds-chart__grid" data-v={k.v} data-fade={fade} data-zero={crossing && k.v === 0 ? '' : undefined} style={top(k.v)} />)
        : [0, 1].map((y) => <i key={y} className="ds-chart__grid" style={{ '--ds-chart-y': y } as Vars} />),
      svg: marks.length > 0 && (
        <svg className="ds-chart__svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {area && fades && <defs><linearGradient id={fadeId} className="ds-chart__fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" /><stop offset="1" /></linearGradient></defs>}
          {area && <path className="ds-chart__area" data-gradient={fades ? '' : undefined} style={fades ? { fill: `url(#${fadeId})` } : undefined} d={rest.main.area} />}
          {plot.other.length > 0 && <path className="ds-chart__compare" d={rest.other.line} />}
          <path className="ds-chart__line" d={rest.main.line} />
        </svg>
      ),
      dots: <>{single.filter((p) => p.t !== last?.t).map((p) => dot(p))}{last && dot(last, true)}</>,
      x: xs.map(({ k, fade }) => <span key={xKey(k)} data-t={k.t} data-fade={fade} style={{ '--ds-chart-x': viewX(k.t, view) } as Vars}>{k.text}</span>),
      y: ys.map(({ k, fade }) => <span key={yKey(k)} data-v={k.v} data-fade={fade} style={top(k.v)}>{k.text}</span>),
    };
  }, [plot, from, view, runs, rest, area, marks, last, fadeId]);

  // ---- words
  const name = useMemo(() => {
    if (!marks.length || !last) return `${label}, ${w.empty}`;
    if (masked) return `${label}, ${w.masked}`;
    const first = marks[0]!;
    if (marks.length === 1) return `${label}, ${dateText(last.t)} ${format(last.v)}`;
    const low = marks.reduce((a, b) => (b.v < a.v ? b : a)), high = marks.reduce((a, b) => (b.v > a.v ? b : a));
    return `${label}, ${dateText(first.t)} ${format(first.v)} ${w.to} ${dateText(last.t)} ${format(last.v)}, ${w.low} ${format(low.v)} (${dateText(low.t)}), ${w.high} ${format(high.v)} (${dateText(high.t)})`;
    // The formatters word the same plot again only when the plot changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plot, label, masked, w.empty, w.masked, w.low, w.high, w.to]);
  const value = (v: number | null | undefined) => (v == null ? '–' : masked ? MASKED_AMOUNT : format(v));
  const mark = at ?? last;
  const role = readable ? {
    role: 'slider', tabIndex: 0, 'aria-orientation': 'horizontal' as const, 'aria-valuemin': 0, 'aria-valuemax': marks.length - 1, 'aria-valuenow': at && index != null ? index : marks.length - 1,
    'aria-valuetext': mark ? `${dateText(mark.t)}, ${value(mark.v)}${compare ? `, ${compare.label} ${value(compareAt(mark.t))}` : ''}` : undefined,
  } : { role: 'img' };
  const style: Vars | undefined = color ? { '--ds-chart-color': seriesColor(color) } : undefined;
  const cursor: Vars | undefined = at ? { '--ds-chart-x': viewX(at.t, view), '--ds-chart-y': viewY(at.v, view) } : undefined;
  const atOther = at && compare ? compareAt(at.t) : null;

  return (
    <div ref={root} className={cx('ds-chart', className)} style={style} data-reading={at ? '' : undefined}>
      {(!onRead || compare) && (
        <div className="ds-chart__read">
          <span className="ds-chart__date">{mark && dateText(mark.t)}</span>
          {!compare && mark && <b>{value(mark.v)}</b>}
        </div>
      )}
      {compare && <Legend items={[{ label, color, mark: 'line', value: value(mark?.v) }, { label: compare.label, color: 'neutral', mark: 'dashed', value: value(mark ? compareAt(mark.t) : null) }]} />}
      <div className="ds-chart__body">
        <div className="ds-chart__surface" {...(readable ? surface : { ref: surface.ref })} {...role} aria-label={name}>
          <div ref={plotRef} className="ds-chart__plot" style={cursor}>
            {still.grid}
            {still.svg}
            {still.dots}
            {at && <><i className="ds-chart__cursor" /><i className="ds-chart__dot" data-now="" />{atOther != null && <i className="ds-chart__dot" data-now="compare" style={{ '--ds-chart-y': viewY(atOther, view) } as Vars} />}</>}
            {!marks.length && <span className="ds-chart__empty">{w.empty}</span>}
          </div>
          <div className="ds-chart__x">{still.x}</div>
        </div>
        <div className="ds-chart__y" aria-hidden="true"><span className="ds-chart__room">{widest}</span>{still.y}</div>
      </div>
      {marks.length > 1 && !masked && <ChartTable plot={plot} label={label} compare={compare?.label} compareAt={compareAt} dateText={(t) => (formatDate ? formatDate(new Date(t)) : chartDateText(t, locale, span, true))} value={value} words={w} hidden={table === 'hidden'} />}
    </div>
  );
}

function ChartTable({ plot, label, compare, compareAt, dateText, value, words, hidden }: {
  plot: Plot; label: string; compare?: string; compareAt: (t: number) => number | null; dateText: (t: number) => string; value: (v: number | null) => string; words: LineChartWords; hidden: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ds-chart__data" data-quiet={hidden && !open ? '' : undefined}>
      <TextAction inline aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? words.tableClose : words.table}</TextAction>
      {open && (
        // Newest first: what a person looks up
        <div className="ds-chart__rows" role="region" aria-label={label} tabIndex={0}>
          <table className="ds-table" aria-label={label}>
            <thead><tr><th scope="col">{words.date}</th><th scope="col" data-num="">{label}</th>{compare && <th scope="col" data-num="">{compare}</th>}</tr></thead>
            <tbody>
              {[...plot.main].reverse().map((p) => (
                <tr key={p.t}><td>{dateText(p.t)}</td><td data-num="">{value(p.v)}</td>{compare && <td data-num="">{value(compareAt(p.t))}</td>}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ================================================================ Bars

export interface BarPart {
  /** The part's name. */
  label: string;
  /** Its value; 0 or less draws nothing. */
  value: number;
  /** Its colour: a data slot (1 to 8) or a tone. */
  color: SeriesColor;
}

export interface BarItem {
  /** Under the bar, short ("Mo", "Jan."); on a narrow chart only every second or third shows. */
  label: string;
  /** In the reading line ("Montag, 1. Dezember"); default the label. */
  title?: string;
  /** The bar's value; negative hangs below the zero line, null has no bar. Default the sum of `parts`. */
  value?: number | null;
  /** The bar in parts, from the bottom; put a `Legend` with it. */
  parts?: BarPart[];
}

export interface BarsProps {
  /** The bars, oldest first. */
  items: BarItem[];
  /** What the bars show ("Schritte je Tag"): the chart's name. */
  label: string;
  /** The value to reach: a dashed line across the bars, named in the reading line. */
  goal?: { value: number; label: string };
  /** The bars' colour: a data slot (1 to 8) or a tone; default the brand's series colour. */
  color?: SeriesColor;
  /** The index of the chosen bar (full colour); default the last one. */
  picked?: number | null;
  /** A tap, click or Enter chooses a bar. Without it a tap shows the value for a moment. */
  onPick?: (index: number) => void;
  /** Called with the index under the finger, mouse or keys, and with null when it ends. */
  onRead?: (index: number | null) => void;
  /** Hides the line with name and value above the bars (the app shows it itself, with `onRead`). */
  bare?: boolean;
  /** A value in words (default de-CH: "8’240"). */
  format?: (value: number) => string;
  /** Without any bar (default "Noch keine Werte"). */
  emptyText?: string;
  className?: string;
}

/** Small columns, one per day, month or year, from a zero line: the last (or `picked`) one in full
 *  colour, its name and value in a line of fixed height above. Finger, mouse and arrow keys read the others. */
export function Bars({ items, label, goal, color, picked, onPick, onRead, bare = false, format = plainNumber, emptyText = 'Noch keine Werte', className }: BarsProps) {
  const row = useRef<HTMLDivElement>(null);
  const { width, letter } = useRoom(row);
  const values = items.map((b) => (b.value !== undefined ? b.value : b.parts ? b.parts.reduce((n, p) => n + Math.max(0, p.value), 0) : null)).map((v) => (v != null && Number.isFinite(v) ? v : null));
  const known = values.filter((v): v is number => v != null);
  const count = items.length, empty = !known.length;
  const lo = Math.min(0, ...known), hi = Math.max(0, goal?.value ?? 0, ...known);
  const y = (v: number) => (hi > lo ? (hi - v) / (hi - lo) : 1);
  const restAt = picked != null && picked >= 0 && picked < count ? picked : count - 1;
  const { index, props: surface } = useReading({ count, rest: restAt, indexAt: (f) => Math.min(count - 1, Math.floor(f * count)), onChange: onRead, onTap: onPick });
  const on = index != null && index < count ? index : restAt;
  const text = (i: number) => { const v = values[i]; return v == null ? '–' : format(v); };
  const title = (i: number) => items[i]?.title ?? items[i]?.label ?? '';
  const fit = Math.max(1, Math.min(6, Math.floor(width / ((longest(items.map((b) => b.label)).length + 1.5) * letter))));
  const every = Math.max(1, Math.ceil(count / fit));
  const low = known.length ? values.indexOf(Math.min(...known)) : 0, high = known.length ? values.indexOf(Math.max(...known)) : 0;
  const name = empty ? `${label}, ${emptyText}` : `${label}, ${title(0)} ${LINE_WORDS.to} ${title(count - 1)}, ${LINE_WORDS.low} ${text(low)} (${title(low)}), ${LINE_WORDS.high} ${text(high)} (${title(high)})`;
  const style: Vars | undefined = color ? { '--ds-chart-color': seriesColor(color) } : undefined;
  const live = !empty && count > 1;
  return (
    <div className={cx('ds-bars', className)} style={style}>
      {!bare && (
        <div className="ds-chart__read">
          <span className="ds-chart__date">{empty ? emptyText : title(on)}</span>
          {!empty && <b>{text(on)}</b>}
          {goal && !empty && <span className="ds-bars__goalname">{goal.label}</span>}
        </div>
      )}
      <div className="ds-bars__surface" data-pick={onPick ? '' : undefined} {...(live ? { ...surface, role: 'slider', tabIndex: 0, 'aria-orientation': 'horizontal' as const, 'aria-valuemin': 0, 'aria-valuemax': count - 1, 'aria-valuenow': on, 'aria-valuetext': `${title(on)}, ${text(on)}` } : { ref: surface.ref, role: 'img' })} aria-label={name}>
        <div className="ds-bars__plot">
          {items.map((b, i) => {
            const v = values[i];
            const size: Vars = v == null ? {} : { '--ds-chart-y': y(Math.max(0, v)), '--ds-bar': hi > lo ? Math.abs(v) / (hi - lo) : 0 };
            const parts = b.parts?.filter((p) => p.value > 0) ?? [];
            return (
              <span key={i} className="ds-bars__slot" data-on={i === on ? '' : undefined}>
                {v != null && (
                  <i className="ds-bars__bar" data-down={v < 0 ? '' : undefined} data-zero={v === 0 ? '' : undefined} style={size}>
                    {parts.map((p, j) => <i key={j} style={{ '--ds-share': p.value, background: seriesColor(p.color) } as Vars} />)}
                  </i>
                )}
              </span>
            );
          })}
          <i className="ds-bars__zero" style={{ '--ds-chart-y': y(0) } as Vars} />
          {goal && !empty && <i className="ds-bars__goal" style={{ '--ds-chart-y': y(goal.value) } as Vars} />}
        </div>
        <div ref={row} className="ds-chart__x">
          {items.map((b, i) => (count - 1 - i) % every === 0 && <span key={i} data-on={i === on ? '' : undefined} style={{ '--ds-chart-x': (i + 0.5) / count } as Vars}>{b.label}</span>)}
        </div>
      </div>
    </div>
  );
}

// ================================================================ Shares, ring

export interface ShareBarPart {
  /** The part's name. */
  label: string;
  /** Its value; 0 or less has no segment (the legend still names it). */
  value: number;
  /** Its colour: a data slot (1 to 8) or a tone. Neighbours differ clearly: avoid 3 beside 4. */
  color: SeriesColor;
}

export interface ShareBarProps {
  /** The parts of one whole, largest first; more than six fold into "Übrige" (`neutral`). */
  parts: ShareBarPart[];
  /** What is shared ("Ausgaben Dezember"): the bar's name; the parts follow it. */
  label: string;
  /** A part in the legend and the name, from its value and its whole percent (default "42 %"). */
  format?: (value: number, percent: number) => string;
  /** The legend under the bar (default true); false where the rows below name the parts. */
  legend?: boolean;
  className?: string;
}

/** One whole in parts: a bar with small gaps and a legend with the shares (they add up to 100 %). */
export function ShareBar({ parts, label, format = (_, percent) => `${percent} %`, legend = true, className }: ShareBarProps) {
  const percents = sharePercents(parts.map((p) => p.value));
  const text = parts.map((p, i) => format(p.value, percents[i]!));
  return (
    <div className={cx('ds-share', className)}>
      <div className="ds-share__bar" role="img" aria-label={[label, ...parts.map((p, i) => `${p.label} ${text[i]}`)].join(', ')}>
        {parts.map((p, i) => p.value > 0 && <i key={i} style={{ '--ds-share': p.value, background: seriesColor(p.color) } as Vars} />)}
      </div>
      {legend && parts.length > 0 && <Legend label={label} items={parts.map((p, i) => ({ id: `${i}`, label: p.label, color: p.color, value: text[i] }))} />}
    </div>
  );
}

export interface ProgressRingProps {
  /** How far, from 0 to `max`; the ring stops at full. */
  value: number;
  /** The full value (default 1: `value` is a fraction). */
  max?: number;
  /** 48 (sm), 88 (md, default) or 104 (lg) across. */
  size?: 'sm' | 'md' | 'lg';
  /** The ring's colour (warning, negative, positive); default the indicator colour. */
  tone?: Tone;
  /** The ring's name for screen readers ("Schritte heute"). */
  label: string;
  /** The value in words for screen readers ("6’240 von 8’000"); default the percentage. */
  valueText?: string;
  /** In the middle: the value, and in lg a short line under it (`<small>`, up to 10 characters). */
  children?: ReactNode;
  className?: string;
}

/** A share as a ring with the value in its middle; `Progress` is the bar for a row. */
export function ProgressRing({ value, max = 1, size = 'md', tone, label, valueText, children, className }: ProgressRingProps) {
  const ratio = max > 0 && Number.isFinite(value) ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div className={cx('ds-ring', className)} data-size={size} data-tone={tone} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={ratio * max} aria-valuetext={valueText ?? `${Math.round(ratio * 100)} %`}>
      <svg aria-hidden="true">
        <circle className="ds-ring__track" cx="50%" cy="50%" />
        {ratio > 0 && <circle className="ds-ring__fill" cx="50%" cy="50%" pathLength={100} style={{ strokeDasharray: `${ratio * 100} ${100 - ratio * 100}` }} />}
      </svg>
      {children != null && <span className="ds-ring__value">{children}</span>}
    </div>
  );
}
