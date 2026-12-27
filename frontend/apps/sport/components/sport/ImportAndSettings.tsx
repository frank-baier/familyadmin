'use client';

import { useEffect, useState } from 'react';
import { ErrorNote, LoadingRows, useSubmit } from '@familyadmin/shared/design/Page';
import { Banner, Button, FieldRow, NumberField, SectionHead, Select, Sheet } from '@familyadmin/shared/foundation/Design';
import { FileButton } from '@familyadmin/shared/foundation/DesignFile';
import { toast } from '@familyadmin/shared/foundation/toast';
import type { SportImportResult, SportProfile } from '@/lib/sport';
import { errorMessage, getSportProfile, importStravaExport, updateSportProfile } from '@/lib/sport';

export function StravaImport({ onImported, compact = false }: { onImported: () => void; compact?: boolean }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SportImportResult | null>(null);

  async function upload([file]: File[]) {
    setUploading(true);
    setError(null);
    setResult(null);
    try {
      setResult(await importStravaExport(file));
      onImported();
    } catch (err) {
      setError(errorMessage(err, 'Import fehlgeschlagen.'));
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="ds-stack">
      <SectionHead title={compact ? 'Neuer Strava-Export' : 'Strava-Daten importieren'} />
      {!compact && (
        <ol className="fa-steps">
          <li>Auf strava.com: <strong>Einstellungen → Mein Konto → Konto herunterladen oder löschen → „Anfrage senden“</strong>.</li>
          <li>Strava schickt dir per E-Mail einen Link zum ZIP (dauert meist einige Stunden).</li>
          <li>Das ZIP hier hochladen. Ist es größer als 100 MB, nur die darin enthaltene <code>activities.csv</code>.</li>
        </ol>
      )}
      <p className="ds-muted">Ein neuerer Export aktualisiert bestehende Aktivitäten, nichts wird doppelt gezählt. Deine Daten siehst nur du.</p>
      {error && <ErrorNote>{error}</ErrorNote>}
      {result && (
        <Banner tone="positive">
          {result.imported} neu, {result.updated} aktualisiert, insgesamt {result.totalActivities} Aktivitäten.
        </Banner>
      )}
      {result && result.warnings.length > 0 && <Banner tone="warning">{result.warnings.join(' ')}</Banner>}
      <div>
        <FileButton icon="upload" variant={compact ? 'secondary' : 'primary'} accept=".zip,.csv" busy={uploading} onFiles={upload}>
          Datei auswählen
        </FileButton>
      </div>
    </section>
  );
}

const EMPTY: SportProfile = { maxHeartRate: null, restingHeartRate: null, birthYear: null, sex: null };

export function SportSettings({ open, onSaved, onClose, estimatedMaxHr, importer }: {
  open: boolean; onSaved: () => void; onClose: () => void; estimatedMaxHr: number; importer: React.ReactNode;
}) {
  const [profile, setProfile] = useState<SportProfile | null>(null);
  useEffect(() => {
    if (open) getSportProfile().then(setProfile).catch(() => setProfile(EMPTY));
  }, [open]);
  const set = (change: Partial<SportProfile>) => setProfile((p) => p && { ...p, ...change });

  const { error, busy, submit } = useSubmit(async () => {
    await updateSportProfile(profile!);
    onSaved();
    onClose();
    toast('Gespeichert, Statistiken neu berechnet');
  }, 'Speichern fehlgeschlagen. Bitte die Werte prüfen.');

  return (
    <Sheet open={open} onClose={onClose} title="Einstellungen" closeLabel="Schließen" tall
      foot={<Button variant="primary" type="submit" form="sport-settings" busy={busy}>Speichern</Button>}>
      <div className="ds-stack">
        {!profile ? <LoadingRows /> : (
          <form id="sport-settings" className="ds-stack" onSubmit={submit}>
            <p className="ds-muted">Machen Trainingslast, Form und VO₂max genauer. Leere Felder werden aus deinen Daten geschätzt.</p>
            {error && <ErrorNote>{error}</ErrorNote>}
            <FieldRow>
              <NumberField label="Maximalpuls" value={profile.maxHeartRate} onChange={(v) => set({ maxHeartRate: v })} locale="de-DE"
                placeholder={`${estimatedMaxHr} (geschätzt)`} help="Aus einem harten Intervall oder Wettkampf" />
              <NumberField label="Ruhepuls" value={profile.restingHeartRate} onChange={(v) => set({ restingHeartRate: v })} locale="de-DE"
                placeholder="60" help="Morgens direkt nach dem Aufwachen" />
            </FieldRow>
            <FieldRow>
              <NumberField label="Geburtsjahr" value={profile.birthYear} onChange={(v) => set({ birthYear: v })} locale="de-DE" grouping={false} />
              <Select label="Geschlecht" value={profile.sex ?? ''} onChange={(e) => set({ sex: (e.target.value || null) as SportProfile['sex'] })}>
                <option value="">Keine Angabe</option>
                <option value="MALE">männlich</option>
                <option value="FEMALE">weiblich</option>
              </Select>
            </FieldRow>
          </form>
        )}
        {importer}
      </div>
    </Sheet>
  );
}
