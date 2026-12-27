'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@familyadmin/shared/api';
import { linkGoogle, logout, logoutAllDevices, unlinkGoogle } from '@familyadmin/shared/auth';
import type { User } from '@familyadmin/shared/auth';
import { appLink } from '@familyadmin/shared/design/links';
import { ErrorNote, Page, useSubmit } from '@familyadmin/shared/design/Page';
import {
  Banner, Button, ButtonRow, Field, Group, Icon, Row, SectionHead, confirmSheet,
} from '@familyadmin/shared/foundation/Design';
import { toast } from '@familyadmin/shared/foundation/toast';
import { GoogleButton } from '@familyadmin/shared/GoogleButton';
import { useUser } from '@familyadmin/shared/user-context';
import { TotpSettings } from '@/components/profile/TotpSettings';

export default function ProfilePage() {
  const { user, setUser } = useUser();
  const [name, setName] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const isAdmin = user?.role === 'ADMIN';

  useEffect(() => { if (user) setName(user.name); }, [user]);

  const form = useSubmit(async () => {
    setUser(await apiFetch<User>('/api/profile', { method: 'PUT', body: JSON.stringify({ name }) }));
    toast('Profil gespeichert');
  }, 'Profil konnte nicht gespeichert werden.');

  async function google(change: () => Promise<User>, done: string, failed: string) {
    setGoogleBusy(true);
    setGoogleError(null);
    try {
      setUser(await change());
      toast(done);
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : failed);
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try { await logout(); } finally { window.location.href = '/login'; }
  }

  async function handleLogoutAll() {
    if (!(await confirmSheet({
      title: 'Alle Geräte abmelden?',
      text: 'Auch dieses. Sinnvoll, wenn ein Handy oder Tablet verloren ging.',
      confirm: 'Alle abmelden', danger: true,
    }))) return;
    setLoggingOut(true);
    try {
      await logoutAllDevices();
      window.location.href = '/login';
    } catch {
      toast('Abmelden fehlgeschlagen. Bitte erneut versuchen.');
      setLoggingOut(false);
    }
  }

  return (
    <Page narrow title={user?.name ?? 'Profil'} barTitle="Profil" back={{ label: 'Start', href: '/dashboard' }}
      subtitle={isAdmin ? 'Admin' : 'Familienmitglied'}>
      <form className="ds-stack" onSubmit={form.submit}>
        {form.error && <ErrorNote>{form.error}</ErrorNote>}
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
        <Field label="E-Mail" type="email" value={user?.email ?? ''} disabled help="Kann nur ein Admin ändern." />
        <ButtonRow><Button variant="primary" type="submit" busy={form.busy}>Speichern</Button></ButtonRow>
      </form>

      <section>
        <SectionHead title="Anmeldung mit Google" />
        <div className="ds-stack">
          {googleError && <ErrorNote>{googleError}</ErrorNote>}
          {user?.googleLinked ? (
            <Group label="Google-Konto">
              <Row title="Google-Konto ist verknüpft" lead={<Icon name="checkCircle" />}
                endAction={isAdmin && (
                  <Button size="small" busy={googleBusy}
                    onClick={() => google(unlinkGoogle, 'Verknüpfung aufgehoben', 'Aufheben fehlgeschlagen.')}>Aufheben</Button>
                )} />
            </Group>
          ) : (
            <>
              {isAdmin ? (
                <p className="ds-muted">
                  Verknüpfe dein Google-Konto, dann meldest du dich mit Google an, geschützt durch die Zwei-Faktor-Anmeldung
                  von Google. Die Google-Adresse darf von deiner App-Adresse abweichen.
                </p>
              ) : (
                <Banner tone="warning">
                  Bitte jetzt verknüpfen: Die Anmeldung mit Passwort ist nur noch für Admins möglich, du meldest dich künftig
                  mit Google an. Die Google-Adresse darf von deiner App-Adresse abweichen.
                </Banner>
              )}
              <div className={googleBusy ? 'fa-busy' : undefined}>
                <GoogleButton text="continue_with"
                  onCredential={(credential) => google(() => linkGoogle(credential), 'Google-Konto verknüpft', 'Verknüpfen fehlgeschlagen.')}
                  fallback={<p className="ds-muted">Google-Anmeldung ist auf dem Server noch nicht eingerichtet.</p>} />
              </div>
            </>
          )}
        </div>
      </section>

      {/* Second factor for the admin password emergency access */}
      {isAdmin && <TotpSettings />}

      <section>
        <SectionHead title="Mehr" />
        <Group label="Mehr">
          <Row title="Dokumente" lead={<Icon name="folder" />} href="/documents" link={appLink} />
          {isAdmin && <Row title="Familienmitglieder" lead={<Icon name="users" />} href="/admin/users" link={appLink} />}
        </Group>
      </section>
      <ButtonRow align="start"><Button icon="logout" busy={loggingOut} onClick={handleLogout}>Abmelden</Button>
        <Button variant="danger" disabled={loggingOut} onClick={handleLogoutAll}>Alle Geräte abmelden</Button></ButtonRow>
    </Page>
  );
}
