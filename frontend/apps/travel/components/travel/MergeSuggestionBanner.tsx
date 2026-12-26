'use client';

/**
 * Proposes merging trips that share their period (overlapping or back to back, any country)
 * or go to the same country within four weeks (e.g. outbound to Kairo on different days, some
 * via Istanbul, back from Hurghada). Nothing is merged without the user's click.
 */

import { useState } from 'react';
import { dismissMergeSuggestion, mergeTrips } from '@/lib/travel';
import type { MergeSuggestion } from '@/lib/travel';

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(`${iso}T00:00:00`));
}

export function MergeSuggestionBanner({
  suggestion,
  onDone,
}: {
  suggestion: MergeSuggestion;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(suggestion.proposedTitle);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = suggestion.trips.map((t) => t.id);

  async function merge() {
    setBusy(true);
    setError(null);
    try {
      await mergeTrips(ids, title.trim() || undefined);
      onDone();
    } catch (err) {
      setError('Zusammenführen fehlgeschlagen. Bitte erneut versuchen.');
      console.error(err);
      setBusy(false);
    }
  }

  async function dismiss() {
    setBusy(true);
    try {
      await dismissMergeSuggestion(ids);
      onDone();
    } catch (err) {
      console.error(err);
      setBusy(false);
    }
  }

  return (
    <div className="glass rounded-3xl p-5 border border-orange-200 bg-orange-50/60">
      <p className="text-sm font-semibold text-slate-900">
        Gehören diese Reisen zusammen? ({suggestion.country})
      </p>
      <p className="text-xs text-slate-600 mt-1">
        Diese {suggestion.trips.length} Reisen überschneiden sich zeitlich, schließen direkt
        aneinander an oder gehen innerhalb von vier Wochen ins selbe Land. Zusammengeführt:{' '}
        {formatDate(suggestion.startDate)} – {formatDate(suggestion.endDate)}.
      </p>

      <ul className="mt-3 space-y-1">
        {suggestion.trips.map((t) => (
          <li key={t.id} className="text-xs text-slate-700 flex flex-wrap gap-x-2">
            <span className="font-medium">{t.title}</span>
            <span className="text-slate-500">
              {formatDate(t.startDate)}
              {t.endDate !== t.startDate && ` – ${formatDate(t.endDate)}`}
              {' · '}
              {t.documentCount} Dokument{t.documentCount !== 1 ? 'e' : ''}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-col sm:flex-row gap-2 sm:items-center">
        <label className="sr-only" htmlFor={`merge-title-${suggestion.targetTripId}`}>
          Name der Reise
        </label>
        <input
          id={`merge-title-${suggestion.targetTripId}`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="input-field flex-1 text-sm"
          disabled={busy}
        />
        <div className="flex gap-2">
          <button onClick={merge} disabled={busy} className="btn-primary text-xs">
            {busy ? 'Moment…' : 'Zu einer Reise zusammenführen'}
          </button>
          <button onClick={dismiss} disabled={busy} className="btn-secondary text-xs">
            Getrennt lassen
          </button>
        </div>
      </div>
      {error && <p role="alert" className="text-xs text-red-700 mt-2">{error}</p>}
    </div>
  );
}
