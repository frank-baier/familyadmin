// Shell of the design language (app-foundation registry module `design`). Registry-owned: do not
// edit in an application; `frontend-registry check` fails on any change. Header (large title with
// logo, glass band when scrolled, plain bar on detail pages), tab capsule, more sheet and sidebar,
// for the slots of pwa-shell's AppShell:
//
//   <AppShell
//     topBar={<TopBar title="Bookings" collapsed={collapsed} actions={…} />}
//     nav={<TabBar label="Main" items={tabs} current={current} more={{ label: 'More', onClick: openMore }} />}
//     sidebar={<Sidebar label="Main" brand={…} sections={…} />}>
//     <LargeTitle ref={titleRef} title="Bookings" logo={<Logo>…</Logo>} actions={…} />
//     <div className="ds-content">…</div>
//   </AppShell>
//   <MoreSheet open={more} onClose={…} title="More" closeLabel="Close" tiles={…} top={…} extra={…} />
//
// The nav is never position: fixed: the capsule (.ds-dock) overlaps the scroller with a negative
// margin in the nav slot, the docked bar sits in the flow below it; --shell-nav-height stays right
// for toasts either way. Copy (labels) is the app's.
import { createContext, forwardRef, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefCallback, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { NavBadge } from './NavBadge';
import { useSlidingIndicator } from './motion';
import { quietFocus } from './sheet';
import { Avatar, Icon, Sheet, markAncestor, renderIcon, useBreakpoint, usePageHeading, type IconLike } from './Design';
import { applyPresets } from './design-core';

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

/** A link component of the app's router; it receives exactly these props. */
export type LinkComponent = (props: { href: string; className: string; children: ReactNode; 'aria-current'?: 'page'; onClick?: () => void }) => ReactNode;

function Anchor({ link, href, className, current, onClick, children }: { link?: LinkComponent; href: string; className: string; current?: boolean; onClick?: () => void; children: ReactNode }) {
  const ac = current ? ('page' as const) : undefined;
  if (link) return <>{link({ href, className, children, 'aria-current': ac, onClick })}</>;
  return <a href={href} className={className} aria-current={ac} onClick={onClick}>{children}</a>;
}

// ================================================================ Page changes

export interface SkipLinkProps {
  /** Its words (default "Zum Inhalt"). */
  children?: ReactNode;
  /** The id of what it goes to (default "main-content": AppShell's `mainProps={{ id: 'main-content', tabIndex: -1 }}`). */
  target?: string;
}

/** The first stop of the Tab key: past the sidebar straight to the content. Seen only with the focus.
 *  Before <AppShell>, never inside it. */
export function SkipLink({ children = 'Zum Inhalt', target = 'main-content' }: SkipLinkProps) {
  return (
    <a className="ds-skip" href={`#${target}`} onClick={(e) => {
      // Not through the address: a hash would be a page change for a router
      e.preventDefault();
      document.getElementById(target)?.focus();
    }}>{children}</a>
  );
}

/** A page change this soon after the browser's Back belongs to it. */
const BACK_MS = 2000;
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
interface FocusPlace { id: string; text: string; index: number }

/** Where the focus stood, so that it can be found again in a page that was built anew. */
function focusPlace(el: Element): FocusPlace | null {
  const main = document.querySelector('.app-shell-main');
  if (!main?.contains(el)) return null;
  const same = [...main.querySelectorAll(FOCUSABLE)].filter((other) => other.textContent === el.textContent);
  return { id: el.id, text: el.textContent ?? '', index: same.indexOf(el) };
}
function findPlace(place: FocusPlace): HTMLElement | null {
  const main = document.querySelector('.app-shell-main');
  const byId = place.id ? document.getElementById(place.id) : null;
  if (byId && main?.contains(byId)) return byId;
  const same = [...(main?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((el) => el.textContent === place.text);
  return same[place.index] ?? null;
}

/**
 * Keeps keyboard and screen reader in place when the page changes without a reload: forward the
 * focus goes to the new page's heading, with the browser's Back to the row it was opened from. A
 * page that takes the focus itself (a search field) and a pressed tab that stays keep it.
 * `page` is the route (path); `title`, if given, becomes the document's title. Call it once, next
 * to <AppShell>.
 */
export function usePageFocus(page: string, title?: string): void {
  const places = useRef(new Map<string, FocusPlace>());
  const now = useRef(page);
  const back = useRef(-Infinity);
  const keys = useRef(false);
  const head = useRef<HTMLElement | null>(null);
  useEffect(() => { if (title) document.title = title; }, [title]);
  useEffect(() => {
    const note = (e: Event) => {
      keys.current = e.type === 'keydown' || (keys.current && e.type === 'focusin');
      const el = e.target instanceof Element ? e.target.closest(FOCUSABLE) : null;
      const place = el && focusPlace(el);
      if (place) places.current.set(now.current, place);
    };
    const pop = () => { back.current = performance.now(); };
    // A tap in Safari gives a button no focus: the press counts too
    document.addEventListener('focusin', note);
    document.addEventListener('pointerdown', note, true);
    document.addEventListener('keydown', note, true);
    window.addEventListener('popstate', pop, true);
    return () => {
      document.removeEventListener('focusin', note);
      document.removeEventListener('pointerdown', note, true);
      document.removeEventListener('keydown', note, true);
      window.removeEventListener('popstate', pop, true);
    };
  }, []);
  useEffect(() => {
    if (now.current === page) return undefined;
    now.current = page;
    // The heading may be the same element with new words: focus put there by the last change moves on
    const lost = () => !document.activeElement || document.activeElement === document.body || document.activeElement === head.current;
    const give = (el: HTMLElement) => {
      if (!keys.current) quietFocus(el);
      el.focus({ preventScroll: true });
    };
    const heading = () => {
      const h = document.querySelector<HTMLElement>('.app-shell h1');
      if (!h) return;
      if (!h.hasAttribute('tabindex')) h.tabIndex = -1;
      if (document.activeElement === h) h.blur(); // focused anew, so the new words are read out
      quietFocus(h);
      h.focus({ preventScroll: true });
      head.current = h;
    };
    // One tick later: a router may draw the page within `popstate`, before the listener above ran
    let place: FocusPlace | undefined;
    let waits = [0];
    let timer = 0;
    const look = (i: number) => {
      timer = window.setTimeout(() => {
        if (i === 0) {
          place = performance.now() - back.current < BACK_MS ? places.current.get(page) : undefined;
          back.current = -Infinity;
          // The row may still be loading: a few looks, then the heading
          if (place) waits = [0, 80, 200, 500];
        }
        if (!lost()) return;
        const el = place && findPlace(place);
        if (el) give(el);
        else if (i + 1 < waits.length) look(i + 1);
        else heading();
      }, waits[i]);
    };
    look(0);
    return () => window.clearTimeout(timer);
  }, [page]);
}

// ================================================================ Header

/**
 * Calls `run` whenever web fonts have finished loading (the `loadingdone` event), until the returned
 * function is called. Not `document.fonts.ready`: in Chromium the getter itself updates style and
 * layout of the whole document, which in a commit lays out the new page a second time (F157). A font
 * that was loaded before the call needs nothing: the caller measures in its first frame anyway.
 */
function onFontsLoaded(run: () => void): () => void {
  const fonts = typeof document === 'undefined' ? undefined : document.fonts;
  if (!fonts || typeof fonts.addEventListener !== 'function') return () => {};
  fonts.addEventListener('loadingdone', run);
  return () => fonts.removeEventListener('loadingdone', run);
}

/**
 * Collapsed when the large title has scrolled under the bar: its bottom edge is within 6 px of the
 * bar's bottom. Reads the shell's scroller (.app-shell-main). `titleRef` is a callback ref: when
 * the title unmounts and comes back (a detail page and back), the hook follows the new element.
 */
export function useLargeTitle(): { titleRef: RefCallback<HTMLDivElement>; collapsed: boolean } {
  const [title, setTitle] = useState<HTMLDivElement | null>(null);
  const titleRef = useCallback((el: HTMLDivElement | null) => setTitle(el), []);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    if (!title) { setCollapsed(false); return; }
    const scroller = title.closest<HTMLElement>('.app-shell-main');
    const check = () => {
      const h1 = title.querySelector<HTMLElement>(':is(h1, h2, h3, h4)') ?? title;
      // The band may be rendered anew (another top bar): look it up each time
      const barBottom = document.querySelector<HTMLElement>('.ds-topbar__band')?.getBoundingClientRect().bottom ?? 0;
      setCollapsed(h1.getBoundingClientRect().bottom <= barBottom + 6);
    };
    // The first look in the coming frame's animation callbacks, not here: an effect of a tap runs in
    // the navigation's task, where a read lays out the whole new page a second time (F157)
    const frame = requestAnimationFrame(check);
    const target: HTMLElement | Window = scroller ?? window;
    target.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => {
      cancelAnimationFrame(frame);
      target.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
  }, [title]);
  return { titleRef, collapsed };
}

export interface TopBarProps {
  /** The page title (shown centred in the band once the large title is gone). */
  title: ReactNode;
  /** From useLargeTitle (pages with a large title) or from the hero's position (detail pages). */
  collapsed?: boolean;
  /** "bar": a detail page; the bar is always there, the title follows the hero (`titleFollows`).
   *  "large" hides the whole bar, Back included, until the title collapses: a sub-page with `back`
   *  takes "bar". */
  mode?: 'large' | 'bar';
  /** In bar mode: hide the title until `collapsed` (the hero title scrolled away). */
  titleFollows?: boolean;
  /** Back with the previous page's name. `phoneOnly`: only below 900 (a page that is a sidebar
   *  entry on a desktop, such as the settings: there the sidebar is the way back). */
  back?: { label: string; href?: string; onClick?: () => void; phoneOnly?: boolean };
  /** Header buttons (HeadButton, avatar). On a page with a large title they belong to LargeTitle. */
  actions?: ReactNode;
  /** Wide screens: tools in the band (period, currency, "as of"). */
  tools?: ReactNode;
  /** The router's link component for Back with an href (default a plain <a>). */
  link?: LinkComponent;
  className?: string;
}

/**
 * Keeps the centred title clear of Back and the actions: measures how far they reach into the bar
 * and writes it as --ds-topbar-need on the bar (the title's inset is the larger of that and
 * --ds-topbar-title-inset), so a long title ends in an ellipsis instead of running under them.
 * Measured in the frame's animation callbacks (like useTitleFit), never in the layout effect: a
 * bar that mounts with a new page reads no layout in the commit (F168).
 */
function useTitleRoom(): RefCallback<HTMLDivElement> {
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!bar) return;
    const visible = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const measure = () => {
      const box = bar.getBoundingClientRect();
      const title = bar.querySelector<HTMLElement>(':scope > .ds-topbar__title');
      const back = [...bar.querySelectorAll(':scope > .ds-back')].filter(visible);
      const ends = [...bar.querySelectorAll(':scope > .ds-topbar__tools, :scope > .ds-topbar__actions')].filter(visible);
      const start = back.length ? Math.max(...back.map((e) => e.getBoundingClientRect().right)) - box.left : 0;
      const end = ends.length ? box.right - Math.min(...ends.map((e) => e.getBoundingClientRect().left)) : 0;
      const set = (k: string, v: string) => { if (bar.style.getPropertyValue(k) !== v) bar.style.setProperty(k, v); };
      set('--ds-topbar-need', `${Math.ceil(Math.max(start, end, 0))}px`);
      set('--ds-topbar-start', `${Math.ceil(Math.max(start, 0))}px`);
      set('--ds-topbar-end', `${Math.ceil(Math.max(end, 0))}px`);
      // Centred only where it fits between equal margins; else it fills the room between Back and
      // the actions, from the start, with an ellipsis
      if (!title) return;
      const inset = parseFloat(getComputedStyle(bar).getPropertyValue('--ds-topbar-title-inset')) || 0;
      const centred = box.width - 2 * Math.max(inset, Math.max(start, end) + 8);
      // The text's own width (scrollWidth is at least the box, which is wider in fill mode)
      const range = document.createRange();
      range.selectNodeContents(title);
      // jsdom has no Range.getBoundingClientRect: no fill mode there
      const text = typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect().width : 0;
      const fill = text > Math.floor(centred) + 1 && Math.abs(start - end) > 1;
      if (fill !== bar.hasAttribute('data-title-fill')) bar.toggleAttribute('data-title-fill', fill);
    };
    // Written in the next frame, also the first time (F168: a read here, in the layout effect, laid
    // out a new page a second time in the middle of the commit whenever a route brought its own
    // bar), and the title (which the values resize) is not observed: no ResizeObserver loop.
    // Children that come later (actions after load) and a new title text are picked up by the
    // MutationObserver; fonts may widen the title once loaded.
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    later();
    // jsdom and old engines: no ResizeObserver (the bar is measured on mutations only)
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(later);
    const watch = () => {
      if (!resize) return;
      resize.disconnect();
      resize.observe(bar);
      for (const child of bar.children) if (!child.classList.contains('ds-topbar__title')) resize.observe(child);
    };
    watch();
    const mutate = new MutationObserver(() => { watch(); later(); });
    mutate.observe(bar, { childList: true, subtree: true, characterData: true });
    const fonts = onFontsLoaded(later);
    return () => {
      fonts();
      cancelAnimationFrame(frame);
      resize?.disconnect();
      mutate.disconnect();
    };
  }, [bar]);
  return useCallback((el: HTMLDivElement | null) => setBar(el), []);
}

// The brand file's presets (list look, elevation, heads inside, navigation on top) as attributes on
// <html>, once, from whichever shell part mounts first: the sidebar on a desktop, the tab bar, the
// top bar or the page on a phone (before, only the sidebar applied them: a phone never did).
let presetsApplied = false;
function usePresets() {
  useLayoutEffect(() => {
    if (presetsApplied) return;
    presetsApplied = true;
    applyPresets();
  }, []);
}

/** The bar at the top of a phone or tablet page: back link, title and actions. `PageTopBar` fills
 *  it from the `PageHead`. */
export function TopBar({ title, collapsed = false, mode = 'large', titleFollows, back, actions, tools, link, className }: TopBarProps) {
  usePresets();
  const room = useTitleRoom();
  const backInner = (
    <>
      <Icon name="chevL" />
      <span>{back?.label}</span>
    </>
  );
  return (
    <header className={cx('ds-topbar', mode === 'bar' && 'ds-topbar--bar', className)} data-collapsed={collapsed ? '' : undefined}>
      <div className="ds-topbar__band">
        {/* Large mode: the bar (Back, title, a copy of the head buttons) shows once the title has
            collapsed; until then it is inert, so neither Tab nor a tap reaches the copy */}
        <div className="ds-topbar__bar" ref={room} inert={mode === 'large' && !collapsed ? true : undefined}>
          {back && (back.href != null ? <Anchor link={link} href={back.href} className={cx('ds-back', back.phoneOnly && 'ds-back--phone')} onClick={back.onClick}>{backInner}</Anchor> : <button type="button" className={cx('ds-back', back.phoneOnly && 'ds-back--phone')} onClick={back.onClick}>{backInner}</button>)}
          <span className="ds-topbar__title" aria-hidden={mode === 'large' && !collapsed ? true : undefined} data-follows-hero={titleFollows ? '' : undefined}>{title}</span>
          {tools != null && <div className="ds-topbar__tools">{tools}</div>}
          {actions != null && <div className="ds-topbar__actions">{actions}</div>}
        </div>
      </div>
    </header>
  );
}

export interface LargeTitleProps {
  /** The page title, the page's heading (h1 unless a HeadingLevel says otherwise). */
  title: ReactNode;
  /** A muted number after the title (how many entries the page lists). */
  count?: ReactNode;
  /** The app logo (Logo) before the title; hidden on wide screens (the sidebar shows it). */
  logo?: ReactNode;
  /** A muted line under the title (a period, a status). */
  subtitle?: ReactNode;
  /** A sentence or two that explain the page, under the title (16, a reading measure, 8 below it). */
  lead?: ReactNode;
  /** Header buttons at the end of the title line (HeadButton, avatar). */
  actions?: ReactNode;
  /** Focus target after navigation. */
  headingId?: string;
  className?: string;
}

/** True until the person's first input (pointer, key, click, history): the app is loading, no
 *  navigation of the person runs, and a head may be fitted in its layout effect (F180). A router's
 *  own replaceState or redirect while loading still counts as loading (the Navigation API's
 *  `navigate` is no signal: a router fires it on load). Registered when the module is evaluated, in
 *  the capture phase: before a router's own listeners. */
let beforeInput = typeof window !== 'undefined';
if (beforeInput) {
  const done = () => { beforeInput = false; };
  for (const type of ['pointerdown', 'keydown', 'click', 'popstate'] as const) addEventListener(type, done, { capture: true, once: true, passive: true });
}

/**
 * A title word wider than the room beside the logo and the head buttons (one long word, "Einstellungen"
 * beside three buttons on a 375 phone) would run under the buttons: the title first shrinks (down to
 * --ds-largetitle-shrink-min, `data-shrunk`), and a word still too wide takes its own line under
 * them (`data-stacked`). Measured from the words' widths at the natural size and the room the logo
 * and the buttons leave, so the result does not depend on itself. Measured before the first paint:
 * while the app loads (before the first input) in the layout effect (F180), after that in the
 * frame's animation callbacks (F150); the layout read there is the one the frame does anyway,
 * where a read in the layout effect laid out the whole new page a second time in the middle of the
 * commit. Scheduled on mount (again when a Suspense boundary shows the head anew), on a text change
 * (mutation observer), when fonts arrive and on a resize (a write in the resize observer's own
 * callback would resize the head again in the same frame, a loop error). A head without logo and
 * buttons has nothing to fit: no layout read at all. A head without width (display: none under
 * Suspense) is not measured: it keeps what it had.
 */
function useTitleFit(): RefCallback<HTMLDivElement> {
  const [head, setHead] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!head || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      // Nothing beside the title: nothing can get tight (no layout read)
      if (!head.querySelector(':scope > .ds-logo, :scope > .ds-largetitle__actions')) {
        head.style.removeProperty('--ds-largetitle-shrink');
        if (head.hasAttribute('data-shrunk')) head.removeAttribute('data-shrunk');
        if (head.hasAttribute('data-stacked')) head.removeAttribute('data-stacked');
        return;
      }
      // Hidden (Suspense, display: none) or not laid out: nothing to fit; keep the last result
      if (head.clientWidth === 0) return;
      const h1 = head.querySelector<HTMLElement>(':scope > :is(h1, h2, h3, h4)');
      const text = h1?.firstElementChild;
      const sides = [...head.querySelectorAll<HTMLElement>(':scope > .ds-logo, :scope > .ds-largetitle__actions')].filter((e) => e.getBoundingClientRect().width > 0);
      let shrink = 1;
      let stacked = false;
      if (h1 && text && sides.length) {
        const cs = getComputedStyle(head);
        const gap = parseFloat(cs.columnGap) || 0;
        const room = head.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - sides.reduce((sum, e) => sum + e.getBoundingClientRect().width + gap, 0);
        // The widest word at the size shown, then at the natural size (the shrink applied undone)
        let word = 0;
        const range = document.createRange();
        const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          for (const m of (n.textContent ?? '').matchAll(/\S+/g)) {
            range.setStart(n, m.index);
            range.setEnd(n, m.index + m[0].length);
            word = Math.max(word, range.getBoundingClientRect().width);
          }
        }
        const shown = head.hasAttribute('data-shrunk') ? parseFloat(cs.getPropertyValue('--ds-largetitle-shrink')) || 1 : 1;
        const count = text.nextElementSibling?.getBoundingClientRect().width ?? 0;
        const countRoom = count ? count + (parseFloat(getComputedStyle(h1).columnGap) || 0) : 0;
        const need = word / shown;
        const fits = (room - countRoom) / need;
        const min = parseFloat(cs.getPropertyValue('--ds-largetitle-shrink-min')) || 1;
        if (fits < 1) {
          if (fits >= min) shrink = Math.floor(fits * 100) / 100;
          else stacked = true;
        }
      }
      if (shrink < 1) head.style.setProperty('--ds-largetitle-shrink', String(shrink));
      else head.style.removeProperty('--ds-largetitle-shrink');
      if ((shrink < 1) !== head.hasAttribute('data-shrunk')) head.toggleAttribute('data-shrunk', shrink < 1);
      if (stacked !== head.hasAttribute('data-stacked')) head.toggleAttribute('data-stacked', stacked);
    };
    let frame = 0;
    const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    const resize = new ResizeObserver(later);
    resize.observe(head);
    for (const child of head.children) if (child.tagName !== 'H1') resize.observe(child);
    // A new title or a count that arrives with the data: measured in the coming frame, before its paint
    const mutation = new MutationObserver(later);
    mutation.observe(head, { childList: true, subtree: true, characterData: true });
    const fonts = onFontsLoaded(later);
    // While the app loads (no input yet), the first fit is read here, before the first paint
    // (F180): a page that mounts in a commit after the frame's animation callbacks was painted
    // with the title beside the logo and moved ~43 px a frame later (a frame scheduled then comes
    // one paint late; a resize observer's first callback too: Chromium counts its writes as a
    // shift). No navigation runs then, so the read lays out no page a second time in a navigation
    // (F150, F168). After the first input every fit is read in the frame's animation callbacks.
    if (beforeInput) measure();
    else later();
    return () => { fonts(); cancelAnimationFrame(frame); resize.disconnect(); mutation.disconnect(); };
  }, [head]);
  return setHead;
}

/** The page's large title with count, subtitle and actions; it scrolls away and the `TopBar`
 *  shows it small. Most pages use `PageHead`. */
export const LargeTitle = forwardRef<HTMLDivElement, LargeTitleProps>(function LargeTitle({ title, count, logo, subtitle, lead, actions, headingId, className }, ref) {
  const fit = useTitleFit();
  const Title = usePageHeading();
  const refs = useCallback((el: HTMLDivElement | null) => {
    fit(el);
    if (typeof ref === 'function') ref(el);
    else if (ref) ref.current = el;
  }, [ref, fit]);
  return (
    <div ref={refs} className={cx('ds-largetitle', className)}>
      {logo}
      <Title id={headingId} tabIndex={-1}>
        <span>{title}</span>
        {count != null && <span className="ds-count">{count}</span>}
      </Title>
      {actions != null && <div className="ds-largetitle__actions">{actions}</div>}
      {subtitle != null && <p className="ds-largetitle__sub">{subtitle}</p>}
      {lead != null && <p className="ds-largetitle__lead">{lead}</p>}
    </div>
  );
});

// ================================================================ Head from the page

/** What a page's own head tells the shell's top bar. */
export interface PageHeadState {
  /** The title in the band once the large title has scrolled away. */
  title: ReactNode;
  collapsed: boolean;
  back?: TopBarProps['back'];
}

const PageHeadSet = createContext<((state: PageHeadState | null) => void) | null>(null);
const PageHeadValue = createContext<PageHeadState | null>(null);
interface FooterLink { want: (delta: 1 | -1) => void; target: HTMLElement | null; setTarget: (el: HTMLElement | null) => void }
const PageFooterLink = createContext<FooterLink | null>(null);

/** What PageProvider hands the shell: the footer slot while a page holds a `PageFooter`. */
export interface PageSlots { footer: ReactNode | undefined }

/**
 * For apps whose pages render their own head and foot (a route component draws its title and its
 * phone action bar): wrap the AppShell in it. Head: `PageTopBar` in the topBar slot, `PageHead` in
 * the page (title, back, `collapsed` go to the bar). Foot: render the AppShell from the function
 * child and pass `footer` on; a page's `<PageFooter><ActionBar phoneOnly>…</ActionBar></PageFooter>`
 * then lands in the shell's footer slot, which is open only while a page holds one.
 *
 *   <PageProvider>{({ footer }) => <AppShell topBar={<PageTopBar />} footer={footer} …>…</AppShell>}</PageProvider>
 */
export function PageProvider({ children }: { children: ReactNode | ((slots: PageSlots) => ReactNode) }) {
  usePresets();
  // Two holders: the head's state changes with every page render and must not re-run the shell
  // (HeadHolder's child element stays the same object, so React skips it); the footer's changes
  // only when a PageFooter comes or goes.
  return <HeadHolder><FooterHolder>{children}</FooterHolder></HeadHolder>;
}

function HeadHolder({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PageHeadState | null>(null);
  return (
    <PageHeadSet.Provider value={setState}>
      <PageHeadValue.Provider value={state}>{children}</PageHeadValue.Provider>
    </PageHeadSet.Provider>
  );
}

function FooterHolder({ children }: { children: ReactNode | ((slots: PageSlots) => ReactNode) }) {
  const [wanted, setWanted] = useState(0);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const want = useCallback((delta: 1 | -1) => setWanted((n) => n + delta), []);
  const link = useMemo(() => ({ want, target, setTarget }), [want, target]);
  const footer = wanted > 0 ? <PageFooterSlot /> : undefined;
  return <PageFooterLink.Provider value={link}>{typeof children === 'function' ? children({ footer }) : children}</PageFooterLink.Provider>;
}

/** Marks the shell's footer element as the target of PageFooter (renders nothing visible). */
function PageFooterSlot() {
  const link = useContext(PageFooterLink);
  const ref = useCallback((el: HTMLSpanElement | null) => link?.setTarget(el?.parentElement ?? null), [link?.setTarget]);
  return <span ref={ref} hidden />;
}

/** A page's foot (its phone ActionBar) in the shell's footer slot (PageProvider), as a direct
 *  child of the footer, so the module's footer rules apply. Without a provider it renders in place. */
export function PageFooter({ children }: { children: ReactNode }) {
  const link = useContext(PageFooterLink);
  useLayoutEffect(() => {
    if (!link) return;
    link.want(1);
    return () => link.want(-1);
  }, [link?.want]);
  if (!link) return <>{children}</>;
  return link.target ? createPortal(children, link.target) : null;
}

/** The state the current page's `PageHead` published (null without one). */
export function usePageHeadState(): PageHeadState | null {
  return useContext(PageHeadValue);
}

export interface PageHeadProps extends LargeTitleProps {
  /** The band's title when it differs from the large title (a short form, plain text). */
  barTitle?: ReactNode;
  /** Back with the previous page's name, shown in the top bar (see TopBar `back`). */
  back?: TopBarProps['back'];
}

/**
 * A page's large title, rendered by the page itself: before its `.ds-content` or as the first
 * child inside it (the head takes back the content's side padding, so both keep edge A). It
 * follows the scroller like `useLargeTitle` and tells `PageTopBar` (through `PageProvider`)
 * its title, back and whether it has collapsed. Without a provider it is a plain LargeTitle.
 */
export function PageHead({ barTitle, back, ...title }: PageHeadProps) {
  const { titleRef, collapsed } = useLargeTitle();
  const publish = useContext(PageHeadSet);
  const shown = barTitle ?? title.title;
  useLayoutEffect(() => { publish?.({ title: shown, collapsed, back }); }, [publish, shown, collapsed, back]);
  useLayoutEffect(() => () => publish?.(null), [publish]);
  return <LargeTitle ref={titleRef} {...title} />;
}

export type PageTopBarProps = Omit<TopBarProps, 'collapsed' | 'title'> & {
  /** The band's title while no page has published its own (default empty). */
  title?: ReactNode;
};

/** The shell's top bar for pages with a `PageHead`: title, back and `collapsed` come from the
 *  page; `title` and `back` given here are the fallback while no page has published. */
export function PageTopBar({ title, back, mode, ...rest }: PageTopBarProps) {
  const head = usePageHeadState();
  const to = head?.back ?? back;
  const bp = useBreakpoint();
  // A phone-only Back on a desktop: no Back, the page keeps its large head
  const shown = to?.phoneOnly && (bp === 'desk' || bp === 'split' || bp === 'wide') ? undefined : to;
  // A page with Back shows the bar (and Back) from the start; the large mode would hide both
  // until the title collapses. An explicit mode wins.
  return <TopBar {...rest} mode={mode ?? (shown != null ? 'bar' : 'large')} title={head?.title ?? title ?? ''} back={shown} collapsed={head?.collapsed ?? false} />;
}

export interface LogoProps {
  /** The glyph: an <svg> with fill="currentColor", or an <img>. */
  children: ReactNode;
  /** The small size (28 instead of 36; --ds-logo-size-sm). */
  small?: boolean;
  /** The app's name, read out (role img); without it the mark is hidden from assistive tech. */
  label?: string;
}

/** The app mark: a rounded square in the app colour (gradient to the partner) with a white glyph
 *  (an <svg> with fill="currentColor", or an <img>). */
export function Logo({ children, small, label }: LogoProps) {
  return (
    <span className={cx('ds-logo', small && 'ds-logo--sm')} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {children}
    </span>
  );
}

export interface HeadButtonProps {
  /** The button's accessible name (it shows only the icon). */
  label: string;
  /** The icon (a name from icons.ts or an element). */
  icon?: IconLike;
  /** Instead of an icon (an Avatar). */
  children?: ReactNode;
  /** Called on a tap; with `href`, called as the link is followed. */
  onClick?: () => void;
  /** Makes it a link to this address instead of a button. */
  href?: string;
  /** A toggle's state (aria-pressed); buttons only. */
  pressed?: boolean;
  /** A count or dot on the icon, with its words for a screen reader (ShellBadge: a dot is accent,
   *  a count red unless `tone` says otherwise). */
  badge?: ShellBadge;
  /** The router's link component for the links here (default a plain <a>). */
  link?: LinkComponent;
}

/** A 44 header button (36 visible), flat. */
export function HeadButton({ label, icon, children, onClick, href, pressed, badge, link }: HeadButtonProps) {
  const inner = (
    <span className="nav-badge-anchor">
      {children ?? renderIcon(icon)}
      <ShellNavBadge badge={badge} />
    </span>
  );
  if (href != null) {
    return link ? <>{link({ href, className: 'ds-headbtn', children: <><span className="ds-sr">{label}</span>{inner}</>, onClick })}</> : (
      <a className="ds-headbtn" href={href} aria-label={label} onClick={onClick}>{inner}</a>
    );
  }
  return <button type="button" className="ds-headbtn" aria-label={label} aria-pressed={pressed} onClick={onClick}>{inner}</button>;
}

// ================================================================ Badge at a nav icon

/**
 * A badge at a tab's, a More tile's or a head button's icon: a count or a dot. `tone` says what it
 * means: `accent` (the app colour; new or unread, nothing wrong) or `danger` (red; an error, a
 * warning, something overdue). Default: a dot is `accent`, a count `danger` (the red pill as on iOS).
 */
export interface ShellBadge {
  /** How many; nothing is shown at 0. A dot shows no number but needs a count above 0. */
  count: number;
  /** The spoken text, the app's words ("3 neue Belege"). */
  label: string;
  /** A small dot without the number ("look here"); `label` still says what is new. */
  dot?: boolean;
  /** accent (new, unread; default for a dot) or danger (errors and warnings; default for a count). */
  tone?: 'accent' | 'danger';
}

/** The tone a badge is drawn in: its own, else accent for a dot and danger for a count. */
export function shellBadgeTone(badge: Pick<ShellBadge, 'dot' | 'tone'>): 'accent' | 'danger' {
  return badge.tone ?? (badge.dot ? 'accent' : 'danger');
}

function ShellNavBadge({ badge }: { badge?: ShellBadge }) {
  if (!badge) return null;
  return <NavBadge count={badge.count} label={badge.label} dot={badge.dot} tone={shellBadgeTone(badge)} />;
}

// ================================================================ Tab bar (capsule or docked)

export interface TabItem {
  id: string;
  label: string;
  icon: IconLike;
  href?: string;
  onClick?: () => void;
  /** A count or dot on the icon (ShellBadge): a dot is accent (new, unread), a count red; `tone`
   *  sets it ('danger' for an error or a warning). */
  badge?: ShellBadge;
  /** A count inside the icon instead of a badge (a cart's "0"); `label` is its spoken text. */
  iconCount?: { count: number; label: string };
  /** Optional: one main action as a filled field in the app colour. */
  accent?: boolean;
}

export type TabBarStyle = 'capsule' | 'docked';

function readTabbarStyle(node?: Element | null): TabBarStyle {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return 'docked';
  const v = getComputedStyle(node ?? document.documentElement).getPropertyValue('--ds-tabbar-style').trim();
  return v === 'capsule' ? 'capsule' : 'docked';
}

/** The tab bar variant from the tokens (--ds-tabbar-style, from --brand-tabbar-style; docked by
 *  default), read before the first paint (no switch after it) and followed while a platform or
 *  app changes the brand at run time (attributes on <html>, a brand file added to <head>). */
function useTokenTabbarStyle(el: RefObject<HTMLElement | null>, fixed?: TabBarStyle): TabBarStyle {
  const [style, setStyle] = useState<TabBarStyle>(() => fixed ?? readTabbarStyle());
  useLayoutEffect(() => {
    if (fixed) { setStyle(fixed); return; }
    const read = () => setStyle(readTabbarStyle(el.current));
    read();
    if (typeof MutationObserver === 'undefined') return;
    // Inline style on <html> changes often (the shell's heights, a sheet's scroll lock): only a
    // change of the inline tab bar values is read again, never every write (each read restyled the
    // whole document at once, F150)
    const root = document.documentElement;
    const inline = () => `${root.style.getPropertyValue('--brand-tabbar-style')}|${root.style.getPropertyValue('--ds-tabbar-style')}`;
    let seen = inline();
    const observer = new MutationObserver((records) => {
      const now = inline();
      if (records.every((r) => r.attributeName === 'style') && now === seen) return;
      seen = now;
      read();
    });
    observer.observe(root, { attributes: true });
    observer.observe(document.head, { childList: true });
    return () => observer.disconnect();
  }, [el, fixed]);
  return style;
}

export interface TabBarProps {
  /** The nav's accessible name. */
  label: string;
  /** The tabs, in this order. */
  items: TabItem[];
  /** The id of the active tab; null (or an id no tab has) when a page under More is open: the More
   *  tab is then marked active (or say so with `more.active`). */
  current: string | null;
  /** The More tab (opens MoreSheet); leave out when More opens from the avatar. `badge` sums up
   *  what is new under More (ShellBadge: a dot is accent, a count red unless `tone` is set). */
  more?: { label: string; icon?: IconLike; onClick: () => void; active?: boolean; badge?: ShellBadge };
  /** A tap on the tab that is already active (scroll to top, back to the list root). */
  onReselect?: (id: string) => void;
  /** docked (opaque, full width, a mark over the active icon; the standard) or capsule (floating
   *  glass, kept for old apps). Without it the tokens decide (--ds-tabbar-style). */
  variant?: TabBarStyle;
  /** The router's link component for the tabs (default a plain <a>). */
  link?: LinkComponent;
  className?: string;
}

/** The tabs at the bottom of a phone: the app's three to five main pages, the last one can open
 *  the `MoreSheet`. */
export function TabBar({ label, items, current, more, onReselect, variant, link, className }: TabBarProps) {
  usePresets();
  const nav = useRef<HTMLElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const barStyle = useTokenTabbarStyle(nav, variant);
  // The shell column learns of the dock by an attribute (data-dock), never by :has()
  useLayoutEffect(() => markAncestor(nav.current, '.app-shell-column', 'data-dock', barStyle), [barStyle]);
  // A page from the More sheet (no tab of its own): More is the active tab
  const moreActive = Boolean(more && (more.active ?? !items.some((t) => t.id === current)));
  const activeKey = moreActive ? '__more' : current;
  const { style, instant } = useSlidingIndicator(bar, '.ds-tab[aria-current="page"], .ds-tab[data-active]', activeKey);
  const hasLens = barStyle !== 'docked' && style.width != null;
  // Docked: the mark on top of the chosen tab slides to the next (a transform only, no layout);
  // the accent tab carries its own pill and no mark
  const activeAccent = !moreActive && items.some((t) => t.id === current && t.accent);
  const markX = barStyle === 'docked' && typeof style.width === 'number' && typeof style.transform === 'string'
    ? parseFloat(style.transform.slice('translateX('.length)) + style.width / 2 : null;
  const tab = (t: TabItem) => {
    const active = t.id === current && !moreActive;
    const inner = (
      <>
        <span className="ds-tab__icon nav-badge-anchor">
          {renderIcon(t.icon)}
          <ShellNavBadge badge={t.badge} />
          {t.iconCount && <span className="ds-tab__count" aria-hidden="true">{t.iconCount.count}</span>}
        </span>
        <span className="ds-tab__label" data-label={t.label}>{t.label}</span>
        {t.iconCount && <span className="ds-sr">{t.iconCount.label}</span>}
      </>
    );
    const cls = cx('ds-tab', t.accent && 'ds-tab--accent');
    const click = () => {
      if (active) onReselect?.(t.id);
      t.onClick?.();
    };
    if (t.href != null) {
      return link ? (
        <span key={t.id} className="ds-tab-link">{link({ href: t.href, className: cls, children: inner, 'aria-current': active ? 'page' : undefined, onClick: click })}</span>
      ) : (
        <a key={t.id} href={t.href} className={cls} aria-current={active ? 'page' : undefined} onClick={click}>{inner}</a>
      );
    }
    return <button key={t.id} type="button" className={cls} data-active={active ? '' : undefined} aria-current={active ? 'page' : undefined} onClick={click}>{inner}</button>;
  };
  return (
    <nav ref={nav} className={cx('ds-dock', className)} data-style={barStyle} aria-label={label}>
      <div ref={bar} className="ds-tabbar" data-tabs={items.length + (more ? 1 : 0)} data-lens={hasLens ? '' : undefined} data-mark={markX != null ? '' : undefined}>
        {hasLens && <span className="ds-tabbar__lens" style={style} data-instant={instant ? '' : undefined} aria-hidden="true" />}
        {markX != null && !activeAccent && <span className="ds-tabbar__mark" style={{ transform: `translateX(${markX}px)` }} data-instant={instant ? '' : undefined} aria-hidden="true" />}
        {items.map(tab)}
        {more && (
          <button type="button" className="ds-tab ds-tab--more" data-active={moreActive ? '' : undefined} aria-current={moreActive ? 'page' : undefined} aria-haspopup="dialog" onClick={more.onClick}>
            <span className="ds-tab__icon nav-badge-anchor">
              {renderIcon(more.icon ?? 'grid')}
              <ShellNavBadge badge={more.badge} />
            </span>
            <span className="ds-tab__label" data-label={more.label}>{more.label}</span>
          </button>
        )}
      </div>
    </nav>
  );
}

// ================================================================ Hand-off from a menu or sheet

/**
 * A menu or sheet that gives way to a sheet opened from inside it (the MoreSheet, the profile
 * module's ProfileMenu). A sheet opened inside another modal sits in it: on a desktop the menu stays
 * open and undimmed behind it, and the menu's rules reach into the sheet. Instead the host closes
 * itself and the new sheet opens on the top level, in a place of its own outside the host
 * (`document.body`); when it closes, the focus goes back to where the host came from (the profile
 * button, the More tab). `AppInfo` does this by itself; an app's own row in a host can too:
 *
 *   const host = useSheetHost();
 *   onClick={() => host ? host.handOff((returnFocus) => <MySheet returnFocus={returnFocus} />) : setOpen(true)}
 */
export interface SheetHost {
  /** Closes the host and renders `layer` on the top level until the next hand-off or until the host
   *  unmounts. `layer` owns its open state (mount it open); `returnFocus` is where the focus goes
   *  when it closes (pass it to `Sheet returnFocus`). */
  handOff(layer: (returnFocus: RefObject<HTMLElement | null>) => ReactNode): void;
}

const SheetHostContext = createContext<SheetHost | null>(null);

/** The menu or sheet around this component that gives way to a sheet opened here; null outside one. */
export function useSheetHost(): SheetHost | null {
  return useContext(SheetHostContext);
}

/** For a host: `close` closes it (without moving the focus), `returnFocus` is the element the focus
 *  returns to when the handed sheet closes. Wrap the host's content in `provide(…)` and render
 *  `layer` where it stays mounted while the host is closed. */
export function useSheetHandOff(close: () => void, returnFocus: RefObject<HTMLElement | null>): { provide: (children: ReactNode) => ReactNode; layer: ReactNode } {
  const [handed, setHanded] = useState<{ key: number; node: ReactNode } | null>(null);
  const closeNow = useRef(close);
  useEffect(() => { closeNow.current = close; });
  const host = useMemo<SheetHost>(() => ({
    handOff(render) {
      closeNow.current();
      setHanded((h) => ({ key: (h?.key ?? 0) + 1, node: render(returnFocus) }));
    },
  }), [returnFocus]);
  const provide = useCallback((children: ReactNode) => <SheetHostContext.Provider value={host}>{children}</SheetHostContext.Provider>, [host]);
  const layer = handed && typeof document !== 'undefined' ? createPortal(handed.node, document.body, `handed-${handed.key}`) : null;
  return { provide, layer };
}

// ================================================================ More sheet

export interface MoreTile {
  id: string;
  label: string;
  icon: IconLike;
  href?: string;
  onClick?: () => void;
  /** A count or dot on the glyph (ShellBadge): a dot is accent (new, unread), a count red; `tone`
   *  sets it ('danger' for an error or a warning). */
  badge?: ShellBadge;
  current?: boolean;
}

export interface MoreSheetProps {
  /** Whether the sheet is shown (controlled). */
  open: boolean;
  /** Called to close it: the close button, Escape, a tap on a tile. */
  onClose: () => void;
  /** The sheet's title. */
  title: ReactNode;
  /** The accessible name of the close button ("Schliessen"). */
  closeLabel: string;
  /** Destinations as tiles (4 per row, 3 below 360 px, or `columns`). */
  tiles: MoreTile[];
  /** Above the tiles: the profile row or a menu anchor. */
  top?: ReactNode;
  /** Under the tiles: app sections (people, areas, settings, a status line). */
  extra?: ReactNode;
  children?: ReactNode;
  /** Tiles per row: 3 or 4 (default 4, 3 below 360 px). */
  columns?: 3 | 4;
  /** Opens in the large stop (default true). */
  tall?: boolean;
  /** The router's link component for tiles with an href (default a plain <a>). */
  link?: LinkComponent;
}

/**
 * Tile labels never break inside a word (no hyphen, no torn "Einstellunge-n"): when a label's
 * longest word is wider than its tile, the grid's labels step down to the small size (data-fit,
 * all tiles alike), and if a word is still too wide, the grid drops a column (data-fit-columns, down
 * to 2). Run again on a resize (rotation, text size) and once the fonts have loaded.
 */
function fitTileLabels(list: HTMLElement): void {
  list.removeAttribute('data-fit');
  list.removeAttribute('data-fit-columns');
  const labels = [...list.querySelectorAll<HTMLElement>('.ds-tile__label')];
  if (!labels.length || list.clientWidth === 0) return;
  const fits = () => labels.every((label) => {
    const tile = label.parentElement;
    const text = label.firstChild;
    if (!tile || !text || text.nodeType !== Node.TEXT_NODE) return true;
    const cs = getComputedStyle(label);
    const room = tile.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const range = document.createRange();
    const value = text.textContent ?? '';
    for (const m of value.matchAll(/\S+/g)) {
      range.setStart(text, m.index);
      range.setEnd(text, m.index + m[0].length);
      if (range.getBoundingClientRect().width > room + 0.5) return false;
    }
    return true;
  });
  if (fits()) return;
  list.setAttribute('data-fit', '');
  if (fits()) return;
  for (let n = getComputedStyle(list).gridTemplateColumns.split(' ').length - 1; n >= 2; n--) {
    list.setAttribute('data-fit-columns', String(n));
    if (fits()) return;
  }
}

/** The sheet behind the More tab: tiles for the other pages, then the app's own rows and
 *  `AppInfo`. */
export function MoreSheet({ open, onClose, title, closeLabel, tiles, top, extra, children, columns, tall = true, link }: MoreSheetProps) {
  const style = columns ? ({ '--ds-tiles-columns': columns } as CSSProperties) : undefined;
  // The tile grid, fitted to its labels' longest words (fitTileLabels): on mount, on a resize,
  // after the fonts, and when the tiles change
  const [list, setList] = useState<HTMLUListElement | null>(null);
  const labelKey = tiles.map((t) => t.label).join('\n');
  useLayoutEffect(() => {
    if (!list) return undefined;
    fitTileLabels(list);
    let width = list.clientWidth;
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      // Only a change of the grid's width refits (fitting changes the height, not the width)
      if (list.clientWidth === width) return;
      width = list.clientWidth;
      fitTileLabels(list);
    });
    resize?.observe(list);
    const fonts = onFontsLoaded(() => fitTileLabels(list));
    // A web font still loading at the first fit (WebKit may not report it by loadingdone): once
    // more when they are ready, read after the commit's frame (fonts.ready lays out, F157)
    let alive = true;
    const frame = requestAnimationFrame(() => { void document.fonts?.ready.then(() => { if (alive) fitTileLabels(list); }); });
    return () => { alive = false; cancelAnimationFrame(frame); resize?.disconnect(); fonts(); };
  }, [list, labelKey, columns]);
  // What had the focus when the sheet opened (the More tab): a sheet handed off from here (AppInfo)
  // returns it there. Read before the sheet's own effect shows the dialog and moves the focus.
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
  }, [open]);
  const { provide, layer } = useSheetHandOff(onClose, opener);
  return (
    <>
    <Sheet open={open} onClose={onClose} title={title} closeLabel={closeLabel} tall={tall}>
      {provide(<>
      {top != null && <div className="ds-sheet__top">{top}</div>}
      {tiles.length > 0 && (
        <ul ref={setList} className="ds-tiles" style={style}>
          {tiles.map((t) => {
            const inner = (
              <>
                <span className="ds-tile__glyph nav-badge-anchor">
                  {renderIcon(t.icon)}
                  <ShellNavBadge badge={t.badge} />
                </span>
                <span className="ds-tile__label" lang="de">{t.label}</span>
              </>
            );
            const go = () => { t.onClick?.(); onClose(); };
            return (
              <li key={t.id}>
                {t.href != null ? (
                  <Anchor link={link} href={t.href} className="ds-tile" current={t.current} onClick={go}>{inner}</Anchor>
                ) : (
                  <button type="button" className="ds-tile" aria-current={t.current ? 'page' : undefined} onClick={go}>{inner}</button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {extra != null && <div className="ds-sheet__extra">{extra}</div>}
      {children}
      </>)}
    </Sheet>
    {layer}
    </>
  );
}

// ================================================================ Sidebar

export interface SidebarItem {
  id: string;
  label: string;
  icon?: IconLike;
  href?: string;
  onClick?: () => void;
  count?: number;
  /** "badge": the count in the badge red (needs attention). */
  countTone?: 'badge';
  /** The count's accessible text. */
  countLabel?: string;
  /** A mark without a number ("price changed", "new") where a count sits; `label` is its spoken
   *  text. A count wins over a dot. */
  dot?: { label: string; tone?: 'accent' | 'warning' };
  current?: boolean;
}

export interface SidebarSection {
  id: string;
  title?: string;
  /** Folding group, remembered per id. */
  collapsible?: boolean;
  items: SidebarItem[];
}

export interface SidebarProps {
  /** The nav's accessible name. */
  label: string;
  /** The app's mark (Logo) and name on top. */
  brand: { logo?: ReactNode; name: ReactNode };
  /** A main action on top (scan, new). */
  primary?: ReactNode;
  /** The entries in groups, in this order. */
  sections: SidebarSection[];
  /** At the bottom: status, profile. */
  foot?: ReactNode;
  /** The router's link component for the entries (default a plain <a>). */
  link?: LinkComponent;
}

/** The navigation beside the page from the desktop on: brand, main action, sections of pages and
 *  the person at the foot. */
export function Sidebar({ label, brand, primary, sections, foot, link }: SidebarProps) {
  usePresets();
  // The chosen entry's pill slides to the next one (a transform, no layout); a group folding
  // above it moves the entry, so the fold counts as a change too
  const scroll = useRef<HTMLDivElement>(null);
  const [folds, setFolds] = useState(0);
  const current = sections.flatMap((s) => s.items).find((i) => i.current)?.id ?? null;
  const { style, instant } = useSlidingIndicator(scroll, '.ds-sidebar__item[aria-current]', `${current}:${folds}`, 'box');
  const placed = style.width != null;
  return (
    <nav className="ds-sidebar" aria-label={label}>
      {/* Logo and main action stay on top, the foot (profile) at the bottom; the sections scroll */}
      <div className="ds-sidebar__top">
        <div className="ds-sidebar__brand">{brand.logo}<span>{brand.name}</span></div>
        {primary != null && <div className="ds-sidebar__primary">{primary}</div>}
      </div>
      <div ref={scroll} className="ds-sidebar__scroll" data-pill={placed ? '' : undefined}>
        <span className="ds-sidebar__pill" style={style} data-instant={instant || undefined} aria-hidden="true" />
        {sections.map((s) => <SidebarGroup key={s.id} section={s} link={link} onFold={() => setFolds((n) => n + 1)} />)}
      </div>
      {foot != null && <div className="ds-sidebar__foot">{foot}</div>}
    </nav>
  );
}

export interface SidebarProfileProps {
  /** The person's name; also the initials when there is no photo. */
  name: string;
  /** URL of the person's photo (default the initials). */
  photo?: string;
  /** A short muted line under the name ("Profile and display"). */
  detail?: ReactNode;
  /** Called on a tap: opens the person's sheet. */
  onClick: () => void;
}

/** The profile row at the bottom of the sidebar (Sidebar `foot`): photo or initials, the name and a
 *  short line; opens the person's sheet (profile, appearance). On a desktop every other
 *  destination is a sidebar entry, so there is no More button. A top bar
 *  shows only the avatar; name and detail stay in the accessible name. */
export function SidebarProfile({ name, photo, detail, onClick }: SidebarProfileProps) {
  return (
    <button type="button" className="ds-sidebar__profile" onClick={onClick}>
      <Avatar name={name} photo={photo} />
      <span><span>{name}</span>{detail != null && <span>{detail}</span>}</span>
    </button>
  );
}

function SidebarGroup({ section, link, onFold }: { section: SidebarSection; link?: LinkComponent; onFold?: () => void }) {
  const [open, setOpen] = useState(() => {
    if (!section.collapsible) return true;
    try { return localStorage.getItem(`ds.side.${section.id}`) !== '0'; } catch { return true; }
  });
  const toggle = () => {
    setOpen((o) => {
      try { localStorage.setItem(`ds.side.${section.id}`, o ? '0' : '1'); } catch { /* blocked */ }
      return !o;
    });
    onFold?.();
  };
  const listId = `ds-side-${section.id}`;
  return (
    <div>
      {section.title && (section.collapsible ? (
        <button type="button" className="ds-sidebar__head" aria-expanded={open} aria-controls={listId} onClick={toggle}>
          <span>{section.title}</span><Icon name="chevD" />
        </button>
      ) : <div className="ds-sidebar__head">{section.title}</div>)}
      {open && (
        <ul id={listId}>
          {section.items.map((it) => {
            const inner = (
              <>
                {renderIcon(it.icon)}
                <span>{it.label}</span>
                {it.count != null && it.count > 0 && <span className="ds-sidebar__count" data-tone={it.countTone} aria-hidden={it.countLabel ? true : undefined}>{it.count > 99 ? '99+' : it.count}</span>}
                {it.count != null && it.count > 0 && it.countLabel && <span className="ds-sr">{it.countLabel}</span>}
                {!(it.count != null && it.count > 0) && it.dot && <><span className="ds-sidebar__dot" data-tone={it.dot.tone} aria-hidden="true" /><span className="ds-sr">{it.dot.label}</span></>}
              </>
            );
            return (
              <li key={it.id}>
                {it.href != null ? <Anchor link={link} href={it.href} className="ds-sidebar__item" current={it.current} onClick={it.onClick}>{inner}</Anchor> : (
                  <button type="button" className="ds-sidebar__item" aria-current={it.current ? 'page' : undefined} onClick={it.onClick}>{inner}</button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
