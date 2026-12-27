'use client';

import { useState, useEffect } from 'react';
import { ErrorNote, LoadingRows } from '@familyadmin/shared/design/Page';
import { EmptyState, Group, IconButton, Row, SectionHead, Status } from '@familyadmin/shared/foundation/Design';
import { getHighlights, deleteHighlight } from '@/lib/travel-highlights';
import type { LocationHighlights, HighlightItem } from '@/lib/travel-highlights';

function formatDateRange(checkIn: string | null, checkOut: string | null): string | null {
  if (!checkIn && !checkOut) return null;
  if (checkIn && checkOut) {
    // Both DD.MM.YYYY — show "DD.MM. – DD.MM.YY"
    const inParts  = checkIn.split('.');
    const outParts = checkOut.split('.');
    const sameYear = inParts[2] === outParts[2];
    return `${inParts[0]}.${inParts[1]}.${sameYear ? '' : inParts[2] + ' '}– ${outParts[0]}.${outParts[1]}.${outParts[2].slice(2)}`;
  }
  return checkIn ?? checkOut ?? null;
}

function LocationSection({ loc, onRefresh }: { loc: LocationHighlights; onRefresh: (id: string) => void }) {
  const [open, setOpen] = useState(true);
  return (
    <section>
      <SectionHead title={loc.location} hint={formatDateRange(loc.checkIn, loc.checkOut)}
        fold={{ open, onToggle: () => setOpen(!open) }}
        action={<IconButton label={`Highlights für ${loc.location} neu erstellen`} icon="refresh" onClick={() => onRefresh(loc.id)} />} />
      {open && (
        <Group label={loc.location}>
          {loc.highlights.map((item: HighlightItem, i) => (
            <Row key={i} title={item.name} wrap subtitle={item.description} subtitleWrap end={<Status>{item.category}</Status>} />
          ))}
        </Group>
      )}
    </section>
  );
}

interface HighlightsListProps {
  tripId: string;
}

export function HighlightsList({ tripId }: HighlightsListProps) {
  const [locations, setLocations] = useState<LocationHighlights[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);

  useEffect(() => { load(); }, [tripId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setLocations(await getHighlights(tripId));
    } catch {
      setError('Highlights konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRefresh(highlightId: string) {
    setRefreshingId(highlightId);
    try {
      await deleteHighlight(tripId, highlightId);
      setLocations(await getHighlights(tripId));
    } catch {
      setError('Highlights konnten nicht neu erstellt werden.');
    } finally {
      setRefreshingId(null);
    }
  }

  if (loading || refreshingId) {
    return (
      <div className="ds-stack">
        <p className="ds-muted" role="status">
          {loading ? 'Highlights werden erstellt. Beim ersten Mal dauert das etwas.' : 'Wird neu erstellt.'}
        </p>
        <LoadingRows label="Highlights werden erstellt" />
      </div>
    );
  }
  if (error) return <ErrorNote onRetry={load}>{error}</ErrorNote>;
  if (locations.length === 0) {
    return <EmptyState icon="mapPin" text="Highlights gibt es zu Unterkünften mit Check-in und Check-out in den wichtigen Infos." />;
  }
  return <div className="ds-stack">{locations.map((loc) => <LocationSection key={loc.id} loc={loc} onRefresh={handleRefresh} />)}</div>;
}
