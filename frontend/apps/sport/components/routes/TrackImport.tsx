'use client';

import { useRef, useState } from 'react';
import { errorMessage, importStravaExport } from '@/lib/sport';
import { detectRoutes, getTrackStatus, uploadTracks, type DetectResult, type TrackStatus, type TrackUpload } from '@/lib/routes';
import { isActivitiesCsv, isTrackFile, parseTrack, readFolder, readZip, stem, toUpload, type Progress } from '@/lib/track-extract';

const BATCH = 25;
const mb = (b: number) => `${Math.round(b / 1048576).toLocaleString('de-DE')} MB`;

/**
 * Reads the Strava export in the browser and uploads only simplified GPS tracks, then runs route detection.
 * Accepts the export ZIP or the unzipped export folder.
 */
export function TrackImport({ status, onDone, compact = false }: { status: TrackStatus | null; onDone: () => void; compact?: boolean }) {
  const zipRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState('');
  const [progress, setProgress] = useState<Progress>({ bytesRead: 0, totalBytes: 0, filesSeen: 0, tracksFound: 0 });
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
      const onProgress = (p: Partial<Progress>) => setProgress((old) => ({ ...old, ...p, totalBytes: total }));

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
      if (zipRef.current) zipRef.current.value = '';
      if (dirRef.current) dirRef.current.value = '';
    }
  }

  const pct = progress.totalBytes ? Math.min(100, (progress.bytesRead / progress.totalBytes) * 100) : 0;

  const buttons = (
    <div className="flex flex-wrap gap-2">
      <label className={`${compact ? 'btn-secondary' : 'btn-primary'} cursor-pointer ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
        Strava-Export (ZIP) wählen
        <input ref={zipRef} type="file" accept=".zip" className="hidden" disabled={busy}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) run({ kind: 'zip', file: f }); }} />
      </label>
      <label className={`btn-ghost cursor-pointer ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
        Entpackten Ordner wählen
        <input ref={dirRef} type="file" className="hidden" disabled={busy}
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
          onChange={(e) => { const fs = Array.from(e.target.files ?? []); if (fs.length) run({ kind: 'folder', files: fs }); }} />
      </label>
    </div>
  );

  return (
    <div className={compact ? '' : 'glass rounded-3xl p-6'}>
      {!compact && (
        <>
          <h2 className="text-lg font-semibold text-slate-900">GPS-Tracks aus dem Strava-Export lesen</h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Wähle das Export-ZIP von Strava — egal wie groß. Es wird <span className="font-medium">hier im Browser</span> gelesen;
            hochgeladen wird nur eine vereinfachte Linie pro Aktivität (wenige KB). Danach erkennt FamilyAdmin Strecken, die du mehrfach
            gefahren bist.
          </p>
          {status && status.activities > 0 && (
            <p className="text-xs text-slate-400 mt-2">
              {status.withTrack} von {status.activities} Aktivitäten haben bereits einen Track.
            </p>
          )}
          <div className="mt-4">{buttons}</div>
        </>
      )}
      {compact && buttons}

      {busy && (
        <div className="mt-4" role="status" aria-live="polite">
          <p className="text-sm text-slate-700">{phase}</p>
          <div className="h-2 bg-stone-100 rounded-full overflow-hidden mt-2">
            <div className="h-full bg-blue-500 transition-[width] duration-300" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            {mb(progress.bytesRead)} von {mb(progress.totalBytes)} · {progress.tracksFound} Tracks gefunden — Tab bitte offen lassen.
          </p>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-600 mt-3">{error}</p>}
      {result && (
        <p role="status" className="text-sm text-emerald-700 mt-3">
          {result.uploaded} Tracks gespeichert, {result.newRoutes} neue Strecken erkannt — insgesamt {result.routes} Strecken.
          {result.unmatched > 0 && <span className="text-slate-500"> ({result.unmatched} Dateien ohne passende Aktivität oder unlesbar.)</span>}
        </p>
      )}
    </div>
  );
}
