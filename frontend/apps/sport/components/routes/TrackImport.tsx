'use client';

import { useRef, useState } from 'react';
import { ErrorNote } from '@familyadmin/shared/design/Page';
import { Banner, Button, ButtonRow, Progress } from '@familyadmin/shared/foundation/Design';
import { FileButton } from '@familyadmin/shared/foundation/DesignFile';
import { errorMessage, importStravaExport } from '@/lib/sport';
import { detectRoutes, getTrackStatus, uploadTracks, type DetectResult, type TrackStatus, type TrackUpload } from '@/lib/routes';
import { isActivitiesCsv, isTrackFile, parseTrack, readFolder, readZip, stem, toUpload, type Progress as ReadProgress } from '@/lib/track-extract';

const BATCH = 25;
const mb = (b: number) => `${Math.round(b / 1048576).toLocaleString('de-DE')} MB`;

/**
 * Reads the Strava export in the browser and uploads only simplified GPS tracks, then runs route detection.
 * Accepts the export ZIP or the unzipped export folder.
 */
export function TrackImport({ status, onDone }: { status: TrackStatus | null; onDone: () => void }) {
  const dirRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState('');
  const [progress, setProgress] = useState<ReadProgress>({ bytesRead: 0, totalBytes: 0, filesSeen: 0, tracksFound: 0 });
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<(DetectResult & { uploaded: number; unmatched: number }) | null>(null);

  async function run(source: { kind: 'zip'; file: File } | { kind: 'folder'; files: File[] }) {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setPhase('Prüfe, welche Tracks noch fehlen…');
      const st = await getTrackStatus();
      // Only extract tracks we do not have yet — unless the server cannot map file names (then: match by start time).
      const missing = new Set(st.missingFiles.map(stem));
      const allTracks = missing.size === 0;
      const wanted = (name: string) => isActivitiesCsv(name) || (isTrackFile(name) && (allTracks || missing.has(stem(name))));

      const total = source.kind === 'zip' ? source.file.size : source.files.reduce((s, f) => s + f.size, 0);
      let tracksFound = 0, uploaded = 0, unmatched = 0;
      let queue: TrackUpload[] = [];
      const flush = async () => {
        if (!queue.length) return;
        const batch = queue;
        queue = [];
        const r = await uploadTracks(batch);
        uploaded += r.saved;
        unmatched += r.unmatched;
      };

      const onFile = async (name: string, bytes: Uint8Array) => {
        if (isActivitiesCsv(name)) {
          setPhase('Aktivitätsliste aktualisieren…');
          await importStravaExport(new File([bytes as BlobPart], 'activities.csv', { type: 'text/csv' }));
          setPhase('Tracks lesen…');
          return;
        }
        try {
          const up = toUpload(name, parseTrack(name, bytes));
          if (!up) return;
          tracksFound++;
          queue.push(up);
          if (queue.length >= BATCH) await flush();
        } catch {
          unmatched++; // unreadable file — skip, do not abort the whole import
        }
        setProgress((p) => ({ ...p, tracksFound }));
      };
      const onProgress = (p: Partial<ReadProgress>) => setProgress((old) => ({ ...old, ...p, totalBytes: total }));

      setPhase('Tracks lesen…');
      if (source.kind === 'zip') await readZip(source.file, wanted, onFile, onProgress);
      else await readFolder(source.files, wanted, onFile, onProgress);
      await flush();

      if (tracksFound === 0 && st.withTrack === 0) {
        throw new Error(source.kind === 'zip'
          ? 'Keine GPS-Tracks im ZIP gefunden. Entpacke das ZIP auf dem Mac (Doppelklick) und wähle stattdessen den entpackten Ordner.'
          : 'Keine GPS-Tracks gefunden — bitte den ganzen entpackten Export-Ordner (mit Unterordner „activities“) wählen.');
      }
      setPhase('Strecken erkennen…');
      const detected = await detectRoutes();
      setResult({ ...detected, uploaded, unmatched });
      onDone();
    } catch (err) {
      setError(err instanceof Error && !('status' in err) ? err.message : errorMessage(err, 'Import fehlgeschlagen.'));
    } finally {
      setBusy(false);
      setPhase('');
      if (dirRef.current) dirRef.current.value = '';
    }
  }

  const pct = progress.totalBytes ? Math.min(100, (progress.bytesRead / progress.totalBytes) * 100) : 0;

  return (
    <section className="fa-card ds-stack">
      <h2 className="fa-heading">GPS-Tracks aus dem Strava-Export lesen</h2>
      <p className="ds-muted">
        Wähle das Export-ZIP von Strava, egal wie groß. Es wird hier im Browser gelesen, hochgeladen wird nur eine vereinfachte
        Linie pro Aktivität. Danach erkennt FamilyAdmin Strecken, die du mehrfach gefahren bist.
        {status && status.activities > 0 && ` ${status.withTrack} von ${status.activities} Aktivitäten haben schon einen Track.`}
      </p>
      <input ref={dirRef} type="file" hidden {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => { const fs = Array.from(e.target.files ?? []); if (fs.length) run({ kind: 'folder', files: fs }); }} />
      <ButtonRow align="start">
        <FileButton variant="primary" icon="upload" accept=".zip" busy={busy} onFiles={([file]) => run({ kind: 'zip', file })}>ZIP wählen</FileButton>
        <Button icon="folder" disabled={busy} onClick={() => dirRef.current?.click()}>Entpackten Ordner wählen</Button>
      </ButtonRow>
      {busy && (
        <div role="status">
          <Progress label={phase || 'Tracks lesen'} value={pct} max={100} />
          <p className="fa-quiet">
            {phase} {mb(progress.bytesRead)} von {mb(progress.totalBytes)}, {progress.tracksFound} Tracks gefunden. Tab bitte offen lassen.
          </p>
        </div>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {result && (
        <Banner tone="positive">
          {result.uploaded} Tracks gespeichert, {result.newRoutes} neue Strecken erkannt, insgesamt {result.routes} Strecken.
          {result.unmatched > 0 && ` ${result.unmatched} Dateien ohne passende Aktivität oder unlesbar.`}
        </Banner>
      )}
    </section>
  );
}
