'use client';

/**
 * Runs on every page load inside the app shell.
 * Attempts a silent token refresh using the HttpOnly refresh_token cookie.
 * If the sign-in is no longer valid, redirects to /login?next=<current page>.
 * If the server cannot be reached, says so and keeps trying: the sign-in may still be valid.
 * On success, fetches /api/auth/me and stores the user in UserContext.
 */

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError, apiFetch } from './api';
import type { User } from './auth';
import { Button, EmptyState } from './foundation/Design';
import { useUser } from './user-context';
import { loginUrlForCurrentPage } from './login-redirect';

const RETRY_MS = 5000;

export function SessionRestorer() {
  const router = useRouter();
  const { setUser, setSessionReady } = useUser();
  const [offline, setOffline] = useState(false);

  const restore = useCallback(async () => {
    try {
      // apiFetch handles 401 → refresh → retry automatically.
      // This shares the singleton refresh promise with any concurrent apiFetch calls.
      const me = await apiFetch<User>('/api/auth/me');
      setOffline(false);
      setUser(me);
      setSessionReady(true);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) router.push(loginUrlForCurrentPage());
      else setOffline(true);
    }
  }, [router, setUser, setSessionReady]);

  useEffect(() => {
    restore();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!offline) return;
    const timer = setInterval(restore, RETRY_MS);
    window.addEventListener('online', restore);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', restore);
    };
  }, [offline, restore]);

  if (!offline) return null;
  return (
    <div role="alert" className="fa-offline">
      <EmptyState icon="alert" title="Keine Verbindung" text="Der Server ist gerade nicht erreichbar. Neuer Versuch läuft automatisch."
        action={<Button onClick={restore}>Jetzt versuchen</Button>} />
    </div>
  );
}
