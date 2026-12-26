'use client';

import { useEffect, useRef, useState } from 'react';
import { getGoogleConfig } from './auth';

/** Minimal typing of Google Identity Services (https://accounts.google.com/gsi/client). */
interface GoogleIdApi {
  initialize(options: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    ux_mode?: 'popup' | 'redirect';
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
  }): void;
  renderButton(el: HTMLElement, options: Record<string, unknown>): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdApi } };
  }
}

const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
let scriptPromise: Promise<void> | null = null;
let configPromise: ReturnType<typeof getGoogleConfig> | null = null;

function loadScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT_SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error('Google-Anmeldung konnte nicht geladen werden.'));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

interface Props {
  /** Called with Google's ID token after the user picked an account. */
  onCredential: (credential: string) => void;
  /** Button wording: sign in on the login page, continue when linking in the profile. */
  text?: 'signin_with' | 'continue_with';
  /** Shown instead of the button when the server has no Google client configured. */
  fallback?: React.ReactNode;
  /** Shown below the button only while Google sign-in is available (e.g. an "oder" divider). */
  after?: React.ReactNode;
}

/**
 * Google's own "Sign in with Google" button. Renders nothing until the server reports a client ID
 * (GOOGLE_CLIENT_ID), so the page works unchanged without it.
 */
export function GoogleButton({ onCredential, text = 'signin_with', fallback = null, after = null }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  useEffect(() => { callback.current = onCredential; }, [onCredential]);
  const [state, setState] = useState<'loading' | 'ready' | 'off' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        configPromise ??= getGoogleConfig();
        const config = await configPromise;
        if (!config.enabled || !config.clientId) {
          if (!cancelled) setState('off');
          return;
        }
        await loadScript();
        if (cancelled || !ref.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: config.clientId,
          callback: (r) => { if (r.credential) callback.current(r.credential); },
          ux_mode: 'popup',
          auto_select: false,
          cancel_on_tap_outside: true,
        });
        window.google.accounts.id.renderButton(ref.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text,
          locale: 'de',
          width: Math.min(ref.current.offsetWidth || 320, 400),
        });
        setState('ready');
      } catch {
        configPromise = null;
        if (!cancelled) setState('error');
      }
    })();
    return () => { cancelled = true; };
  }, [text]);

  if (state === 'off') return <>{fallback}</>;
  if (state === 'error') {
    return <p className="text-center text-xs text-slate-400">Google-Anmeldung gerade nicht verfügbar.</p>;
  }
  return (
    <>
      <div ref={ref} className={state === 'ready' ? 'flex justify-center min-h-[44px]' : 'flex justify-center'} />
      {state === 'ready' && after}
    </>
  );
}
