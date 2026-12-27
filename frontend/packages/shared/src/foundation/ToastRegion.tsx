// React rendering of the toast store (app-foundation registry module `toast`). Registry-owned: do
// not edit in an application. Unstyled: the app gives the classes and, if it likes, the markup.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { getToasts, subscribeToasts, toastRegion, type Toast } from './toast';

/** The toasts on screen, oldest first. */
export function useToasts(): readonly Toast[] {
  return useSyncExternalStore(subscribeToasts, getToasts, getToasts);
}

export interface ToastRegionProps {
  /** Classes for the region, e.g. its desktop placement (toast.css puts it above the nav). */
  className?: string;
  /** Classes for each toast's element, which carries data-tone and data-role (status or alert; the
   *  live role itself is on the region's two live regions). */
  toastClassName?: string;
  /** The region's accessible name, the app's copy (e.g. "Notifications"); it makes the region a labelled landmark (role region). */
  label?: string;
  /** A toast's content; default: its text, the detail and the action button. */
  children?: (toast: Toast) => ReactNode;
}

const subscribeNothing = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

/** A finite animation of a leaving toast: it goes once that has run (an app's exit style). */
function finiteAnimations(element: Element): Animation[] {
  if (typeof element.getAnimations !== 'function') return [];
  return element.getAnimations().filter((animation) => Number.isFinite(Number(animation.effect?.getComputedTiming().endTime)));
}

/**
 * Mount once, anywhere (outside <AppShell> is fine): it renders into the top layer above the nav,
 * and into the topmost open modal dialog while there is one, so its buttons stay pressable.
 *
 * Screen readers hear a toast from two live regions that stay mounted (polite and assertive): the
 * new toast's words are written into them, the visible toasts carry no live role. A live region
 * inserted together with its text is often not read (VoiceOver in Safari), and a region that was
 * rendered anew on a modal's open or close read its toasts twice. The region's element is made
 * once and moved between the page and the topmost modal (`toastRegion`), never re-rendered.
 */
export function ToastRegion({ className, toastClassName, label, children }: ToastRegionProps) {
  const toasts = useToasts();
  const [element] = useState<HTMLDivElement | null>(() => (typeof document === 'undefined' ? null : document.createElement('div')));
  const region = useRef<HTMLDivElement | null>(element);
  const hydrated = useSyncExternalStore(subscribeNothing, clientSnapshot, serverSnapshot);
  // A dismissed toast stays as long as an animation the app gives `[data-leaving]` runs (a fade
  // out); without one it goes at once. It is inert meanwhile.
  const [shown, setShown] = useState(toasts);
  const [leaving, setLeaving] = useState<readonly Toast[]>([]);
  // What the live regions say: the newest toast of each politeness (a new node per toast, so the
  // same words twice are read twice)
  const said = useRef(0);
  const [spoken, setSpoken] = useState<{ status?: Toast; alert?: Toast }>({});
  if (shown !== toasts) {
    const gone = shown.filter((old) => !toasts.some((now) => now.slot === old.slot));
    setShown(toasts);
    if (gone.length) setLeaving((current) => [...current, ...gone]);
    const fresh = toasts.filter((t) => t.id > said.current);
    if (fresh.length) {
      said.current = Math.max(...fresh.map((t) => t.id));
      const next = { ...spoken };
      for (const t of fresh) next[t.role] = t;
      setSpoken(next);
    }
  }
  useEffect(() => {
    if (!leaving.length || !region.current) return;
    let live = true;
    for (const toast of leaving) {
      const el = region.current.querySelector(`[data-toast-id="${toast.id}"]`);
      const runs = el ? finiteAnimations(el) : [];
      const drop = () => {
        if (live) setLeaving((current) => current.filter((other) => other.id !== toast.id));
      };
      if (!runs.length) drop();
      else void Promise.allSettled(runs.map((animation) => animation.finished)).then(drop);
    }
    return () => {
      live = false;
    };
  }, [leaving]);
  const all = [...toasts, ...leaving].sort((a, b) => a.slot - b.slot);

  // The element's own attributes (React renders only into it)
  useLayoutEffect(() => {
    if (!element) return;
    element.className = ['toast-region', className].filter(Boolean).join(' ');
    // A name needs a role: aria-label on a plain div is prohibited (axe aria-prohibited-attr).
    if (label) { element.setAttribute('role', 'region'); element.setAttribute('aria-label', label); }
    else { element.removeAttribute('role'); element.removeAttribute('aria-label'); }
  }, [element, className, label]);
  useLayoutEffect(() => {
    if (!element) return;
    document.body.append(element);
    const unwire = toastRegion(element, { followModals: true });
    return () => { unwire(); element.remove(); };
  }, [element]);

  // Nothing on the server and in the hydration pass (a prerendered page has no region), the
  // portal right after: rendering it while hydrating is a mismatch (React #418).
  if (!element || !hydrated) return null;
  return createPortal(
    <>
      <div className="toast-live" role="status" aria-atomic="true">{spoken.status && <p key={spoken.status.id}>{line(spoken.status)}</p>}</div>
      <div className="toast-live" role="alert" aria-atomic="true">{spoken.alert && <p key={spoken.alert.id}>{line(spoken.alert)}</p>}</div>
      {all.map((toast) => {
        const gone = !toasts.includes(toast);
        return (
        <div key={toast.slot} aria-hidden={gone || undefined} inert={gone || undefined}
          data-tone={toast.tone} data-toast-id={toast.id} data-role={toast.role} data-leaving={gone ? '' : undefined} className={toastClassName}>
          {children ? (
            children(toast)
          ) : (
            <>
              <span>{toast.text}</span>
              {toast.detail && <small>{toast.detail}</small>}
              {toast.action && (
                <button type="button" onClick={toast.action.run}>
                  {toast.action.label}
                </button>
              )}
            </>
          )}
        </div>
        );
      })}
    </>,
    element,
  );
}

/** A toast's words for the live region: its text and detail (the action is a button beside it). */
function line(toast: Toast): string {
  return toast.detail ? `${toast.text}. ${toast.detail}` : toast.text;
}
