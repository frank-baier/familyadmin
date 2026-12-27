'use client';

/** Trips: current and coming ones as pictures, past ones as a list by year. */

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { daysUntil, formatSpan, relativeDay } from '@familyadmin/shared/design/format';
import { appLink } from '@familyadmin/shared/design/links';
import {
  Banner, Button, CalendarLead, EmptyState, Group, MediaTile, Row, SectionHead, Skeleton, TextAction, TileGrid, useBreakpoint,
} from '@familyadmin/shared/foundation/Design';
import { HeadButton, PageHead } from '@familyadmin/shared/foundation/DesignShell';
import { MergeSuggestionCard } from '@/components/travel/MergeSuggestionCard';
import { TripCover } from '@/components/travel/TripCover';
import { getMergeSuggestions, getTrips } from '@/lib/travel';
import type { MergeSuggestion, Trip } from '@/lib/travel';

function tripLength({ startDate, endDate }: Trip): string {
  const days = daysUntil(endDate) - daysUntil(startDate) + 1;
  return days === 1 ? '1 Tag' : `${days} Tage`;
}

export default function TravelPage() {
  const router = useRouter();
  const desk = !['phone', 'tablet'].includes(useBreakpoint());
  const [trips, setTrips] = useState<Trip[]>([]);
  const [suggestions, setSuggestions] = useState<MergeSuggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => { load(); }, []);

  async function load() {
    setError(false);
    try {
      setTrips(await getTrips());
      // Suggestions may take a moment (country lookup for new trips); never block the list
      getMergeSuggestions().then(setSuggestions).catch((err) => console.error(err));
    } catch (err) {
      setError(true);
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  const ahead = trips.filter((t) => daysUntil(t.endDate) >= 0).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = trips.filter((t) => daysUntil(t.endDate) < 0).sort((a, b) => b.startDate.localeCompare(a.startDate));
  const years = [...new Set(past.map((t) => t.startDate.slice(0, 4)))];
  const create = () => router.push('/travel/new');

  return (
    <>
      <PageHead title="Reisen" count={loading ? undefined : trips.length}
        actions={desk
          ? <Button variant="primary" icon="plus" onClick={create}>Reise planen</Button>
          : <HeadButton label="Reise planen" icon="plus" onClick={create} />} />
      <div className="ds-content">
        {error && (
          <Banner tone="negative" action={<TextAction onClick={load}>Erneut versuchen</TextAction>}>
            Reisen konnten nicht geladen werden.
          </Banner>
        )}

        {suggestions.map((s) => (
          <MergeSuggestionCard key={s.trips.map((t) => t.id).join('-')} suggestion={s} onDone={load} />
        ))}

        <section>
          <SectionHead title="Bevorstehend" count={ahead.length || undefined} />
          {loading ? (
            <TileGrid label="Reisen werden geladen" className="fa-trips">
              {[1, 2, 3].map((n) => <MediaTile key={n} ratio={16 / 9} art={null} title={<Skeleton />} subtitle={<Skeleton width="80%" />} />)}
            </TileGrid>
          ) : ahead.length === 0 ? (
            <EmptyState icon="plane" title="Keine Reise geplant" text="Zeit für das nächste Abenteuer."
              action={<Button icon="plus" onClick={create}>Reise planen</Button>} />
          ) : (
            <TileGrid label="Bevorstehende Reisen" className="fa-trips">
              {ahead.map((t) => (
                <MediaTile key={t.id} ratio={16 / 9} art={<TripCover trip={t} />} title={t.title}
                  subtitle={`${formatSpan(t.startDate, t.endDate)} · ${tripLength(t)}`}
                  badge={daysUntil(t.startDate) <= 0 ? 'Läuft gerade' : relativeDay(t.startDate)}
                  href={`/travel/${t.id}`} link={appLink} />
              ))}
            </TileGrid>
          )}
        </section>

        {years.map((year) => (
          <section key={year}>
            <SectionHead title={year} count={past.filter((t) => t.startDate.startsWith(year)).length} />
            <Group label={`Reisen ${year}`}>
              {past.filter((t) => t.startDate.startsWith(year)).map((t) => {
                const start = new Date(`${t.startDate}T00:00:00`);
                return (
                  <Row key={t.id} title={t.title}
                    subtitle={[t.destination, formatSpan(t.startDate, t.endDate)].filter((part) => part !== t.title)}
                    lead={<CalendarLead month={start.toLocaleDateString('de-DE', { month: 'short' }).slice(0, 3)} day={start.getDate()} />}
                    value={tripLength(t)} href={`/travel/${t.id}`} link={appLink} />
                );
              })}
            </Group>
          </section>
        ))}
      </div>
    </>
  );
}
