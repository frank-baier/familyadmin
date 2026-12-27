'use client';

import { useCallback, useEffect, useState } from 'react';
import { ErrorNote } from '@familyadmin/shared/design/Page';
import { Group, IconButton, Row, SectionHead, confirmSheet } from '@familyadmin/shared/foundation/Design';
import { toast } from '@familyadmin/shared/foundation/toast';
import { cookSessionSaved } from '@/lib/cook-session';
import { deleteCooking, getCookings } from '@/lib/recipes';
import type { Cooking } from '@/lib/recipes';

const dateLabel = (iso: string) => new Date(`${iso}T12:00:00`)
  .toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

/** Every time the recipe was cooked. `cooking`: it is in the cook session, which adds an entry. */
export function CookingHistory({ recipeId, cooking }: { recipeId: string; cooking: boolean }) {
  const [entries, setEntries] = useState<Cooking[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => cookSessionSaved().then(() => getCookings(recipeId))
    .then((found) => { setEntries(found); setFailed(false); })
    .catch(() => setFailed(true)), [recipeId]);
  useEffect(() => { load(); }, [load, cooking]);

  async function remove(entry: Cooking) {
    if (!(await confirmSheet({ title: `Kochvorgang vom ${dateLabel(entry.cookedOn)} löschen?`, confirm: 'Löschen', danger: true }))) return;
    try {
      await deleteCooking(recipeId, entry.id);
      setEntries((prev) => prev?.filter((e) => e.id !== entry.id) ?? null);
    } catch {
      toast('Kochvorgang konnte nicht gelöscht werden.');
    }
  }

  if (!entries && !failed) return null;
  return (
    <section>
      <SectionHead title="Gekocht" count={entries?.length || undefined} />
      {failed ? <ErrorNote onRetry={load}>Die Kochvorgänge konnten nicht geladen werden.</ErrorNote>
        : !entries?.length ? <p className="fa-quiet">Noch nie. Tippe beim nächsten Mal auf „Kochen“, dann steht es hier.</p> : (
          <Group label="Kochvorgänge">
            {entries.map((e) => (
              <Row key={e.id} title={dateLabel(e.cookedOn)} subtitle={e.cookedBy ?? undefined}
                endAction={<IconButton label={`Kochvorgang vom ${dateLabel(e.cookedOn)} löschen`} icon="x" onClick={() => remove(e)} />} />
            ))}
          </Group>
        )}
    </section>
  );
}
