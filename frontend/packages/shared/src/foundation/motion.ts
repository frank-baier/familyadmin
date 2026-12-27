/**
 * Motion mechanics (app-foundation registry module `motion`). Registry-owned: do not edit in an
 * application; `frontend-registry check` fails on any change.
 *
 * This file decides and triggers; it never says how something looks. Keyframes, durations, easings
 * and distances are the application's CSS (under `prefers-reduced-motion: no-preference`, see
 * motion.css). Nothing here runs on a refetch: an entrance plays on a list's first insert, an
 * indicator slides when the selected item changes. With "reduce motion" on, nothing moves.
 */
import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react';
import { flushSync } from 'react-dom';

const REDUCE = '(prefers-reduced-motion: reduce)';

/** True when the person asked the system for less motion. Scripted motion then jumps to its end. */
export function prefersReducedMotion(): boolean {
  return typeof globalThis.matchMedia === 'function' && globalThis.matchMedia(REDUCE).matches;
}

function subscribeReducedMotion(change: () => void): () => void {
  if (typeof globalThis.matchMedia !== 'function') return () => {};
  const query = globalThis.matchMedia(REDUCE);
  query.addEventListener('change', change);
  return () => query.removeEventListener('change', change);
}

/** prefersReducedMotion() as React state: follows the system setting while the page is open. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
}

/**
 * Resolves when the finite animations and transitions running on `element` or below it have
 * finished, or after `maxMs`, whichever comes first. Infinite ones (a spinner) are ignored.
 */
export function animationsSettled(element: Element, maxMs = 1500): Promise<void> {
  const running = typeof element.getAnimations === 'function'
    ? element.getAnimations({ subtree: true }).filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
    : [];
  if (running.length === 0) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, maxMs);
    void Promise.allSettled(running.map((animation) => animation.finished)).then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

let sessionWindow: 'open' | 'closing' | 'closed' = 'open';

/**
 * Whether an entrance with `once: 'session'` that mounts now may play. The first call opens a
 * window that closes when the page is next idle (at most 1.5s later): everything that mounts with
 * the session's first view plays, every later view appears without its entrance.
 */
export function sessionEntranceOpen(): boolean {
  if (sessionWindow === 'closed') return false;
  if (sessionWindow === 'open') {
    sessionWindow = 'closing';
    scheduleClose();
  }
  return true;
}

// The first view of the session: components that hold it (useFirstView with ready false) keep the
// session window open until their data is there, so a list that mounts with its data still plays.
let firstViewHolds = 0;
let firstViewDone = false;
let firstViewResolve: (() => void) | null = null;
let firstViewPromise: Promise<void> = new Promise((resolve) => { firstViewResolve = resolve; });
/** Longest a first view may hold the window (a slow network shows the page without entrance). */
export const FIRST_VIEW_MAX_MS = 5000;

function scheduleClose(): void {
  const close = () => {
    if (firstViewHolds > 0) return; // closed by the last release
    sessionWindow = 'closed';
    finishFirstView();
  };
  if (typeof globalThis.requestIdleCallback === 'function') globalThis.requestIdleCallback(close, { timeout: 1500 });
  else setTimeout(close, 0);
}

function finishFirstView(): void {
  if (firstViewDone) return;
  firstViewDone = true;
  if (typeof document !== 'undefined') document.documentElement?.removeAttribute('data-first-view');
  firstViewResolve?.();
}

/** Resolves once the session's first view has its data (every useFirstView holder ready, or none
 *  held it) and the page was idle once: the moment to take a splash away. */
export function firstViewReady(): Promise<void> {
  return firstViewPromise;
}

/**
 * Holds the session's first view open until `ready` (its data is there): entrances with
 * `{ once: 'session' }` that mount until then still play, and `<html data-first-view>` marks the
 * wait (a splash or a reserved frame may read it). Put it in the page frame of the routes a session
 * can start on; on later views it does nothing. Never longer than FIRST_VIEW_MAX_MS.
 *
 *   useFirstView(query.isSuccess);
 */
export function useFirstView(ready: boolean): void {
  useEffect(() => {
    if (ready || firstViewDone || sessionWindow === 'closed') return;
    firstViewHolds += 1;
    if (typeof document !== 'undefined') document.documentElement?.setAttribute('data-first-view', 'loading');
    let held = true;
    const release = () => {
      if (!held) return;
      held = false;
      clearTimeout(timer);
      firstViewHolds -= 1;
      if (firstViewHolds === 0) scheduleClose();
    };
    const timer = setTimeout(release, FIRST_VIEW_MAX_MS);
    return release;
  }, [ready]);
}

/**
 * Takes a splash (an element of index.html, painted before the app) away when the first view has
 * its data: at once on a warm start (the data was there within the first `quickMs`), else after at
 * least `minMs` since the page started (no flash of a logo), never after `maxMs`. The fade is the
 * app's CSS on `[data-leaving]`; the element goes after `fadeMs`.
 */
export function dismissSplash(element: HTMLElement | null, { minMs = 600, maxMs = 2000, quickMs = 150, fadeMs = 300 }: { minMs?: number; maxMs?: number; quickMs?: number; fadeMs?: number } = {}): Promise<void> {
  if (!element) return Promise.resolve();
  const started = typeof performance === 'undefined' ? 0 : performance.now();
  const since = () => (typeof performance === 'undefined' ? 0 : performance.now()) - started;
  return new Promise((resolve) => {
    let gone = false;
    const go = (fade: boolean) => {
      if (gone) return;
      gone = true;
      if (!fade) { element.remove(); resolve(); return; }
      element.setAttribute('data-leaving', '');
      setTimeout(() => { element.remove(); resolve(); }, fadeMs);
    };
    const cap = setTimeout(() => go(true), maxMs);
    // Nothing held the first view and no entrance opened the window: start its idle close now
    if (sessionWindow === 'open') { sessionWindow = 'closing'; scheduleClose(); }
    void firstViewReady().then(() => {
      clearTimeout(cap);
      const at = since();
      if (at <= quickMs) go(false);
      else setTimeout(() => go(true), Math.max(0, minMs - at));
    });
  });
}

/** Opens the session window again (tests). */
export function resetSessionEntrance(): void {
  sessionWindow = 'open';
  firstViewHolds = 0;
  firstViewDone = false;
  firstViewPromise = new Promise((resolve) => { firstViewResolve = resolve; });
}

export interface EntranceOptions {
  /** How long to wait for the animations at most, in ms (default 1500). */
  maxMs?: number;
  /** 'mount' (default): once per component. 'session': only with the first view of the page
   *  session (see sessionEntranceOpen); later views and navigations show their lists at once. */
  once?: 'mount' | 'session';
}

/**
 * True while a list's entrance should play: from the render in which `ready` (the data is there)
 * first becomes true until the animations under `ref` have finished. Never again for the life of
 * the component: a refetch, a filter that empties and refills the list, or a new item mounts
 * without it. Under "reduce motion" it turns false at once. With `{ once: 'session' }` it plays
 * only in the components that mount with the session's first view.
 *
 *   const entering = useEntrance(listRef, items.length > 0);
 *   const entering = useEntrance(cardsRef, ready, { once: 'session' });
 *   <ul ref={listRef} data-entering={entering || undefined}>
 *
 * The application's CSS animates `[data-entering] > li` under `no-preference`, with fill-mode
 * `backwards` (never `both`: a filled animation keeps each row a stacking context, and a row's menu
 * would open under the next row). Removing the attribute after the end changes nothing visible.
 */
export function useEntrance(ref: RefObject<Element | null>, ready: boolean, options: number | EntranceOptions = {}): boolean {
  const { maxMs = 1500, once = 'mount' } = typeof options === 'number' ? { maxMs: options } : options;
  // Decided once, when the component mounts: a session entrance outside the first view never plays.
  const [done, setDone] = useState(() => once === 'session' && (prefersReducedMotion() || !sessionEntranceOpen()));
  const entering = ready && !done;
  useEffect(() => {
    if (!entering) return;
    let live = true;
    const finish = () => { if (live) setDone(true); };
    const element = ref.current;
    if (!element || prefersReducedMotion()) {
      finish();
      return () => { live = false; };
    }
    // One frame first, so the animations the attribute starts exist when they are collected.
    const frame = requestAnimationFrame(() => { void animationsSettled(element, maxMs).then(finish); });
    return () => { live = false; cancelAnimationFrame(frame); };
  }, [entering, ref, maxMs]);
  return entering;
}

type TransitionDocument = Document & { startViewTransition?: (update: () => void) => { finished: Promise<void> } };

/** What a navigation is: a tab of the nav, a segment or view switch inside a page, a step into a
 *  detail (push), back out of it (pop), or anything else (page). */
export type TransitionKind = 'tab' | 'segment' | 'push' | 'pop' | 'page';

/** How a navigation moves: not at all, a view transition (cross-fade), or the incoming page alone
 *  (`enter`: `data-motion-enter="push|pop"` on the page frame, keyframes in CSS; no snapshot). */
export type TransitionMode = 'none' | 'fade' | 'enter';

export interface TransitionEnv {
  /** document.startViewTransition exists */
  supported: boolean;
  reduced: boolean;
  visible: boolean;
  /** pointer: coarse (a phone or tablet) */
  coarse: boolean;
  /** WebKit (Safari, iOS): named snapshots vanish mid-transition and glass loses its blur
   *  (WebKit bugs 302256 and the shell's own names), so no view transition there */
  webkit: boolean;
}

/**
 * The rule (pure, tested): with reduced motion or a hidden page nothing moves. A tab or a segment
 * switches at once on touch (as on iOS) and cross-fades with a mouse; a push or pop lets only the
 * incoming page enter on touch and in WebKit, cross-fades elsewhere; any other change cross-fades
 * with a mouse outside WebKit and is instant otherwise.
 */
export function transitionMode(kind: TransitionKind, env: TransitionEnv): TransitionMode {
  if (env.reduced || !env.visible) return 'none';
  const fade: TransitionMode = env.supported && !env.webkit ? 'fade' : 'none';
  if (kind === 'push' || kind === 'pop') return env.coarse || env.webkit ? 'enter' : fade;
  return env.coarse ? 'none' : fade;
}

/** The current environment for transitionMode. */
export function transitionEnv(): TransitionEnv {
  const doc = document as TransitionDocument;
  const ua = navigator.userAgent;
  return {
    supported: typeof doc.startViewTransition === 'function',
    reduced: prefersReducedMotion(),
    visible: doc.visibilityState === 'visible',
    coarse: matchMedia('(pointer: coarse)').matches,
    webkit: /AppleWebKit/.test(ua) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS/.test(ua),
  };
}

export interface ViewTransitionOptions {
  /** What the navigation is (default 'page'); see transitionMode. */
  kind?: TransitionKind;
  /** The frame the incoming page enters in ('enter' mode); default `.app-shell-main`. */
  frame?: string;
}

/**
 * Runs `update` (a synchronous state change that renders the next view) as `kind` asks
 * (transitionMode): at once, inside a same-document view transition (the update flushed
 * synchronously, so React has rendered when the browser takes the new snapshot), or at once with
 * `data-motion-enter="push|pop"` on the page frame for the CSS to animate the incoming page (the
 * shell never moves, nothing is frozen). Resolves when the change (and its motion) is over.
 *
 * Never put `view-transition-name` on the scrolling page frame (`.app-shell-main`, the page
 * column): the named element becomes a stacking context, and fixed overlays inside it land under
 * the top bar and the nav. Name content inside the frame, or nothing (the root cross-fades). One
 * name may sit on one element at a time.
 */
export function viewTransition(update: () => void, options: ViewTransitionOptions = {}): Promise<void> {
  const kind = options.kind ?? 'page';
  const mode = transitionMode(kind, transitionEnv());
  if (mode === 'enter') {
    update();
    return enter(options.frame ?? '.app-shell-main', kind === 'pop' ? 'pop' : 'push');
  }
  if (mode === 'none') {
    update();
    return Promise.resolve();
  }
  const doc = document as TransitionDocument;
  try {
    const transition = doc.startViewTransition!(() => flushSync(update));
    // A skipped or aborted transition rejects; the update has run either way.
    return transition.finished.then(() => undefined, () => undefined);
  } catch {
    update();
    return Promise.resolve();
  }
}

/** Marks the frame for its entrance on the next frame (after React has rendered) until the
 *  animation ends; a second navigation restarts it. */
function enter(selector: string, direction: 'push' | 'pop'): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      const frame = document.querySelector<HTMLElement>(selector);
      if (!frame) return resolve();
      frame.removeAttribute('data-motion-enter');
      void frame.offsetWidth;
      frame.setAttribute('data-motion-enter', direction);
      const done = () => {
        clearTimeout(timer);
        frame.removeEventListener('animationend', end);
        if (frame.getAttribute('data-motion-enter') === direction) frame.removeAttribute('data-motion-enter');
        resolve();
      };
      const end = (e: AnimationEvent) => { if (e.target === frame) done(); };
      frame.addEventListener('animationend', end);
      // No animation in the CSS (or reduced motion): nothing ends, the mark goes anyway
      const timer = setTimeout(done, 600);
    });
  });
}

/** Where the selected item sits inside its container (offset coordinates). */
export interface IndicatorBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** `x`: slides along a row (a tab underline); `y`: along a column (a sidebar); `box`: both. */
export type IndicatorAxis = 'x' | 'y' | 'box';

/** The indicator's inline style for a box; hidden while no item is selected. */
export function indicatorStyle(box: IndicatorBox | null, axis: IndicatorAxis = 'x'): CSSProperties {
  if (!box) return { visibility: 'hidden' };
  if (axis === 'x') return { transform: `translateX(${box.x}px)`, width: box.w };
  if (axis === 'y') return { transform: `translateY(${box.y}px)`, height: box.h };
  return { transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: box.h };
}

/** Equal boxes keep the old object, so React skips the re-render. */
export function sameBox(a: IndicatorBox | null, b: IndicatorBox | null): boolean {
  return a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);
}

/**
 * A selection indicator that slides from the old item to the new one. Measures the item matching
 * `selector` inside `containerRef` (the container is its offsetParent: `position: relative`) when
 * `key` changes and whenever the container or the item resizes (fonts, a rotated phone, another
 * language). Render the indicator as an absolutely positioned child at the container's top left:
 *
 *   const { style, instant } = useSlidingIndicator(navRef, '[aria-current="page"]', pathname);
 *   <span className="tab-indicator" style={style} data-instant={instant || undefined} />
 *
 * `instant` is true for the first placement (and the first after no item was selected), so the
 * indicator does not fly in from the corner; the application's transition is written as
 * `.tab-indicator:not([data-instant])` under `no-preference`.
 */
export function useSlidingIndicator(containerRef: RefObject<HTMLElement | null>, selector: string, key: unknown, axis: IndicatorAxis = 'x'): { style: CSSProperties; instant: boolean } {
  const [box, setBox] = useState<IndicatorBox | null>(null);
  const [placed, setPlaced] = useState(false);
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const find = () => container.querySelector<HTMLElement>(selector);
    const measure = () => {
      const item = find();
      const next = item ? { x: item.offsetLeft, y: item.offsetTop, w: item.offsetWidth, h: item.offsetHeight } : null;
      setBox((old) => (sameBox(old, next) ? old : next));
    };
    if (typeof ResizeObserver === 'undefined') { measure(); return; }
    let live = true;
    let frame = 0;
    let first = true;
    // Resizes are read once per frame, not once per observed element.
    const later = () => { if (live && !frame) frame = requestAnimationFrame(() => { frame = 0; measure(); }); };
    // No read in the effect itself: that would lay out the whole new page in the commit and again
    // in the frame. A new observer reports at once after the browser's own layout and before the
    // paint; the first placement is read there (not flushed: a commit inside the observer can
    // resize what it watches and WebKit reports a ResizeObserver loop), later ones once a frame.
    const observer = new ResizeObserver(() => {
      if (!live) return;
      if (first) { first = false; measure(); return; }
      later();
    });
    observer.observe(container);
    const item = find();
    if (item) observer.observe(item);
    // The `ready` getter lays out too: only while fonts are still loading.
    const fonts = typeof document === 'undefined' ? undefined : document.fonts;
    if (fonts && fonts.status !== 'loaded') void fonts.ready.then(later);
    return () => { live = false; observer.disconnect(); cancelAnimationFrame(frame); };
  }, [containerRef, selector, key]);
  useEffect(() => {
    if (!box) { setPlaced(false); return; }
    if (placed) return;
    // The first placement paints without a transition; later moves slide.
    const frame = requestAnimationFrame(() => setPlaced(true));
    return () => cancelAnimationFrame(frame);
  }, [box, placed]);
  return { style: indicatorStyle(box, axis), instant: !placed };
}
