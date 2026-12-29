'use client';

import { useCallback, useEffect, useState } from 'react';
import { ErrorNote } from '@familyadmin/shared/design/Page';
import { Button, Group, IconButton, Row, SectionHead, Sheet, TextAction, confirmSheet } from '@familyadmin/shared/foundation/Design';
import { DatePicker } from '@familyadmin/shared/foundation/DesignForm';
import { toast } from '@familyadmin/shared/foundation/toast';
import { cookSessionSaved } from '@/lib/cook-session';
import { addCooking, deleteCooking, getCookings } from '@/lib/recipes';
import type { Cooking } from '@/lib/recipes';

const dateLabel = (iso: string) => new Date(`${iso}T12:00:00`)
  .toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

/** Every time the recipe was cooked. `cooking`: it is in the cook session, which adds an entry. */
export function CookingHistory({ recipeId, cooking }: { recipeId: string; cooking: boolean }) {
  const [entries, setEntries] = useState<Cooking[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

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

  function openAdd() {
    setDay(today());
    setAddError(null);
    setAdding(true);
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!day) return;
    if (entries?.some((x) => x.cookedOn === day)) { setAddError(`Der ${dateLabel(day)} steht schon in der Liste.`); return; }
    setBusy(true);
    setAddError(null);
    try {
      await addCooking(recipeId, day);
      setAdding(false);
      await load();
    } catch (err) {
      setAddError(err instanceof Error && err.message ? err.message : 'Der Kochtag konnte nicht eingetragen werden.');
    } finally {
      setBusy(false);
    }
  }

  if (!entries && !failed) return null;
  return (
    <section>
      <SectionHead title="Gekocht" count={entries?.length || undefined}
        action={!failed && <TextAction onClick={openAdd}>Nachtragen</TextAction>} />
      {failed ? <ErrorNote onRetry={load}>Die Kochvorgänge konnten nicht geladen werden.</ErrorNote>
        : !entries?.length ? <p className="fa-quiet">Noch nie. Tippe beim nächsten Mal auf „Kochen“ oder trage einen Tag nach.</p> : (
          <Group label="Kochvorgänge">
            {entries.map((e) => (
              <Row key={e.id} title={dateLabel(e.cookedOn)} subtitle={e.cookedBy ?? undefined}
                endAction={<IconButton label={`Kochvorgang vom ${dateLabel(e.cookedOn)} löschen`} icon="x" onClick={() => remove(e)} />} />
            ))}
          </Group>
        )}
      <Sheet open={adding} onClose={() => setAdding(false)} title="Kochtag nachtragen" closeLabel="Schließen"
        foot={<Button variant="primary" type="submit" form={ADD_FORM} busy={busy} disabled={!day}>Eintragen</Button>}>
        <form id={ADD_FORM} onSubmit={add} className="ds-stack">
          <DatePicker label="Gekocht am" value={day} onChange={setDay} locale="de-DE" max={today()} />
          {addError && <ErrorNote>{addError}</ErrorNote>}
        </form>
      </Sheet>
    </section>
  );
}

const ADD_FORM = 'cooking-add';
/** Today in the browser's time zone, as an ISO date. */
const today = () => new Date().toLocaleDateString('sv-SE');
