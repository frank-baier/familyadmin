'use client';

/**
 * Strecken — /sport/routes
 * Routes the user has ridden/run several times, recognised from GPS tracks of the Strava export.
 */

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CATEGORY_META, CATEGORY_ORDER, errorMessage, fmt0, fmt1, fmtDate, type SportCategory } from '@/lib/sport';
import { clock, getRoutes, getTrackStatus, type RouteSummary, type TrackStatus } from '@/lib/routes';
import { TrackImport } from '@/components/routes/TrackImport';
import { RouteThumb } from '@/components/routes/RouteVisuals';

export default function RoutesPage() {
  const [routes, setRoutes] = useState<RouteSummary[] | null>(null);
  const [status, setStatus] = useState<TrackStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cat, setCat] = useState<SportCategory | 'ALL'>('ALL');
  const [showImport, setShowImport] = useState(false);

  const load = useCallback(() => Promise.all([getRoutes(), getTrackStatus()])
    .then(([r, s]) => { setRoutes(r); setStatus(s); setError(null); })
    .catch((err) => setError(errorMessage(err, 'Strecken konnten nicht geladen werden.'))), []);
  useEffect(() => { load(); }, [load]);

  const cats = useMemo(() => CATEGORY_ORDER.filter((c) => routes?.some((r) => r.category === c)), [routes]);
  const shown = (routes ?? []).filter((r) => cat === 'ALL' || r.category === cat);
  const noTracks = status != null && status.withTrack === 0;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Strecken</h1>
          <p className="text-slate-500 text-sm mt-1">
            Strecken, die du mehrfach gefahren bist — automatisch erkannt und verglichen
          </p>
        </div>
        {!noTracks && routes && (
          <button className="btn-ghost" onClick={() => setShowImport((v) => !v)} aria-expanded={showImport}>
            Neuen Export einlesen
          </button>
        )}
      </div>

      {error && <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>}

      {routes == null && !error ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="glass rounded-3xl h-32 animate-pulse" />)}</div>
      ) : (
        <>
          {(noTracks || showImport) && <TrackImport status={status} onDone={load} />}

          {status && status.activities === 0 && (
            <p className="text-sm text-slate-500">Importiere zuerst deine Aktivitäten auf der <Link href="/sport" className="underline">Übersicht</Link>.</p>
          )}

          {!noTracks && routes && routes.length === 0 && (
            <div className="glass rounded-3xl p-8 text-center text-slate-500 text-sm">
              {status?.withTrack} Tracks vorhanden, aber noch keine Strecke mindestens zweimal gefahren.
            </div>
          )}

          {routes && routes.length > 0 && (
            <>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <p className="text-sm text-slate-500">
                  {routes.length} Strecken · {routes.reduce((s, r) => s + r.count, 0)} Fahrten · {status?.withTrack} von {status?.activities} Aktivitäten mit GPS
                </p>
                {cats.length > 1 && (
                  <div role="radiogroup" aria-label="Sportart" className="inline-flex rounded-full bg-stone-100 p-0.5">
                    {(['ALL', ...cats] as const).map((c) => (
                      <button key={c} role="radio" aria-checked={cat === c} onClick={() => setCat(c)}
                        className={`px-3 py-1 rounded-full text-xs font-medium ${cat === c ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
                        {c === 'ALL' ? 'Alle' : CATEGORY_META[c].label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {shown.map((r) => <RouteCard key={r.id} route={r} />)}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}

function RouteCard({ route: r }: { route: RouteSummary }) {
  const gap = r.latestSeconds != null && r.bestSeconds != null ? r.latestSeconds - r.bestSeconds : null;
  return (
    <li>
      <Link href={`/sport/routes/${r.id}`} className="glass-interactive rounded-3xl p-4 flex gap-4 items-center">
        <RouteThumb polyline={r.thumbnail} category={r.category} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-900 truncate">{r.name}</p>
          <p className="text-xs text-slate-500 mt-0.5">
            <span className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle" style={{ background: CATEGORY_META[r.category].color }} aria-hidden="true" />
            {r.count}× · {fmt1(r.distanceKm)} km{r.elevationM >= 50 ? ` · ${fmt0(r.elevationM)} hm` : ''}
          </p>
          <dl className="grid grid-cols-2 gap-x-3 mt-2 text-xs">
            <div>
              <dt className="text-slate-400">Bestzeit</dt>
              <dd className="font-semibold text-slate-900 tabular-nums">{r.bestSeconds != null ? clock(r.bestSeconds) : '–'}</dd>
            </div>
            <div>
              <dt className="text-slate-400">Zuletzt {r.lastDate ? fmtDate(r.lastDate, { day: 'numeric', month: 'short', year: '2-digit' }) : ''}</dt>
              <dd className="font-semibold text-slate-900 tabular-nums">
                {r.latestSeconds != null ? clock(r.latestSeconds) : '–'}
                {gap != null && gap > 0 && <span className="font-normal text-slate-400"> +{clock(gap)}</span>}
                {gap === 0 && <span className="font-normal text-emerald-700"> Bestzeit</span>}
              </dd>
            </div>
          </dl>
        </div>
      </Link>
    </li>
  );
}
