// Bottom-sheet behaviour on a native <dialog> (app-foundation registry module `sheet`).
// Registry-owned: do not edit in an application. No React here, so an app without React uses it
// directly; React apps use ./useSheet.js. Look (background, radius, shadow, animation in and out)
// stays in the application; sheet.css only places the sheet and carries the drag.
//
// showModal() puts the dialog in the top layer: it renders above everything wherever it sits in
// the DOM (no portal; a transform or view-transition-name on the page frame cannot trap it), makes
// the rest of the page inert, keeps Tab inside, and sends Escape only to the topmost modal.
import { watchKeyboard } from './keyboard';

const SCROLLER = '.app-shell-main';
const NO_DRAG = 'button, a[href], input, select, textarea, label, [contenteditable]:not([contenteditable=false]), [data-sheet-no-drag]';

interface Lock {
  count: number;
  overflow: string;
  gutter: string;
}
const locks = new Map<HTMLElement, Lock>();

/**
 * Stops the page scroller from scrolling until every caller has released it (ref-counted, so a
 * sheet over a sheet shares one lock). The default scroller is the shell's `.app-shell-main`:
 * with `pwa-shell` the document never scrolls, so locking `body` leaves the page behind the
 * sheet scrolling. Apps without the shell get the document scroller. Keeps the scroll position;
 * a classic scrollbar keeps its gutter, so nothing shifts sideways.
 */
export function lockScroll(scroller?: HTMLElement | null): () => void {
  const el = scroller ?? document.querySelector<HTMLElement>(SCROLLER) ?? (document.scrollingElement as HTMLElement | null);
  if (!el) return () => {};
  let lock = locks.get(el);
  if (!lock) {
    lock = { count: 0, overflow: el.style.overflow, gutter: el.style.scrollbarGutter };
    locks.set(el, lock);
    const classicScrollbar = el.offsetWidth - el.clientWidth > 0 && el.scrollHeight > el.clientHeight;
    if (classicScrollbar) el.style.scrollbarGutter = 'stable';
    el.style.overflow = 'hidden';
    el.setAttribute('data-scroll-locked', '');
  }
  lock.count++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const current = locks.get(el);
    if (!current || --current.count > 0) return;
    locks.delete(el);
    el.style.overflow = current.overflow;
    el.style.scrollbarGutter = current.gutter;
    el.removeAttribute('data-scroll-locked');
  };
}

export interface SheetOptions {
  /** The person asked to close: Escape, a tap on the backdrop, or a closing form (method=dialog).
   *  React apps set their open state to false here. Default: close the dialog. */
  onClose?: () => void;
  /** The scroller to lock while the sheet is open (default `.app-shell-main`). */
  scroller?: HTMLElement | null;
  /** Close on a tap on the backdrop (default true). */
  backdropClose?: boolean;
  /** What takes the focus on a fine pointer (desktop): an element, or a selector inside the
   *  dialog. Default: the first element inside with `data-autofocus` (React's `autoFocus` never
   *  reaches a dialog opened later), else the browser's choice. On a touch screen the dialog
   *  itself takes the focus unless an element has `autofocus`. */
  initialFocus?: HTMLElement | string | null;
  /** Where the focus goes when the sheet closes (default: the element that had it when the sheet
   *  opened). For an opener that takes no focus from a finger (a button pressed on a touch screen
   *  leaves the focus on the page): the field's button, so VoiceOver and an iPad keyboard stay
   *  where they were. */
  returnFocus?: HTMLElement | null;
}

const stack: HTMLDialogElement[] = [];

/** `data-sheet-open` on <html> while a sheet is open: styles read it instead of html:has(dialog[open]). */
function markOpen(): void {
  document.documentElement.toggleAttribute('data-sheet-open', stack.length > 0);
}

/** `data-quiet-focus` on `el` until it loses the focus or a key is pressed (sheet.css hides the ring). */
export function quietFocus(el: HTMLElement): void {
  el.setAttribute('data-quiet-focus', '');
  const end = () => {
    el.removeAttribute('data-quiet-focus');
    el.removeEventListener('blur', end);
    document.removeEventListener('keydown', end, true);
  };
  el.addEventListener('blur', end);
  document.addEventListener('keydown', end, true);
}
const shown = new WeakMap<HTMLDialogElement, () => void>();
/** A sheet sliding out (hide ran, the exit animation plays): calling this closes it now. */
const reopen = new WeakMap<HTMLDialogElement, () => void>();

/** The sheets opened with showSheet, oldest first; the last one is on top. */
export function openSheets(): readonly HTMLDialogElement[] {
  return stack;
}

/**
 * Opens `dialog` as a modal sheet and returns the function that closes it. While open: the
 * scroller is locked, Escape and a backdrop tap call `onClose` (only for the topmost sheet), and
 * on a touch screen the dialog itself takes the focus unless an element inside has `autofocus`
 * (a focused field would bring up the keyboard and hide the nav); on a fine pointer
 * `initialFocus` or the first `[data-autofocus]` inside takes it. On close the focus returns to
 * the element that had it before, if it is still in the page. While the soft keyboard is up the
 * sheet sits on it and a focused field inside is scrolled into view (watchKeyboard).
 */
export function showSheet(dialog: HTMLDialogElement, options: SheetOptions = {}): () => void {
  const existing = shown.get(dialog);
  if (existing) {
    // Shown again while it slides out: the close completes now, and it opens afresh below
    const leaving = reopen.get(dialog);
    if (!leaving) return existing;
    leaving();
  }

  const active = document.activeElement;
  const opener = options.returnFocus ?? (active instanceof HTMLElement && active !== document.body ? active : null);
  const requestClose = () => (options.onClose ? options.onClose() : hide());
  let hiding = false;

  const onCancel = (event: Event) => {
    // Escape: the browser sends it to the topmost modal only. The app decides; never close here.
    event.preventDefault();
    if (stack[stack.length - 1] === dialog) requestClose();
  };
  const onClick = (event: MouseEvent) => {
    if (options.backdropClose === false || event.target !== dialog) return;
    // A click on the dialog element itself outside its box is a click on ::backdrop.
    const box = dialog.getBoundingClientRect();
    const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside) requestClose();
  };
  const onClosed = () => {
    // The event comes later than close(): one of an earlier showing, the dialog is open again
    if (dialog.open) return;
    cleanup();
    // Closed from inside (a form with method=dialog): tell the app, whose state still says open.
    if (!hiding && options.onClose) options.onClose();
  };
  dialog.addEventListener('cancel', onCancel);
  dialog.addEventListener('click', onClick);
  dialog.addEventListener('close', onClosed);

  const unlock = lockScroll(options.scroller);
  // The soft keyboard: sheet.css sets the sheet on it (--keyboard-inset) and a focused field is
  // scrolled above it inside the sheet (keyboard.ts).
  const unwatch = watchKeyboard();
  stack.push(dialog);
  markOpen();
  dialog.setAttribute('data-sheet', '');

  // showModal focuses the first focusable element. On a touch screen that may be a field (the
  // keyboard comes up, pwa-shell hides the nav) or a button with a focus ring: the dialog itself
  // takes the focus there, in the same task, before anything is painted.
  const touch = matchMedia('(pointer: coarse)').matches;
  const ownFocus = touch && !dialog.querySelector('[autofocus]');
  const hadTabIndex = dialog.hasAttribute('tabindex');
  if (ownFocus && !hadTabIndex) dialog.tabIndex = -1;
  if (!dialog.open) dialog.showModal();
  if (ownFocus) dialog.focus({ preventScroll: true });
  if (!touch) {
    const wanted = options.initialFocus;
    const target = wanted instanceof HTMLElement ? wanted : dialog.querySelector<HTMLElement>(typeof wanted === 'string' ? wanted : '[data-autofocus]');
    if (target && dialog.contains(target)) target.focus();
  }

  let done = false;
  function cleanup() {
    if (done) return;
    done = true;
    shown.delete(dialog);
    dialog.removeEventListener('cancel', onCancel);
    dialog.removeEventListener('click', onClick);
    dialog.removeEventListener('close', onClosed);
    const at = stack.indexOf(dialog);
    // A sheet opened after this one and still open (one a menu handed off to as this one slid
    // out) keeps the focus it holds
    const above = at >= 0 ? stack.slice(at + 1) : [];
    if (at >= 0) stack.splice(at, 1);
    markOpen();
    unlock();
    unwatch();
    if (ownFocus && !hadTabIndex) dialog.removeAttribute('tabindex');
    const focusAbove = above.some((d) => d.open && d.contains(document.activeElement));
    if (opener && opener.isConnected && !focusAbove) {
      // Opened by a finger: the focus goes back without a ring (Safari draws one around the whole
      // row otherwise); the next key press or blur brings the ring back
      if (touch) quietFocus(opener);
      opener.focus({ preventScroll: true });
    }
  }
  let leaving = false;
  function hide() {
    if (done || leaving) return;
    hiding = true;
    // The sheet leaves the way it came: `data-closing` starts the exit animation of the app's CSS
    // (components.css: ds-sheet-out); the dialog closes when it ends. Without an animation (reduced
    // motion, no CSS for it) it closes at once; a stalled one closes after 400 ms.
    const finish = () => {
      if (done) return;
      dialog.removeAttribute('data-closing');
      dialog.style.removeProperty('--sheet-from');
      dialog.style.removeProperty('--sheet-from-fade');
      if (dialog.open) dialog.close();
      cleanup();
    };
    // Dragged out already (sheet.css's slide), or no animations: closed at once
    if (!dialog.open || typeof dialog.getAnimations !== 'function' || dialog.style.getPropertyValue('--sheet-drag')) { finish(); return; }
    leaving = true;
    // Closed while it still slides in: out from where it is (the app's exit keyframes start at
    // --sheet-from and --sheet-from-fade), never from fully open
    const at = getComputedStyle(dialog).transform;
    const fade = Number.parseFloat(getComputedStyle(dialog, '::backdrop').opacity);
    if (at && at !== 'none') dialog.style.setProperty('--sheet-from', at);
    if (fade < 1) dialog.style.setProperty('--sheet-from-fade', String(fade));
    // Only the animations `data-closing` starts count (not a drag settling, not the entry)
    const before = new Set(dialog.getAnimations({ subtree: false }));
    dialog.setAttribute('data-closing', '');
    const running = dialog.getAnimations({ subtree: false }).filter((a) => !before.has(a) && a.playState === 'running');
    if (!running.length) { leaving = false; finish(); return; }
    // Nothing reacts to the sheet while it slides out
    dialog.inert = true;
    const stall = setTimeout(done2, 400);
    function done2() {
      clearTimeout(stall); reopen.delete(dialog); dialog.inert = false; leaving = false; finish();
    }
    reopen.set(dialog, () => { for (const a of running) a.cancel(); done2(); });
    void Promise.allSettled(running.map((a) => a.finished)).then(done2);
  }
  shown.set(dialog, hide);
  return hide;
}

export interface SheetDragOptions {
  /** Called when a drag ends far or fast enough; the sheet has already slid out. */
  onClose: () => void;
  /** Distance in px past which letting go closes (default 80). */
  threshold?: number;
  /** Only below this viewport width in px (where the sheet is a bottom sheet); default always. */
  below?: number;
}

/** What letting go does. The last movement counts first: a push back up (px/ms) stays open, a
 *  downward flick closes; without speed the distance decides. */
export function sheetDragRelease(dy: number, velocity: number, threshold = 80): 'close' | 'settle' {
  if (velocity < -0.3) return 'settle';
  if (dy > threshold) return 'close';
  if (dy > 20 && velocity > 0.5) return 'close';
  return 'settle';
}

/** Speed in px/ms of the last `window` ms of samples (finger positions over time). */
export function dragVelocity(samples: ReadonlyArray<{ t: number; y: number }>, window = 100): number {
  const last = samples[samples.length - 1];
  let first = samples[0];
  if (samples.length < 2 || !last || !first) return 0;
  for (const sample of samples) {
    if (last.t - sample.t <= window) {
      first = sample;
      break;
    }
  }
  const dt = last.t - first.t;
  return dt > 0 ? (last.y - first.y) / dt : 0;
}

function reducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Drag a sheet down to close it, from its handles: elements inside marked `data-sheet-handle`
 * (the grabber and the header). Touch and pen only, never the mouse; a press on a button, link or
 * field inside a handle stays a press. The offset goes to `--sheet-drag` (sheet.css turns it into
 * `translate`, so the app's own transform and animations are untouched) and `data-dragging` is
 * set while the finger is down; `--sheet-drag-part` (0 to 1, the share of the sheet's height) lets
 * the app's scrim fade along. A sheet that settles back is taken up where it is. Returns the function that detaches the listeners.
 */
export function attachSheetDrag(sheet: HTMLElement, options: SheetDragOptions): () => void {
  let drag: { id: number; y0: number; height: number; samples: Array<{ t: number; y: number }> } | null = null;

  let leaving = false;

  const draw = (dy: number, height: number) => {
    sheet.setAttribute('data-dragging', '');
    sheet.style.setProperty('--sheet-drag', `${dy}px`);
    sheet.style.setProperty('--sheet-drag-part', String(height > 0 ? Math.min(1, dy / height) : 0));
  };
  const settle = () => {
    sheet.style.removeProperty('--sheet-drag');
    sheet.style.removeProperty('--sheet-drag-part');
  };
  const reset = () => {
    leaving = false;
    settle();
    sheet.removeAttribute('data-dragging');
  };
  const down = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' || drag || leaving) return;
    if (options.below !== undefined && innerWidth >= options.below) return;
    const target = event.target as Element | null;
    const handle = target?.closest('[data-sheet-handle]');
    if (!handle || !sheet.contains(handle)) return;
    if (target?.closest(NO_DRAG)) return;
    // Still settling from the last drag: this one goes on from there
    const base = Math.max(0, Number.parseFloat(getComputedStyle(sheet).translate.split(' ')[1] ?? '') || 0);
    const height = sheet.offsetHeight;
    if (base > 0) draw(base, height);
    drag = { id: event.pointerId, y0: event.clientY - base, height, samples: [{ t: event.timeStamp, y: event.clientY }] };
    (handle as HTMLElement).setPointerCapture?.(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag.samples.push({ t: event.timeStamp, y: event.clientY });
    if (drag.samples.length > 20) drag.samples.shift();
    draw(Math.max(0, event.clientY - drag.y0), drag.height);
  };
  const up = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dy = Math.max(0, event.clientY - drag.y0);
    // Letting go is a sample too: a finger that rested before has no speed left
    const velocity = dragVelocity([...drag.samples, { t: event.timeStamp, y: event.clientY }]);
    drag = null;
    sheet.removeAttribute('data-dragging');
    if (dy === 0) return reset();
    if (sheetDragRelease(dy, velocity, options.threshold) === 'settle') return settle();
    if (reducedMotion()) return options.onClose();
    // Slide the rest of the way with the app's transition on `translate` (sheet.css), then close.
    leaving = true;
    sheet.style.setProperty('--sheet-drag', '100%');
    sheet.style.setProperty('--sheet-drag-part', '1');
    void getComputedStyle(sheet).translate; // start the transition from the current offset
    const sliding = sheet.getAnimations().map((animation) => animation.finished);
    void Promise.allSettled(sliding).then(() => {
      options.onClose();
      // An app that keeps it open (unsaved text) gets it back instead of a page behind nothing
      setTimeout(() => { if (leaving && (sheet as HTMLDialogElement).open !== false) reset(); }, 300);
    });
  };
  const cancel = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
    sheet.removeAttribute('data-dragging');
    settle();
  };

  sheet.addEventListener('pointerdown', down);
  sheet.addEventListener('pointermove', move);
  sheet.addEventListener('pointerup', up);
  sheet.addEventListener('pointercancel', cancel);
  // The next opening starts in place.
  sheet.addEventListener('close', reset);
  return () => {
    sheet.removeEventListener('pointerdown', down);
    sheet.removeEventListener('pointermove', move);
    sheet.removeEventListener('pointerup', up);
    sheet.removeEventListener('pointercancel', cancel);
    sheet.removeEventListener('close', reset);
    reset();
  };
}
