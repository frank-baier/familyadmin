'use client';

import { useState } from 'react';
import { Button, Sheet, Slider } from '@familyadmin/shared/foundation/Design';
import { formatRating } from '@/lib/rating';

/** Five stars filled up to the rating, tenths included. */
function Stars({ rating }: { rating: number | null }) {
  const row = [1, 2, 3, 4, 5].map((n) => (
    <svg key={n} viewBox="0 0 20 20" fill="currentColor">
      <path d="M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.6 7.7l5.8-.8L10 1.6z" />
    </svg>
  ));
  return (
    <span className="fa-stars" aria-hidden="true">
      <span>{row}</span>
      <span style={{ inlineSize: `${(rating ?? 0) * 20}%` }}>{row}</span>
    </span>
  );
}

/** Shows a recipe's rating; a tap opens the sheet to change it. */
export function RatingButton({ title, rating, onChange }: {
  title: string; rating: number | null; onChange: (rating: number | null) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  // Lists show many of these: a sheet joins the page only once it is needed
  const [used, setUsed] = useState(false);
  const save = (next: number | null) => { setDraft(null); if (next !== rating) onChange(next); };

  return (
    <>
      <button type="button" className="fa-rating" onClick={() => { setUsed(true); setDraft(rating ?? 3); }}
        aria-label={`Bewertung von ${title}: ${rating == null ? 'noch keine' : `${formatRating(rating)} von 5`}. Ändern`}>
        <Stars rating={rating} />
        <span>{rating == null ? 'Bewerten' : formatRating(rating)}</span>
      </button>
      {used && <Sheet open={draft !== null} onClose={() => setDraft(null)} title="Bewertung" subtitle={title} closeLabel="Schließen"
        foot={<Button variant="primary" block onClick={() => save(draft)}>Speichern</Button>}>
        <div className="ds-stack">
          <Slider label="Note" value={draft ?? 3} min={1} max={5} step={0.1} scale={[1, 2, 3, 4, 5]} format={formatRating}
            onChange={(v) => setDraft(Math.round(v * 10) / 10)}
            stepper={{ less: 'Ein Zehntel weniger', more: 'Ein Zehntel mehr' }} />
          {rating != null && <Button variant="quiet" block onClick={() => save(null)}>Bewertung entfernen</Button>}
        </div>
      </Sheet>}
    </>
  );
}
