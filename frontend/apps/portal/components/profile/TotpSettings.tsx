'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@familyadmin/shared/api';
import { ErrorNote } from '@familyadmin/shared/design/Page';
import {
  Banner, Button, ButtonLink, ButtonRow, Field, Group, Icon, Row, SectionHead, confirmSheet,
} from '@familyadmin/shared/foundation/Design';
import { toast } from '@familyadmin/shared/foundation/toast';
import {
  confirmTotp, disableTotp, getTotpStatus, regenerateBackupCodes, startTotpSetup,
  type TotpStatus,
} from '@familyadmin/shared/totp';

type CodeAction = 'backup' | 'disable' | null;

function message(e: unknown, fallback: string): string {
  return e instanceof ApiError && e.message && !e.message.startsWith('API error') ? e.message : fallback;
}

function formatDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
}

/** Second factor (TOTP) for the admin password emergency access. Shown to admins only. */
export function TotpSettings() {
  const [status, setStatus] = useState<TotpStatus | null>(null);
  const [setup, setSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [codeAction, setCodeAction] = useState<CodeAction>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    try { setStatus(await getTotpStatus()); } catch { setError('Status konnte nicht geladen werden.'); }
  }
  useEffect(() => { reload(); }, []);

  async function run(fn: () => Promise<void>, fallback: string) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(message(e, fallback)); } finally { setBusy(false); }
  }

  const begin = () => run(async () => { setSetup(await startTotpSetup()); setCode(''); },
    'Einrichtung konnte nicht gestartet werden.');

  const confirm = () => run(async () => {
    setBackupCodes(await confirmTotp(code));
    setSetup(null); setCode('');
    await reload();
    toast('Zweiter Faktor eingerichtet');
  }, 'Der Code stimmt nicht.');

  const submitCodeAction = () => run(async () => {
    if (codeAction === 'backup') setBackupCodes(await regenerateBackupCodes(code));
    if (codeAction === 'disable') { await disableTotp(code); toast('Zweiter Faktor ausgeschaltet'); }
    setCodeAction(null); setCode('');
    await reload();
  }, 'Der Code stimmt nicht.');

  async function finishBackupCodes() {
    if (!(await confirmSheet({
      title: 'Backup-Codes gesichert?',
      text: 'Sie werden danach nicht mehr angezeigt. Ohne sie und ohne die Authenticator-App kommst du nur noch per Google rein.',
      confirm: 'Ja, gesichert',
    }))) return;
    setBackupCodes(null);
  }

  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); toast(`${what} kopiert`); } catch { toast('Kopieren fehlgeschlagen.'); }
  }

  const codeForm = (onSubmit: () => void, label: string, help?: string) => (
    <form className="ds-stack" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      <Field label="Code aus der Authenticator-App" value={code} onChange={(e) => setCode(e.target.value)}
        inputMode="numeric" autoComplete="one-time-code" autoFocus required disabled={busy} placeholder="123456" help={help} />
      <ButtonRow>
        <Button onClick={() => { setSetup(null); setCodeAction(null); setCode(''); setError(null); }} disabled={busy}>Abbrechen</Button>
        <Button variant={codeAction === 'disable' ? 'danger' : 'primary'} type="submit" busy={busy} disabled={!code.trim()}>{label}</Button>
      </ButtonRow>
    </form>
  );

  let body;
  if (backupCodes) {
    body = (
      <>
        <Banner tone="warning">
          Deine Backup-Codes. Jeder funktioniert <strong>einmal</strong> statt des 6-stelligen Codes und wird nur
          jetzt angezeigt: ausdrucken oder als Notiz im Passwörter-Eintrag speichern.
        </Banner>
        <Group label="Backup-Codes">
          {backupCodes.map((c) => <Row key={c} title={<span className="ds-num">{c}</span>} />)}
        </Group>
        <ButtonRow align="start">
          <Button icon="copy" onClick={() => copy(backupCodes.join('\n'), 'Backup-Codes')}>Kopieren</Button>
          <Button onClick={() => window.print()}>Drucken</Button>
          <Button variant="primary" onClick={finishBackupCodes}>Fertig</Button>
        </ButtonRow>
      </>
    );
  } else if (!status) {
    body = <p className="ds-muted">Lädt …</p>;
  } else if (status.enabled) {
    body = (
      <>
        <Group label="Zweiter Faktor">
          <Row title="Eingerichtet" lead={<Icon name="checkCircle" />}
            subtitle={`seit ${formatDate(status.enabledAt)} · noch ${status.backupCodesLeft} von 10 Backup-Codes`} />
        </Group>
        {codeAction ? codeForm(submitCodeAction, codeAction === 'disable' ? 'Ausschalten' : 'Neue Codes erzeugen',
          codeAction === 'disable' ? 'Zum Ausschalten den aktuellen Code eingeben.'
            : 'Für neue Backup-Codes den aktuellen Code eingeben. Die alten werden ungültig.')
          : (
            <ButtonRow align="start">
              <Button onClick={() => setCodeAction('backup')}>Neue Backup-Codes</Button>
              <Button variant="danger" onClick={() => setCodeAction('disable')}>Ausschalten</Button>
            </ButtonRow>
          )}
      </>
    );
  } else if (setup) {
    body = (
      <>
        <p className="ds-muted">
          <strong>1.</strong> Auf dem iPhone oder Mac in Passwörter hinzufügen und den Eintrag für FamilyAdmin wählen.
        </p>
        <ButtonRow align="start">
          <ButtonLink variant="primary" icon="shield" href={setup.otpauthUri}>In Passwörter hinzufügen</ButtonLink>
          <Button icon="copy" onClick={() => copy(setup.secret, 'Schlüssel')}>Schlüssel kopieren</Button>
        </ButtonRow>
        <p className="ds-muted">
          Oder den Schlüssel von Hand eingeben: <span className="ds-num">{setup.secret.match(/.{1,4}/g)?.join(' ')}</span>
        </p>
        <p className="ds-muted"><strong>2.</strong> Den 6-stelligen Code aus der App eingeben:</p>
        {codeForm(confirm, 'Bestätigen')}
      </>
    );
  } else {
    body = (
      <>
        <p className="ds-muted">
          Schützt die Anmeldung mit Passwort (Admin-Notzugang) zusätzlich mit einem Code aus Apple Passwörter oder einer
          Authenticator-App. Ab dem {formatDate(status.requiredFrom)} geht der Notzugang nur noch damit.
        </p>
        <ButtonRow align="start"><Button variant="primary" icon="shield" busy={busy} onClick={begin}>Einrichten</Button></ButtonRow>
      </>
    );
  }

  return (
    <section>
      <SectionHead title="Zweiter Faktor für den Notzugang" />
      <div className="ds-stack">
        {error && <ErrorNote>{error}</ErrorNote>}
        {body}
      </div>
    </section>
  );
}
