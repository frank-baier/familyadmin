'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ErrorNote, useSubmit } from '@familyadmin/shared/design/Page';
import { Button, ButtonRow, Field, FieldRow, TextArea } from '@familyadmin/shared/foundation/Design';
import { DatePicker } from '@familyadmin/shared/foundation/DesignForm';
import { createTrip } from '@/lib/travel';

export function TripForm() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [destination, setDestination] = useState('');
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [tried, setTried] = useState(false);
  const reversed = Boolean(start && end && start > end);

  const { error, busy, submit } = useSubmit(async () => {
    setTried(true);
    if (!title.trim() || !destination.trim() || !start || !end || reversed) return;
    const trip = await createTrip({
      title: title.trim(), destination: destination.trim(), startDate: start, endDate: end, description: description.trim() || undefined,
    });
    router.push(`/travel/${trip.id}`);
  });

  return (
    <form onSubmit={submit} noValidate className="ds-stack">
      {error && <ErrorNote>{error}</ErrorNote>}
      <Field label="Titel" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus placeholder="z. B. Sommerurlaub 2027"
        error={tried && !title.trim() ? 'Bitte einen Titel eingeben.' : undefined} />
      <Field label="Reiseziel" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="z. B. Paris, Frankreich"
        error={tried && !destination.trim() ? 'Bitte ein Reiseziel eingeben.' : undefined} />
      <FieldRow>
        <DatePicker label="Von" value={start} onChange={setStart} locale="de-DE"
          error={tried && !start ? 'Bitte ein Datum wählen.' : undefined} />
        <DatePicker label="Bis" value={end} onChange={setEnd} locale="de-DE"
          error={tried && !end ? 'Bitte ein Datum wählen.' : tried && reversed ? 'Das Ende liegt vor dem Anfang.' : undefined} />
      </FieldRow>
      <TextArea label="Beschreibung (optional)" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      <ButtonRow>
        <Button onClick={() => router.push('/travel')}>Abbrechen</Button>
        <Button variant="primary" type="submit" busy={busy}>Reise anlegen</Button>
      </ButtonRow>
    </form>
  );
}
