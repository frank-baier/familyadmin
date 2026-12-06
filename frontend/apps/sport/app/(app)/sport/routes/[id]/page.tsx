'use client';

/**
 * Strecke — /sport/routes/[id]
 * Map, all rides on this route, time and efficiency trends, rename, remove wrong matches.
 */

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useActionState, useCallback, useEffect, useState } from 'react';
import { errorMessage, fmt0, fmt1, fmtDate } from '@/lib/sport';
import { clock, getRoute, removeFromRoute, renameRoute, type RouteDetail } from '@/lib/routes';
import { Card } from '@/components/sport/chart-kit';
import { Insights } from '@/components/sport/Overview';
import { DateDotChart, RouteMap } from '@/components/routes/RouteVisuals';

export default function RouteDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [route, setRoute] = useState<RouteDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => getRoute(id)
    .then(setRoute)
    .catch((err) => setError(errorMessage(err, 'Strecke konnte nicht geladen werden.'))), [id]);
  useEffect(() => { load(); }, [load]);

  const [renameState, renameAction, renaming] = useActionState<{ error: string | null }, FormData>(async (_prev, fd) => {
    try {
      const name = String(fd.get('name') ?? '').trim();
      await renameRoute(id, name || null);
      setEditing(false);
      await load();
      return { error: null };
    } catch (err) {
      return { error: errorMessage(err, 'Umbenennen fehlgeschlagen.') };
    }
  }, { error: null });

  async function remove(activityId: string, label: string) {
    if (!confirm(`„${label}“ aus dieser Strecke entfernen? Sie wird danach nicht mehr automatisch zugeordnet.`)) return;
    try {
      await removeFromRoute(id, activityId);
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Entfernen fehlgeschlagen.'));
    }
  }

  if (error && !route) {
    return (
      <div className="max-w-5xl mx-auto space-y-4">
        <Link href="/sport/routes" className="text-sm text-slate-500 hover:text-slate-800">← Alle Strecken</Link>
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">{error}</div>
      </div>
    );
  }
  if (!route) return <div className="max-w-5xl mx-auto"><div className="glass rounded-3xl h-96 animate-pulse" /></div>;

  const s = route.summary;
  const timed = route.efforts.filter((e) => (e.movingSeconds ?? e.elapsedSeconds) != null);
  const withHr = route.efforts.filter((e) => e.metersPerBeat != null);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <Link href="/sport/routes" className="text-sm text-slate-500 hover:text-slate-800">← Alle Strecken</Link>

      <div>
        {editing ? (
          <form action={renameAction} className="flex gap-2 flex-wrap items-center">
            <label className="sr-only" htmlFor="route-name">Name der Strecke</label>
            <input id="route-name" name="name" defaultValue={s.name === s.defaultName ? '' : s.name} placeholder={s.defaultName}
              maxLength={200} autoFocus className="input-field max-w-md" />
            <button type="submit" className="btn-primary" disabled={renaming}>{renaming ? 'Speichern…' : 'Speichern'}</button>
            <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>Abbrechen</button>
            {renameState.error && <p role="alert" className="text-sm text-red-600 w-full">{renameState.error}</p>}
          </form>
        ) : (
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{s.name}</h1>
            <button className="btn-ghost text-xs" onClick={() => setEditing(true)}>Umbenennen</button>
          </div>
        )}
        <p className="text-slate-500 text-sm mt-1">
          {s.loop ? 'Rundkurs' : 'Strecke'} · {fmt1(s.distanceKm)} km{s.elevationM >= 50 ? ` · ${fmt0(s.elevationM)} hm` : ''} · {s.count}× gefahren
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile label="Bestzeit" value={s.bestSeconds != null ? clock(s.bestSeconds) : '–'} sub={s.bestDate ? fmtDate(s.bestDate) : ''} />
        <Tile label="Median" value={s.medianSeconds != null ? clock(s.medianSeconds) : '–'} sub={`aus ${timed.length} Fahrten`} />
        <Tile label="Zuletzt" value={s.latestSeconds != null ? clock(s.latestSeconds) : '–'} sub={s.lastDate ? fmtDate(s.lastDate) : ''} />
        <Tile label="Fahrten" value={String(s.count)} sub={route.years.map((y) => `${y.year}: ${y.count}`).slice(-3).join(' · ')} />
      </div>

      {route.polyline && <RouteMap polyline={route.polyline} category={s.category} />}

      <Insights insights={route.insights} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Fahrzeit pro Fahrt" subtitle="Bewegungszeit — jeder Punkt ist eine Fahrt">
          <DateDotChart
            points={timed.map((e) => ({ date: e.start, value: (e.movingSeconds ?? e.elapsedSeconds!) / 60, label: e.name ?? '' }))}
            format={(m) => clock(m * 60)} lowerIsBetter ariaLabel="Fahrzeiten über die Zeit" />
        </Card>
        <Card title="Meter pro Herzschlag" subtitle="Gleiche Strecke, gleiches Gelände — steigt der Wert, bist du fitter">
          {withHr.length < 2
            ? <p className="text-sm text-slate-400 py-6 text-center">Braucht mindestens zwei Fahrten mit Pulsdaten.</p>
            : <DateDotChart points={withHr.map((e) => ({ date: e.start, value: e.metersPerBeat!, label: e.name ?? '' }))}
                format={(v) => fmt1(v)} lowerIsBetter={false} ariaLabel="Meter pro Herzschlag über die Zeit" />}
        </Card>
      </div>

      <Card title="Alle Fahrten" subtitle="Rang nach Bewegungszeit">
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-400 border-b border-stone-100">
                <th className="py-2 pr-3 font-medium">Datum</th>
                <th className="py-2 pr-3 font-medium text-right">Rang</th>
                <th className="py-2 pr-3 font-medium text-right">Zeit</th>
                <th className="py-2 pr-3 font-medium text-right">Rückstand</th>
                <th className="py-2 pr-3 font-medium text-right">Ø km/h</th>
                <th className="py-2 pr-3 font-medium text-right">Ø Puls</th>
                <th className="py-2 pr-3 font-medium text-right hidden md:table-cell">Ø Watt</th>
                <th className="py-2 pr-3 font-medium text-right hidden md:table-cell">hm</th>
                <th className="py-2 font-medium"><span className="sr-only">Aktionen</span></th>
              </tr>
            </thead>
            <tbody>
              {route.efforts.map((e) => (
                <tr key={e.activityId} className="border-b border-stone-50">
                  <td className="py-2 pr-3">
                    <p className="text-slate-900">{fmtDate(e.start, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                    <p className="text-xs text-slate-400 truncate max-w-44">{e.name}</p>
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {e.rank === 1 ? <span className="pill bg-emerald-50 text-emerald-800">1</span> : e.rank ?? '–'}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums font-semibold text-slate-900">
                    {(e.movingSeconds ?? e.elapsedSeconds) != null ? clock((e.movingSeconds ?? e.elapsedSeconds)!) : '–'}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums text-slate-500">{e.gapToBestSeconds ? `+${clock(e.gapToBestSeconds)}` : e.rank === 1 ? '—' : ''}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{e.avgKmh != null ? fmt1(e.avgKmh) : '–'}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{e.avgHr != null ? fmt0(e.avgHr) : '–'}</td>
                  <td className="py-2 pr-3 text-right tabular-nums hidden md:table-cell">{e.avgWatts != null ? fmt0(e.avgWatts) : '–'}</td>
                  <td className="py-2 pr-3 text-right tabular-nums hidden md:table-cell">{fmt0(e.elevationM)}</td>
                  <td className="py-2 text-right">
                    <button onClick={() => remove(e.activityId, e.name ?? fmtDate(e.start))}
                      className="text-xs text-slate-400 hover:text-red-600 px-2 py-1 rounded"
                      aria-label={`${e.name ?? 'Fahrt'} vom ${fmtDate(e.start)} aus der Strecke entfernen`}>
                      Entfernen
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="glass rounded-2xl p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-2xl font-semibold text-slate-900 tabular-nums mt-0.5">{value}</p>
      <p className="text-xs text-slate-400 mt-0.5 truncate">{sub}</p>
    </div>
  );
}
