// Soft keyboard handling (app-foundation registry module `keyboard`). Registry-owned: do not edit
// in an application. No React here: pwa-shell (useVisualViewport) and sheet (showSheet) both use
// watchKeyboard, ref-counted, so one listener set serves the shell and every open sheet.
//
// iOS Safari keeps its layout viewport when the keyboard comes up and only shrinks the visual
// viewport (no `interactive-widget`, no VirtualKeyboard API). Two things go wrong without help:
// position: fixed elements anchored to the bottom (sheets) stay under the keyboard, and a field
// inside our own scroller (the shell's <main>, a sheet's body) is not scrolled above the keyboard:
// Safari pans the whole page instead, and the shell or the sheet then moves away from what it
// revealed. Here: the visible part of the screen goes into CSS variables while the keyboard is
// up (sheets sit on it), and the focused field, with its label and message, is scrolled into the
// visible part of each scroller around it. As React Aria (usePreventScroll: scrollIntoView after
// the keyboard), vaul (repositionInputs: bottom and height from visualViewport) and Ionic (scroll
// assist: the input's safe area above the keyboard) do.

/** A soft keyboard takes at least this much height (iPhone ~290px, a hardware keyboard's
 *  suggestion bar ~55px); Safari's toolbars change the visible height by less than this. */
export const KEYBOARD_MIN_HEIGHT = 150;

/** Room kept between a revealed field and the edge of the visible area (px). */
export const REVEAL_MARGIN = 24;

const NO_KEYBOARD_INPUTS = new Set([
  'button', 'checkbox', 'color', 'date', 'datetime-local', 'file', 'hidden', 'image', 'month',
  'radio', 'range', 'reset', 'submit', 'time', 'week',
]);

/** Whether focusing el brings up the soft keyboard: a writable text field or contenteditable. */
export function takesTyping(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.getAttribute('inputmode') === 'none') return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return !NO_KEYBOARD_INPUTS.has(el.type) && !el.readOnly && !el.disabled;
  return false;
}

export interface KeyboardSignals {
  /** A field that takes typing has focus. */
  typing: boolean;
  /** visualViewport.height × scale now (a pinch zoom shrinks the height, not the screen). */
  height: number;
  /** The tallest such height seen at this width, i.e. the visible height without a keyboard. */
  baseline: number;
  /** No visualViewport (old browsers): only focus and the pointer can decide. */
  noViewport?: boolean;
  coarse?: boolean;
}

/**
 * Whether the soft keyboard is up. Focus alone is not enough: iOS keeps a field focused after the
 * keyboard is gone (scrolling, a tap on plain content, resuming the app) and focus() without a
 * gesture opens no keyboard, so the nav vanished with no keyboard in sight. The visible height must
 * also have shrunk against the height without a keyboard. Compared with that remembered baseline,
 * not with innerHeight, because iOS standalone shrinks innerHeight and the visual viewport together.
 */
export function keyboardIsOpen({ typing, height, baseline, noViewport, coarse }: KeyboardSignals): boolean {
  if (!typing) return false;
  if (noViewport) return !!coarse;
  return baseline - height >= KEYBOARD_MIN_HEIGHT;
}

/**
 * Whether the document has to be scrolled back to the top. The shell is one screen high and <main>
 * scrolls inside it, so the document itself never scrolls. iOS standalone still leaves it scrolled
 * at times: after the keyboard closes it keeps the offset it scrolled to keep the field visible,
 * and a drag that starts on the top bar can move it when the shell is a little taller than the web
 * view. The top bar is then gone and a gap opens under the nav (seen in Finance, iOS 27,
 * 2026-12-05). While the keyboard is up the offset belongs to iOS and stays.
 */
export function documentNeedsReset({ open, scrollY }: { open: boolean; scrollY: number }): boolean {
  return !open && Math.abs(scrollY) >= 1;
}

/** A vertical stretch in viewport (client) coordinates. */
export interface Band {
  top: number;
  bottom: number;
}

/** Where a moved field goes: this share of the free room above it (a third: upper middle, with the
 *  next field still in sight below; the accessory bar of iOS 26 counts as keyboard). */
export const REVEAL_POSITION = 1 / 3;

/**
 * How far a scroller has to scroll (positive: down) to show `target` inside `visible`. Nothing when
 * it already sits there with `margin` to both edges: a field in view never jumps. Otherwise it goes
 * to the upper middle (REVEAL_POSITION of the free room above it, at least `margin`), not to the
 * keyboard's edge, so it is comfortably in view and the next field is too. Taller than the room:
 * its top (where the caret of a new text is) at the top.
 */
export function revealOffset(target: Band, visible: Band, margin = REVEAL_MARGIN): number {
  const room = visible.bottom - visible.top;
  const height = target.bottom - target.top;
  if (room <= 0) return 0;
  if (target.top - margin >= visible.top && target.bottom + margin <= visible.bottom) return 0;
  if (height >= room) return target.top - visible.top;
  const free = room - height;
  const above = Math.min(free, Math.max(Math.min(margin, free / 2), free * REVEAL_POSITION));
  return target.top - (visible.top + above);
}

/**
 * The px of the fixed viewport hidden under the keyboard: from the bottom of the visible area
 * (`top` + `height` of the visual viewport) to the bottom edge position: fixed elements use.
 * `fixedBottom` is that edge in client coordinates, measured (innerHeight is not it on every iOS).
 */
export function keyboardInset(fixedBottom: number, top: number, height: number): number {
  return Math.max(0, Math.round(fixedBottom - (top + height)));
}

/** What has to be seen around a focused field: the nearest `[data-keyboard-reveal]` (a field with
 *  its label, help and error), else a wrapping <label>, else the field. */
export function revealRegion(field: HTMLElement): HTMLElement {
  return field.closest<HTMLElement>('[data-keyboard-reveal], label') ?? field;
}

function px(value: string): number {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

function band(el: Element): Band {
  const r = el.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom };
}

function isScroller(el: HTMLElement): boolean {
  const overflow = getComputedStyle(el).overflowY;
  return (overflow === 'auto' || overflow === 'scroll') && el.scrollHeight > el.clientHeight + 1;
}

/**
 * Scrolls every scroller around `field` (innermost first, the document last unless it is locked)
 * so that the field's region, else the field itself, is inside the part of that scroller that
 * `visible` (the visual viewport) shows, less the scroller's scroll-padding (sticky heads set it);
 * see revealOffset for where it goes. Instant, not smooth: a smooth scroll races the keyboard's
 * own animation. Usable on its own (watchKeyboard calls it for the focused field).
 */
export function revealField(field: HTMLElement, visible: Band, margin = REVEAL_MARGIN): void {
  const region = revealRegion(field);
  let regionBand = band(region);
  let fieldBand = band(field);
  for (let node = field.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    if (!isScroller(node)) continue;
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    const inner = rect.top + node.clientTop;
    const area: Band = {
      top: Math.max(inner + px(style.scrollPaddingTop), visible.top),
      bottom: Math.min(inner + node.clientHeight - px(style.scrollPaddingBottom), visible.bottom),
    };
    const fits = regionBand.bottom - regionBand.top + 2 * margin <= area.bottom - area.top;
    const target = fits ? regionBand : fieldBand;
    const delta = revealOffset(target, area, margin);
    if (Math.abs(delta) < 1) continue;
    const before = node.scrollTop;
    node.scrollTop = before + delta;
    const moved = node.scrollTop - before;
    regionBand = { top: regionBand.top - moved, bottom: regionBand.bottom - moved };
    fieldBand = { top: fieldBand.top - moved, bottom: fieldBand.bottom - moved };
  }
  // A plain page (no shell, no sheet): the document is the scroller. iOS scrolls it on focus, but not
  // always far enough (the field ended under the keyboard's accessory bar, iOS 26). A locked
  // document (the shell's html.keyboard-open, a scroll lock) is left alone.
  const root = document.scrollingElement ?? document.documentElement;
  const locked = [document.documentElement, document.body].some((el) => el && getComputedStyle(el).overflowY === 'hidden');
  if (!locked && root.scrollHeight > root.clientHeight + 1) {
    const style = getComputedStyle(document.documentElement);
    const area: Band = { top: visible.top + px(style.scrollPaddingTop), bottom: visible.bottom - px(style.scrollPaddingBottom) };
    const fits = regionBand.bottom - regionBand.top + 2 * margin <= area.bottom - area.top;
    const delta = revealOffset(fits ? regionBand : fieldBand, area, margin);
    if (Math.abs(delta) >= 1) window.scrollBy(0, delta);
  }
}

/** The visible part of the page in client coordinates (the visual viewport). */
export function visibleBand(): Band {
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  return { top, bottom: top + (viewport?.height ?? window.innerHeight) };
}

type Listener = (open: boolean) => void;
const listeners = new Set<Listener>();
let watchers = 0;
let stopWatching: (() => void) | null = null;
let isOpen = false;

/** Whether the soft keyboard is up now (false while nothing watches). */
export function keyboardOpen(): boolean {
  return isOpen;
}

/**
 * Follows the soft keyboard until the returned function is called (ref-counted: the shell and any
 * number of sheets share one watcher). While anything watches, on <html>:
 * - always: --app-height (visible height), --vv-offset-top, --vv-bottom (px);
 * - while the keyboard is up (keyboardIsOpen): the class `keyboard-open` and --keyboard-inset (px of
 *   the fixed viewport under the keyboard; a bottom sheet's `bottom`), --keyboard-viewport-top and
 *   --keyboard-viewport-height (the visible area; a sheet's max-height). Removed when it closes, so
 *   `var(--keyboard-inset, 0px)` is the rule's fallback and desktops never see them.
 * The focused field is revealed (revealField) when the keyboard opens, when the focus moves to
 * another field and when the visible height changes, and once more after the keyboard's animation.
 * Under the shell, a document iOS left scrolled is scrolled back once the keyboard is gone
 * (documentNeedsReset). Without the shell (a plain page) the document is a scroller like any other.
 * `listener` hears every change of the open state.
 */
export function watchKeyboard(listener?: Listener): () => void {
  if (listener) listeners.add(listener);
  if (watchers++ === 0) stopWatching = start();
  else if (listener && isOpen) listener(true);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (listener) listeners.delete(listener);
    if (--watchers === 0 && stopWatching) {
      stopWatching();
      stopWatching = null;
    }
  };
}

/** After the keyboard's own animation (~250 ms on iOS; WebKit sends a single resize at its start). */
const SETTLE_DELAYS = [120, 300, 600];

function start(): () => void {
  if (typeof window === 'undefined') return () => {};
  const root = document.documentElement;
  const viewport = window.visualViewport;
  // The bottom edge position: fixed elements use, measured rather than assumed.
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.setAttribute('data-keyboard-probe', '');
  const probeStyle: Record<string, string> = { position: 'fixed', left: '0', bottom: '0', width: '0', height: '0', visibility: 'hidden', 'pointer-events': 'none' };
  for (const name of Object.keys(probeStyle)) probe.style.setProperty(name, probeStyle[name] ?? '');
  document.body.appendChild(probe);

  let frame = 0;
  let timers: number[] = [];
  // Visible height without a keyboard, per layout width (a rotation starts a new one).
  let baselineWidth = -1;
  let baseline = 0;
  let revealedFor: Element | null = null;
  let revealedHeight = -1;

  const reveal = () => {
    const active = document.activeElement;
    if (!isOpen || !(active instanceof HTMLElement) || !takesTyping(active)) return;
    revealField(active, visibleBand());
  };
  const revealSoon = () => {
    for (const timer of timers) clearTimeout(timer);
    reveal();
    timers = SETTLE_DELAYS.map((delay) => window.setTimeout(reveal, delay));
  };

  const apply = () => {
    frame = 0;
    const layoutHeight = window.innerHeight;
    const height = viewport?.height ?? layoutHeight;
    const top = viewport?.offsetTop ?? 0;
    root.style.setProperty('--app-height', `${height}px`);
    root.style.setProperty('--vv-offset-top', `${top}px`);
    root.style.setProperty('--vv-bottom', `${Math.max(0, layoutHeight - height - top)}px`);
    const active = document.activeElement;
    const typing = takesTyping(active);
    const screenHeight = height * (viewport?.scale || 1);
    const width = window.innerWidth;
    if (width !== baselineWidth) {
      baselineWidth = width;
      // Rotated with the keyboard up: the screen's long or short side stands in until it closes.
      const screen = window.screen;
      const guess = screen ? (width <= Math.min(screen.width, screen.height) ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height)) : 0;
      baseline = typing ? Math.max(screenHeight, guess) : screenHeight;
    } else {
      // Without a typing field there is no keyboard: the height now is the baseline (Safari's
      // toolbars move it a little). With one, only growth counts.
      baseline = typing ? Math.max(baseline, screenHeight) : screenHeight;
    }
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const open = keyboardIsOpen({ typing, height: screenHeight, baseline, noViewport: !viewport, coarse });
    root.classList.toggle('keyboard-open', open);
    if (open) {
      root.style.setProperty('--keyboard-inset', `${keyboardInset(probe.getBoundingClientRect().top, top, height)}px`);
      root.style.setProperty('--keyboard-viewport-top', `${top}px`);
      root.style.setProperty('--keyboard-viewport-height', `${height}px`);
    } else {
      root.style.removeProperty('--keyboard-inset');
      root.style.removeProperty('--keyboard-viewport-top');
      root.style.removeProperty('--keyboard-viewport-height');
    }
    // Only under the shell, where the document never scrolls; a plain page keeps its position.
    if (document.querySelector('.app-shell') && documentNeedsReset({ open, scrollY: window.scrollY })) window.scrollTo(0, 0);
    const changed = open !== isOpen;
    isOpen = open;
    if (open && (active !== revealedFor || Math.abs(height - revealedHeight) >= 1 || changed)) {
      revealedFor = active;
      revealedHeight = height;
      revealSoon();
    } else if (!open) {
      revealedFor = null;
      revealedHeight = -1;
    }
    if (changed) for (const listener of listeners) listener(open);
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(apply);
  };
  apply();
  const windowEvents = ['resize', 'orientationchange', 'focusin', 'focusout', 'pageshow', 'scroll'];
  viewport?.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule);
  for (const name of windowEvents) window.addEventListener(name, schedule);
  document.addEventListener('visibilitychange', schedule);
  return () => {
    if (frame) cancelAnimationFrame(frame);
    for (const timer of timers) clearTimeout(timer);
    viewport?.removeEventListener('resize', schedule);
    viewport?.removeEventListener('scroll', schedule);
    for (const name of windowEvents) window.removeEventListener(name, schedule);
    document.removeEventListener('visibilitychange', schedule);
    probe.remove();
    root.classList.remove('keyboard-open');
    for (const name of ['--keyboard-inset', '--keyboard-viewport-top', '--keyboard-viewport-height']) root.style.removeProperty(name);
    if (isOpen) {
      isOpen = false;
      for (const listener of listeners) listener(false);
    }
  };
}
