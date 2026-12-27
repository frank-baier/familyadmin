// Shared PWA shell mechanics (app-foundation registry module `pwa-shell`). Registry-owned: do not
// edit in an application.
import { useEffect, useState } from 'react';
import { watchKeyboard } from './keyboard';

// The keyboard's logic lives in the registry module `keyboard` (shared with `sheet`); re-exported
// here for code that imports it from the shell.
export { KEYBOARD_MIN_HEIGHT, documentNeedsReset, keyboardIsOpen, takesTyping, type KeyboardSignals } from './keyboard';

/**
 * Mirrors window.visualViewport into CSS custom properties so the shell can follow the soft
 * keyboard (watchKeyboard in keyboard.ts). Safari has neither the viewport key `interactive-widget`
 * nor the VirtualKeyboard API, so the shell shrinks to the visible viewport instead; Chrome on
 * Android, without the key, also keeps its layout viewport and shrinks the visual one
 * (resizes-visual), so both take this path. The focused field is scrolled above the keyboard
 * inside <main> (revealField).
 *
 * On <html>: --app-height, --vv-offset-top, --vv-bottom (px), and while the soft keyboard is up the
 * `keyboard-open` class and --keyboard-inset, --keyboard-viewport-top, --keyboard-viewport-height.
 * Returns whether the keyboard is open.
 */
export function useVisualViewport(): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => watchKeyboard(setKeyboardOpen), []);
  return keyboardOpen;
}

/** Whether el or an ancestor below the shell is a vertical scroller with content to scroll. */
export function canScrollY(el: Element | null): boolean {
  for (let node = el; node && node !== document.documentElement; node = node.parentElement) {
    if (!(node instanceof HTMLElement)) continue;
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight + 1) {
      // A scroller at its end still takes the drag: its overscroll-behavior: contain stops it there.
      return true;
    }
    if (node.classList.contains('app-shell') || node.tagName === 'DIALOG') return false;
  }
  return false;
}

/**
 * Keeps iOS from rubber-banding the whole shell. The document never scrolls (the shell is one
 * screen high, <main> scrolls inside), yet iOS standalone moves the whole page with the nav off the
 * bottom edge when a vertical drag starts where nothing can scroll: on the nav, the top bar or a page
 * shorter than the screen (overscroll-behavior on the root does not stop it, iOS 26, 2026-11-21).
 * The same holds inside an open <dialog> (sheets, menus). Such drags are cancelled; horizontal drags,
 * pinch zoom and anything inside a scroller stay native.
 */
export function useNoShellRubberBand(): void {
  useEffect(() => {
    if (typeof window === 'undefined' || !('ontouchstart' in window)) return;
    let startX = 0;
    let startY = 0;
    let decided: 'native' | 'blocked' | null = null;
    const onStart = (event: TouchEvent) => {
      decided = event.touches.length === 1 ? null : 'native';
      startX = event.touches[0]?.clientX ?? 0;
      startY = event.touches[0]?.clientY ?? 0;
    };
    const onMove = (event: TouchEvent) => {
      if (decided === 'native' || event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (!touch) return;
      if (decided === null) {
        const dx = touch.clientX - startX;
        const dy = touch.clientY - startY;
        if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
        const target = event.target instanceof Element ? event.target : null;
        // Open sheets and menus are <dialog>s in the top layer, outside the shell: guarded the same way.
        const inShell = !!target?.closest('.app-shell, dialog[open]');
        decided = !inShell || Math.abs(dx) > Math.abs(dy) || canScrollY(target) ? 'native' : 'blocked';
      }
      if (decided === 'blocked' && event.cancelable) event.preventDefault();
    };
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
    };
  }, []);
}
