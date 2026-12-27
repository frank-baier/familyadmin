// Shared PWA shell mechanics (app-foundation registry module `pwa-shell`). Registry-owned: do not
// edit in an application. Import ./shell.css before the application's own CSS.
import { useCallback, useEffect, useLayoutEffect, useRef, type ComponentPropsWithRef, type ReactNode, type RefObject } from 'react';
import { takesTyping, useNoShellRubberBand, useVisualViewport } from './viewport';

export interface AppShellProps {
  /** Required. Carries the page title and pads env(safe-area-inset-top) itself. */
  topBar: ReactNode;
  /** The application's bottom nav. It paints its own background and safe-area padding, is never
   *  position:fixed, and hides itself where a sidebar takes over (e.g. `md:hidden`). */
  nav?: ReactNode;
  /** Optional bar between the scrolling <main> and the nav, e.g. a composer. It stays while the soft
   *  keyboard is open (the nav goes), so it sits on the keyboard's edge and never scrolls with the
   *  page: an input inside <main> makes the browser scroll the page on every keystroke. */
  footer?: ReactNode;
  /** Optional desktop sidebar, rendered before the column. */
  sidebar?: ReactNode;
  /** Classes for the outer element, e.g. the application's desktop row layout. */
  className?: string;
  /** Props for the scrolling <main>: id, tabIndex, ref, extra classes. */
  mainProps?: ComponentPropsWithRef<'main'>;
  /** Keeps the scroll position of <main> per history entry and restores it on Back/Forward
   *  (default true; see useScrollMemory). */
  scrollMemory?: boolean;
  children: ReactNode;
}

/**
 * Shell > sidebar + column; column = top bar, scrolling <main>, optional footer, nav as the last flex child. The
 * nav is left out while the soft keyboard is open. The nav slot's height is published as
 * --shell-nav-height on <html> (0px without a visible nav), the footer's as --shell-footer-height
 * (0px without one), for toasts and floating buttons.
 * Overlays, dialogs and skip links belong outside, as siblings of <AppShell>.
 *
 * Structure as attributes, never :has() (a :has() on the shell makes every change below it, a
 * badge in the nav, restyle the whole document): `.app-shell[data-sidebar]` with a sidebar,
 * `.app-shell-column[data-nav]` / `[data-footer]` while those slots render, and
 * `html[data-shell-statusbar]` with the apple-mobile-web-app-status-bar-style of the page.
 */
export function AppShell({ topBar, nav, footer, sidebar, className, mainProps, scrollMemory = true, children }: AppShellProps) {
  const keyboardOpen = useVisualViewport();
  useNoShellRubberBand();
  const mainRef = useRef<HTMLElement | null>(null);
  useScrollMemory(mainRef, scrollMemory);
  const navSlot = useRef<HTMLDivElement>(null);
  const footerSlot = useRef<HTMLDivElement>(null);
  const showNav = nav != null && !keyboardOpen;
  const showFooter = footer != null;

  // In the layout effect: the slot's last known height is written before the frame's style
  // recalculation (one restyle of the document, not a second one after the observer, F150)
  useLayoutEffect(() => publishHeight(navSlot.current, '--shell-nav-height'), [showNav]);
  useLayoutEffect(() => publishHeight(footerSlot.current, '--shell-footer-height'), [showFooter]);
  // A field in the footer (a composer) has the focus: <html data-footer-typing> (toasts move to
  // the top, clear of what is typed; an attribute, not a :has() on the shell)
  useEffect(() => {
    const slot = footerSlot.current;
    if (!slot) return;
    const root = document.documentElement;
    const update = () => {
      const el = document.activeElement;
      const typing = el != null && slot.contains(el) && takesTyping(el);
      root.toggleAttribute('data-footer-typing', typing);
    };
    const later = () => queueMicrotask(update);
    slot.addEventListener('focusin', update);
    slot.addEventListener('focusout', later);
    return () => { slot.removeEventListener('focusin', update); slot.removeEventListener('focusout', later); root.removeAttribute('data-footer-typing'); };
  }, [showFooter]);

  useLayoutEffect(markStatusBar, []);

  const { className: mainClassName, ref: outerRef, ...main } = mainProps ?? {};
  const setMain = useCallback((el: HTMLElement | null) => {
    mainRef.current = el;
    if (typeof outerRef === 'function') outerRef(el);
    else if (outerRef) (outerRef as { current: HTMLElement | null }).current = el;
  }, [outerRef]);
  return (
    <div className={classes('app-shell', className)} data-sidebar={sidebar != null ? '' : undefined}>
      {sidebar}
      <div className="app-shell-column" data-nav={showNav ? '' : undefined} data-footer={showFooter ? '' : undefined}>
        {topBar}
        <main {...main} ref={setMain} className={classes('app-shell-main', mainClassName)}>
          {children}
        </main>
        {showFooter && <div ref={footerSlot} className="app-shell-footer">{footer}</div>}
        {showNav && (
          <div ref={navSlot} className="app-shell-nav">
            {nav}
          </div>
        )}
      </div>
    </div>
  );
}

const SCROLL_KEY = '__dsScroll';
const SCROLL_STORE = 'ds-scroll';
let scrollSeq = 0;
let replacePatched = false;

/** The current history entry's key (written into history.state on first use). */
function entryKey(): string {
  const state: unknown = history.state;
  const own = state && typeof state === 'object' ? (state as Record<string, unknown>)[SCROLL_KEY] : undefined;
  if (typeof own === 'string') return own;
  const key = `${Date.now().toString(36)}.${(scrollSeq++).toString(36)}`;
  if (state == null || typeof state === 'object') {
    try { history.replaceState({ ...(state as object | null), [SCROLL_KEY]: key }, ''); } catch { /* a frozen or cross-origin state: no memory */ }
  }
  return key;
}

/** A router that replaces the state of the same entry keeps the entry's key. */
function patchReplaceState(): void {
  if (replacePatched) return;
  replacePatched = true;
  const replace = history.replaceState.bind(history);
  history.replaceState = (data: unknown, unused: string, url?: string | URL | null) => {
    const current: unknown = history.state;
    const key = current && typeof current === 'object' ? (current as Record<string, unknown>)[SCROLL_KEY] : undefined;
    if (typeof key === 'string' && (data == null || (typeof data === 'object' && !(SCROLL_KEY in (data as object))))) data = { ...(data as object | null), [SCROLL_KEY]: key };
    replace(data, unused, url);
  };
}

// One store for every scroller of the page (the shell's main, a split's list pane): each hook wrote
// its own copy before and the last writer dropped the other's positions
let scrollStore: Record<string, number> | null = null;
function readStore(): Record<string, number> {
  if (scrollStore) return scrollStore;
  try { scrollStore = JSON.parse(sessionStorage.getItem(SCROLL_STORE) ?? '{}') as Record<string, number>; } catch { scrollStore = {}; }
  return scrollStore;
}

/**
 * Keeps the scroll position of the shell's <main> per history entry (key in history.state, kept in
 * sessionStorage for a reload) and restores it on Back/Forward: every frame for up to 1 s, as soon
 * as the new content is tall enough, until the user scrolls, taps or types. A push keeps whatever
 * the application does (a tab with an address does not jump to the top). Router-neutral: it only
 * reads popstate and history.state.
 *
 * `name` (F162): another scroller of a page (a split's list pane, `SplitView panes`) under its own
 * name. Such a scroller usually mounts with its page after Back: it restores its entry's position
 * when it mounts (a new entry has none), and on Back/Forward while it stays.
 */
export function useScrollMemory(ref: RefObject<HTMLElement | null>, enabled = true, name?: string): void {
  useEffect(() => {
    const main = ref.current;
    if (!enabled || !main || typeof history === 'undefined') return undefined;
    patchReplaceState();
    const store = readStore();
    const key = () => (name ? `${entryKey()}:${name}` : entryKey());
    let frame = 0;
    let saveFrame = 0;
    let restoring = 0;
    const save = () => {
      saveFrame = 0;
      store[key()] = Math.round(main.scrollTop);
      const keys = Object.keys(store);
      for (const old of keys.slice(0, Math.max(0, keys.length - 200))) delete store[old];
      try { sessionStorage.setItem(SCROLL_STORE, JSON.stringify(store)); } catch { /* storage full or off */ }
    };
    const onScroll = () => {
      if (restoring) return;
      if (!saveFrame) saveFrame = requestAnimationFrame(save);
    };
    const stop = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      restoring = 0;
    };
    const restore = (target: number) => {
      stop();
      const start = performance.now();
      restoring = 1;
      const tick = () => {
        const max = main.scrollHeight - main.clientHeight;
        if (Math.abs(main.scrollTop - target) > 1 && max >= target - 1) main.scrollTop = target;
        if (performance.now() - start < 1000) frame = requestAnimationFrame(tick);
        else { stop(); save(); }
      };
      frame = requestAnimationFrame(tick);
    };
    const onPop = () => {
      const target = store[key()];
      if (typeof target === 'number') restore(target);
    };
    const onUser = () => { if (restoring) { stop(); save(); } };
    entryKey();
    if (name) {
      const target = store[key()];
      if (typeof target === 'number' && target > 0) restore(target);
    }
    main.addEventListener('scroll', onScroll, { passive: true });
    addEventListener('popstate', onPop);
    for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const) main.addEventListener(type, onUser, { passive: true });
    return () => {
      stop();
      if (saveFrame) cancelAnimationFrame(saveFrame);
      main.removeEventListener('scroll', onScroll);
      removeEventListener('popstate', onPop);
      for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const) main.removeEventListener(type, onUser);
    };
  }, [ref, enabled, name]);
}

/** The status bar style of the page as an attribute on <html> (shell.css reads it). */
function markStatusBar(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (meta?.content) document.documentElement.setAttribute('data-shell-statusbar', meta.content);
}

// The last height each slot had (a tab bar comes back at the height it left with)
const lastHeight = new Map<string, number>();

/** Keeps a slot's height on <html> as `name` (0px while the slot is not rendered). A slot that
 *  leaves writes 0 at once and one that comes back its last height, both before the frame's style
 *  recalculation, so a page switch that shows the tab bar and drops a footer restyles the document
 *  once; the observer corrects a height that changed (a footer of another size). */
function publishHeight(slot: HTMLElement | null, name: string): (() => void) | undefined {
  const root = document.documentElement;
  // Written only when it changes: a value on <html> restyles the whole document.
  const write = (px: number) => { const v = `${px}px`; if (root.style.getPropertyValue(name) !== v) root.style.setProperty(name, v); };
  if (!slot) { write(0); return undefined; }
  const known = lastHeight.get(name);
  if (known != null) write(known);
  if (typeof ResizeObserver === 'undefined') { write(slot.offsetHeight); return undefined; }
  // The height comes from the observer (after the browser's layout, before the paint), never
  // from a read here, which would lay out the page in the middle of the commit.
  const observer = new ResizeObserver((entries) => {
    const box = entries[entries.length - 1]?.borderBoxSize?.[0];
    const px = Math.round(box ? box.blockSize : slot.offsetHeight);
    lastHeight.set(name, px);
    write(px);
  });
  observer.observe(slot);
  return () => observer.disconnect();
}

function classes(...names: Array<string | undefined>): string {
  return names.filter(Boolean).join(' ');
}
