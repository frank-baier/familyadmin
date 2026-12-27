'use client';

import { useActionState } from 'react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { login, loginWithGoogle } from './auth';
import { ApiError } from './api';
import { Banner, Button, Field, Icon } from './foundation/Design';
import { Logo } from './foundation/DesignShell';
import { GoogleButton } from './GoogleButton';
import { resolveAfterLogin } from './login-redirect';

interface LoginState { error?: string; success?: boolean; }
const initialState: LoginState = {};

async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;
  if (!email || !password) return { error: 'Bitte E-Mail und Passwort eingeben.' };
  try {
    await login(email, password);
    return { success: true };
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) {
      return { error: 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.' };
    }
    return { error: 'Ungültige E-Mail oder falsches Passwort. Bitte erneut versuchen.' };
  }
}

export function LoginPage() {
  const router = useRouter();
  const [state, action, pending] = useActionState(loginAction, initialState);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [googleSuccess, setGoogleSuccess] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  // Password login is the admins' emergency access only: collapsed behind a small link.
  const [showPassword, setShowPassword] = useState(false);
  const success = state.success || googleSuccess;
  const error = googleError ?? state.error;

  useEffect(() => {
    if (!success) return;
    const next = new URLSearchParams(window.location.search).get('next');
    const target = resolveAfterLogin(next, window.location.hostname);
    if (target.startsWith('/')) router.push(target);
    else window.location.href = target; // another module app (subdomain)
  }, [success, router]);

  async function handleGoogle(credential: string) {
    setGoogleError(null);
    setGooglePending(true);
    try {
      await loginWithGoogle(credential);
      setGoogleSuccess(true);
    } catch (e) {
      setGoogleError(e instanceof ApiError && e.status === 429
        ? 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.'
        : 'Dieses Google-Konto ist keinem Familienmitglied zugeordnet. Bitte den Familienadmin, deine Google-Adresse einzutragen.');
    } finally {
      setGooglePending(false);
    }
  }

  return (
    <div className="fa-login__card">
      <div className="fa-login__head">
        <Logo><Icon name="house" /></Logo>
        <h1>FamilyAdmin</h1>
        <p className="fa-quiet">Familie Baier · Privater Bereich</p>
      </div>

      {error && <div role="alert"><Banner tone="negative">{error}</Banner></div>}

      <div className={googlePending ? 'fa-busy' : undefined}>
        <GoogleButton
          onCredential={handleGoogle}
          fallback={<FallbackOpener onOpen={() => setShowPassword(true)} />}
        />
      </div>

      {/* Password form: admins only */}
      {showPassword ? (
        <form action={action} className="ds-stack">
          <Field label="E-Mail" name="email" type="email" autoComplete="email" required disabled={pending} placeholder="du@beispiel.com" />
          <Field label="Passwort" name="password" type="password" autoComplete="current-password" required disabled={pending}
            help="Nur für Admins." />
          <Button variant="primary" type="submit" block busy={pending}>Anmelden</Button>
        </form>
      ) : (
        <Button variant="quiet" block onClick={() => setShowPassword(true)}>Admin-Notzugang mit Passwort</Button>
      )}
    </div>
  );
}

/** Google sign-in is not configured on this server (dev): open the password form right away. */
function FallbackOpener({ onOpen }: { onOpen: () => void }) {
  useEffect(() => { onOpen(); }, [onOpen]);
  return null;
}
