'use client';

/** Proposes merging trips that belong together; the name can be changed before merging. */

import { useState } from 'react';
import { formatSpan } from '@familyadmin/shared/design/format';
import { Banner, Button, Field, Group, Row, Sheet, TextAction } from '@familyadmin/shared/foundation/Design';
import { toast } from '@familyadmin/shared/foundation/toast';
import { dismissMergeSuggestion, mergeTrips } from '@/lib/travel';
import type { MergeSuggestion } from '@/lib/travel';

export function MergeSuggestionCard({ suggestion, onDone }: { suggestion: MergeSuggestion; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(suggestion.proposedTitle);
  const [busy, setBusy] = useState<'merge' | 'dismiss' | null>(null);
  const ids = suggestion.trips.map((t) => t.id);

  async function run(kind: 'merge' | 'dismiss') {
    setBusy(kind);
    try {
      if (kind === 'merge') await mergeTrips(ids, title.trim() || undefined);
      else await dismissMergeSuggestion(ids);
      setOpen(false);
      toast(kind === 'merge' ? 'Reisen zusammengeführt' : 'Reisen bleiben getrennt');
      onDone();
    } catch (err) {
      console.error(err);
      toast('Das hat nicht geklappt. Bitte erneut versuchen.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Banner tone="accent" icon="plane" action={<TextAction onClick={() => setOpen(true)}>Ansehen</TextAction>}>
        {suggestion.trips.length} Reisen nach {suggestion.country} gehören vielleicht zusammen.
      </Banner>
      <Sheet open={open} onClose={() => setOpen(false)} closeLabel="Schließen" title="Reisen zusammenführen?"
        subtitle={formatSpan(suggestion.startDate, suggestion.endDate)}
        foot={(
          <>
            <Button busy={busy === 'dismiss'} onClick={() => run('dismiss')}>Getrennt lassen</Button>
            <Button variant="primary" busy={busy === 'merge'} onClick={() => run('merge')}>Zusammenführen</Button>
          </>
        )}>
        <div className="fa-merge">
          <Group label="Reisen" flush>
            {suggestion.trips.map((t) => (
              <Row key={t.id} title={t.title} subtitle={formatSpan(t.startDate, t.endDate)}
                value={`${t.documentCount} ${t.documentCount === 1 ? 'Dokument' : 'Dokumente'}`} />
            ))}
          </Group>
          <Field label="Name der gemeinsamen Reise" value={title} onChange={(e) => setTitle(e.target.value)}
            help="Dokumente, Flüge und Listen ziehen mit um." />
        </div>
      </Sheet>
    </>
  );
}
